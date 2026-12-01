export type CarId = 'apex-gtr' | 'valkyrie-rs' | 'titan-v8' | 'spectre-ev';
export type TrackId = 'neo-harbor' | 'redrock-canyon' | 'alpine-frost' | 'neon-skyline';
export type RaceMode =
  | 'circuit'
  | 'time-trial'
  | 'drift'
  | 'traffic-one-way'
  | 'traffic-two-way';
export type WeatherPreset = 'clear' | 'overcast' | 'rain' | 'storm' | 'dynamic';
export type ActiveWeather = 'clear' | 'overcast' | 'rain' | 'storm';
export type TimePreset = 'dawn' | 'noon' | 'sunset' | 'midnight' | 'dynamic';

export type PaintFinish = 'metallic' | 'matte' | 'pearl' | 'carbon';
export type SpoilerStyle = 'stock' | 'gt-wing' | 'twin-aero';
export type RimStyle = 'multi-spoke' | 'deep-dish' | 'aero-disc';
export type LiveryStyle = 'solid' | 'rally-stripes' | 'side-aero' | 'number-plate';
export type LightTint = 'xenon' | 'amber' | 'cyan' | 'crimson';
export type UpgradeKey = 'engine' | 'turbo' | 'tires' | 'suspension' | 'brakes' | 'nitrous';

export interface CarUpgrades {
  engine: number;
  turbo: number;
  tires: number;
  suspension: number;
  brakes: number;
  nitrous: number;
}

export interface CarCustomization {
  carId: CarId;
  paintColor: string;
  finish: PaintFinish;
  spoiler: SpoilerStyle;
  rimStyle: RimStyle;
  rimColor: string;
  livery: LiveryStyle;
  liveryColor: string;
  lightTint: LightTint;
  upgrades: CarUpgrades;
}

export interface CarSpec {
  id: CarId;
  name: string;
  classLabel: string;
  tagline: string;
  price: number;
  archetype: 'coupe' | 'roadster' | 'muscle' | 'hyper';
  baseStats: {
    topSpeedKmh: number; // Base top speed in km/h
    accel: number;       // m/s^2 base forward thrust
    handling: number;    // 0-100 rating & lateral grip multiplier
    braking: number;     // m/s^2 braking power
    driftControl: number;// 0-100 drift balance
    nitroPower: number;  // Boost multiplier
  };
  defaultCustomization: CarCustomization;
}

export interface TrackControlPoint {
  x: number;
  y: number;
  z: number;
}

export interface TrackDefinition {
  id: TrackId;
  name: string;
  region: string;
  description: string;
  roadWidth: number;
  defaultLaps: number;
  lengthLabel: string;
  difficulty: 'Technical' | 'High-Speed' | 'Extreme';
  theme: 'harbor' | 'canyon' | 'alpine' | 'neon';
  defaultWeather: WeatherPreset;
  defaultTime: TimePreset;
  controlPoints: TrackControlPoint[];
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  rewardCredits: number;
  iconKey: 'trophy' | 'gauge' | 'flame' | 'cloud-rain' | 'moon' | 'wrench' | 'globe' | 'zap';
}

export interface DailyChallengeDef {
  id: string;
  title: string;
  description: string;
  metric: 'races' | 'wins' | 'drift' | 'rain_laps' | 'speed_230';
  target: number;
  rewardCredits: number;
}

export interface UserProfile {
  id: string;
  username: string;
  credits: number;
  rating: number;
  totalWins: number;
  totalRaces: number;
  bestDriftScore: number;
  unlockedCars: CarId[];
  activeCarId: CarId;
  garages: Record<CarId, CarCustomization>;
  achievements: string[];
  dailyDate: string;
  dailyProgress: Record<string, number>;
  dailyClaimed: string[];
}

export interface LeaderboardEntry {
  id: string;
  username: string;
  trackId: TrackId;
  mode: RaceMode;
  carId: CarId;
  lapTimeMs: number;
  totalTimeMs: number;
  driftScore: number;
  weather: ActiveWeather;
  createdAt: string;
}

export interface RaceFinishPayload {
  trackId: TrackId;
  mode: RaceMode;
  carId: CarId;
  weather: ActiveWeather;
  timePreset: TimePreset;
  position: number;
  totalRacers: number;
  bestLapMs: number;
  totalTimeMs: number;
  driftScore: number;
  topSpeedKmh: number;
  lapsCompleted: number;
  isMultiplayer: boolean;
}

export interface RaceFinishResponse {
  profile: UserProfile;
  earnedCredits: number;
  ratingDelta: number;
  newlyUnlockedAchievements: AchievementDef[];
  leaderboardRank: number | null;
}

export interface MultiplayerPlayerInfo {
  id: string;
  username: string;
  carId: CarId;
  customization: CarCustomization;
  ready: boolean;
  isHost: boolean;
}

export interface MultiplayerRoomInfo {
  code: string;
  name: string;
  trackId: TrackId;
  mode: RaceMode;
  weather: WeatherPreset;
  timePreset: TimePreset;
  status: 'lobby' | 'countdown' | 'racing' | 'finished';
  players: MultiplayerPlayerInfo[];
}

export interface RemoteCarTelemetry {
  id: string;
  username: string;
  carId: CarId;
  customization: CarCustomization;
  x: number;
  y: number;
  z: number;
  heading: number;
  speedMs: number;
  steerAngle: number;
  nitroActive: boolean;
  braking: boolean;
  lap: number;
  progress: number;
  finished: boolean;
  finishTimeMs: number;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  username: string;
  text: string;
  timestamp: number;
  system?: boolean;
}
