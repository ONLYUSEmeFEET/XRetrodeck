import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const RA_ENDPOINT = 'https://retroachievements.org/dorequest.php';
const RA_USER_AGENT = 'XRetroDeck/1.0 (+RetroArch Web)';

const MD5_RE = /^[a-f0-9]{32}$/i;
const USERNAME_RE = /^[a-zA-Z0-9_-]{2,40}$/;

function parseSafeInt(raw: unknown): number | null {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}

async function fetchRa(params: Record<string, string>, method: 'GET' | 'POST' = 'GET') {
  const url = new URL(RA_ENDPOINT);
  const headers: Record<string, string> = {
    'User-Agent': RA_USER_AGENT,
    Accept: 'application/json',
  };

  let body: string | undefined;
  if (method === 'GET') {
    for (const [k, v] of Object.entries(params)) {
      url.searchParams.set(k, v);
    }
  } else {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    body = new URLSearchParams(params).toString();
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url.toString(), {
      method,
      headers,
      body,
      signal: controller.signal,
    });
    const text = await res.text();
    try {
      return { status: res.status, data: JSON.parse(text) };
    } catch {
      return { status: res.status, data: { Success: false, Error: 'Unexpected response from RetroAchievements.' } };
    }
  } finally {
    clearTimeout(timeout);
  }
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  // Authenticate with RetroAchievements and return only the short-lived/connect token (never echoes password)
  app.post('/api/ra/login', async (req, res) => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!USERNAME_RE.test(username) || !password || password.length > 256) {
      res.status(400).json({ error: 'Enter a valid RetroAchievements username and password.' });
      return;
    }

    try {
      const { status, data } = await fetchRa(
        {
          r: 'login2',
          u: username,
          p: password,
        },
        'POST'
      );

      if (!data?.Success || !data?.Token) {
        res.status(status === 401 ? 401 : 400).json({
          error: typeof data?.Error === 'string' ? data.Error : 'Invalid RetroAchievements credentials.',
        });
        return;
      }

      res.json({
        username: data.User || username,
        token: data.Token,
        score: Number(data.Score || 0),
        softcoreScore: Number(data.SoftcoreScore || 0),
        userPic:
          typeof data.UserPic === 'string' && data.UserPic.startsWith('/')
            ? `https://media.retroachievements.org${data.UserPic}`
            : undefined,
      });
    } catch {
      res.status(502).json({ error: 'Could not reach RetroAchievements right now. Try again shortly.' });
    }
  });

  // Resolve a ROM MD5 hash to a RetroAchievements game and fetch its achievement list
  app.post('/api/ra/game', async (req, res) => {
    const md5 = typeof req.body?.md5 === 'string' ? req.body.md5.trim().toLowerCase() : '';
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    const hardcore = Boolean(req.body?.hardcore);

    if (!MD5_RE.test(md5)) {
      res.status(400).json({ error: 'Invalid ROM MD5 hash.' });
      return;
    }

    try {
      const idRes = await fetchRa({ r: 'gameid', m: md5 }, 'GET');
      const gameId = parseSafeInt(idRes.data?.GameID);

      if (!gameId) {
        res.json({
          found: false,
          md5,
          gameId: 0,
        });
        return;
      }

      if (!username || !USERNAME_RE.test(username) || !token) {
        res.json({
          found: true,
          md5,
          gameId,
          requiresAuth: true,
        });
        return;
      }

      const [patchRes, unlocksRes] = await Promise.all([
        fetchRa({ r: 'patch', u: username, t: token, g: String(gameId) }, 'GET'),
        fetchRa(
          {
            r: 'unlocks',
            u: username,
            t: token,
            g: String(gameId),
            h: hardcore ? '1' : '0',
          },
          'GET'
        ),
      ]);

      if (!patchRes.data?.Success || !patchRes.data?.PatchData) {
        res.status(502).json({ error: 'Could not load achievement data for this game.' });
        return;
      }

      const patch = patchRes.data.PatchData;
      const unlockedSet = new Set<number>(
        Array.isArray(unlocksRes.data?.UserUnlocks)
          ? unlocksRes.data.UserUnlocks.map((x: unknown) => Number(x)).filter((n: number) => Number.isFinite(n))
          : []
      );

      const rawAchievements = Array.isArray(patch.Achievements) ? patch.Achievements : [];
      const achievements = rawAchievements.map((a: any) => ({
        id: Number(a.ID || 0),
        title: String(a.Title || 'Achievement'),
        description: String(a.Description || ''),
        points: Number(a.Points || 0),
        badgeName: typeof a.BadgeName === 'string' ? a.BadgeName : '',
        type: typeof a.Type === 'string' ? a.Type : undefined,
        unlocked: unlockedSet.has(Number(a.ID || 0)),
      }));

      const totalPoints = achievements.reduce((sum: number, a: { points: number }) => sum + a.points, 0);
      const earnedPoints = achievements
        .filter((a: { unlocked: boolean }) => a.unlocked)
        .reduce((sum: number, a: { points: number }) => sum + a.points, 0);

      res.json({
        found: true,
        md5,
        gameId,
        title: String(patch.Title || 'Unknown Game'),
        consoleId: Number(patch.ConsoleID || 0),
        imageIcon:
          typeof patch.ImageIcon === 'string' && patch.ImageIcon.startsWith('/')
            ? `https://media.retroachievements.org${patch.ImageIcon}`
            : undefined,
        achievements,
        unlockedCount: achievements.filter((a: { unlocked: boolean }) => a.unlocked).length,
        totalCount: achievements.length,
        earnedPoints,
        totalPoints,
      });
    } catch {
      res.status(502).json({ error: 'Failed to contact RetroAchievements.' });
    }
  });

  // Notify RetroAchievements of session start (with hardcore flag)
  app.post('/api/ra/session', async (req, res) => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    const gameId = parseSafeInt(req.body?.gameId);
    const hardcore = Boolean(req.body?.hardcore);

    if (!USERNAME_RE.test(username) || !token || !gameId) {
      res.status(400).json({ error: 'Invalid session parameters.' });
      return;
    }

    try {
      const { data } = await fetchRa(
        {
          r: 'startsession',
          u: username,
          t: token,
          g: String(gameId),
          h: hardcore ? '1' : '0',
          l: '0',
        },
        'POST'
      );

      res.json({
        success: Boolean(data?.Success),
        hardcoreActive: Boolean(data?.Success) && hardcore,
        serverNow: data?.ServerNow,
        error: !data?.Success && typeof data?.Error === 'string' ? data.Error : undefined,
      });
    } catch {
      res.status(502).json({ error: 'Failed to start RetroAchievements session.' });
    }
  });

  // Verify token validity and fetch current scores
  app.post('/api/ra/verify', async (req, res) => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';

    if (!USERNAME_RE.test(username) || !token) {
      res.status(400).json({ error: 'Missing RetroAchievements credentials.' });
      return;
    }

    try {
      const { data } = await fetchRa({ r: 'login2', u: username, t: token }, 'POST');
      if (!data?.Success) {
        res.status(401).json({ error: 'RetroAchievements token expired.' });
        return;
      }
      res.json({
        username: data.User || username,
        score: Number(data.Score || 0),
        softcoreScore: Number(data.SoftcoreScore || 0),
        userPic:
          typeof data.UserPic === 'string' && data.UserPic.startsWith('/')
            ? `https://media.retroachievements.org${data.UserPic}`
            : undefined,
      });
    } catch {
      res.status(502).json({ error: 'Failed to verify RetroAchievements token.' });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`XRetroDeck server listening on http://0.0.0.0:${port}`);
  });
}

void startServer();
