import { Globe, LogOut, Play, Trophy, Volume2, VolumeX, Wrench } from 'lucide-react';
import { CAR_SPECS, TRACK_LIST } from '../shared/catalog.ts';
import type {
  RaceMode,
  TimePreset,
  TrackId,
  UserProfile,
  WeatherPreset,
} from '../shared/types.ts';

interface TitleShowcaseHUDProps {
  profile: UserProfile;
  trackId: TrackId;
  mode: RaceMode;
  weather: WeatherPreset;
  timePreset: TimePreset;
  muted: boolean;
  onChangeTrack: (id: TrackId) => void;
  onChangeMode: (m: RaceMode) => void;
  onChangeWeather: (w: WeatherPreset) => void;
  onChangeTime: (t: TimePreset) => void;
  onStartRace: () => void;
  onOpenGarage: () => void;
  onOpenMultiplayer: () => void;
  onOpenProgress: () => void;
  onToggleMute: () => void;
  onLogout: () => void;
}

export default function TitleShowcaseHUD({
  profile,
  trackId,
  mode,
  weather,
  timePreset,
  muted,
  onChangeTrack,
  onChangeMode,
  onChangeWeather,
  onChangeTime,
  onStartRace,
  onOpenGarage,
  onOpenMultiplayer,
  onOpenProgress,
  onToggleMute,
  onLogout,
}: TitleShowcaseHUDProps) {
  const activeCar = CAR_SPECS[profile.activeCarId];

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-3.5 sm:p-7">
      {/* Top Row: Title Lockup on Calm Left + Compact Profile Actions on Right */}
      <div className="flex items-start justify-between gap-2 sm:gap-4">
        <div className="pointer-events-auto min-w-0">
          <svg
            viewBox="0 0 320 56"
            className="w-48 sm:w-80 h-9 sm:h-14 drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]"
            role="img"
            aria-label="Apex Horizon 3D"
          >
            <path d="M4 42 L28 12 L48 12 L24 42 Z" fill="#f59e0b" />
            <path d="M30 42 L48 20 L60 20 L42 42 Z" fill="#06b6d4" />
            <text
              x="70"
              y="34"
              fill="#f8fafc"
              fontFamily="Chakra Petch, sans-serif"
              fontWeight="700"
              fontSize="28"
              letterSpacing="1.6"
            >
              APEX HORIZON
            </text>
            <text
              x="72"
              y="50"
              fill="#94a3b8"
              fontFamily="Plus Jakarta Sans, sans-serif"
              fontWeight="600"
              fontSize="11"
              letterSpacing="2"
            >
              3D RACING CHAMPIONSHIP
            </text>
          </svg>

          <div className="mt-1.5 sm:mt-2 inline-flex flex-wrap items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs text-slate-200 bg-[#090d16]/85 border border-white/12 rounded-xl px-2.5 sm:px-3.5 py-1 sm:py-1.5">
            <span className="font-semibold text-white">{profile.username}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num text-amber-400 font-semibold">{profile.credits} CR</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num text-cyan-300">{profile.rating} Rating</span>
            <span aria-hidden="true" className="hidden sm:inline">·</span>
            <span className="hidden sm:inline">{activeCar.name}</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 pointer-events-auto">
          <button
            type="button"
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            onClick={onToggleMute}
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#090d16]/88 border border-white/12 text-slate-200 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            aria-label="Sign Out"
            onClick={onLogout}
            className="px-2.5 sm:px-3.5 h-9 sm:h-10 rounded-xl bg-[#090d16]/88 border border-white/12 text-slate-200 hover:text-white text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </div>

      {/* Bottom Dock: Event Configuration + Primary CTA + Studio Launchers */}
      <div className="w-full max-w-5xl mx-auto pointer-events-auto">
        <div className="bg-[#090d16]/90 border border-white/12 rounded-2xl p-3 sm:p-5 shadow-2xl">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-4 items-end">
            {/* Track & Mode Selectors */}
            <div className="lg:col-span-8 grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-3">
              <div>
                <label htmlFor="select-track" className="block text-[11px] font-medium text-slate-400 mb-1">
                  Circuit Map
                </label>
                <select
                  id="select-track"
                  value={trackId}
                  onChange={(e) => onChangeTrack(e.target.value as TrackId)}
                  className="w-full bg-[#0f1624] border border-white/12 rounded-xl px-3 py-2 text-xs font-medium text-white focus:outline-none focus:border-amber-400"
                >
                  {TRACK_LIST.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="select-mode" className="block text-[11px] font-medium text-slate-400 mb-1">
                  Race Mode
                </label>
                <select
                  id="select-mode"
                  value={mode}
                  onChange={(e) => onChangeMode(e.target.value as RaceMode)}
                  className="w-full bg-[#0f1624] border border-white/12 rounded-xl px-3 py-2 text-xs font-medium text-white focus:outline-none focus:border-amber-400"
                >
                  <option value="circuit">Circuit Race (AI)</option>
                  <option value="traffic-one-way">One-Way Traffic</option>
                  <option value="traffic-two-way">Two-Way Traffic</option>
                  <option value="drift">Drift Sprint</option>
                  <option value="time-trial">Time Trial</option>
                </select>
              </div>

              <div>
                <label htmlFor="select-weather" className="block text-[11px] font-medium text-slate-400 mb-1">
                  Weather System
                </label>
                <select
                  id="select-weather"
                  value={weather}
                  onChange={(e) => onChangeWeather(e.target.value as WeatherPreset)}
                  className="w-full bg-[#0f1624] border border-white/12 rounded-xl px-3 py-2 text-xs font-medium text-white focus:outline-none focus:border-amber-400"
                >
                  <option value="clear">Clear Asphalt</option>
                  <option value="overcast">Overcast</option>
                  <option value="rain">Heavy Rain</option>
                  <option value="storm">Thunderstorm</option>
                  <option value="dynamic">Dynamic Weather</option>
                </select>
              </div>

              <div>
                <label htmlFor="select-time" className="block text-[11px] font-medium text-slate-400 mb-1">
                  Day-Night Cycle
                </label>
                <select
                  id="select-time"
                  value={timePreset}
                  onChange={(e) => onChangeTime(e.target.value as TimePreset)}
                  className="w-full bg-[#0f1624] border border-white/12 rounded-xl px-3 py-2 text-xs font-medium text-white focus:outline-none focus:border-amber-400"
                >
                  <option value="dawn">Dawn</option>
                  <option value="noon">Midday Sun</option>
                  <option value="sunset">Golden Sunset</option>
                  <option value="midnight">Midnight</option>
                  <option value="dynamic">Dynamic Cycle</option>
                </select>
              </div>
            </div>

            {/* Primary Start CTA */}
            <div className="lg:col-span-4 flex flex-col sm:flex-row lg:flex-col gap-2">
              <button
                type="button"
                data-start="true"
                onClick={onStartRace}
                className="w-full py-3 px-5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-base tracking-wide flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                Race Now
              </button>
            </div>
          </div>

          {/* Secondary Action Row */}
          <div className="mt-3 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onOpenGarage}
                className="px-4 py-2 rounded-xl bg-[#0f1624] hover:bg-white/12 border border-white/12 text-white text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Wrench className="w-3.5 h-3.5 text-amber-400" />
                Garage & Upgrades
              </button>
              <button
                type="button"
                onClick={onOpenMultiplayer}
                className="px-4 py-2 rounded-xl bg-[#0f1624] hover:bg-white/12 border border-white/12 text-white text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Globe className="w-3.5 h-3.5 text-cyan-400" />
                Online Multiplayer
              </button>
              <button
                type="button"
                onClick={onOpenProgress}
                className="px-4 py-2 rounded-xl bg-[#0f1624] hover:bg-white/12 border border-white/12 text-white text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Trophy className="w-3.5 h-3.5 text-emerald-400" />
                Leaderboard & Challenges
              </button>
            </div>

            <div className="text-[11px] text-slate-400 hidden md:block">
              Drag scene to inspect · WASD / Arrows Drive · Space Drift · Shift Nitro · H Horn · C Camera · Esc Pause
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
