import { useEffect, useRef, useState } from 'react';
import { Copy, Globe, Link2, MessageSquare, Play, Plus, RefreshCw, Send, Users, X } from 'lucide-react';
import { CAR_SPECS, TRACK_LIST, TRACKS } from '../shared/catalog.ts';
import type {
  ChatMessage,
  MultiplayerRoomInfo,
  RaceMode,
  TimePreset,
  TrackId,
  UserProfile,
  WeatherPreset,
} from '../shared/types.ts';

interface MultiplayerModalProps {
  profile: UserProfile;
  wsConnected: boolean;
  staticMode?: boolean;
  initialJoinCode?: string;
  brokerIndex?: number;
  publicRooms: MultiplayerRoomInfo[];
  currentRoom: MultiplayerRoomInfo | null;
  chatMessages: ChatMessage[];
  errorMsg: string | null;
  onRefreshRooms: () => void;
  onCreateRoom: (name: string) => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onToggleReady: (ready: boolean) => void;
  onUpdateSettings: (patch: {
    trackId?: TrackId;
    mode?: RaceMode;
    weather?: WeatherPreset;
    timePreset?: TimePreset;
  }) => void;
  onSendChat: (text: string) => void;
  onStartOnlineRace: () => void;
  onClose: () => void;
}

