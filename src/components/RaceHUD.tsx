import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  CloudRain,
  Gamepad2,
  Megaphone,
  MessageSquare,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Send,
  Sun,
  Trophy,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { TRACKS } from '../shared/catalog.ts';
import type { ChatMessage, RaceFinishResponse, RaceMode, TrackId } from '../shared/types.ts';
import type { CarInputState } from '../game/physics.ts';
import type { DiscreteHudSnapshot, RaceHudRefs } from '../game/RaceCanvas.tsx';
import { compileTrack } from '../game/trackMath.ts';
import { isTrafficMode } from '../game/traffic.ts';

interface RaceHUDProps {
  scenePhase: 'playing' | 'paused' | 'gameover';
  trackId: TrackId;
  mode: RaceMode;
  isMultiplayer?: boolean;
  currentUserId?: string;
  chatMessages?: ChatMessage[];
  chatOpen?: boolean;
  onChatOpenChange?: (open: boolean) => void;
  onSendChat?: (text: string) => void;
  muted: boolean;
  showTouchControls: boolean;
  hudRefs: React.MutableRefObject<RaceHudRefs>;
  touchInputRef: React.MutableRefObject<CarInputState>;
  snapshot: DiscreteHudSnapshot;
  standings: Array<{ name: string; pos: number; timeMs: number; driftScore: number; isPlayer: boolean }>;
  finishResult: RaceFinishResponse | null;
  onToggleMute: () => void;
  onToggleTouchControls: () => void;
  onCycleCamera: () => void;
  onRespawn: () => void;
  onHonk?: () => void;
  onPauseToggle: () => void;
  onRestartRace: () => void;
  onExitToTitle: () => void;
}

