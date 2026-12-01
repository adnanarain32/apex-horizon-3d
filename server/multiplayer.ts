import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type {
  CarId,
  MultiplayerPlayerInfo,
  MultiplayerRoomInfo,
  RaceMode,
  RemoteCarTelemetry,
  TimePreset,
  TrackId,
  WeatherPreset,
} from '../src/shared/types.ts';
import { verifySessionToken } from './auth.ts';
import { getUserById } from './store.ts';

interface ConnectedClient {
  ws: WebSocket;
  userId: string;
  username: string;
  roomCode: string | null;
}

interface RoomState {
  code: string;
  name: string;
  hostId: string;
  trackId: TrackId;
  mode: RaceMode;
  weather: WeatherPreset;
  timePreset: TimePreset;
  status: 'lobby' | 'countdown' | 'racing' | 'finished';
  players: Map<string, MultiplayerPlayerInfo>;
  telemetry: Map<string, RemoteCarTelemetry>;
}

const rooms = new Map<string, RoomState>();
const clients = new Map<WebSocket, ConnectedClient>();

function makeRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? makeRoomCode() : code;
}

function serializeRoom(room: RoomState): MultiplayerRoomInfo {
  return {
    code: room.code,
    name: room.name,
    trackId: room.trackId,
    mode: room.mode,
    weather: room.weather,
    timePreset: room.timePreset,
    status: room.status,
    players: Array.from(room.players.values()),
  };
}

function broadcastToRoom(room: RoomState, event: unknown, excludeUserId?: string): void {
  const data = JSON.stringify(event);
  for (const client of clients.values()) {
    if (
      client.roomCode === room.code &&
      client.userId !== excludeUserId &&
      client.ws.readyState === WebSocket.OPEN
    ) {
      client.ws.send(data);
    }
  }
}

function leaveCurrentRoom(client: ConnectedClient): void {
  if (!client.roomCode) return;
  const room = rooms.get(client.roomCode);
  client.roomCode = null;
  if (!room) return;

  room.players.delete(client.userId);
  room.telemetry.delete(client.userId);

  if (room.players.size === 0) {
    rooms.delete(room.code);
    return;
  }

  if (room.hostId === client.userId) {
    const nextHost = room.players.values().next().value;
    if (nextHost) {
      room.hostId = nextHost.id;
      nextHost.isHost = true;
    }
  }

  broadcastToRoom(room, { type: 'room:state', room: serializeRoom(room) });
}

export function listPublicRooms(): MultiplayerRoomInfo[] {
  return Array.from(rooms.values())
    .filter((r) => r.status === 'lobby')
    .map(serializeRoom);
}

