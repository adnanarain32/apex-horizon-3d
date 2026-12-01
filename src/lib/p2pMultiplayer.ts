import { MqttWsClient } from './mqttWs.ts';
import type {
  CarId,
  ChatMessage,
  MultiplayerPlayerInfo,
  MultiplayerRoomInfo,
  RaceMode,
  RemoteCarTelemetry,
  TimePreset,
  TrackId,
  UserProfile,
  WeatherPreset,
} from '../shared/types.ts';

export const MQTT_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
] as const;

const TOPIC_ROOT = 'apexh3d_v1_r';

function makeRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function makeClientNonce(): string {
  return Math.random().toString(36).slice(2, 10);
}

function roomTopics(code: string) {
  return {
    toHost: `${TOPIC_ROOT}/${code}/h`,
    fromHost: `${TOPIC_ROOT}/${code}/b`,
    tele: `${TOPIC_ROOT}/${code}/t`,
    chat: `${TOPIC_ROOT}/${code}/c`,
  };
}

export interface P2PHandlers {
  onStatusChange: (ready: boolean) => void;
  onRoomState: (room: MultiplayerRoomInfo | null) => void;
  onRaceStart: (room: MultiplayerRoomInfo) => void;
  onTelemetry: (telemetry: RemoteCarTelemetry) => void;
  onChatMessage: (message: ChatMessage) => void;
  onError: (message: string | null) => void;
  onLeftRoom: () => void;
}

interface InternalHostRoom {
  code: string;
  name: string;
  hostId: string;
  trackId: TrackId;
  mode: RaceMode;
  weather: WeatherPreset;
  timePreset: TimePreset;
  status: 'lobby' | 'countdown' | 'racing' | 'finished';
  players: Map<string, MultiplayerPlayerInfo>;
}

export class P2PMultiplayerClient {
  private mqtt: MqttWsClient | null = null;
  private activeRoomCode: string | null = null;
  private activeBrokerIndex = 0;
  private hostRoom: InternalHostRoom | null = null;
  private knownPlayerIds = new Set<string>();
  private selfId: string | null = null;
  private isRacing = false;
  private lastTelemetrySentAt = 0;
  private sentFinishPacket = false;
  private opSeq = 0;
  private handlers: P2PHandlers;
  private isDisposed = false;

  constructor(handlers: P2PHandlers) {
    this.handlers = handlers;
    this.handlers.onStatusChange(true);
  }

  public getBrokerIndex(): number {
    return this.activeBrokerIndex;
  }

  private cleanupPeer(notifyLeft = false) {
    this.opSeq += 1;
    if (this.mqtt) {
      this.mqtt.close(true);
      this.mqtt = null;
    }
    this.hostRoom = null;
    this.activeRoomCode = null;
    this.knownPlayerIds.clear();
    this.isRacing = false;
    this.lastTelemetrySentAt = 0;
    this.sentFinishPacket = false;
    if (notifyLeft && !this.isDisposed) {
      this.handlers.onLeftRoom();
    }
  }

  private serializeHostRoom(): MultiplayerRoomInfo | null {
    if (!this.hostRoom) return null;
    return {
      code: this.hostRoom.code,
      name: this.hostRoom.name,
      trackId: this.hostRoom.trackId,
      mode: this.hostRoom.mode,
      weather: this.hostRoom.weather,
      timePreset: this.hostRoom.timePreset,
      status: this.hostRoom.status,
      players: Array.from(this.hostRoom.players.values()),
    };
  }

  private broadcastFromHost(payload: Record<string, unknown>) {
    if (!this.activeRoomCode || !this.mqtt?.isOpen()) return;
    const { fromHost } = roomTopics(this.activeRoomCode);
    this.mqtt.publish(fromHost, JSON.stringify(payload));
  }

