import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  issueSessionToken,
  revokeSessionToken,
  validateCredentialsFormat,
  verifySessionToken,
} from './server/auth.ts';
import { attachMultiplayerServer, listPublicRooms } from './server/multiplayer.ts';
import {
  authenticateExistingUser,
  claimDailyChallenge,
  getLeaderboard,
  getTopDriversByRating,
  getUserById,
  purchaseUpgrade,
  recordRaceFinish,
  registerNewUser,
  sanitizeUserProfile,
  saveCarAesthetics,
  setActiveCar,
  unlockCar,
} from './server/store.ts';
import type {
  CarCustomization,
  CarId,
  RaceFinishPayload,
  RaceMode,
  TrackId,
  UpgradeKey,
} from './src/shared/types.ts';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  function requireAuth(
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const session = verifySessionToken(token);
    if (!session) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    (req as express.Request & { authUserId: string; authToken: string }).authUserId = session.userId;
    (req as express.Request & { authUserId: string; authToken: string }).authToken = token;
    next();
  }

  // Auth routes
  app.post('/api/auth/register', (req, res) => {
    const { username = '', password = '' } = (req.body || {}) as {
      username?: string;
      password?: string;
    };
    const err = validateCredentialsFormat(username, password);
    if (err) {
      res.status(400).json({ error: err });
      return;
    }
    const result = registerNewUser(username, password);
    if (result.error || !result.user) {
      res.status(409).json({ error: result.error || 'Registration failed.' });
      return;
    }
    const token = issueSessionToken(result.user.id, result.user.username);
    res.json({ token, profile: result.user });
  });

  app.post('/api/auth/login', (req, res) => {
    const { username = '', password = '' } = (req.body || {}) as {
      username?: string;
      password?: string;
    };
    if (!username.trim() || !password) {
      res.status(400).json({ error: 'Please enter both username and password.' });
      return;
    }
    const result = authenticateExistingUser(username, password);
    if (result.error || !result.user) {
      res.status(401).json({ error: result.error || 'Invalid credentials.' });
      return;
    }
    const token = issueSessionToken(result.user.id, result.user.username);
    res.json({ token, profile: result.user });
  });

  app.post('/api/auth/logout', requireAuth, (req, res) => {
    const token = (req as express.Request & { authToken: string }).authToken;
    revokeSessionToken(token);
    res.json({ ok: true });
  });

  app.get('/api/profile', requireAuth, (req, res) => {
    const userId = (req as express.Request & { authUserId: string }).authUserId;
    const user = getUserById(userId);
    if (!user) {
      res.status(404).json({ error: 'Profile not found.' });
      return;
    }
    res.json({ profile: sanitizeUserProfile(user) });
  });

  // Garage & customization routes
  app.post('/api/garage/select-car', requireAuth, (req, res) => {
    const userId = (req as express.Request & { authUserId: string }).authUserId;
    const { carId } = (req.body || {}) as { carId: CarId };
    const result = setActiveCar(userId, carId);
    if (result.error || !result.user) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ profile: result.user });
  });

  app.post('/api/garage/unlock-car', requireAuth, (req, res) => {
    const userId = (req as express.Request & { authUserId: string }).authUserId;
    const { carId } = (req.body || {}) as { carId: CarId };
    const result = unlockCar(userId, carId);
    if (result.error || !result.user) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ profile: result.user });
  });

  app.post('/api/garage/customize', requireAuth, (req, res) => {
    const userId = (req as express.Request & { authUserId: string }).authUserId;
    const { carId, customization } = (req.body || {}) as {
      carId: CarId;
      customization: Partial<CarCustomization>;
    };
    const result = saveCarAesthetics(userId, carId, customization || {});
    if (result.error || !result.user) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ profile: result.user });
  });

  app.post('/api/garage/upgrade', requireAuth, (req, res) => {
    const userId = (req as express.Request & { authUserId: string }).authUserId;
    const { carId, upgradeKey } = (req.body || {}) as {
      carId: CarId;
      upgradeKey: UpgradeKey;
    };
    const result = purchaseUpgrade(userId, carId, upgradeKey);
    if (result.error || !result.user) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ profile: result.user });
  });

  // Race completion, daily challenges & leaderboards
  app.post('/api/race/finish', requireAuth, (req, res) => {
    const userId = (req as express.Request & { authUserId: string }).authUserId;
    const payload = req.body as RaceFinishPayload;
    if (!payload || !payload.trackId || !payload.carId) {
      res.status(400).json({ error: 'Invalid race result payload.' });
      return;
    }
    const result = recordRaceFinish(userId, payload);
    if (!result) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    res.json(result);
  });

  app.post('/api/challenges/claim', requireAuth, (req, res) => {
    const userId = (req as express.Request & { authUserId: string }).authUserId;
    const { challengeId } = (req.body || {}) as { challengeId: string };
    const result = claimDailyChallenge(userId, challengeId);
    if (result.error || !result.user) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ profile: result.user });
  });

  app.get('/api/leaderboard', (req, res) => {
    const trackId = req.query.trackId as TrackId | undefined;
    const mode = req.query.mode as RaceMode | undefined;
    res.json({
      entries: getLeaderboard(trackId, mode),
      drivers: getTopDriversByRating(),
    });
  });

  app.get('/api/multiplayer/rooms', (_req, res) => {
    res.json({ rooms: listPublicRooms() });
  });

  const httpServer = http.createServer(app);
  attachMultiplayerServer(httpServer);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true' ? { server: httpServer } : false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Apex Horizon 3D server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