export function formatRaceTime(ms: number): string {
  if (!ms || ms < 0) return '0:00.0';
  const totalSec = ms / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const tenths = Math.floor((ms % 1000) / 100);
  return `${mins}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export default function RaceHUD({
  scenePhase,
  trackId,
  mode,
  isMultiplayer = false,
  currentUserId = '',
  chatMessages = [],
  chatOpen = false,
  onChatOpenChange,
  onSendChat,
  muted,
  showTouchControls,
  hudRefs,
  touchInputRef,
  snapshot,
  standings,
  finishResult,
  onToggleMute,
  onToggleTouchControls,
  onCycleCamera,
  onRespawn,
  onHonk,
  onPauseToggle,
  onRestartRace,
  onExitToTitle,
}: RaceHUDProps) {
  type TouchControlKey = 'left' | 'right' | 'gas' | 'brake' | 'drift' | 'nitro';
  const activePointersRef = useRef<Record<TouchControlKey, Set<number>>>({
    left: new Set(),
    right: new Set(),
    gas: new Set(),
    brake: new Set(),
    drift: new Set(),
    nitro: new Set(),
  });
  const [pressedState, setPressedState] = useState<Record<TouchControlKey, boolean>>({
    left: false,
    right: false,
    gas: false,
    brake: false,
    drift: false,
    nitro: false,
  });

  const syncTouchRef = () => {
    const p = activePointersRef.current;
    const left = p.left.size > 0 ? 1 : 0;
    const right = p.right.size > 0 ? 1 : 0;
    touchInputRef.current = {
      throttle: p.gas.size > 0 ? 1 : 0,
      brake: p.brake.size > 0 ? 1 : 0,
      steer: left - right,
      handbrake: p.drift.size > 0,
      nitro: p.nitro.size > 0,
    };
    setPressedState({
      left: left > 0,
      right: right > 0,
      gas: p.gas.size > 0,
      brake: p.brake.size > 0,
      drift: p.drift.size > 0,
      nitro: p.nitro.size > 0,
    });
  };

  const resetAllTouch = () => {
    const p = activePointersRef.current;
    p.left.clear();
    p.right.clear();
    p.gas.clear();
    p.brake.clear();
    p.drift.clear();
    p.nitro.clear();
    touchInputRef.current = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };
    setPressedState({
      left: false,
      right: false,
      gas: false,
      brake: false,
      drift: false,
      nitro: false,
    });
  };

  useEffect(() => {
    if (scenePhase !== 'playing' || !showTouchControls) {
      resetAllTouch();
    }
  }, [scenePhase, showTouchControls]);

  const [chatText, setChatText] = useState('');
  const [unreadCount, setUnreadCount] = useState(0);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const prevMsgLenRef = useRef(chatMessages.length);
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const chatFeedRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (chatOpen) {
      setUnreadCount(0);
      chatInputRef.current?.focus();
    }
  }, [chatOpen]);

  useEffect(() => {
    setNowTick(Date.now());
    if (chatMessages.length > prevMsgLenRef.current && !chatOpen) {
      setUnreadCount((c) => Math.min(9, c + (chatMessages.length - prevMsgLenRef.current)));
    }
    prevMsgLenRef.current = chatMessages.length;
    if (chatFeedRef.current) {
      chatFeedRef.current.scrollTop = chatFeedRef.current.scrollHeight;
    }
  }, [chatMessages.length, chatOpen]);

  useEffect(() => {
    if (scenePhase !== 'playing') return;
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [scenePhase]);

  // Press T to open in-race chat, Escape to close chat cleanly
  useEffect(() => {
    if (!isMultiplayer || scenePhase !== 'playing') return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');
      if (chatOpen) {
        if (e.code === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onChatOpenChange?.(false);
        }
        return;
      }
      if (!inInput && e.code === 'KeyT' && !e.repeat) {
        e.preventDefault();
        onChatOpenChange?.(true);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [isMultiplayer, scenePhase, chatOpen, onChatOpenChange]);

  useEffect(() => {
    window.addEventListener('blur', resetAllTouch);
    document.addEventListener('visibilitychange', resetAllTouch);
    return () => {
      window.removeEventListener('blur', resetAllTouch);
      document.removeEventListener('visibilitychange', resetAllTouch);
    };
  }, []);

  const bindTouchPad = (key: TouchControlKey) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture unavailable
      }
      activePointersRef.current[key].add(e.pointerId);
      syncTouchRef();
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      activePointersRef.current[key].delete(e.pointerId);
      syncTouchRef();
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      activePointersRef.current[key].delete(e.pointerId);
      syncTouchRef();
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  // Project compiled track loop into SVG minimap coordinate space (140x140)
  const minimap = useMemo(() => {
    const compiled = compileTrack(TRACKS[trackId], 160);
    const pad = 16;
    const size = 140;
    const spanX = Math.max(1, compiled.maxX - compiled.minX);
    const spanZ = Math.max(1, compiled.maxZ - compiled.minZ);
    const scale = (size - pad * 2) / Math.max(spanX, spanZ);
    const offsetX = (size - spanX * scale) * 0.5 - compiled.minX * scale;
    const offsetZ = (size - spanZ * scale) * 0.5 - compiled.minZ * scale;

    const toSvg = (x: number, z: number) => ({
      sx: x * scale + offsetX,
      sy: z * scale + offsetZ,
    });

    const d = compiled.samples
      .map((s, idx) => {
        const pt = toSvg(s.x, s.z);
        return `${idx === 0 ? 'M' : 'L'}${pt.sx.toFixed(1)} ${pt.sy.toFixed(1)}`;
      })
      .join(' ') + ' Z';

    return { d, toSvg };
  }, [trackId]);

  const weatherLabel =
    snapshot.activeWeather.charAt(0).toUpperCase() + snapshot.activeWeather.slice(1);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none">
      {/* Top-Left Telemetry Cluster */}
      <div className="absolute top-3 left-3 sm:top-4 sm:left-4 flex items-center gap-2 sm:gap-4 bg-[#090d16]/85 border border-white/12 rounded-xl px-2.5 py-1.5 sm:px-4 sm:py-2.5">
        {mode !== 'time-trial' && (
          <div>
            <div className="text-[10px] sm:text-[11px] text-slate-400 font-medium">POS</div>
            <div className="font-display text-lg sm:text-2xl font-bold text-amber-400 tabular-nums leading-none">
              {snapshot.position}
              <span className="text-xs sm:text-sm text-slate-400 font-normal">/{snapshot.totalRacers}</span>
            </div>
          </div>
        )}
        <div className="h-6 sm:h-8 w-px bg-white/10" />
        <div>
          <div className="text-[10px] sm:text-[11px] text-slate-400 font-medium">LAP</div>
          <div className="font-display text-lg sm:text-2xl font-bold text-white tabular-nums leading-none">
            {snapshot.lap}
            <span className="text-xs sm:text-sm text-slate-400 font-normal">/{snapshot.totalLaps}</span>
          </div>
        </div>
        <div className="h-6 sm:h-8 w-px bg-white/10" />
        <div>
          <div className="text-[10px] sm:text-[11px] text-slate-400 font-medium">TIME</div>
          <div className="font-mono-num text-sm sm:text-lg font-bold text-white leading-tight">
            {formatRaceTime(snapshot.raceTimeMs)}
          </div>
        </div>
        <div className="h-8 w-px bg-white/10 hidden md:block" />
        <div className="hidden md:flex items-center gap-2 text-xs text-slate-300">
          {snapshot.activeWeather === 'rain' || snapshot.activeWeather === 'storm' ? (
            <CloudRain className="w-4 h-4 text-cyan-400" />
          ) : snapshot.dayPhaseLabel === 'Night' ? (
            <Moon className="w-4 h-4 text-amber-300" />
          ) : (
            <Sun className="w-4 h-4 text-amber-400" />
          )}
          <span>
            {weatherLabel} · {snapshot.dayPhaseLabel}
          </span>
        </div>
      </div>

      {/* Top-Right Compact Utility Controls */}
      <div className="absolute top-3 right-3 sm:top-4 sm:right-4 flex items-center gap-1.5 sm:gap-2 pointer-events-auto">
        {isMultiplayer && scenePhase === 'playing' && (
          <button
            type="button"
            tabIndex={-1}
            aria-label={chatOpen ? 'Close race chat' : 'Open race chat'}
            onClick={(e) => {
              e.currentTarget.blur();
              onChatOpenChange?.(!chatOpen);
            }}
            className={`relative w-8 h-8 sm:w-10 sm:h-10 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
              chatOpen
                ? 'bg-[#090d16]/95 border-cyan-400 text-cyan-300'
                : 'bg-[#090d16]/85 border-white/12 text-slate-200 hover:text-white hover:border-cyan-400/50'
            }`}
          >
            <MessageSquare className="w-4 h-4" />
            {unreadCount > 0 && !chatOpen && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-slate-950 font-bold text-[10px] flex items-center justify-center">
                {unreadCount}
              </span>
            )}
          </button>
        )}
        <button
          type="button"
          tabIndex={-1}
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleMute();
          }}
          className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-[#090d16]/85 border border-white/12 text-slate-200 hover:text-white hover:border-amber-400/50 flex items-center justify-center transition-colors cursor-pointer"
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label={showTouchControls ? 'Hide touch controls' : 'Show touch controls'}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleTouchControls();
          }}
          className={`w-8 h-8 sm:w-10 sm:h-10 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
            showTouchControls
              ? 'bg-amber-500/20 border-amber-400/60 text-amber-300'
              : 'bg-[#090d16]/85 border-white/12 text-slate-200 hover:text-white hover:border-amber-400/50'
          }`}
        >
          <Gamepad2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Switch camera (${snapshot.cameraMode})`}
          onClick={(e) => {
            e.currentTarget.blur();
            onCycleCamera();
          }}
          className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-[#090d16]/85 border border-white/12 text-slate-200 hover:text-white hover:border-amber-400/50 flex items-center justify-center transition-colors cursor-pointer"
        >
          <Camera className="w-4 h-4" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Honk horn"
          onClick={(e) => {
            e.currentTarget.blur();
            onHonk?.();
          }}
          className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-[#090d16]/85 border border-white/12 text-slate-200 hover:text-white hover:border-amber-400/50 flex items-center justify-center transition-colors cursor-pointer"
        >
          <Megaphone className="w-4 h-4" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Reset car to track"
          onClick={(e) => {
            e.currentTarget.blur();
            onRespawn();
          }}
          className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-[#090d16]/85 border border-white/12 text-slate-200 hover:text-white hover:border-amber-400/50 flex items-center justify-center transition-colors cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Pause race"
          onClick={(e) => {
            e.currentTarget.blur();
            onPauseToggle();
          }}
          className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-[#090d16]/85 border border-white/12 text-slate-200 hover:text-white hover:border-amber-400/50 flex items-center justify-center transition-colors cursor-pointer"
        >
          <Pause className="w-4 h-4" />
        </button>
      </div>

      {/* Center Countdown Banner */}
      {scenePhase === 'playing' && snapshot.countdownText && (
        <div className="absolute inset-x-0 top-40 flex justify-center">
          <div className="px-7 py-2 rounded-2xl bg-[#090d16]/88 border border-amber-400/45 font-display text-5xl font-bold tracking-wider text-amber-400 shadow-2xl">
            {snapshot.countdownText}
          </div>
        </div>
      )}

      {/* Drift / Traffic Near-Miss / Slipstream / Boost Pad Indicators */}
      {scenePhase === 'playing' &&
        (snapshot.driftCombo > 15 ||
          mode === 'drift' ||
          isTrafficMode(mode) ||
          snapshot.slipstreamPct >= 15 ||
          (snapshot.boostPadBurstAt > 0 && performance.now() - snapshot.boostPadBurstAt < 1500)) && (
          <div className="absolute top-16 sm:top-20 left-3 sm:left-4 flex flex-wrap items-center gap-2">
            {(snapshot.driftCombo > 15 || mode === 'drift') && (
              <div className="bg-[#090d16]/80 border border-cyan-400/30 rounded-xl px-3 py-1.5 sm:px-3.5 sm:py-2">
                <div className="text-[10px] sm:text-[11px] text-cyan-300 font-medium">
                  {snapshot.driftCombo > 15 ? 'ACTIVE DRIFT' : 'DRIFT SCORE'}
                </div>
                <div className="font-mono-num text-lg sm:text-xl font-bold text-white">
                  {snapshot.driftCombo > 15 ? `+${snapshot.driftCombo}` : snapshot.totalDriftScore}
                </div>
              </div>
            )}
            {isTrafficMode(mode) && (
              <div
                className={`bg-[#090d16]/88 rounded-xl px-3 py-1.5 sm:px-3.5 sm:py-2 border transition-colors ${
                  snapshot.nearMissBurstAt > 0 && performance.now() - snapshot.nearMissBurstAt < 1800
                    ? 'border-amber-400 text-amber-300 shadow-lg shadow-amber-500/15'
                    : 'border-white/12 text-slate-200'
                }`}
              >
                <div className="flex items-center gap-2 text-[10px] sm:text-[11px] text-amber-300 font-semibold">
                  <span>{mode === 'traffic-two-way' ? '2-WAY HIGHWAY' : '1-WAY HIGHWAY'}</span>
                  {snapshot.nearMissCombo > 1 && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono-num">
                      x{snapshot.nearMissCombo}
                    </span>
                  )}
                </div>
                <div className="font-mono-num text-sm sm:text-base font-bold text-white">
                  Near Miss: {snapshot.nearMissCount}
                </div>
              </div>
            )}
            {snapshot.trafficBonusLabel &&
              snapshot.nearMissBurstAt > 0 &&
              performance.now() - snapshot.nearMissBurstAt < 2100 && (
                <div className="bg-[#090d16]/92 border border-amber-400/80 rounded-xl px-3.5 py-1.5 text-amber-300 shadow-lg">
                  <span className="font-display text-xs sm:text-sm font-bold tracking-wide">
                    {snapshot.trafficBonusLabel}
                  </span>
                </div>
              )}
            {snapshot.slipstreamPct >= 15 && (
              <div className="bg-[#090d16]/85 border border-sky-400/50 rounded-xl px-3 py-1.5 text-sky-300 flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-sky-400" />
                <span className="font-display text-xs font-bold tracking-wide">
                  SLIPSTREAM {snapshot.slipstreamPct}%
                </span>
              </div>
            )}
            {snapshot.boostPadBurstAt > 0 && performance.now() - snapshot.boostPadBurstAt < 1400 && (
              <div className="bg-[#090d16]/90 border border-cyan-400 rounded-xl px-3 py-1.5 text-cyan-300 flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-amber-400" />
                <span className="font-display text-xs font-bold tracking-wide">BOOST PAD!</span>
              </div>
            )}
          </div>
        )}

      {/* Live In-Race Multiplayer Chat Panel & Recent Feed */}
      {isMultiplayer && scenePhase === 'playing' && (
        <div className="absolute top-14 sm:top-16 right-3 sm:right-4 w-64 sm:w-80 flex flex-col items-end gap-1.5">
          {chatOpen ? (
            <div className="w-full bg-[#090d16]/92 border border-white/15 rounded-xl p-2.5 shadow-2xl pointer-events-auto">
              <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-white/10 text-[11px] text-slate-300 font-semibold">
                <span>Race Chat (T / Esc)</span>
                <button
                  type="button"
                  aria-label="Collapse race chat"
                  onClick={() => onChatOpenChange?.(false)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div
                ref={chatFeedRef}
                className="max-h-32 min-h-[40px] overflow-y-auto custom-scroll space-y-1 text-xs mb-2 pr-1"
              >
                {chatMessages.length === 0 ? (
                  <div className="text-[11px] text-slate-500">No messages yet.</div>
                ) : (
                  chatMessages.slice(-20).map((msg) => (
                    <div key={msg.id} className="leading-snug break-words">
                      <span
                        className={
                          msg.senderId === currentUserId
                            ? 'font-semibold text-amber-400 mr-1'
                            : 'font-semibold text-cyan-300 mr-1'
                        }
                      >
                        {msg.username}:
                      </span>
                      <span className="text-slate-100">{msg.text}</span>
                    </div>
                  ))
                )}
              </div>
              <div className="flex flex-wrap gap-1 mb-2">
                {['Nice pass!', 'Watch out!', 'Traffic!!', 'GG!'].map((phrase) => (
                  <button
                    key={phrase}
                    type="button"
                    onClick={() => {
                      onSendChat?.(phrase);
                      onChatOpenChange?.(false);
                    }}
                    className="px-2 py-0.5 rounded-md bg-white/8 hover:bg-cyan-500/20 border border-white/10 text-[10px] font-medium text-slate-200 hover:text-cyan-200 cursor-pointer"
                  >
                    {phrase}
                  </button>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const trimmed = chatText.trim();
                  if (trimmed) {
                    onSendChat?.(trimmed);
                    setChatText('');
                  }
                  onChatOpenChange?.(false);
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  ref={chatInputRef}
                  autoFocus
                  type="text"
                  maxLength={140}
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder="Say something..."
                  aria-label="In-race chat message"
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#0f1624] border border-white/15 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                />
                <button
                  type="submit"
                  aria-label="Send race chat"
                  className="px-2.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs flex items-center gap-1 cursor-pointer"
                >
                  <Send className="w-3 h-3" />
                </button>
              </form>
            </div>
          ) : (
            (() => {
              const recent = chatMessages.filter((m) => nowTick - m.timestamp < 7000).slice(-3);
              if (recent.length === 0) return null;
              return (
                <div className="w-full space-y-1 pointer-events-none">
                  {recent.map((msg) => (
                    <div
                      key={msg.id}
                      className="bg-[#090d16]/80 border border-white/10 rounded-lg px-2.5 py-1 text-[11px] leading-snug break-words"
                    >
                      <span
                        className={
                          msg.senderId === currentUserId
                            ? 'font-semibold text-amber-400 mr-1'
                            : 'font-semibold text-cyan-300 mr-1'
                        }
                      >
                        {msg.username}:
                      </span>
                      <span className="text-slate-100">{msg.text}</span>
                    </div>
                  ))}
                </div>
              );
            })()
          )}
        </div>
      )}

      {/* Bottom-Left Track Minimap (hidden while touch controls occupy lower corners on compact viewports) */}
      {!showTouchControls && (
        <div className="absolute bottom-4 left-4 bg-[#090d16]/85 border border-white/12 rounded-2xl p-2 hidden sm:block">
          <svg width="140" height="140" viewBox="0 0 140 140" aria-label="Track minimap">
            <path
              d={minimap.d}
              fill="none"
              stroke="#334155"
              strokeWidth="6"
              strokeLinejoin="round"
            />
            <path
              d={minimap.d}
              fill="none"
              stroke="#64748b"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            {snapshot.rivalsMinimap.map((dot) => {
              const pt = minimap.toSvg(dot.x, dot.z);
              return (
                <circle
                  key={dot.id}
                  cx={pt.sx}
                  cy={pt.sy}
                  r={dot.isPlayer ? 5 : 3.5}
                  fill={dot.isPlayer ? '#f59e0b' : '#22d3ee'}
                  stroke="#070a10"
                  strokeWidth="1.5"
                />
              );
            })}
          </svg>
        </div>
      )}

      {/* Animated Speedometer & Tachometer Gauge (centered cleanly between thumb pads when touch controls active) */}
      <div
        className={`absolute bg-[#090d16]/88 border border-white/12 rounded-2xl flex items-center ${
          showTouchControls
            ? 'bottom-3 left-1/2 -translate-x-1/2 p-1.5 sm:p-2 gap-1.5 sm:gap-2 scale-[0.68] sm:scale-90 origin-bottom'
            : 'bottom-4 right-4 p-3 gap-3'
        }`}
      >
        <div className="relative w-28 sm:w-36 h-28 sm:h-36 flex items-center justify-center">
          <svg viewBox="0 0 160 160" className="w-full h-full">
            {/* Background gauge ring */}
            <circle
              cx="80"
              cy="68"
              r="58"
              fill="none"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth="10"
              strokeDasharray="256 400"
              strokeDashoffset="0"
              transform="rotate(140 80 68)"
              strokeLinecap="round"
            />
            {/* Animated RPM Arc */}
            <path
              ref={(el) => {
                hudRefs.current.rpmArc = el;
              }}
              d="M 80 10 A 58 58 0 1 1 79.9 10"
              fill="none"
              stroke="#06b6d4"
              strokeWidth="10"
              strokeDasharray="256 400"
              strokeDashoffset="256"
              transform="rotate(140 80 68)"
              strokeLinecap="round"
            />
            {/* Redline accent zone */}
            <circle
              cx="80"
              cy="68"
              r="58"
              fill="none"
              stroke="rgba(239, 68, 68, 0.45)"
              strokeWidth="10"
              strokeDasharray="44 400"
              strokeDashoffset="-212"
              transform="rotate(140 80 68)"
              strokeLinecap="round"
            />
            {/* Animated Speedometer Needle */}
            <g
              ref={(el) => {
                hudRefs.current.needleGroup = el;
              }}
              style={{ transformOrigin: '80px 68px', transform: 'rotate(-128deg)' }}
            >
              <polygon points="78,68 80,18 82,68" fill="#f59e0b" />
              <circle cx="80" cy="68" r="6" fill="#f8fafc" />
            </g>
          </svg>

          {/* Digital Speed & Gear Readout */}
          <div className="absolute inset-0 flex flex-col items-center justify-end pb-1.5 sm:pb-2">
            <span
              ref={(el) => {
                hudRefs.current.speedText = el;
              }}
              className="font-mono-num text-3xl sm:text-4xl font-extrabold tracking-tight text-white leading-none"
            >
              0
            </span>
            <span className="text-[10px] tracking-wider text-slate-400 font-medium mt-0.5">
              KM/H
            </span>
          </div>
        </div>

        {/* Gear + Nitrous Vertical Stack */}
        <div className="flex flex-col items-center justify-between h-24 sm:h-28 pr-0.5 sm:pr-1">
          <div className="text-center">
            <div className="text-[10px] text-slate-400">GEAR</div>
            <div
              ref={(el) => {
                hudRefs.current.gearText = el;
              }}
              className="font-display text-xl sm:text-2xl font-bold text-amber-400 leading-none mt-0.5"
            >
              1
            </div>
          </div>

          <div className="w-14 sm:w-20">
            <div className="flex justify-between text-[9px] sm:text-[10px] text-cyan-300 mb-1">
              <span>NITRO</span>
              <span className="hidden sm:inline">SHIFT</span>
            </div>
            <div className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden shadow-inner">
              <div
                ref={(el) => {
                  hudRefs.current.nitroBar = el;
                }}
                className="h-full bg-gradient-to-r from-cyan-400 to-sky-300 origin-left shadow-[0_0_8px_rgba(34,211,238,0.65)]"
                style={{ transform: 'scaleX(1)' }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Multi-Touch Driving Controls */}
      {scenePhase === 'playing' && showTouchControls && (
        <>
          {/* Left Thumb: Precision Steering Pads */}
          <div
            data-testid="touch-steer-cluster"
            className="absolute bottom-3 left-2.5 sm:bottom-5 sm:left-5 flex items-center gap-1.5 sm:gap-2.5 pointer-events-auto"
          >
            <button
              type="button"
              tabIndex={-1}
              aria-label="Steer Left"
              {...bindTouchPad('left')}
              className={`touch-pad w-12 h-13 sm:w-16 sm:h-16 rounded-2xl border flex items-center justify-center transition-colors ${
                pressedState.left
                  ? 'bg-amber-500 text-slate-950 border-amber-300 shadow-lg shadow-amber-500/30'
                  : 'bg-[#090d16]/85 text-white border-white/18 active:bg-amber-500 active:text-slate-950'
              }`}
            >
              <ChevronLeft className="w-7 h-7" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Steer Right"
              {...bindTouchPad('right')}
              className={`touch-pad w-12 h-13 sm:w-16 sm:h-16 rounded-2xl border flex items-center justify-center transition-colors ${
                pressedState.right
                  ? 'bg-amber-500 text-slate-950 border-amber-300 shadow-lg shadow-amber-500/30'
                  : 'bg-[#090d16]/85 text-white border-white/18 active:bg-amber-500 active:text-slate-950'
              }`}
            >
              <ChevronRight className="w-7 h-7" />
            </button>
          </div>

          {/* Right Thumb: Drift, Nitro, Brake & Throttle Pedals */}
          <div
            data-testid="touch-pedal-cluster"
            className="absolute bottom-3 right-2.5 sm:bottom-5 sm:right-5 flex flex-col items-end gap-1.5 sm:gap-2 pointer-events-auto"
          >
            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                tabIndex={-1}
                aria-label="Touch Drift"
                {...bindTouchPad('drift')}
                className={`touch-pad w-12 h-10 sm:w-15 sm:h-12 rounded-xl border font-display text-[11px] sm:text-xs font-bold tracking-wider flex items-center justify-center transition-colors ${
                  pressedState.drift
                    ? 'bg-cyan-400 text-slate-950 border-cyan-200'
                    : 'bg-[#090d16]/85 text-cyan-300 border-cyan-400/35'
                }`}
              >
                DRIFT
              </button>
              <button
                type="button"
                tabIndex={-1}
                aria-label="Touch Nitro"
                {...bindTouchPad('nitro')}
                className={`touch-pad w-12 h-10 sm:w-15 sm:h-12 rounded-xl border font-display text-[11px] sm:text-xs font-bold tracking-wider flex items-center justify-center transition-colors ${
                  pressedState.nitro
                    ? 'bg-sky-400 text-slate-950 border-sky-200 shadow-lg shadow-sky-400/35'
                    : 'bg-[#090d16]/85 text-sky-300 border-sky-400/40'
                }`}
              >
                NOS
              </button>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                tabIndex={-1}
                aria-label="Touch Brake"
                {...bindTouchPad('brake')}
                className={`touch-pad w-12 h-13 sm:w-15 sm:h-16 rounded-2xl border font-display text-xs font-bold tracking-wider flex items-center justify-center transition-colors ${
                  pressedState.brake
                    ? 'bg-red-500 text-white border-red-300'
                    : 'bg-[#090d16]/85 text-red-300 border-red-400/35'
                }`}
              >
                BRK
              </button>
              <button
                type="button"
                tabIndex={-1}
                aria-label="Touch Gas"
                {...bindTouchPad('gas')}
                className={`touch-pad w-13 h-13 sm:w-16 sm:h-16 rounded-2xl border font-display text-xs font-bold tracking-wider flex items-center justify-center transition-colors ${
                  pressedState.gas
                    ? 'bg-amber-500 text-slate-950 border-amber-300 shadow-lg shadow-amber-500/30'
                    : 'bg-amber-500/20 text-amber-300 border-amber-400/50'
                }`}
              >
                GAS
              </button>
            </div>
          </div>
        </>
      )}

      {/* Pause Modal */}
      {scenePhase === 'paused' && (
        <div className="fixed inset-0 bg-[#05070c]/75 flex items-center justify-center p-4 pointer-events-auto">
          <div className="w-full max-w-sm bg-[#0c111b] border border-white/15 rounded-2xl p-6 text-center shadow-2xl">
            <h2 className="font-display text-2xl font-bold text-white mb-1">Race Paused</h2>
            <p className="text-sm text-slate-400 mb-6">{TRACKS[trackId].name}</p>
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={onPauseToggle}
                className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4" />
                Resume Race
              </button>
              <button
                type="button"
                onClick={onRestartRace}
                className="w-full py-2.5 px-4 rounded-xl bg-white/8 hover:bg-white/15 text-white font-medium text-sm cursor-pointer"
              >
                Restart Session
              </button>
              <button
                type="button"
                onClick={onExitToTitle}
                className="w-full py-2.5 px-4 rounded-xl bg-transparent border border-white/12 hover:bg-white/8 text-slate-300 font-medium text-sm cursor-pointer"
              >
                Return to Paddock
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Race Finish / Victory Modal */}
      {scenePhase === 'gameover' && (
        <div className="fixed inset-0 bg-[#05070c]/82 flex items-center justify-center p-4 pointer-events-auto">
          <div className="w-full max-w-lg bg-[#0c111b] border border-white/15 rounded-2xl p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <div>
                <div className="text-xs text-amber-400 font-semibold">CHECKERED FLAG</div>
                <h2 className="font-display text-3xl font-bold text-white">
                  {mode === 'time-trial'
                    ? 'Session Complete'
                    : snapshot.position === 1
                      ? '1st Place Victory'
                      : `Finished P${snapshot.position}`}
                </h2>
              </div>
              <Trophy className="w-9 h-9 text-amber-400" />
            </div>

            {/* Key Stats Grid */}
            <div className="grid grid-cols-3 gap-3 mb-4">
              <div className="bg-[#070a10] border border-white/10 rounded-xl p-3">
                <div className="text-xs text-slate-400">Best Lap</div>
                <div className="font-mono-num text-lg font-bold text-white">
                  {formatRaceTime(snapshot.bestLapMs || snapshot.raceTimeMs)}
                </div>
              </div>
              <div className="bg-[#070a10] border border-white/10 rounded-xl p-3">
                <div className="text-xs text-slate-400">Top Speed</div>
                <div className="font-mono-num text-lg font-bold text-cyan-300">
                  {snapshot.topSpeedKmh} km/h
                </div>
              </div>
              <div className="bg-[#070a10] border border-white/10 rounded-xl p-3">
                <div className="text-xs text-slate-400">Drift Score</div>
                <div className="font-mono-num text-lg font-bold text-amber-400">
                  {snapshot.totalDriftScore}
                </div>
              </div>
            </div>

            {/* Standings Table */}
            {standings.length > 1 && (
              <div className="bg-[#070a10] border border-white/10 rounded-xl p-3 mb-4 space-y-1.5">
                {standings.map((row) => (
                  <div
                    key={`${row.pos}-${row.name}`}
                    className={`flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg ${
                      row.isPlayer ? 'bg-amber-500/15 text-amber-200 font-semibold' : 'text-slate-300'
                    }`}
                  >
                    <span>
                      P{row.pos} · {row.name}
                    </span>
                    <span className="font-mono-num">{formatRaceTime(row.timeMs)}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Earned Rewards & Unlocked Achievements */}
            {finishResult && (
              <div className="bg-emerald-500/10 border border-emerald-400/25 rounded-xl p-3 mb-5 text-xs flex flex-wrap items-center justify-between gap-2">
                <span className="text-emerald-200 font-medium">
                  Earned +{finishResult.earnedCredits} CR · Rating{' '}
                  {finishResult.ratingDelta >= 0
                    ? `+${finishResult.ratingDelta}`
                    : finishResult.ratingDelta}
                </span>
                {finishResult.leaderboardRank && (
                  <span className="text-amber-300 font-semibold">
                    Leaderboard #{finishResult.leaderboardRank}
                  </span>
                )}
                {finishResult.newlyUnlockedAchievements.length > 0 && (
                  <div className="w-full text-amber-200 mt-1">
                    Unlocked:{' '}
                    {finishResult.newlyUnlockedAchievements.map((a) => a.title).join(', ')}
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center gap-3">
              <button
                type="button"
                data-start="true"
                onClick={onRestartRace}
                className="flex-1 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm cursor-pointer"
              >
                Race Again
              </button>
              <button
                type="button"
                onClick={onExitToTitle}
                className="flex-1 py-2.5 px-4 rounded-xl bg-white/8 hover:bg-white/15 text-white font-medium text-sm cursor-pointer"
              >
                Back to Paddock
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