  public async createRoom(
    profile: UserProfile,
    options: {
      name: string;
      trackId: TrackId;
      mode: RaceMode;
      weather: WeatherPreset;
      timePreset: TimePreset;
    }
  ) {
    this.cleanupPeer(false);
    const myOp = ++this.opSeq;
    this.selfId = profile.id;
    this.handlers.onError(null);

    const code = makeRoomCode();
    const topics = roomTopics(code);

    for (let idx = 0; idx < MQTT_BROKERS.length; idx++) {
      if (myOp !== this.opSeq || this.isDisposed) return;

      const brokerUrl = MQTT_BROKERS[idx];
      const client = new MqttWsClient({
        onMessage: (topic, rawPayload) => {
          if (myOp !== this.opSeq || this.isDisposed || !this.hostRoom) return;
          this.handleHostMessage(topic, rawPayload, topics);
        },
        onClose: () => {
          if (myOp === this.opSeq && !this.isDisposed && this.hostRoom) {
            this.cleanupPeer(true);
            this.handlers.onError('Lost connection to multiplayer relay.');
          }
        },
      });

      try {
        await client.connect(
          brokerUrl,
          {
            clientId: `ah3d_h_${code}_${makeClientNonce()}`,
            keepAliveSec: 25,
            willTopic: topics.fromHost,
            willPayload: JSON.stringify({ type: 'room:left', reason: 'Host disconnected.' }),
          },
          4000
        );

        if (myOp !== this.opSeq || this.isDisposed) {
          client.close(true);
          return;
        }

        await client.subscribe([topics.toHost, topics.tele, topics.chat]);

        if (myOp !== this.opSeq || this.isDisposed) {
          client.close(true);
          return;
        }

        this.mqtt = client;
        this.activeRoomCode = code;
        this.activeBrokerIndex = idx;
        this.isRacing = false;
        this.sentFinishPacket = false;

        const carId = profile.activeCarId;
        this.hostRoom = {
          code,
          name: (options.name || `${profile.username}'s Grid`).slice(0, 32),
          hostId: profile.id,
          trackId: options.trackId,
          mode: options.mode === 'time-trial' ? 'circuit' : options.mode,
          weather: options.weather,
          timePreset: options.timePreset,
          status: 'lobby',
          players: new Map([
            [
              profile.id,
              {
                id: profile.id,
                username: profile.username,
                carId,
                customization: profile.garages[carId] || profile.garages['apex-gtr'],
                ready: true,
                isHost: true,
              },
            ],
          ]),
        };
        this.knownPlayerIds = new Set([profile.id]);
        this.handlers.onRoomState(this.serializeHostRoom());
        return;
      } catch {
        client.close(false);
      }
    }

    if (myOp === this.opSeq && !this.isDisposed) {
      this.handlers.onError('Could not connect to multiplayer relay. Check your internet connection and retry.');
    }
  }

