import type {
  AchievementDef,
  CarCustomization,
  CarId,
  CarSpec,
  DailyChallengeDef,
  LightTint,
  LiveryStyle,
  PaintFinish,
  RimStyle,
  SpoilerStyle,
  TrackDefinition,
  TrackId,
  UpgradeKey,
} from './types.ts';

export const PAINT_PALETTE: { name: string; hex: string }[] = [
  { name: 'Solar Amber', hex: '#f59e0b' },
  { name: 'Crimson Corsa', hex: '#ef4444' },
  { name: 'Hyper Cyan', hex: '#06b6d4' },
  { name: 'Cobalt Aero', hex: '#2563eb' },
  { name: 'Obsidian Slate', hex: '#1e293b' },
  { name: 'Titanium Pearl', hex: '#e2e8f0' },
  { name: 'Emerald Apex', hex: '#10b981' },
  { name: 'Acid Volt', hex: '#a3e635' },
  { name: 'Bronze Forged', hex: '#b45309' },
  { name: 'Velvet Violet', hex: '#7c3aed' },
];

export const RIM_COLORS: { name: string; hex: string }[] = [
  { name: 'Brushed Alloy', hex: '#cbd5e1' },
  { name: 'Matte Graphite', hex: '#334155' },
  { name: 'Forged Gold', hex: '#d97706' },
  { name: 'Carbon Black', hex: '#0f172a' },
  { name: 'Electric Cyan', hex: '#22d3ee' },
  { name: 'Racing Red', hex: '#dc2626' },
];

export const PAINT_FINISHES: { id: PaintFinish; label: string }[] = [
  { id: 'metallic', label: 'Metallic Gloss' },
  { id: 'pearl', label: 'Pearl Clearcoat' },
  { id: 'matte', label: 'Stealth Matte' },
  { id: 'carbon', label: 'Forged Carbon' },
];

export const SPOILER_STYLES: { id: SpoilerStyle; label: string; aeroBonus: number }[] = [
  { id: 'stock', label: 'Factory Lip', aeroBonus: 0 },
  { id: 'gt-wing', label: 'GT Carbon Wing', aeroBonus: 4 },
  { id: 'twin-aero', label: 'Twin-Plane Aero', aeroBonus: 8 },
];

export const RIM_STYLES: { id: RimStyle; label: string }[] = [
  { id: 'multi-spoke', label: '10-Spoke Forged' },
  { id: 'deep-dish', label: 'Deep Dish Track' },
  { id: 'aero-disc', label: 'Aero Turbofan' },
];

export const LIVERY_STYLES: { id: LiveryStyle; label: string }[] = [
  { id: 'solid', label: 'Clean Factory' },
  { id: 'rally-stripes', label: 'Twin Racing Stripes' },
  { id: 'side-aero', label: 'Side Aero Slash' },
  { id: 'number-plate', label: 'GT Pro #07' },
];

export const LIGHT_TINTS: { id: LightTint; label: string; hex: string }[] = [
  { id: 'xenon', label: 'Pure Xenon', hex: '#f8fafc' },
  { id: 'amber', label: 'GT Endurance Amber', hex: '#fbbf24' },
  { id: 'cyan', label: 'Cryo Cyan', hex: '#22d3ee' },
  { id: 'crimson', label: 'Interceptor Red', hex: '#f43f5e' },
];

export const UPGRADE_DEFS: {
  key: UpgradeKey;
  label: string;
  effect: string;
  maxLevel: number;
  costs: number[];
}[] = [
  {
    key: 'engine',
    label: 'Engine Block',
    effect: '+Top Speed & Torque',
    maxLevel: 5,
    costs: [0, 350, 750, 1300, 2100],
  },
  {
    key: 'turbo',
    label: 'Twin Turbo',
    effect: '+Acceleration Punch',
    maxLevel: 5,
    costs: [0, 380, 800, 1400, 2200],
  },
  {
    key: 'tires',
    label: 'Compound Tires',
    effect: '+Cornering & Wet Grip',
    maxLevel: 5,
    costs: [0, 300, 650, 1150, 1850],
  },
  {
    key: 'suspension',
    label: 'Coilover Aero',
    effect: '+Turn-In & Stability',
    maxLevel: 5,
    costs: [0, 300, 650, 1100, 1800],
  },
  {
    key: 'brakes',
    label: 'Carbon Ceramic Brakes',
    effect: '+Stopping Power',
    maxLevel: 5,
    costs: [0, 250, 550, 950, 1550],
  },
  {
    key: 'nitrous',
    label: 'Nitrous Oxide',
    effect: '+Boost Power & Capacity',
    maxLevel: 5,
    costs: [0, 320, 700, 1200, 1950],
  },
];

