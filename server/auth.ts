import crypto from 'node:crypto';

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

export interface SessionRecord {
  token: string;
  userId: string;
  username: string;
  createdAt: number;
}

const activeSessions = new Map<string, SessionRecord>();

export function validateCredentialsFormat(username: string, password: string): string | null {
  const trimmed = username.trim();
  if (!/^[a-zA-Z0-9_-]{3,20}$/.test(trimmed)) {
    return 'Username must be 3-20 characters (letters, numbers, _ or -).';
  }
  if (typeof password !== 'string' || password.length < 4 || password.length > 64) {
    return 'Password must be 4-64 characters.';
  }
  return null;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function issueSessionToken(userId: string, username: string): string {
  const nonce = crypto.randomBytes(24).toString('hex');
  const payload = `${userId}.${nonce}`;
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');
  const token = `${payload}.${sig}`;
  activeSessions.set(token, {
    token,
    userId,
    username,
    createdAt: Date.now(),
  });
  return token;
}

export function verifySessionToken(token: string | undefined | null): SessionRecord | null {
  if (!token || typeof token !== 'string') return null;
  const session = activeSessions.get(token);
  if (!session) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [userId, nonce, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`${userId}.${nonce}`)
    .digest('hex');
  const sigBuf = Buffer.from(sig, 'hex');
  const expBuf = Buffer.from(expectedSig, 'hex');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  return session;
}

export function revokeSessionToken(token: string): void {
  activeSessions.delete(token);
}
