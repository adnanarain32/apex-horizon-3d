import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  ACHIEVEMENTS,
  CAR_SPECS,
  createDefaultGarages,
  getDailyChallengesForDate,
  getTodayUtcKey,
  UPGRADE_DEFS,
} from '../src/shared/catalog.ts';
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
} from '../src/shared/types.ts';
import { hashPassword, verifyPassword } from './auth.ts';

interface StoredUser extends UserProfile {
  passwordHash: string;
}

interface GameDatabase {
  users: Record<string, StoredUser>;
  leaderboard: LeaderboardEntry[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'game_data.json');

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

function createUserRecord(username: string, password: string, starterCredits = 2200): StoredUser {
  const today = getTodayUtcKey();
  return {
    id: crypto.randomUUID(),
    username,
    passwordHash: hashPassword(password),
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

function loadDatabase(): GameDatabase {
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as GameDatabase;
      if (parsed && parsed.users && Array.isArray(parsed.leaderboard)) {
        return parsed;
      }
    }
  } catch {
    // Fall through to clean database initialization
  }

  const demoDriver = createUserRecord('driver', 'apex2026', 3200);
  const db: GameDatabase = {
    users: {
      [demoDriver.id]: demoDriver,
    },
    leaderboard: createSeedLeaderboard(),
  };
  saveDatabase(db);
  return db;
}

function saveDatabase(db: GameDatabase): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

const db: GameDatabase = loadDatabase();

function syncDailyState(user: StoredUser): void {
  const today = getTodayUtcKey();
  if (user.dailyDate !== today) {
    user.dailyDate = today;
    user.dailyProgress = {};
    user.dailyClaimed = [];
  }
}

export function sanitizeUserProfile(user: StoredUser): UserProfile {
  syncDailyState(user);
  const { passwordHash: _ignored, ...profile } = user;
  return structuredClone(profile);
}

export function findUserByUsername(username: string): StoredUser | undefined {
  const lower = username.trim().toLowerCase();
  return Object.values(db.users).find((u) => u.username.toLowerCase() === lower);
}

export function getUserById(userId: string): StoredUser | undefined {
  return db.users[userId];
}

export function registerNewUser(username: string, password: string): { user?: UserProfile; error?: string } {
  const trimmed = username.trim();
  if (findUserByUsername(trimmed)) {
    return { error: 'Username is already taken.' };
  }
  const user = createUserRecord(trimmed, password, 2200);
  db.users[user.id] = user;
  saveDatabase(db);
  return { user: sanitizeUserProfile(user) };
}

export function authenticateExistingUser(
  username: string,
  password: string
): { user?: UserProfile; error?: string } {
  const user = findUserByUsername(username);
  if (!user || !verifyPassword(password, user.passwordHash)) {
    return { error: 'Invalid username or password.' };
  }
  return { user: sanitizeUserProfile(user) };
}

export function setActiveCar(userId: string, carId: CarId): { user?: UserProfile; error?: string } {
  const user = db.users[userId];
  if (!user) return { error: 'User not found.' };
  if (!user.unlockedCars.includes(carId)) {
    return { error: 'Car is not unlocked yet.' };
  }
  user.activeCarId = carId;
  saveDatabase(db);
  return { user: sanitizeUserProfile(user) };
}

export function unlockCar(userId: string, carId: CarId): { user?: UserProfile; error?: string } {
  const user = db.users[userId];
  if (!user) return { error: 'User not found.' };
  const spec = CAR_SPECS[carId];
  if (!spec) return { error: 'Unknown car.' };
  if (user.unlockedCars.includes(carId)) {
    user.activeCarId = carId;
    saveDatabase(db);
    return { user: sanitizeUserProfile(user) };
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
  saveDatabase(db);
  return { user: sanitizeUserProfile(user) };
}

export function saveCarAesthetics(
  userId: string,
  carId: CarId,
  patch: Partial<CarCustomization>
): { user?: UserProfile; error?: string } {
  const user = db.users[userId];
  if (!user) return { error: 'User not found.' };
  if (!user.unlockedCars.includes(carId)) {
    return { error: 'Unlock this car first.' };
  }
  const current = user.garages[carId];
  if (!current) return { error: 'Garage configuration missing.' };

  // Never allow client aesthetics endpoint to overwrite upgrades
  user.garages[carId] = {
    ...current,
    paintColor: typeof patch.paintColor === 'string' ? patch.paintColor : current.paintColor,
    finish: patch.finish ?? current.finish,
    spoiler: patch.spoiler ?? current.spoiler,
    rimStyle: patch.rimStyle ?? current.rimStyle,
    rimColor: typeof patch.rimColor === 'string' ? patch.rimColor : current.rimColor,
    livery: patch.livery ?? current.livery,
    liveryColor: typeof patch.liveryColor === 'string' ? patch.liveryColor : current.liveryColor,
    lightTint: patch.lightTint ?? current.lightTint,
    carId,
    upgrades: current.upgrades,
  };
  saveDatabase(db);
  return { user: sanitizeUserProfile(user) };
}

export function purchaseUpgrade(
  userId: string,
  carId: CarId,
  upgradeKey: UpgradeKey
): { user?: UserProfile; error?: string } {
  const user = db.users[userId];
  if (!user) return { error: 'User not found.' };
  if (!user.unlockedCars.includes(carId)) return { error: 'Car is locked.' };

  const def = UPGRADE_DEFS.find((d) => d.key === upgradeKey);
  if (!def) return { error: 'Unknown upgrade category.' };

  const garage = user.garages[carId];
  const currentLevel = garage.upgrades[upgradeKey] ?? 1;
  if (currentLevel >= def.maxLevel) {
    return { error: `${def.label} is already at max level.` };
  }

  const nextCost = def.costs[currentLevel];
  if (user.credits < nextCost) {
    return { error: `Not enough credits (need ${nextCost} CR).` };
  }

  user.credits -= nextCost;
  garage.upgrades[upgradeKey] = currentLevel + 1;

  if (currentLevel + 1 >= 3 && !user.achievements.includes('garage-tuner')) {
    user.achievements.push('garage-tuner');
    user.credits += ACHIEVEMENTS.find((a) => a.id === 'garage-tuner')?.rewardCredits ?? 0;
  }

  saveDatabase(db);
  return { user: sanitizeUserProfile(user) };
}

export function recordRaceFinish(
  userId: string,
  payload: RaceFinishPayload
): RaceFinishResponse | null {
  const user = db.users[userId];
  if (!user) return null;

  syncDailyState(user);

  user.totalRaces += 1;
  const isRacePlacementMode =
    payload.mode === 'circuit' ||
    payload.mode === 'traffic-one-way' ||
    payload.mode === 'traffic-two-way';
  const isWin = isRacePlacementMode && payload.position === 1;
  if (isWin) user.totalWins += 1;

  const roundedDrift = Math.round(payload.driftScore);
  if (roundedDrift > user.bestDriftScore) {
    user.bestDriftScore = roundedDrift;
  }

  // Reward credits & rating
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
  if (payload.isMultiplayer) ratingDelta = Math.round(ratingDelta * 1.4);
  user.rating = Math.max(500, user.rating + ratingDelta);

  // Update Daily Challenge progress
  user.dailyProgress.races = (user.dailyProgress.races || 0) + 1;
  if (isWin) user.dailyProgress.wins = (user.dailyProgress.wins || 0) + 1;
  if (roundedDrift > 0) user.dailyProgress.drift = (user.dailyProgress.drift || 0) + roundedDrift;
  if (payload.weather === 'rain' || payload.weather === 'storm') {
    user.dailyProgress.rain_laps = (user.dailyProgress.rain_laps || 0) + Math.max(1, payload.lapsCompleted);
  }
  if (payload.topSpeedKmh >= 230) {
    user.dailyProgress.speed_230 = Math.max(user.dailyProgress.speed_230 || 0, 1);
  }

  // Evaluate achievements
  const newlyUnlocked: AchievementDef[] = [];
  const tryUnlock = (id: string, condition: boolean) => {
    if (condition && !user.achievements.includes(id)) {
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

  // Leaderboard entry (record valid finishes)
  let leaderboardRank: number | null = null;
  if (payload.bestLapMs > 5000 || roundedDrift > 200) {
    const entry: LeaderboardEntry = {
      id: crypto.randomUUID(),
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
    // Keep top 120 records overall
    if (db.leaderboard.length > 120) {
      db.leaderboard = db.leaderboard.slice(-120);
    }
    const ranked = getLeaderboard(payload.trackId, payload.mode);
    const idx = ranked.findIndex((r) => r.id === entry.id);
    if (idx !== -1) leaderboardRank = idx + 1;
  }

  saveDatabase(db);
  return {
    profile: sanitizeUserProfile(user),
    earnedCredits,
    ratingDelta,
    newlyUnlockedAchievements: newlyUnlocked,
    leaderboardRank,
  };
}

export function claimDailyChallenge(
  userId: string,
  challengeId: string
): { user?: UserProfile; error?: string } {
  const user = db.users[userId];
  if (!user) return { error: 'User not found.' };
  syncDailyState(user);

  const todays = getDailyChallengesForDate(user.dailyDate);
  const def = todays.find((c) => c.id === challengeId);
  if (!def) return { error: 'Challenge is not active today.' };
  if (user.dailyClaimed.includes(challengeId)) {
    return { error: 'Reward already claimed.' };
  }
  const progress = user.dailyProgress[def.metric] || 0;
  if (progress < def.target) {
    return { error: 'Challenge target not reached yet.' };
  }

  user.dailyClaimed.push(challengeId);
  user.credits += def.rewardCredits;
  saveDatabase(db);
  return { user: sanitizeUserProfile(user) };
}

export function getLeaderboard(trackId?: TrackId, mode?: RaceMode): LeaderboardEntry[] {
  let list = db.leaderboard.slice();
  if (trackId) list = list.filter((e) => e.trackId === trackId);
  if (mode) list = list.filter((e) => e.mode === mode);

  if (mode === 'drift') {
    list.sort((a, b) => b.driftScore - a.driftScore);
  } else {
    list.sort((a, b) => a.lapTimeMs - b.lapTimeMs);
  }
  return list.slice(0, 25);
}

export function getTopDriversByRating(): Array<{
  username: string;
  rating: number;
  totalWins: number;
  totalRaces: number;
  bestDriftScore: number;
}> {
  return Object.values(db.users)
    .map((u) => ({
      username: u.username,
      rating: u.rating,
      totalWins: u.totalWins,
      totalRaces: u.totalRaces,
      bestDriftScore: u.bestDriftScore,
    }))
    .sort((a, b) => b.rating - a.rating)
    .slice(0, 20);
}