export const CAR_SPECS: Record<CarId, CarSpec> = {
  'apex-gtr': {
    id: 'apex-gtr',
    name: 'Apex GT-R',
    classLabel: 'GT3 Track Coupe',
    tagline: 'Precision twin-turbo all-rounder built for late apex braking and balanced exit traction.',
    price: 0,
    archetype: 'coupe',
    baseStats: {
      topSpeedKmh: 242,
      accel: 25,
      handling: 82,
      braking: 36,
      driftControl: 78,
      nitroPower: 1.32,
    },
    defaultCustomization: {
      carId: 'apex-gtr',
      paintColor: '#f59e0b',
      finish: 'metallic',
      spoiler: 'gt-wing',
      rimStyle: 'multi-spoke',
      rimColor: '#cbd5e1',
      livery: 'rally-stripes',
      liveryColor: '#0f172a',
      lightTint: 'xenon',
      upgrades: { engine: 1, turbo: 1, tires: 1, suspension: 1, brakes: 1, nitrous: 1 },
    },
  },
  'valkyrie-rs': {
    id: 'valkyrie-rs',
    name: 'Valkyrie RS',
    classLabel: 'Lightweight Aero Roadster',
    tagline: 'Razor-sharp mid-engine agility that slices through hairpins and damp tarmac.',
    price: 1200,
    archetype: 'roadster',
    baseStats: {
      topSpeedKmh: 236,
      accel: 27,
      handling: 94,
      braking: 40,
      driftControl: 86,
      nitroPower: 1.35,
    },
    defaultCustomization: {
      carId: 'valkyrie-rs',
      paintColor: '#06b6d4',
      finish: 'pearl',
      spoiler: 'twin-aero',
      rimStyle: 'aero-disc',
      rimColor: '#0f172a',
      livery: 'side-aero',
      liveryColor: '#e2e8f0',
      lightTint: 'cyan',
      upgrades: { engine: 1, turbo: 1, tires: 1, suspension: 1, brakes: 1, nitrous: 1 },
    },
  },
  'titan-v8': {
    id: 'titan-v8',
    name: 'Titan V8 Interceptor',
    classLabel: 'Supercharged Muscle',
    tagline: 'Brutal rear-drive torque engineered for explosive straight-line pulls and wide drift angles.',
    price: 1650,
    archetype: 'muscle',
    baseStats: {
      topSpeedKmh: 256,
      accel: 26,
      handling: 74,
      braking: 33,
      driftControl: 92,
      nitroPower: 1.38,
    },
    defaultCustomization: {
      carId: 'titan-v8',
      paintColor: '#ef4444',
      finish: 'matte',
      spoiler: 'stock',
      rimStyle: 'deep-dish',
      rimColor: '#d97706',
      livery: 'number-plate',
      liveryColor: '#f8fafc',
      lightTint: 'amber',
      upgrades: { engine: 1, turbo: 1, tires: 1, suspension: 1, brakes: 1, nitrous: 1 },
    },
  },
  'spectre-ev': {
    id: 'spectre-ev',
    name: 'Spectre Prototype',
    classLabel: 'Hyper-EV LMP',
    tagline: 'Active-aero endurance prototype with instant electric torque and blistering terminal speed.',
    price: 2800,
    archetype: 'hyper',
    baseStats: {
      topSpeedKmh: 274,
      accel: 31,
      handling: 90,
      braking: 42,
      driftControl: 80,
      nitroPower: 1.42,
    },
    defaultCustomization: {
      carId: 'spectre-ev',
      paintColor: '#e2e8f0',
      finish: 'carbon',
      spoiler: 'twin-aero',
      rimStyle: 'aero-disc',
      rimColor: '#22d3ee',
      livery: 'side-aero',
      liveryColor: '#06b6d4',
      lightTint: 'cyan',
      upgrades: { engine: 1, turbo: 1, tires: 1, suspension: 1, brakes: 1, nitrous: 1 },
    },
  },
};