  private handleHostMessage(
    topic: string,
    rawPayload: string,
    topics: { toHost: string; fromHost: string; tele: string; chat: string }
  ) {
    if (!this.hostRoom) return;
    let msg: Record<string, unknown>;
    try {
      const parsed = JSON.parse(rawPayload);
      if (!parsed || typeof parsed !== 'object') return;
      msg = parsed as Record<string, unknown>;
    } catch {
      return;
    }

    if (topic === topics.chat) {
      const chat = msg as unknown as ChatMessage;
      if (chat && typeof chat.text === 'string' && typeof chat.username === 'string') {
        this.handlers.onChatMessage(chat);
      }
      return;
    }

    if (topic === topics.tele) {
      if (!this.isRacing) return;
      const tele = msg as unknown as RemoteCarTelemetry;
      if (!tele.id || tele.id === this.selfId) return;
      const existing = this.hostRoom.players.get(tele.id);
      if (!existing) return;
      this.handlers.onTelemetry({
        ...tele,
        id: existing.id,
        username: existing.username,
      });
      return;
    }

    if (topic !== topics.toHost) return;
    const type = String(msg.type || '');

    if (type === 'p2p:join') {
      const p = msg.player as MultiplayerPlayerInfo | undefined;
      const targetNonce = typeof msg.clientNonce === 'string' ? msg.clientNonce : undefined;
      if (!p || !p.id || !p.username) return;

      if (p.id === this.hostRoom.hostId) {
        this.broadcastFromHost({
          type: 'error',
          targetNonce,
          message: 'Same driver profile is hosting this room. Open a private/incognito window or sign in with another account.',
        });
        return;
      }

      if (this.hostRoom.players.size >= 6 && !this.hostRoom.players.has(p.id)) {
        this.broadcastFromHost({
          type: 'error',
          targetNonce,
          message: 'Room is full (max 6 drivers).',
        });
        return;
      }

      if (this.hostRoom.status !== 'lobby' && !this.hostRoom.players.has(p.id)) {
        this.broadcastFromHost({
          type: 'error',
          targetNonce,
          message: 'Race already in progress.',
        });
        return;
      }

      this.hostRoom.players.set(p.id, {
        id: p.id,
        username: String(p.username).slice(0, 24),
        carId: p.carId as CarId,
        customization: p.customization,
        ready: true,
        isHost: false,
      });
      this.knownPlayerIds = new Set(this.hostRoom.players.keys());
      const snap = this.serializeHostRoom();
      if (snap) {
        this.handlers.onRoomState(snap);
        this.broadcastFromHost({ type: 'room:state', room: snap });
      }
      return;
    }

    const playerId = typeof msg.playerId === 'string' ? msg.playerId : '';
    if (!playerId || playerId === this.hostRoom.hostId) return;

    if (type === 'room:ready') {
      const existing = this.hostRoom.players.get(playerId);
      if (existing) {
        existing.ready = Boolean(msg.ready);
        if (msg.carId) existing.carId = msg.carId as CarId;
        if (msg.customization) {
          existing.customization = msg.customization as MultiplayerPlayerInfo['customization'];
        }
        const snap = this.serializeHostRoom();
        if (snap) {
          this.handlers.onRoomState(snap);
          this.broadcastFromHost({ type: 'room:state', room: snap });
        }
      }
      return;
    }

    if (type === 'room:leave') {
      if (this.hostRoom.players.delete(playerId)) {
        this.knownPlayerIds = new Set(this.hostRoom.players.keys());
        const snap = this.serializeHostRoom();
        if (snap) {
          this.handlers.onRoomState(snap);
          this.broadcastFromHost({ type: 'room:state', room: snap });
        }
      }
    }
  }

