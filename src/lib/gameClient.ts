import type {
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
import {
  claimDailyChallengeBrowser,
  customizeCarBrowser,
  getLeaderboardBrowser,
  loginBrowserUser,
  logoutBrowserUser,
  recordRaceFinishBrowser,
  registerBrowserUser,
  selectCarBrowser,
  unlockCarBrowser,
  upgradeCarBrowser,
} from './browserStore.ts';

let staticModeDetected =
  typeof window !== 'undefined' &&
  (window.location.hostname.endsWith('.github.io') || window.location.protocol === 'file:');

export function isStaticMode(): boolean {
  return staticModeDetected;
}

async function tryApiFetch<T>(
  url: string,
  init: RequestInit,
  fallback: () => Promise<T>
): Promise<{ ok: boolean; data: T }> {
  if (staticModeDetected) {
    return { ok: true, data: await fallback() };
  }

  try {
    const res = await fetch(url, init);
    const contentType = res.headers.get('content-type') || '';
    // If host returned HTML (e.g. GitHub Pages / static CDN 404 or SPA fallback) or 404/405, switch to static mode
    if (!contentType.includes('application/json') || res.status === 404 || res.status === 405) {
      staticModeDetected = true;
      return { ok: true, data: await fallback() };
    }
    const data = (await res.json()) as T;
    return { ok: res.ok, data };
  } catch {
    staticModeDetected = true;
    return { ok: true, data: await fallback() };
  }
}

export async function loginAccount(
  username: string,
  password: string
): Promise<{ token?: string; profile?: UserProfile; error?: string }> {
  const { data } = await tryApiFetch<{ token?: string; profile?: UserProfile; error?: string }>(
    '/api/auth/login',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: username.trim(), password }),
    },
    () => loginBrowserUser(username.trim(), password)
  );
  return data;
}

export async function registerAccount(
  username: string,
  password: string
): Promise<{ token?: string; profile?: UserProfile; error?: string }> {
  const { data } = await tryApiFetch<{ token?: string; profile?: UserProfile; error?: string }>(
    '/api/auth/register',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: username.trim(), password }),
    },
    () => registerBrowserUser(username.trim(), password)
  );
  return data;
}

export function logoutAccount(token: string): void {
  if (staticModeDetected || token.startsWith('local.')) {
    logoutBrowserUser(token);
    return;
  }
  fetch('/api/auth/logout', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => {});
}

export async function selectCarApi(
  token: string,
  carId: CarId
): Promise<{ profile?: UserProfile; error?: string }> {
  const { data } = await tryApiFetch<{ profile?: UserProfile; error?: string }>(
    '/api/garage/select-car',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ carId }),
    },
    () => selectCarBrowser(token, carId)
  );
  return data;
}

export async function unlockCarApi(
  token: string,
  carId: CarId
): Promise<{ profile?: UserProfile; error?: string }> {
  const { data } = await tryApiFetch<{ profile?: UserProfile; error?: string }>(
    '/api/garage/unlock-car',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ carId }),
    },
    () => unlockCarBrowser(token, carId)
  );
  return data;
}

export async function upgradeCarApi(
  token: string,
  carId: CarId,
  upgradeKey: UpgradeKey
): Promise<{ profile?: UserProfile; error?: string }> {
  const { data } = await tryApiFetch<{ profile?: UserProfile; error?: string }>(
    '/api/garage/upgrade',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ carId, upgradeKey }),
    },
    () => upgradeCarBrowser(token, carId, upgradeKey)
  );
  return data;
}

export async function customizeCarApi(
  token: string,
  carId: CarId,
  customization: Partial<CarCustomization>
): Promise<{ profile?: UserProfile; error?: string }> {
  const { data } = await tryApiFetch<{ profile?: UserProfile; error?: string }>(
    '/api/garage/customize',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ carId, customization }),
    },
    () => customizeCarBrowser(token, carId, customization)
  );
  return data;
}

export async function finishRaceApi(
  token: string,
  payload: RaceFinishPayload
): Promise<RaceFinishResponse | null> {
  const { data } = await tryApiFetch<RaceFinishResponse | null>(
    '/api/race/finish',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    },
    () => recordRaceFinishBrowser(token, payload)
  );
  return data;
}

export async function claimChallengeApi(
  token: string,
  challengeId: string
): Promise<{ profile?: UserProfile; error?: string }> {
  const { data } = await tryApiFetch<{ profile?: UserProfile; error?: string }>(
    '/api/challenges/claim',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ challengeId }),
    },
    () => claimDailyChallengeBrowser(token, challengeId)
  );
  return data;
}

export async function fetchLeaderboardApi(
  trackId?: TrackId | '',
  mode?: RaceMode | ''
): Promise<{
  entries: LeaderboardEntry[];
  drivers: Array<{ username: string; rating: number; totalWins: number; totalRaces: number }>;
}> {
  const params = new URLSearchParams();
  if (trackId) params.set('trackId', trackId);
  if (mode) params.set('mode', mode);
  const { data } = await tryApiFetch<{
    entries: LeaderboardEntry[];
    drivers: Array<{ username: string; rating: number; totalWins: number; totalRaces: number }>;
  }>(
    `/api/leaderboard?${params.toString()}`,
    { method: 'GET' },
    () => getLeaderboardBrowser(trackId || undefined, mode || undefined)
  );
  return data;
}