export const CAR_LIST: CarSpec[] = [
  CAR_SPECS['apex-gtr'],
  CAR_SPECS['valkyrie-rs'],
  CAR_SPECS['titan-v8'],
  CAR_SPECS['spectre-ev'],
];

export function createDefaultGarages(): Record<CarId, CarCustomization> {
  return {
    'apex-gtr': structuredClone(CAR_SPECS['apex-gtr'].defaultCustomization),
    'valkyrie-rs': structuredClone(CAR_SPECS['valkyrie-rs'].defaultCustomization),
    'titan-v8': structuredClone(CAR_SPECS['titan-v8'].defaultCustomization),
    'spectre-ev': structuredClone(CAR_SPECS['spectre-ev'].defaultCustomization),
  };
}

export const TRACKS: Record<TrackId, TrackDefinition> = {
  'neo-harbor': {
    id: 'neo-harbor',
    name: 'Neo-Harbor Circuit',
    region: 'Pacific Causeway',
    description: 'Sweeping waterfront chicanes, an elevated bay overpass, and fast harbor straights.',
    roadWidth: 20,
    defaultLaps: 3,
    lengthLabel: '2.4 km',
    difficulty: 'Technical',
    theme: 'harbor',
    defaultWeather: 'clear',
    defaultTime: 'sunset',
    controlPoints: [
      { x: 0, y: 0.1, z: 0 },
      { x: 0, y: 0.1, z: -130 },
      { x: 65, y: 3.5, z: -235 },
      { x: 185, y: 6.5, z: -255 },
      { x: 270, y: 2.0, z: -175 },
      { x: 245, y: 0.2, z: -55 },
      { x: 315, y: 0.2, z: 45 },
      { x: 265, y: 0.2, z: 165 },
      { x: 135, y: 1.5, z: 190 },
      { x: 45, y: 0.4, z: 115 },
    ],
  },
  'redrock-canyon': {
    id: 'redrock-canyon',
    name: 'Redrock Canyon Loop',
    region: 'Mojave Highline',
    description: 'High-speed desert straightaways linked by banked canyon switchbacks and sandstone ridges.',
    roadWidth: 22,
    defaultLaps: 3,
    lengthLabel: '2.9 km',
    difficulty: 'High-Speed',
    theme: 'canyon',
    defaultWeather: 'clear',
    defaultTime: 'noon',
    controlPoints: [
      { x: 0, y: 0.2, z: 0 },
      { x: 0, y: 0.2, z: -165 },
      { x: -95, y: 5.5, z: -285 },
      { x: 25, y: 8.5, z: -365 },
      { x: 185, y: 4.5, z: -320 },
      { x: 285, y: 1.2, z: -190 },
      { x: 215, y: 0.5, z: -60 },
      { x: 290, y: 2.5, z: 85 },
      { x: 195, y: 0.8, z: 215 },
      { x: 55, y: 0.2, z: 165 },
    ],
  },
  'alpine-frost': {
    id: 'alpine-frost',
    name: 'Alpine Frost Pass',
    region: 'Dolomite Ridge',
    description: 'Precision mountain hairpins winding through frost-covered evergreens and mist-shrouded bends.',
    roadWidth: 18.5,
    defaultLaps: 3,
    lengthLabel: '2.6 km',
    difficulty: 'Extreme',
    theme: 'alpine',
    defaultWeather: 'rain',
    defaultTime: 'dawn',
    controlPoints: [
      { x: 0, y: 0.2, z: 0 },
      { x: 0, y: 1.0, z: -125 },
      { x: 95, y: 7.0, z: -220 },
      { x: 210, y: 11.0, z: -200 },
      { x: 260, y: 9.0, z: -90 },
      { x: 160, y: 4.0, z: -15 },
      { x: 235, y: 3.5, z: 105 },
      { x: 145, y: 2.0, z: 205 },
      { x: 20, y: 0.8, z: 175 },
      { x: -35, y: 0.2, z: 95 },
    ],
  },
  'neon-skyline': {
    id: 'neon-skyline',
    name: 'Neon Skyline Express',
    region: 'Tokyo Bay Wangan',
    description: 'Four-lane midnight expressway with neon-lit high-speed sweepers, overpass climbs, and long drafting straights.',
    roadWidth: 23,
    defaultLaps: 3,
    lengthLabel: '3.1 km',
    difficulty: 'High-Speed',
    theme: 'neon',
    defaultWeather: 'clear',
    defaultTime: 'midnight',
    controlPoints: [
      { x: 0, y: 0.2, z: 0 },
      { x: 0, y: 0.2, z: -185 },
      { x: 85, y: 5.5, z: -320 },
      { x: 245, y: 8.5, z: -345 },
      { x: 355, y: 4.0, z: -225 },
      { x: 340, y: 0.8, z: -55 },
      { x: 375, y: 0.4, z: 105 },
      { x: 265, y: 2.2, z: 225 },
      { x: 105, y: 1.5, z: 215 },
      { x: 20, y: 0.4, z: 125 },
    ],
  },
};