  public async joinRoom(rawCode: string, profile: UserProfile, preferredBrokerIdx?: number) {
    const code = rawCode.trim().toUpperCase().slice(0, 6);
    if (code.length < 4) {
      this.handlers.onError('Enter a valid 6-character room code.');
      return;
    }

    this.cleanupPeer(false);
    const myOp = ++this.opSeq;
    this.selfId = profile.id;
    this.handlers.onError(null);

    const topics = roomTopics(code);
    const clientNonce = makeClientNonce();
    const order = [0, 1, 2];
    if (
      typeof preferredBrokerIdx === 'number' &&
      preferredBrokerIdx >= 0 &&
      preferredBrokerIdx < MQTT_BROKERS.length
    ) {
      order.splice(order.indexOf(preferredBrokerIdx), 1);
      order.unshift(preferredBrokerIdx);
    }

    for (const brokerIdx of order) {
      if (myOp !== this.opSeq || this.isDisposed) return;

      const brokerUrl = MQTT_BROKERS[brokerIdx];
      let joined = false;
      let explicitError: string | null = null;
      let resolveProbe: ((ok: boolean) => void) | null = null;

      const client = new MqttWsClient({
        onMessage: (topic, rawPayload) => {
          if (myOp !== this.opSeq || this.isDisposed) return;
          let msg: Record<string, unknown>;
          try {
            const parsed = JSON.parse(rawPayload);
            if (!parsed || typeof parsed !== 'object') return;
            msg = parsed as Record<string, unknown>;
          } catch {
            return;
          }

          if (topic === topics.chat) {
            const chat = msg as unknown as ChatMessage;
            if (chat && typeof chat.text === 'string' && typeof chat.username === 'string') {
              this.handlers.onChatMessage(chat);
            }
            return;
          }

          if (topic === topics.tele) {
            if (!this.isRacing) return;
            const tele = msg as unknown as RemoteCarTelemetry;
            if (!tele.id || tele.id === this.selfId) return;
            if (!this.knownPlayerIds.has(tele.id)) return;
            this.handlers.onTelemetry(tele);
            return;
          }

          if (topic !== topics.fromHost) return;
          const type = String(msg.type || '');

          if (type === 'room:state') {
            const room = msg.room as MultiplayerRoomInfo | undefined;
            if (!room) return;
            const amInRoom = room.players.some((pl) => pl.id === profile.id);
            if (!joined && !amInRoom) return;
            if (joined && !amInRoom) {
              this.cleanupPeer(true);
              this.handlers.onError('Removed from room.');
              return;
            }
            joined = true;
            this.knownPlayerIds = new Set(room.players.map((pl) => pl.id));
            this.isRacing = room.status === 'racing';
            this.handlers.onError(null);
            this.handlers.onRoomState(room);
            resolveProbe?.(true);
          } else if (type === 'error') {
            const targetNonce = typeof msg.targetNonce === 'string' ? msg.targetNonce : undefined;
            if (targetNonce && targetNonce !== clientNonce) return;
            explicitError = String(msg.message || 'Multiplayer error.');
            resolveProbe?.(false);
          } else if (type === 'race:start') {
            const room = msg.room as MultiplayerRoomInfo | undefined;
            if (!room) return;
            joined = true;
            this.knownPlayerIds = new Set(room.players.map((pl) => pl.id));
            this.isRacing = true;
            this.sentFinishPacket = false;
            this.handlers.onRaceStart(room);
            resolveProbe?.(true);
          } else if (type === 'room:left') {
            if (joined) {
              this.cleanupPeer(true);
              this.handlers.onError(String(msg.reason || 'Host closed the room.'));
            }
          }
        },
        onClose: () => {
          if (myOp === this.opSeq && !this.isDisposed && joined) {
            this.cleanupPeer(true);
            this.handlers.onError('Disconnected from room.');
          }
        },
      });

      try {
        await client.connect(
          brokerUrl,
          {
            clientId: `ah3d_g_${code}_${clientNonce}`,
            keepAliveSec: 25,
            willTopic: topics.toHost,
            willPayload: JSON.stringify({ type: 'room:leave', playerId: profile.id }),
          },
          3500
        );

        if (myOp !== this.opSeq || this.isDisposed) {
          client.close(true);
          return;
        }

        await client.subscribe([topics.fromHost, topics.tele, topics.chat]);

        if (myOp !== this.opSeq || this.isDisposed) {
          client.close(true);
          return;
        }

        this.mqtt = client;
        this.activeRoomCode = code;
        this.activeBrokerIndex = brokerIdx;

        const carId = profile.activeCarId;
        const joinPayload = JSON.stringify({
          type: 'p2p:join',
          clientNonce,
          player: {
            id: profile.id,
            username: profile.username,
            carId,
            customization: profile.garages[carId] || profile.garages['apex-gtr'],
            ready: true,
            isHost: false,
          },
        });

        client.publish(topics.toHost, joinPayload);

        const ok = await new Promise<boolean>((resolve) => {
          resolveProbe = resolve;
          const retryTimer = window.setTimeout(() => {
            if (!joined && !explicitError && myOp === this.opSeq && client.isOpen()) {
              client.publish(topics.toHost, joinPayload);
            }
          }, 1200);
          const timeoutTimer = window.setTimeout(() => {
            window.clearTimeout(retryTimer);
            resolve(false);
          }, 3000);

          const origResolve = resolveProbe;
          resolveProbe = (val: boolean) => {
            window.clearTimeout(retryTimer);
            window.clearTimeout(timeoutTimer);
            origResolve(val);
          };
        });

        if (myOp !== this.opSeq || this.isDisposed) {
          client.close(true);
          return;
        }

        if (ok) {
          return;
        }

        if (explicitError) {
          this.cleanupPeer(false);
          this.handlers.onError(explicitError);
          return;
        }

        // Not found on this broker, try next broker
        client.close(false);
        this.mqtt = null;
        this.activeRoomCode = null;
      } catch {
        client.close(false);
      }
    }

    if (myOp === this.opSeq && !this.isDisposed) {
      this.cleanupPeer(false);
      this.handlers.onError(`Could not find or reach room ${code}. Make sure the host lobby is open.`);
    }
  }

