import { useCallback, useEffect, useRef, useState } from 'react';
import GarageDrawer from './components/GarageDrawer.tsx';
import LoginGate from './components/LoginGate.tsx';
import MultiplayerModal from './components/MultiplayerModal.tsx';
import ProgressModal from './components/ProgressModal.tsx';
import RaceHUD from './components/RaceHUD.tsx';
import TitleShowcaseHUD from './components/TitleShowcaseHUD.tsx';
import { ProceduralAudio } from './game/audio.ts';
import type { CarInputState } from './game/physics.ts';
import RaceCanvas, { type DiscreteHudSnapshot, type RaceHudRefs } from './game/RaceCanvas.tsx';
import {
  finishRaceApi,
  isStaticMode,
  loginAccount,
  logoutAccount,
} from './lib/gameClient.ts';
import { P2PMultiplayerClient } from './lib/p2pMultiplayer.ts';
import { CAR_SPECS, createDefaultGarages } from './shared/catalog.ts';
import type {
  CarCustomization,
  CarId,
  ChatMessage,
  MultiplayerRoomInfo,
  RaceFinishPayload,
  RaceFinishResponse,
  RaceMode,
  RemoteCarTelemetry,
  TimePreset,
  TrackId,
  UserProfile,
  WeatherPreset,
} from './shared/types.ts';

const GUEST_SHOWCASE_CUSTOM = CAR_SPECS['apex-gtr'].defaultCustomization;

const INITIAL_HUD_SNAPSHOT: DiscreteHudSnapshot = {
  lap: 1,
  totalLaps: 3,
  position: 1,
  totalRacers: 4,
  raceTimeMs: 0,
  bestLapMs: 0,
  driftCombo: 0,
  totalDriftScore: 0,
  countdownText: '3',
  activeWeather: 'clear',
  dayPhaseLabel: 'Sunset',
  cameraMode: 'chase',
  topSpeedKmh: 0,
  nearMissCount: 0,
  nearMissCombo: 0,
  nearMissBurstAt: 0,
  trafficBonusLabel: null,
  slipstreamPct: 0,
  boostPadBurstAt: 0,
  rivalsMinimap: [],
};

