import {
  ACHIEVEMENTS,
  CAR_SPECS,
  createDefaultGarages,
  getDailyChallengesForDate,
  getTodayUtcKey,
  UPGRADE_DEFS,
} from '../shared/catalog.ts';
import type {
  AchievementDef,
  CarCustomization,
  CarId,
  LeaderboardEntry,
  RaceFinishPayload,
  RaceFinishResponse,
  RaceMode,
  TrackId,
  UpgradeKey,
  UserProfile,
} from '../shared/types.ts';

interface StoredBrowserUser extends UserProfile {
  passwordHash: string;
}

interface BrowserDatabase {
  users: Record<string, StoredBrowserUser>;
  leaderboard: LeaderboardEntry[];
}

const STORAGE_KEY = 'apex_horizon_static_db_v1';

function randomHex(bytesLen: number): string {
  const bytes = new Uint8Array(bytesLen);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function hashPassword(password: string): Promise<string> {
  const salt = randomHex(12);
  const digest = await sha256Hex(`${salt}:${password}`);
  return `${salt}:${digest}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt, expected] = stored.split(':');
  if (!salt || !expected) return false;
  const actual = await sha256Hex(`${salt}:${password}`);
  return actual === expected;
}

function createSeedLeaderboard(): LeaderboardEntry[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'seed-1',
      username: 'Kaito_R',
      trackId: 'neo-harbor',
      mode: 'circuit',
      carId: 'spectre-ev',
      lapTimeMs: 41280,
      totalTimeMs: 125400,
      driftScore: 1240,
      weather: 'clear',
      createdAt: now,
    },
    {
      id: 'seed-2',
      username: 'ElenaV',
      trackId: 'neo-harbor',
      mode: 'circuit',
      carId: 'apex-gtr',
      lapTimeMs: 43850,
      totalTimeMs: 133100,
      driftScore: 980,
      weather: 'clear',
      createdAt: now,
    },
    {
      id: 'seed-3',
      username: 'Maverick_V8',
      trackId: 'neo-harbor',
      mode: 'drift',
      carId: 'titan-v8',
      lapTimeMs: 48200,
      totalTimeMs: 147900,
      driftScore: 4620,
      weather: 'rain',
      createdAt: now,
    },
    {
      id: 'seed-4',
      username: 'Sora_Aero',
      trackId: 'redrock-canyon',
      mode: 'circuit',
      carId: 'valkyrie-rs',
      lapTimeMs: 46420,
      totalTimeMs: 141300,
      driftScore: 1520,
      weather: 'clear',
      createdAt: now,
    },
    {
      id: 'seed-5',
      username: 'ApexGhost',
      trackId: 'alpine-frost',
      mode: 'circuit',
      carId: 'valkyrie-rs',
      lapTimeMs: 45190,
      totalTimeMs: 138400,
      driftScore: 2150,
      weather: 'rain',
      createdAt: now,
    },
  ];
}

async function createUserRecord(
  username: string,
  password: string,
  starterCredits = 2200
): Promise<StoredBrowserUser> {
  const today = getTodayUtcKey();
  return {
    id: crypto.randomUUID ? crypto.randomUUID() : randomHex(16),
    username,
    passwordHash: await hashPassword(password),
    credits: starterCredits,
    rating: 1000,
    totalWins: 0,
    totalRaces: 0,
    bestDriftScore: 0,
    unlockedCars: ['apex-gtr'],
    activeCarId: 'apex-gtr',
    garages: createDefaultGarages(),
    achievements: [],
    dailyDate: today,
    dailyProgress: {},
    dailyClaimed: [],
  };
}

let cachedDb: BrowserDatabase | null = null;
const sessionUsers = new Map<string, string>();

async function loadDb(): Promise<BrowserDatabase> {
  if (cachedDb) return cachedDb;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as BrowserDatabase;
      if (parsed && parsed.users && Array.isArray(parsed.leaderboard)) {
        cachedDb = parsed;
        return cachedDb;
      }
    }
  } catch {
    // Initialize fresh database
  }

  const demo = await createUserRecord('driver', 'apex2026', 3200);
  cachedDb = {
    users: { [demo.id]: demo },
    leaderboard: createSeedLeaderboard(),
  };
  saveDb(cachedDb);
  return cachedDb;
}

function saveDb(db: BrowserDatabase): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Ignore storage quota errors
  }
}

function syncDailyState(user: StoredBrowserUser): void {
  const today = getTodayUtcKey();
  if (user.dailyDate !== today) {
    user.dailyDate = today;
    user.dailyProgress = {};
    user.dailyClaimed = [];
  }
}

function sanitizeProfile(user: StoredBrowserUser): UserProfile {
  syncDailyState(user);
  const { passwordHash: _ignored, ...profile } = user;
  return structuredClone(profile);
}

function validateCredentials(username: string, password: string): string | null {
  const trimmed = username.trim();
  if (!/^[a-zA-Z0-9_-]{3,20}$/.test(trimmed)) {
    return 'Username must be 3-20 characters (letters, numbers, _ or -).';
  }
  if (password.length < 4 || password.length > 64) {
    return 'Password must be 4-64 characters.';
  }
  return null;
}

export async function loginBrowserUser(
  username: string,
  password: string
): Promise<{ token?: string; profile?: UserProfile; error?: string }> {
  const db = await loadDb();
  const lower = username.trim().toLowerCase();
  const user = Object.values(db.users).find((u) => u.username.toLowerCase() === lower);
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    return { error: 'Invalid username or password.' };
  }
  const token = `local.${randomHex(16)}`;
  sessionUsers.set(token, user.id);
  return { token, profile: sanitizeProfile(user) };
}

export async function registerBrowserUser(
  username: string,
  password: string
): Promise<{ token?: string; profile?: UserProfile; error?: string }> {
  const err = validateCredentials(username, password);
  if (err) return { error: err };

  const db = await loadDb();
  const trimmed = username.trim();
  const lower = trimmed.toLowerCase();
  if (Object.values(db.users).some((u) => u.username.toLowerCase() === lower)) {
    return { error: 'Username is already taken.' };
  }
  const user = await createUserRecord(trimmed, password, 2200);
  db.users[user.id] = user;
  saveDb(db);
  const token = `local.${randomHex(16)}`;
  sessionUsers.set(token, user.id);
  return { token, profile: sanitizeProfile(user) };
}

export function logoutBrowserUser(token: string): void {
  sessionUsers.delete(token);
}

async function resolveUser(token: string): Promise<{ db: BrowserDatabase; user: StoredBrowserUser } | null> {
  const userId = sessionUsers.get(token);
  if (!userId) return null;
  const db = await loadDb();
  const user = db.users[userId];
  if (!user) return null;
  return { db, user };
}

export async function selectCarBrowser(
  token: string,
  carId: CarId
): Promise<{ profile?: UserProfile; error?: string }> {
  const resolved = await resolveUser(token);
  if (!resolved) return { error: 'Session expired.' };
  if (!resolved.user.unlockedCars.includes(carId)) {
    return { error: 'Car is not unlocked yet.' };
  }
  resolved.user.activeCarId = carId;
  saveDb(resolved.db);
  return { profile: sanitizeProfile(resolved.user) };
}

export async function unlockCarBrowser(
  token: string,
  carId: CarId
): Promise<{ profile?: UserProfile; error?: string }> {
  const resolved = await resolveUser(token);
  if (!resolved) return { error: 'Session expired.' };
  const { db, user } = resolved;
  const spec = CAR_SPECS[carId];
  if (!spec) return { error: 'Unknown car.' };
  if (user.unlockedCars.includes(carId)) {
    user.activeCarId = carId;
    saveDb(db);
    return { profile: sanitizeProfile(user) };
  }
  if (user.credits < spec.price) {
    return { error: `Need ${spec.price} CR to unlock ${spec.name}.` };
  }
  user.credits -= spec.price;
  user.unlockedCars.push(carId);
  user.activeCarId = carId;
  if (user.unlockedCars.length >= 2 && !user.achievements.includes('collector')) {
    user.achievements.push('collector');
    user.credits += ACHIEVEMENTS.find((a) => a.id === 'collector')?.rewardCredits ?? 0;
  }
  saveDb(db);
  return { profile: sanitizeProfile(user) };
}

export async function customizeCarBrowser(
  token: string,
  carId: CarId,
  patch: Partial<CarCustomization>
): Promise<{ profile?: UserProfile; error?: string }> {
  const resolved = await resolveUser(token);
  if (!resolved) return { error: 'Session expired.' };
  const { db, user } = resolved;
  if (!user.unlockedCars.includes(carId)) return { error: 'Unlock this car first.' };
  const current = user.garages[carId];
  if (!current) return { error: 'Garage configuration missing.' };
  user.garages[carId] = {
    ...current,
    ...patch,
    carId,
    upgrades: current.upgrades,
  };
  saveDb(db);
  return { profile: sanitizeProfile(user) };
}

export async function upgradeCarBrowser(
  token: string,
  carId: CarId,
  upgradeKey: UpgradeKey
): Promise<{ profile?: UserProfile; error?: string }> {
  const resolved = await resolveUser(token);
  if (!resolved) return { error: 'Session expired.' };
  const { db, user } = resolved;
  if (!user.unlockedCars.includes(carId)) return { error: 'Car is locked.' };
  const def = UPGRADE_DEFS.find((d) => d.key === upgradeKey);
  if (!def) return { error: 'Unknown upgrade category.' };
  const garage = user.garages[carId];
  const currentLevel = garage.upgrades[upgradeKey] ?? 1;
  if (currentLevel >= def.maxLevel) return { error: `${def.label} is already at max level.` };
  const nextCost = def.costs[currentLevel];
  if (user.credits < nextCost) return { error: `Not enough credits (need ${nextCost} CR).` };
  user.credits -= nextCost;
  garage.upgrades[upgradeKey] = currentLevel + 1;
  if (currentLevel + 1 >= 3 && !user.achievements.includes('garage-tuner')) {
    user.achievements.push('garage-tuner');
    user.credits += ACHIEVEMENTS.find((a) => a.id === 'garage-tuner')?.rewardCredits ?? 0;
  }
  saveDb(db);
  return { profile: sanitizeProfile(user) };
}

export async function recordRaceFinishBrowser(
  token: string,
  payload: RaceFinishPayload
): Promise<RaceFinishResponse | null> {
  const resolved = await resolveUser(token);
  if (!resolved) return null;
  const { db, user } = resolved;
  syncDailyState(user);

  user.totalRaces += 1;
  const isRacePlacementMode =
    payload.mode === 'circuit' ||
    payload.mode === 'traffic-one-way' ||
    payload.mode === 'traffic-two-way';
  const isWin = isRacePlacementMode && payload.position === 1;
  if (isWin) user.totalWins += 1;

  const roundedDrift = Math.round(payload.driftScore);
  if (roundedDrift > user.bestDriftScore) user.bestDriftScore = roundedDrift;

  const baseReward = payload.mode === 'time-trial' ? 280 : 320;
  const posBonus = isRacePlacementMode
    ? Math.max(0, (payload.totalRacers - payload.position) * 140)
    : 0;
  const driftBonus = Math.min(450, Math.round(roundedDrift * 0.08));
  const weatherBonus = payload.weather === 'rain' || payload.weather === 'storm' ? 120 : 0;
  const earnedCredits = baseReward + posBonus + driftBonus + weatherBonus;
  user.credits += earnedCredits;

  let ratingDelta = 12;
  if (isRacePlacementMode) {
    ratingDelta = payload.position === 1 ? 35 : payload.position === 2 ? 18 : payload.position === 3 ? 6 : -8;
  }
  user.rating = Math.max(500, user.rating + ratingDelta);

  user.dailyProgress.races = (user.dailyProgress.races || 0) + 1;
  if (isWin) user.dailyProgress.wins = (user.dailyProgress.wins || 0) + 1;
  if (roundedDrift > 0) user.dailyProgress.drift = (user.dailyProgress.drift || 0) + roundedDrift;
  if (payload.weather === 'rain' || payload.weather === 'storm') {
    user.dailyProgress.rain_laps = (user.dailyProgress.rain_laps || 0) + Math.max(1, payload.lapsCompleted);
  }
  if (payload.topSpeedKmh >= 230) {
    user.dailyProgress.speed_230 = Math.max(user.dailyProgress.speed_230 || 0, 1);
  }

  const newlyUnlocked: AchievementDef[] = [];
  const tryUnlock = (id: string, cond: boolean) => {
    if (cond && !user.achievements.includes(id)) {
      const def = ACHIEVEMENTS.find((a) => a.id === id);
      if (def) {
        user.achievements.push(id);
        user.credits += def.rewardCredits;
        newlyUnlocked.push(def);
      }
    }
  };

  tryUnlock('first-victory', isWin);
  tryUnlock('speed-demon', payload.topSpeedKmh >= 245);
  tryUnlock('drift-king', roundedDrift >= 3000);
  tryUnlock('rain-master', payload.weather === 'rain' || payload.weather === 'storm');
  tryUnlock('night-rider', payload.timePreset === 'midnight');
  tryUnlock('online-racer', payload.isMultiplayer);

  let leaderboardRank: number | null = null;
  if (payload.bestLapMs > 5000 || roundedDrift > 200) {
    const entry: LeaderboardEntry = {
      id: crypto.randomUUID ? crypto.randomUUID() : randomHex(12),
      username: user.username,
      trackId: payload.trackId,
      mode: payload.mode,
      carId: payload.carId,
      lapTimeMs: Math.round(payload.bestLapMs || payload.totalTimeMs),
      totalTimeMs: Math.round(payload.totalTimeMs),
      driftScore: roundedDrift,
      weather: payload.weather,
      createdAt: new Date().toISOString(),
    };
    db.leaderboard.push(entry);
    if (db.leaderboard.length > 120) db.leaderboard = db.leaderboard.slice(-120);
    const ranked = await getLeaderboardBrowser(payload.trackId, payload.mode);
    const idx = ranked.entries.findIndex((r) => r.id === entry.id);
    if (idx !== -1) leaderboardRank = idx + 1;
  }

  saveDb(db);
  return {
    profile: sanitizeProfile(user),
    earnedCredits,
    ratingDelta,
    newlyUnlockedAchievements: newlyUnlocked,
    leaderboardRank,
  };
}

export async function claimDailyChallengeBrowser(
  token: string,
  challengeId: string
): Promise<{ profile?: UserProfile; error?: string }> {
  const resolved = await resolveUser(token);
  if (!resolved) return { error: 'Session expired.' };
  const { db, user } = resolved;
  syncDailyState(user);
  const todays = getDailyChallengesForDate(user.dailyDate);
  const def = todays.find((c) => c.id === challengeId);
  if (!def) return { error: 'Challenge is not active today.' };
  if (user.dailyClaimed.includes(challengeId)) return { error: 'Reward already claimed.' };
  const progress = user.dailyProgress[def.metric] || 0;
  if (progress < def.target) return { error: 'Challenge target not reached yet.' };
  user.dailyClaimed.push(challengeId);
  user.credits += def.rewardCredits;
  saveDb(db);
  return { profile: sanitizeProfile(user) };
}

export async function getLeaderboardBrowser(
  trackId?: TrackId,
  mode?: RaceMode
): Promise<{
  entries: LeaderboardEntry[];
  drivers: Array<{ username: string; rating: number; totalWins: number; totalRaces: number }>;
}> {
  const db = await loadDb();
  let list = db.leaderboard.slice();
  if (trackId) list = list.filter((e) => e.trackId === trackId);
  if (mode) list = list.filter((e) => e.mode === mode);
  if (mode === 'drift') {
    list.sort((a, b) => b.driftScore - a.driftScore);
  } else {
    list.sort((a, b) => a.lapTimeMs - b.lapTimeMs);
  }
  const drivers = Object.values(db.users)
    .map((u) => ({
      username: u.username,
      rating: u.rating,
      totalWins: u.totalWins,
      totalRaces: u.totalRaces,
    }))
    .sort((a, b) => b.rating - a.rating)
    .slice(0, 20);

  return { entries: list.slice(0, 25), drivers };
}