  public toggleReady(ready: boolean, profile: UserProfile) {
    if (this.hostRoom) {
      const me = this.hostRoom.players.get(profile.id);
      if (me) {
        me.ready = ready;
        me.carId = profile.activeCarId;
        me.customization = profile.garages[profile.activeCarId];
        const snap = this.serializeHostRoom();
        if (snap) {
          this.handlers.onRoomState(snap);
          this.broadcastFromHost({ type: 'room:state', room: snap });
        }
      }
      return;
    }

    if (this.activeRoomCode && this.mqtt?.isOpen()) {
      const { toHost } = roomTopics(this.activeRoomCode);
      this.mqtt.publish(
        toHost,
        JSON.stringify({
          type: 'room:ready',
          playerId: profile.id,
          ready,
          carId: profile.activeCarId,
          customization: profile.garages[profile.activeCarId],
        })
      );
    }
  }

  public updateSettings(patch: {
    trackId?: TrackId;
    mode?: RaceMode;
    weather?: WeatherPreset;
    timePreset?: TimePreset;
  }) {
    if (!this.hostRoom) return;
    if (patch.trackId) this.hostRoom.trackId = patch.trackId;
    if (patch.mode) this.hostRoom.mode = patch.mode;
    if (patch.weather) this.hostRoom.weather = patch.weather;
    if (patch.timePreset) this.hostRoom.timePreset = patch.timePreset;
    const snap = this.serializeHostRoom();
    if (snap) {
      this.handlers.onRoomState(snap);
      this.broadcastFromHost({ type: 'room:state', room: snap });
    }
  }

  public startRace() {
    if (!this.hostRoom) return;
    this.hostRoom.status = 'racing';
    this.isRacing = true;
    this.sentFinishPacket = false;
    this.knownPlayerIds = new Set(this.hostRoom.players.keys());
    const snap = this.serializeHostRoom();
    if (snap) {
      this.broadcastFromHost({ type: 'race:start', room: snap });
      this.handlers.onRaceStart(snap);
    }
  }

  public resetLobby() {
    if (!this.hostRoom) return;
    this.hostRoom.status = 'lobby';
    this.isRacing = false;
    this.sentFinishPacket = false;
    const snap = this.serializeHostRoom();
    if (snap) {
      this.handlers.onRoomState(snap);
      this.broadcastFromHost({ type: 'room:state', room: snap });
    }
  }

  public sendTelemetry(telemetry: RemoteCarTelemetry, profile: UserProfile) {
    if (!this.activeRoomCode || !this.mqtt?.isOpen()) return;
    const now = performance.now();
    const isFinishBurst = telemetry.finished && !this.sentFinishPacket;
    if (!isFinishBurst && now - this.lastTelemetrySentAt < 75) {
      return;
    }
    this.lastTelemetrySentAt = now;
    if (isFinishBurst) {
      this.sentFinishPacket = true;
    }

    const { tele } = roomTopics(this.activeRoomCode);
    const packet: RemoteCarTelemetry = {
      ...telemetry,
      id: profile.id,
      username: profile.username,
    };
    this.mqtt.publish(tele, JSON.stringify(packet));
  }

  public sendChat(text: string, profile: UserProfile) {
    if (!this.activeRoomCode || !this.mqtt?.isOpen()) return;
    const trimmed = text.trim().slice(0, 140);
    if (!trimmed) return;
    const { chat } = roomTopics(this.activeRoomCode);
    const msg: ChatMessage = {
      id: `${Date.now()}-${makeClientNonce()}`,
      senderId: profile.id,
      username: profile.username,
      text: trimmed,
      timestamp: Date.now(),
    };
    this.mqtt.publish(chat, JSON.stringify(msg));
  }

  public leaveRoom() {
    if (this.activeRoomCode && this.mqtt?.isOpen()) {
      const topics = roomTopics(this.activeRoomCode);
      if (this.hostRoom) {
        this.mqtt.publish(
          topics.fromHost,
          JSON.stringify({ type: 'room:left', reason: 'Host closed the lobby.' })
        );
      } else if (this.selfId) {
        this.mqtt.publish(
          topics.toHost,
          JSON.stringify({ type: 'room:leave', playerId: this.selfId })
        );
      }
    }
    this.cleanupPeer(true);
  }

  public dispose() {
    this.isDisposed = true;
    this.leaveRoom();
    this.handlers.onStatusChange(false);
  }
}