export const TRACK_LIST: TrackDefinition[] = [
  TRACKS['neo-harbor'],
  TRACKS['redrock-canyon'],
  TRACKS['alpine-frost'],
  TRACKS['neon-skyline'],
];

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'first-victory',
    title: 'Checkered Flag',
    description: 'Win your first race on any circuit.',
    rewardCredits: 400,
    iconKey: 'trophy',
  },
  {
    id: 'speed-demon',
    title: 'Terminal Velocity',
    description: 'Exceed 245 km/h during a live race.',
    rewardCredits: 450,
    iconKey: 'gauge',
  },
  {
    id: 'drift-king',
    title: 'Sideways Virtuoso',
    description: 'Accumulate 3,000+ drift score in a single session.',
    rewardCredits: 500,
    iconKey: 'flame',
  },
  {
    id: 'rain-master',
    title: 'Wet Weather Specialist',
    description: 'Finish a race in Rain or Storm conditions.',
    rewardCredits: 450,
    iconKey: 'cloud-rain',
  },
  {
    id: 'night-rider',
    title: 'Midnight Express',
    description: 'Complete a race set during Midnight.',
    rewardCredits: 400,
    iconKey: 'moon',
  },
  {
    id: 'garage-tuner',
    title: 'Master Mechanic',
    description: 'Upgrade any vehicle part to Level 3 or higher.',
    rewardCredits: 350,
    iconKey: 'wrench',
  },
  {
    id: 'collector',
    title: 'Paddock Collector',
    description: 'Unlock 2 or more racing machines in your garage.',
    rewardCredits: 600,
    iconKey: 'zap',
  },
  {
    id: 'online-racer',
    title: 'Global Contender',
    description: 'Complete an online multiplayer race.',
    rewardCredits: 650,
    iconKey: 'globe',
  },
];

const DAILY_POOL: DailyChallengeDef[] = [
  {
    id: 'daily-races-2',
    title: 'Track Regular',
    description: 'Complete 2 races across any track or mode.',
    metric: 'races',
    target: 2,
    rewardCredits: 500,
  },
  {
    id: 'daily-win-1',
    title: 'Podium Top Step',
    description: 'Finish 1st place in a Circuit Race.',
    metric: 'wins',
    target: 1,
    rewardCredits: 650,
  },
  {
    id: 'daily-drift-2000',
    title: 'Apex Drifter',
    description: 'Score 2,000 total drift points today.',
    metric: 'drift',
    target: 2000,
    rewardCredits: 550,
  },
  {
    id: 'daily-rain-3',
    title: 'Storm Chaser',
    description: 'Complete 3 laps in Rain or Storm weather.',
    metric: 'rain_laps',
    target: 3,
    rewardCredits: 600,
  },
  {
    id: 'daily-speed-230',
    title: 'Redline Rush',
    description: 'Hit 230 km/h or faster in any event.',
    metric: 'speed_230',
    target: 1,
    rewardCredits: 450,
  },
];

export function getTodayUtcKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function getDailyChallengesForDate(dateKey: string): DailyChallengeDef[] {
  // Deterministic 3-challenge rotation per day
  let hash = 0;
  for (let i = 0; i < dateKey.length; i++) {
    hash = (hash * 31 + dateKey.charCodeAt(i)) >>> 0;
  }
  const picked: DailyChallengeDef[] = [];
  for (let offset = 0; offset < 3; offset++) {
    const idx = (hash + offset * 2) % DAILY_POOL.length;
    const candidate = DAILY_POOL[idx];
    if (!picked.some((c) => c.id === candidate.id)) {
      picked.push(candidate);
    } else {
      picked.push(DAILY_POOL[(idx + 1) % DAILY_POOL.length]);
    }
  }
  return picked;
}