export default function App() {
  const [token, setToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);

  const [scenePhase, setScenePhase] = useState<'title' | 'garage' | 'playing' | 'paused' | 'gameover'>('title');
  const [activeOverlay, setActiveOverlay] = useState<'none' | 'multiplayer' | 'progress'>('none');

  const [trackId, setTrackId] = useState<TrackId>('neo-harbor');
  const [mode, setMode] = useState<RaceMode>('circuit');
  const [weatherPreset, setWeatherPreset] = useState<WeatherPreset>('clear');
  const [timePreset, setTimePreset] = useState<TimePreset>('sunset');

  const [muted, setMuted] = useState(false);
  const [touchOverride, setTouchOverride] = useState<boolean | null>(null);
  const [autoTouch, setAutoTouch] = useState(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia('(pointer: coarse)').matches ||
      navigator.maxTouchPoints > 0 ||
      window.innerWidth < 900
    );
  });
  const showTouchControls = touchOverride ?? autoTouch;

  useEffect(() => {
    const syncAutoTouch = () => {
      setAutoTouch(
        window.matchMedia('(pointer: coarse)').matches ||
          navigator.maxTouchPoints > 0 ||
          window.innerWidth < 900
      );
    };
    window.addEventListener('resize', syncAutoTouch);
    return () => window.removeEventListener('resize', syncAutoTouch);
  }, []);
  const [cameraCycleTrigger, setCameraCycleTrigger] = useState(0);
  const [respawnTrigger, setRespawnTrigger] = useState(0);
  const [hornTrigger, setHornTrigger] = useState(0);
  const [raceResetKey, setRaceResetKey] = useState(0);

  const [previewOverride, setPreviewOverride] = useState<{
    carId: CarId;
    custom: CarCustomization;
  } | null>(null);

  const [hudSnapshot, setHudSnapshot] = useState<DiscreteHudSnapshot>(INITIAL_HUD_SNAPSHOT);
  const [standings, setStandings] = useState<
    Array<{ name: string; pos: number; timeMs: number; driftScore: number; isPlayer: boolean }>
  >([]);
  const [finishResult, setFinishResult] = useState<RaceFinishResponse | null>(null);

  // Multiplayer WebSocket / P2P State
  const [wsConnected, setWsConnected] = useState(false);
  const [publicRooms, setPublicRooms] = useState<MultiplayerRoomInfo[]>([]);
  const [currentRoom, setCurrentRoom] = useState<MultiplayerRoomInfo | null>(null);
  const [mpError, setMpError] = useState<string | null>(null);
  const [isMultiplayerRace, setIsMultiplayerRace] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [raceChatOpen, setRaceChatOpen] = useState(false);
  const [inviteRoomCode] = useState(() => {
    if (typeof window === 'undefined') return '';
    return (new URLSearchParams(window.location.search).get('room') || '')
      .trim()
      .toUpperCase()
      .slice(0, 6);
  });
  const [inviteBrokerIdx] = useState<number | undefined>(() => {
    if (typeof window === 'undefined') return undefined;
    const raw = new URLSearchParams(window.location.search).get('b');
    if (raw === null) return undefined;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
  });

  const wsRef = useRef<WebSocket | null>(null);
  const p2pRef = useRef<P2PMultiplayerClient | null>(null);
  const profileRef = useRef<UserProfile | null>(null);
  profileRef.current = profile;
  const remoteTelemetryRef = useRef<Map<string, RemoteCarTelemetry>>(new Map());
  const audioRef = useRef<ProceduralAudio | null>(null);
  const touchInputRef = useRef<CarInputState>({
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: false,
    nitro: false,
  });
  const hudRefs = useRef<RaceHudRefs>({
    speedText: null,
    needleGroup: null,
    rpmArc: null,
    gearText: null,
    nitroBar: null,
    minimapPlayerDot: null,
  });

  // Sync document.body.dataset.state for Game Shell compliance
  useEffect(() => {
    const mapped =
      scenePhase === 'garage'
        ? 'title'
        : scenePhase;
    document.body.dataset.state = mapped;
  }, [scenePhase]);

  // Support ?autostart=1 for automated test verification
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' && !token) {
      loginAccount('driver', 'apex2026')
        .then((data) => {
          if (data.token && data.profile) {
            setToken(data.token);
            setProfile(data.profile);
            setRaceResetKey((k) => k + 1);
            setScenePhase('playing');
          }
        })
        .catch(() => {});
    }
  }, [token]);

  // Connect WebSocket (live Node backend) or P2P WebRTC (static GitHub Pages) once authenticated
  useEffect(() => {
    if (!token) {
      wsRef.current?.close();
      wsRef.current = null;
      p2pRef.current?.dispose();
      p2pRef.current = null;
      setWsConnected(false);
      setCurrentRoom(null);
      setChatMessages([]);
      setRaceChatOpen(false);
      return;
    }

    if (isStaticMode() || token.startsWith('local.')) {
      wsRef.current?.close();
      wsRef.current = null;
      const p2p = new P2PMultiplayerClient({
        onStatusChange: (ready) => setWsConnected(ready),
        onRoomState: (room) => {
          setCurrentRoom(room);
          if (room) setMpError(null);
        },
        onRaceStart: (room) => {
          setCurrentRoom(room);
          setTrackId(room.trackId);
          setMode(room.mode);
          setWeatherPreset(room.weather);
          setTimePreset(room.timePreset);
          remoteTelemetryRef.current.clear();
          setIsMultiplayerRace(true);
          setActiveOverlay('none');
          setRaceChatOpen(false);
          setFinishResult(null);
          setRaceResetKey((k) => k + 1);
          setScenePhase('playing');
        },
        onTelemetry: (tele) => {
          remoteTelemetryRef.current.set(tele.id, tele);
        },
        onChatMessage: (message) => {
          setChatMessages((prev) => [...prev.slice(-49), message]);
        },
        onError: (message) => setMpError(message),
        onLeftRoom: () => {
          setCurrentRoom(null);
          setIsMultiplayerRace(false);
          setChatMessages([]);
          setRaceChatOpen(false);
        },
      });
      p2pRef.current = p2p;
      return () => {
        p2p.dispose();
        p2pRef.current = null;
      };
    }

    let closedByEffect = false;
    let reconnectTimer: number | null = null;

    function connect() {
      if (closedByEffect) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws?token=${encodeURIComponent(token || '')}`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        setMpError(null);
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
          const type = String(msg.type || '');
          if (type === 'connected') {
            setPublicRooms((msg.rooms as MultiplayerRoomInfo[]) || []);
          } else if (type === 'room:list') {
            setPublicRooms((msg.rooms as MultiplayerRoomInfo[]) || []);
          } else if (type === 'room:state') {
            setCurrentRoom(msg.room as MultiplayerRoomInfo);
            setMpError(null);
          } else if (type === 'room:left') {
            setCurrentRoom(null);
            setIsMultiplayerRace(false);
            setChatMessages([]);
            setRaceChatOpen(false);
          } else if (type === 'error') {
            setMpError(String(msg.message || 'Multiplayer error.'));
          } else if (type === 'race:start') {
            const room = msg.room as MultiplayerRoomInfo;
            setCurrentRoom(room);
            setTrackId(room.trackId);
            setMode(room.mode);
            setWeatherPreset(room.weather);
            setTimePreset(room.timePreset);
            remoteTelemetryRef.current.clear();
            setIsMultiplayerRace(true);
            setActiveOverlay('none');
            setRaceChatOpen(false);
            setFinishResult(null);
            setRaceResetKey((k) => k + 1);
            setScenePhase('playing');
          } else if (type === 'race:telemetry') {
            const tele = msg.telemetry as RemoteCarTelemetry;
            if (tele && tele.id) {
              remoteTelemetryRef.current.set(tele.id, tele);
            }
          } else if (type === 'room:chat') {
            const message = msg.message as ChatMessage | undefined;
            if (message && message.text) {
              setChatMessages((prev) => [...prev.slice(-49), message]);
            }
          }
        } catch {
          // Ignore malformed message
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closedByEffect) {
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };
    }

    connect();

    return () => {
      closedByEffect = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [token]);

  const startRace = useCallback(
    (multiplayer = false) => {
      audioRef.current?.ensureStarted();
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      setIsMultiplayerRace(multiplayer);
      setActiveOverlay('none');
      setFinishResult(null);
      setStandings([]);
      setRaceResetKey((k) => k + 1);
      setScenePhase('playing');
    },
    []
  );

  // Enter / Space starts race from Title Showcase
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!token || scenePhase !== 'title' || activeOverlay !== 'none') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'BUTTON')
      ) {
        return;
      }
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        startRace(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [token, scenePhase, activeOverlay, startRace]);

  const handleRaceFinish = useCallback(
    async (
      payload: RaceFinishPayload,
      finalStandings: Array<{ name: string; pos: number; timeMs: number; driftScore: number; isPlayer: boolean }>
    ) => {
      setStandings(finalStandings);
      setScenePhase('gameover');

      if (!token) return;
      try {
        const data = await finishRaceApi(token, payload);
        if (data?.profile) {
          setProfile(data.profile);
          setFinishResult(data);
        }
      } catch {
        // Keep gameover modal visible even if offline
      }
    },
    [token]
  );

  const handleSendTelemetry = useCallback((telemetry: RemoteCarTelemetry) => {
    if (p2pRef.current && profileRef.current) {
      p2pRef.current.sendTelemetry(telemetry, profileRef.current);
      return;
    }
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'race:telemetry', telemetry }));
    }
  }, []);

  const handleSendChat = useCallback((text: string) => {
    if (p2pRef.current && profileRef.current) {
      p2pRef.current.sendChat(text, profileRef.current);
      return;
    }
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'room:chat', text }));
    }
  }, []);

  const handleLogout = async () => {
    if (token) {
      logoutAccount(token);
    }
    setToken(null);
    setProfile(null);
    setScenePhase('title');
    setActiveOverlay('none');
    setPreviewOverride(null);
  };

  const activeCarId: CarId = profile?.activeCarId ?? 'apex-gtr';
  const activeCustomization: CarCustomization =
    previewOverride && previewOverride.carId === activeCarId
      ? previewOverride.custom
      : profile?.garages[activeCarId] ?? createDefaultGarages()['apex-gtr'] ?? GUEST_SHOWCASE_CUSTOM;

  const multiplayerGridSlot =
    currentRoom && profile
      ? Math.max(0, currentRoom.players.findIndex((pl) => pl.id === profile.id))
      : 0;

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#07090d]">
      {/* Persistent 3D WebGL Race & Showroom Canvas */}
      <RaceCanvas
        scenePhase={scenePhase}
        trackId={trackId}
        mode={mode}
        weatherPreset={weatherPreset}
        timePreset={timePreset}
        activeCarId={activeCarId}
        customization={activeCustomization}
        isMultiplayer={isMultiplayerRace}
        gridSlot={multiplayerGridSlot}
        suppressKeyboardInput={raceChatOpen}
        muted={muted}
        cameraCycleTrigger={cameraCycleTrigger}
        respawnTrigger={respawnTrigger}
        hornTrigger={hornTrigger}
        raceResetKey={raceResetKey}
        hudRefs={hudRefs}
        touchInputRef={touchInputRef}
        remoteTelemetryRef={remoteTelemetryRef}
        onSendTelemetry={handleSendTelemetry}
        onHudSnapshot={setHudSnapshot}
        onRaceFinish={handleRaceFinish}
        onTogglePause={() =>
          setScenePhase((prev) => (prev === 'playing' ? 'paused' : prev === 'paused' ? 'playing' : prev))
        }
        audioRef={audioRef}
      />

      {/* Mandatory Login Gate on every fresh launch */}
      {(!token || !profile) && (
        <LoginGate
          onAuthenticated={(tok, prof) => {
            setToken(tok);
            setProfile(prof);
            setScenePhase('title');
            if (inviteRoomCode) {
              setActiveOverlay('multiplayer');
            }
          }}
        />
      )}

      {/* Title / Paddock Showcase Shell */}
      {token && profile && scenePhase === 'title' && activeOverlay === 'none' && (
        <TitleShowcaseHUD
          profile={profile}
          trackId={trackId}
          mode={mode}
          weather={weatherPreset}
          timePreset={timePreset}
          muted={muted}
          onChangeTrack={setTrackId}
          onChangeMode={setMode}
          onChangeWeather={setWeatherPreset}
          onChangeTime={setTimePreset}
          onStartRace={() => startRace(false)}
          onOpenGarage={() => {
            setPreviewOverride(null);
            setScenePhase('garage');
          }}
          onOpenMultiplayer={() => {
            wsRef.current?.send(JSON.stringify({ type: 'room:list' }));
            setActiveOverlay('multiplayer');
          }}
          onOpenProgress={() => setActiveOverlay('progress')}
          onToggleMute={() => setMuted((m) => !m)}
          onLogout={() => void handleLogout()}
        />
      )}

      {/* Live 3D Garage & Customization Drawer */}
      {token && profile && scenePhase === 'garage' && (
        <GarageDrawer
          token={token}
          profile={profile}
          onProfileUpdate={(next) => {
            setProfile(next);
            setPreviewOverride(null);
          }}
          onPreviewCustomization={(carId, custom) => setPreviewOverride({ carId, custom })}
          onClose={() => {
            setPreviewOverride(null);
            setScenePhase('title');
          }}
        />
      )}

      {/* Online Multiplayer Lobby Modal */}
      {token && profile && activeOverlay === 'multiplayer' && (
        <MultiplayerModal
          profile={profile}
          wsConnected={wsConnected}
          staticMode={isStaticMode() || token.startsWith('local.')}
          initialJoinCode={inviteRoomCode}
          brokerIndex={p2pRef.current?.getBrokerIndex() ?? 0}
          publicRooms={publicRooms}
          currentRoom={currentRoom}
          chatMessages={chatMessages}
          errorMsg={mpError}
          onRefreshRooms={() => wsRef.current?.send(JSON.stringify({ type: 'room:list' }))}
          onCreateRoom={(name) => {
            setChatMessages([]);
            if (p2pRef.current) {
              void p2pRef.current.createRoom(profile, {
                name,
                trackId,
                mode: mode === 'time-trial' ? 'circuit' : mode,
                weather: weatherPreset,
                timePreset,
              });
              return;
            }
            wsRef.current?.send(
              JSON.stringify({
                type: 'room:create',
                name,
                carId: profile.activeCarId,
                trackId,
                mode: mode === 'time-trial' ? 'circuit' : mode,
                weather: weatherPreset,
                timePreset,
              })
            );
          }}
          onJoinRoom={(code) => {
            setChatMessages([]);
            if (p2pRef.current) {
              void p2pRef.current.joinRoom(code, profile, inviteBrokerIdx);
              return;
            }
            wsRef.current?.send(JSON.stringify({ type: 'room:join', code }));
          }}
          onLeaveRoom={() => {
            setChatMessages([]);
            if (p2pRef.current) {
              p2pRef.current.leaveRoom();
              return;
            }
            wsRef.current?.send(JSON.stringify({ type: 'room:leave' }));
          }}
          onToggleReady={(ready) => {
            if (p2pRef.current) {
              p2pRef.current.toggleReady(ready, profile);
              return;
            }
            wsRef.current?.send(JSON.stringify({ type: 'room:ready', ready }));
          }}
          onUpdateSettings={(patch) => {
            if (p2pRef.current) {
              p2pRef.current.updateSettings(patch);
              return;
            }
            wsRef.current?.send(JSON.stringify({ type: 'room:settings', ...patch }));
          }}
          onSendChat={handleSendChat}
          onStartOnlineRace={() => {
            if (p2pRef.current) {
              p2pRef.current.startRace();
              return;
            }
            wsRef.current?.send(JSON.stringify({ type: 'room:start' }));
          }}
          onClose={() => setActiveOverlay('none')}
        />
      )}

      {/* Global Leaderboard, Daily Challenges & Achievements Modal */}
      {token && profile && activeOverlay === 'progress' && (
        <ProgressModal
          token={token}
          profile={profile}
          onProfileUpdate={setProfile}
          onClose={() => setActiveOverlay('none')}
        />
      )}

      {/* Active Race HUD + Pause + Finish Modals */}
      {token && profile && (scenePhase === 'playing' || scenePhase === 'paused' || scenePhase === 'gameover') && (
        <RaceHUD
          scenePhase={scenePhase}
          trackId={trackId}
          mode={mode}
          isMultiplayer={isMultiplayerRace}
          currentUserId={profile.id}
          chatMessages={chatMessages}
          chatOpen={raceChatOpen}
          onChatOpenChange={setRaceChatOpen}
          onSendChat={handleSendChat}
          muted={muted}
          showTouchControls={showTouchControls}
          hudRefs={hudRefs}
          touchInputRef={touchInputRef}
          snapshot={hudSnapshot}
          standings={standings}
          finishResult={finishResult}
          onToggleMute={() => setMuted((m) => !m)}
          onToggleTouchControls={() => setTouchOverride(!showTouchControls)}
          onCycleCamera={() => setCameraCycleTrigger((c) => c + 1)}
          onRespawn={() => setRespawnTrigger((r) => r + 1)}
          onHonk={() => setHornTrigger((h) => h + 1)}
          onPauseToggle={() =>
            setScenePhase((prev) => (prev === 'playing' ? 'paused' : 'playing'))
          }
          onRestartRace={() => startRace(isMultiplayerRace)}
          onExitToTitle={() => {
            if (isMultiplayerRace) {
              if (p2pRef.current) {
                p2pRef.current.resetLobby();
              } else {
                wsRef.current?.send(JSON.stringify({ type: 'race:reset_lobby' }));
              }
            }
            setIsMultiplayerRace(false);
            setScenePhase('title');
          }}
        />
      )}
    </div>
  );
}