export default function MultiplayerModal({
  profile,
  wsConnected,
  staticMode = false,
  initialJoinCode = '',
  brokerIndex = 0,
  publicRooms,
  currentRoom,
  chatMessages,
  errorMsg,
  onRefreshRooms,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onToggleReady,
  onUpdateSettings,
  onSendChat,
  onStartOnlineRace,
  onClose,
}: MultiplayerModalProps) {
  const [roomName, setRoomName] = useState(`${profile.username}'s Grid`);
  const [joinCode, setJoinCode] = useState(initialJoinCode.toUpperCase());
  const [chatInput, setChatInput] = useState('');
  const [copied, setCopied] = useState<'none' | 'code' | 'link'>('none');
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [chatMessages.length]);

  const meInRoom = currentRoom?.players.find((p) => p.id === profile.id);
  const isHost = Boolean(meInRoom?.isHost);

  function copyRoomCode(code: string) {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopied('code');
    setTimeout(() => setCopied('none'), 1800);
  }

  function copyInviteLink(code: string) {
    const bParam = staticMode && brokerIndex > 0 ? `&b=${brokerIndex}` : '';
    const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(code)}${bParam}`;
    navigator.clipboard?.writeText(inviteUrl).catch(() => {});
    setCopied('link');
    setTimeout(() => setCopied('none'), 1800);
  }

  return (
    <div className="fixed inset-0 z-30 bg-[#05070c]/80 flex items-center justify-center p-4 pointer-events-auto">
      <div className="w-full max-w-2xl bg-[#0c111b] border border-white/12 rounded-2xl p-6 shadow-2xl max-h-[88vh] flex flex-col">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <Globe className="w-5 h-5 text-cyan-400" />
            <div>
              <h2 className="font-display text-xl font-bold text-white">Online Multiplayer</h2>
              <div className="text-xs text-slate-400">
                {staticMode
                  ? wsConnected
                    ? 'P2P browser-to-browser online multiplayer ready'
                    : 'Initializing P2P multiplayer...'
                  : wsConnected
                    ? 'Live server connected'
                    : 'Connecting to race server...'}
              </div>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close multiplayer modal"
            onClick={onClose}
            className="w-9 h-9 rounded-lg bg-white/8 hover:bg-white/15 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {staticMode && (
          <div className="mt-3 px-3.5 py-2.5 rounded-xl bg-cyan-500/10 border border-cyan-400/30 text-xs text-cyan-200 leading-relaxed">
            Free Online Multiplayer is active! Click <strong>Create Room</strong> and share the 6-character code or Invite Link with friends on any phone or PC (keep the host browser tab open).
          </div>
        )}

        {errorMsg && (
          <div className="mt-3 px-3.5 py-2 rounded-xl bg-red-500/15 border border-red-400/35 text-xs text-red-200">
            {errorMsg}
          </div>
        )}

        <div className="mt-4 flex-1 overflow-y-auto custom-scroll space-y-5">
          {!currentRoom ? (
            <>
              {/* Create or Join by Code */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-[#070a10] border border-white/10 space-y-3">
                  <div className="text-sm font-semibold text-white">Host Private / Public Grid</div>
                  <label htmlFor="mp-room-name" className="sr-only">
                    Room Name
                  </label>
                  <input
                    id="mp-room-name"
                    type="text"
                    value={roomName}
                    onChange={(e) => setRoomName(e.target.value)}
                    placeholder="Room name"
                    className="w-full px-3 py-2 rounded-lg bg-[#0f1624] border border-white/12 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                  <button
                    type="button"
                    disabled={!wsConnected}
                    onClick={() => onCreateRoom(roomName)}
                    className="w-full py-2.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Create Room
                  </button>
                </div>

                <div className="p-4 rounded-xl bg-[#070a10] border border-white/10 space-y-3">
                  <div className="text-sm font-semibold text-white">Join Friend by Code</div>
                  <label htmlFor="mp-join-code" className="sr-only">
                    Room Code
                  </label>
                  <input
                    id="mp-join-code"
                    type="text"
                    maxLength={6}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="6-char code (e.g. X7K9M2)"
                    className="w-full px-3 py-2 rounded-lg bg-[#0f1624] border border-white/12 text-xs font-mono-num uppercase text-white focus:outline-none focus:border-cyan-400"
                  />
                  <button
                    type="button"
                    disabled={!wsConnected || joinCode.trim().length < 4}
                    onClick={() => onJoinRoom(joinCode.trim())}
                    className="w-full py-2.5 px-4 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-semibold text-xs cursor-pointer"
                  >
                    Join Room
                  </button>
                </div>
              </div>

              {/* Active Public Lobbies */}
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <h3 className="text-xs font-semibold text-slate-300">Open Lobbies</h3>
                  <button
                    type="button"
                    onClick={onRefreshRooms}
                    className="text-xs text-cyan-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Refresh
                  </button>
                </div>

                {staticMode ? (
                  <div className="p-5 rounded-xl bg-[#070a10] border border-white/10 text-center text-xs text-slate-400">
                    Direct P2P mode uses room codes and invite links. Click <strong className="text-slate-200">Create Room</strong> above and send the code or invite link to your friends!
                  </div>
                ) : publicRooms.length === 0 ? (
                  <div className="p-6 rounded-xl bg-[#070a10] border border-white/10 text-center text-xs text-slate-400">
                    No open lobbies yet. Create a room and share the code with friends.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {publicRooms.map((room) => (
                      <div
                        key={room.code}
                        className="p-3.5 rounded-xl bg-[#070a10] border border-white/10 flex items-center justify-between gap-3"
                      >
                        <div>
                          <div className="text-sm font-semibold text-white">{room.name}</div>
                          <div className="text-xs text-slate-400">
                            {TRACKS[room.trackId].name} · {room.players.length}/6 drivers · Code{' '}
                            <span className="font-mono-num text-amber-400">{room.code}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onJoinRoom(room.code)}
                          className="px-4 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer"
                        >
                          Join
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            /* In-Room Lobby */
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#070a10] border border-amber-400/30 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs text-slate-400">Room Lobby</div>
                  <div className="font-display text-lg font-bold text-white">{currentRoom.name}</div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="px-3 py-1.5 rounded-lg bg-[#0f1624] border border-white/12 font-mono-num text-sm font-bold text-amber-400">
                    {currentRoom.code}
                  </div>
                  <button
                    type="button"
                    onClick={() => copyRoomCode(currentRoom.code)}
                    className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium text-white flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {copied === 'code' ? 'Copied Code' : 'Copy Code'}
                  </button>
                  <button
                    type="button"
                    onClick={() => copyInviteLink(currentRoom.code)}
                    className="px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/35 text-xs font-medium text-cyan-200 flex items-center gap-1 cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    {copied === 'link' ? 'Copied Link!' : 'Invite Link'}
                  </button>
                </div>
              </div>

              {/* Event Settings (Host Editable) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Track</label>
                  <select
                    disabled={!isHost}
                    value={currentRoom.trackId}
                    onChange={(e) => onUpdateSettings({ trackId: e.target.value as TrackId })}
                    className="w-full bg-[#070a10] border border-white/12 rounded-lg px-2.5 py-2 text-xs text-white disabled:opacity-70"
                  >
                    {TRACK_LIST.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Mode</label>
                  <select
                    disabled={!isHost}
                    value={currentRoom.mode}
                    onChange={(e) => onUpdateSettings({ mode: e.target.value as RaceMode })}
                    className="w-full bg-[#070a10] border border-white/12 rounded-lg px-2.5 py-2 text-xs text-white disabled:opacity-70"
                  >
                    <option value="circuit">Circuit Race</option>
                    <option value="traffic-one-way">One-Way Traffic</option>
                    <option value="traffic-two-way">Two-Way Traffic</option>
                    <option value="drift">Drift Sprint</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Weather</label>
                  <select
                    disabled={!isHost}
                    value={currentRoom.weather}
                    onChange={(e) => onUpdateSettings({ weather: e.target.value as WeatherPreset })}
                    className="w-full bg-[#070a10] border border-white/12 rounded-lg px-2.5 py-2 text-xs text-white disabled:opacity-70"
                  >
                    <option value="clear">Clear</option>
                    <option value="rain">Rain</option>
                    <option value="storm">Storm</option>
                    <option value="dynamic">Dynamic</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Time</label>
                  <select
                    disabled={!isHost}
                    value={currentRoom.timePreset}
                    onChange={(e) => onUpdateSettings({ timePreset: e.target.value as TimePreset })}
                    className="w-full bg-[#070a10] border border-white/12 rounded-lg px-2.5 py-2 text-xs text-white disabled:opacity-70"
                  >
                    <option value="noon">Midday</option>
                    <option value="sunset">Sunset</option>
                    <option value="midnight">Midnight</option>
                    <option value="dynamic">Dynamic</option>
                  </select>
                </div>
              </div>

              {/* Players List */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-cyan-400" />
                  Drivers on Grid ({currentRoom.players.length}/6)
                </div>
                {currentRoom.players.map((pl) => (
                  <div
                    key={pl.id}
                    className="p-3 rounded-xl bg-[#070a10] border border-white/10 flex items-center justify-between text-xs"
                  >
                    <div>
                      <span className="font-semibold text-white">{pl.username}</span>
                      <span className="text-slate-400 ml-2">
                        · {CAR_SPECS[pl.carId].name}
                        {pl.isHost ? ' · Host' : ''}
                      </span>
                    </div>
                    <span className={pl.ready ? 'text-emerald-400 font-semibold' : 'text-slate-400'}>
                      {pl.ready ? 'Ready' : 'Waiting'}
                    </span>
                  </div>
                ))}
              </div>

              {/* Lobby Chat */}
              <div className="p-3 rounded-xl bg-[#070a10] border border-white/10 space-y-2.5">
                <div className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-amber-400" />
                  Paddock Chat
                </div>
                <div
                  ref={chatScrollRef}
                  className="max-h-32 min-h-[56px] overflow-y-auto custom-scroll space-y-1.5 pr-1 text-xs"
                >
                  {chatMessages.length === 0 ? (
                    <div className="text-slate-500 text-[11px] py-2">
                      Say hi to your friends or coordinate your next race...
                    </div>
                  ) : (
                    chatMessages.map((msg) => (
                      <div key={msg.id} className="leading-snug break-words">
                        <span
                          className={
                            msg.senderId === profile.id
                              ? 'font-semibold text-amber-400 mr-1.5'
                              : 'font-semibold text-cyan-300 mr-1.5'
                          }
                        >
                          {msg.username}:
                        </span>
                        <span className="text-slate-200">{msg.text}</span>
                      </div>
                    ))
                  )}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = chatInput.trim();
                    if (!trimmed) return;
                    onSendChat(trimmed);
                    setChatInput('');
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    maxLength={140}
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Type a message..."
                    aria-label="Lobby chat message"
                    className="flex-1 px-3 py-1.5 rounded-lg bg-[#0f1624] border border-white/12 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                  <button
                    type="submit"
                    disabled={!chatInput.trim()}
                    className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 font-semibold text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Send
                  </button>
                </form>
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="px-4 py-2.5 rounded-xl bg-white/8 hover:bg-white/15 text-xs font-medium text-slate-300 cursor-pointer"
                >
                  Leave Room
                </button>
                {!isHost ? (
                  <button
                    type="button"
                    onClick={() => onToggleReady(!meInRoom?.ready)}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs cursor-pointer"
                  >
                    {meInRoom?.ready ? 'Cancel Ready' : 'Ready Up'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onStartOnlineRace}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Launch Online Race
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
