import type {
  RetroAchievementsGameInfo,
  RetroAchievementsSession,
} from '../types';

// Keep the RetroAchievements session token strictly in JS memory (never localStorage/sessionStorage).
let inMemorySession: RetroAchievementsSession | null = null;

export function getRaSession(): RetroAchievementsSession | null {
  return inMemorySession;
}

export function clearRaSession(): void {
  inMemorySession = null;
}

export async function loginRetroAchievements(
  username: string,
  password: string
): Promise<RetroAchievementsSession> {
  const res = await fetch('/api/ra/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: username.trim(), password }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.token) {
    throw new Error(data?.error || 'Could not sign in to RetroAchievements.');
  }

  const session: RetroAchievementsSession = {
    username: data.username,
    token: data.token,
    score: Number(data.score || 0),
    softcoreScore: Number(data.softcoreScore || 0),
    userPic: typeof data.userPic === 'string' ? data.userPic : undefined,
  };
  inMemorySession = session;
  return session;
}

export async function lookupRetroAchievementsGame(
  md5: string,
  hardcore: boolean,
  session?: RetroAchievementsSession | null
): Promise<RetroAchievementsGameInfo> {
  const activeSession = session ?? inMemorySession;
  const res = await fetch('/api/ra/game', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      md5,
      hardcore,
      username: activeSession?.username || '',
      token: activeSession?.token || '',
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || 'Unable to check RetroAchievements game catalog.');
  }
  return data as RetroAchievementsGameInfo;
}

export async function startRetroAchievementsSession(
  gameId: number,
  hardcore: boolean,
  session?: RetroAchievementsSession | null
): Promise<{ success: boolean; hardcoreActive: boolean; error?: string }> {
  const activeSession = session ?? inMemorySession;
  if (!activeSession) {
    return { success: false, hardcoreActive: false, error: 'Not signed in to RetroAchievements.' };
  }

  const res = await fetch('/api/ra/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: activeSession.username,
      token: activeSession.token,
      gameId,
      hardcore,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { success: false, hardcoreActive: false, error: data?.error || 'Session start failed.' };
  }
  return {
    success: Boolean(data.success),
    hardcoreActive: Boolean(data.hardcoreActive),
    error: data.error,
  };
}