export function attachMultiplayerServer(httpServer: HttpServer): void {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url || '/', 'http://localhost');
    const token = url.searchParams.get('token');
    const session = verifySessionToken(token);
    if (!session) {
      ws.send(JSON.stringify({ type: 'error', message: 'Authentication required for multiplayer.' }));
      ws.close(1008, 'Unauthorized');
      return;
    }

    const client: ConnectedClient = {
      ws,
      userId: session.userId,
      username: session.username,
      roomCode: null,
    };
    clients.set(ws, client);
    ws.send(JSON.stringify({ type: 'connected', userId: session.userId, rooms: listPublicRooms() }));

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw)) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(msg.type || '');
      const user = getUserById(client.userId);
      if (!user) return;

      if (type === 'room:list') {
        ws.send(JSON.stringify({ type: 'room:list', rooms: listPublicRooms() }));
        return;
      }

      if (type === 'room:create') {
        leaveCurrentRoom(client);
        const code = makeRoomCode();
        const carId = (msg.carId as CarId) || user.activeCarId;
        const room: RoomState = {
          code,
          name: String(msg.name || `${user.username}'s Grid`).slice(0, 32),
          hostId: user.id,
          trackId: (msg.trackId as TrackId) || 'neo-harbor',
          mode: (msg.mode as RaceMode) || 'circuit',
          weather: (msg.weather as WeatherPreset) || 'clear',
          timePreset: (msg.timePreset as TimePreset) || 'sunset',
          status: 'lobby',
          players: new Map(),
          telemetry: new Map(),
        };
        room.players.set(user.id, {
          id: user.id,
          username: user.username,
          carId,
          customization: user.garages[carId] || user.garages['apex-gtr'],
          ready: true,
          isHost: true,
        });
        rooms.set(code, room);
        client.roomCode = code;
        ws.send(JSON.stringify({ type: 'room:state', room: serializeRoom(room) }));
        return;
      }

      if (type === 'room:join') {
        const code = String(msg.code || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          ws.send(JSON.stringify({ type: 'error', message: `Room ${code} not found.` }));
          return;
        }
        if (room.players.size >= 6) {
          ws.send(JSON.stringify({ type: 'error', message: 'Room is full (max 6 drivers).' }));
          return;
        }
        if (room.status !== 'lobby') {
          ws.send(JSON.stringify({ type: 'error', message: 'Race already in progress.' }));
          return;
        }
        leaveCurrentRoom(client);
        const carId = user.activeCarId;
        room.players.set(user.id, {
          id: user.id,
          username: user.username,
          carId,
          customization: user.garages[carId] || user.garages['apex-gtr'],
          ready: true,
          isHost: room.hostId === user.id,
        });
        client.roomCode = code;
        broadcastToRoom(room, { type: 'room:state', room: serializeRoom(room) });
        return;
      }

      if (type === 'room:leave') {
        leaveCurrentRoom(client);
        ws.send(JSON.stringify({ type: 'room:left' }));
        return;
      }

      if (type === 'room:ready') {
        if (!client.roomCode) return;
        const room = rooms.get(client.roomCode);
        if (!room) return;
        const p = room.players.get(user.id);
        if (p) {
          p.ready = Boolean(msg.ready);
          p.carId = user.activeCarId;
          p.customization = user.garages[user.activeCarId];
          broadcastToRoom(room, { type: 'room:state', room: serializeRoom(room) });
        }
        return;
      }

      if (type === 'room:settings') {
        if (!client.roomCode) return;
        const room = rooms.get(client.roomCode);
        if (!room || room.hostId !== user.id) return;
        if (msg.trackId) room.trackId = msg.trackId as TrackId;
        if (msg.mode) room.mode = msg.mode as RaceMode;
        if (msg.weather) room.weather = msg.weather as WeatherPreset;
        if (msg.timePreset) room.timePreset = msg.timePreset as TimePreset;
        broadcastToRoom(room, { type: 'room:state', room: serializeRoom(room) });
        return;
      }

      if (type === 'room:start') {
        if (!client.roomCode) return;
        const room = rooms.get(client.roomCode);
        if (!room || room.hostId !== user.id) return;
        room.status = 'racing';
        room.telemetry.clear();
        broadcastToRoom(room, {
          type: 'race:start',
          room: serializeRoom(room),
        });
        return;
      }

      if (type === 'race:telemetry') {
        if (!client.roomCode) return;
        const room = rooms.get(client.roomCode);
        if (!room || room.status !== 'racing') return;
        const packet = msg.telemetry as RemoteCarTelemetry | undefined;
        if (!packet) return;

        const safePacket: RemoteCarTelemetry = {
          ...packet,
          id: user.id,
          username: user.username,
        };
        room.telemetry.set(user.id, safePacket);
        broadcastToRoom(
          room,
          { type: 'race:telemetry', telemetry: safePacket },
          user.id
        );
        return;
      }

      if (type === 'race:reset_lobby') {
        if (!client.roomCode) return;
        const room = rooms.get(client.roomCode);
        if (!room) return;
        room.status = 'lobby';
        broadcastToRoom(room, { type: 'room:state', room: serializeRoom(room) });
        return;
      }

      if (type === 'room:chat') {
        if (!client.roomCode) return;
        const room = rooms.get(client.roomCode);
        if (!room) return;
        const rawText = typeof msg.text === 'string' ? msg.text.trim().slice(0, 140) : '';
        if (!rawText) return;
        broadcastToRoom(room, {
          type: 'room:chat',
          message: {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            senderId: user.id,
            username: user.username,
            text: rawText,
            timestamp: Date.now(),
          },
        });
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom(client);
      clients.delete(ws);
    });
  });
}
