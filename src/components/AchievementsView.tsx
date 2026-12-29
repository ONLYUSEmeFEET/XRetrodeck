import { useState } from 'react';
import { CheckCircle2, Lock, LogOut, Search, ShieldCheck, Trophy } from 'lucide-react';
import { SYSTEMS } from '../lib/cores';
import { getCachedRom } from '../lib/cacheDb';
import { computeRomRetroAchievementsHash } from '../lib/hash';
import {
  clearRaSession,
  loginRetroAchievements,
  lookupRetroAchievementsGame,
} from '../lib/retroAchievements';
import type {
  CachedRomSummary,
  ControllerPreferences,
  RetroAchievementsGameInfo,
  RetroAchievementsSession,
} from '../types';

interface AchievementsViewProps {
  prefs: ControllerPreferences;
  onPrefsChange: (next: ControllerPreferences) => void;
  session: RetroAchievementsSession | null;
  onSessionChange: (session: RetroAchievementsSession | null) => void;
  cachedRoms: CachedRomSummary[];
}

export function AchievementsView({
  prefs,
  onPrefsChange,
  session,
  onSessionChange,
  cachedRoms,
}: AchievementsViewProps) {
  const [username, setUsername] = useState(prefs.raUsername || '');
  const [password, setPassword] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [selectedRomId, setSelectedRomId] = useState<string>(cachedRoms[0]?.id || '');
  const [checkingHash, setCheckingHash] = useState(false);
  const [hashError, setHashError] = useState<string | null>(null);
  const [gameInfo, setGameInfo] = useState<RetroAchievementsGameInfo | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSigningIn(true);
    try {
      const result = await loginRetroAchievements(username, password);
      setPassword('');
      onSessionChange(result);
      onPrefsChange({
        ...prefs,
        raEnabled: true,
        raUsername: result.username,
      });
    } catch (err: any) {
      setAuthError(err?.message || 'Sign-in failed. Check your username and password.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = () => {
    clearRaSession();
    onSessionChange(null);
    setGameInfo(null);
  };

  const handleVerifyRom = async (romId: string) => {
    const rom = await getCachedRom(romId);
    if (!rom) {
      setHashError('ROM is no longer in local cache.');
      return;
    }
    setCheckingHash(true);
    setHashError(null);
    setGameInfo(null);
    try {
      const md5 = await computeRomRetroAchievementsHash(rom.blob, rom.systemId);
      const info = await lookupRetroAchievementsGame(md5, prefs.raHardcore, session);
      setGameInfo(info);
    } catch (err: any) {
      setHashError(err?.message || 'Could not verify ROM hash.');
    } finally {
      setCheckingHash(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12 items-start">
      {/* Left: RetroAchievements Account & Hardcore Settings */}
      <section className="lg:col-span-5 rounded-xl border border-white/10 bg-[#171C24] p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-white">RetroAchievements</h1>
            <p className="mt-1 text-sm text-slate-400">
              Sign in to verify ROM hashes and launch games with Hardcore Mode enforced.
            </p>
          </div>
          <Trophy className={`h-6 w-6 shrink-0 ${session ? 'text-amber-300' : 'text-slate-500'}`} />
        </div>

        {!session ? (
          <form onSubmit={(e) => void handleLogin(e)} className="space-y-4 border-t border-white/10 pt-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Username</span>
              <input
                type="text"
                data-focusable="true"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                autoComplete="username"
                placeholder="RetroAchievements username"
                className="w-full rounded-lg border border-white/15 bg-[#11151B] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Password</span>
              <input
                type="password"
                data-focusable="true"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
                placeholder="Exchanged for an in-memory session token"
                className="w-full rounded-lg border border-white/15 bg-[#11151B] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
              />
            </label>

            {authError && (
              <p className="text-xs text-red-400" role="alert">
                {authError}
              </p>
            )}

            <button
              type="submit"
              data-focusable="true"
              disabled={signingIn}
              className="w-full rounded-lg bg-[#107C10] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#169C16] disabled:opacity-50"
            >
              {signingIn ? 'Connecting...' : 'Sign in to RetroAchievements'}
            </button>

            <p className="text-xs text-slate-500 leading-relaxed">
              Your password is sent only to RetroAchievements via our server proxy to obtain a
              session token and is never stored in your browser.
            </p>
          </form>
        ) : (
          <div className="space-y-4 border-t border-white/10 pt-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                {session.userPic ? (
                  <img
                    src={session.userPic}
                    alt={`${session.username} avatar`}
                    referrerPolicy="no-referrer"
                    className="h-11 w-11 rounded-lg border border-white/15 object-cover shrink-0"
                  />
                ) : (
                  <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-white/15 bg-[#11151B] text-amber-300 shrink-0">
                    <Trophy className="h-5 w-5" />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="font-semibold text-white truncate">{session.username}</div>
                  <div className="text-xs text-slate-400 font-mono-tabular">
                    Hardcore: {session.score.toLocaleString()} pts · Softcore:{' '}
                    {session.softcoreScore.toLocaleString()} pts
                  </div>
                </div>
              </div>

              <button
                type="button"
                data-focusable="true"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#1D232E] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-[#252D3B] shrink-0"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          </div>
        )}

        {/* Hardcore & Cheevos Toggles */}
        <div className="space-y-3 border-t border-white/10 pt-4">
          <label className="flex items-center justify-between gap-4 rounded-lg border border-white/10 bg-[#11151B] px-4 py-3 cursor-pointer">
            <div>
              <div className="text-sm font-medium text-white">Enable RetroAchievements</div>
              <div className="text-xs text-slate-400">
                Track achievements when launching supported ROMs
              </div>
            </div>
            <input
              type="checkbox"
              data-focusable="true"
              checked={prefs.raEnabled}
              onChange={(e) => onPrefsChange({ ...prefs, raEnabled: e.target.checked })}
              className="h-4 w-4 accent-emerald-500"
            />
          </label>

          <label className="flex items-center justify-between gap-4 rounded-lg border border-amber-400/25 bg-[#11151B] px-4 py-3 cursor-pointer">
            <div>
              <div className="flex items-center gap-1.5 text-sm font-medium text-white">
                <ShieldCheck className="h-4 w-4 text-amber-300" />
                Hardcore Mode
              </div>
              <div className="text-xs text-slate-400">
                Disables save states, rewind, fast forward, and cheats. Battery SRAM saves and
                Google Drive auto-sync stay active.
              </div>
            </div>
            <input
              type="checkbox"
              data-focusable="true"
              checked={prefs.raHardcore}
              onChange={(e) => onPrefsChange({ ...prefs, raHardcore: e.target.checked })}
              className="h-4 w-4 accent-amber-400"
            />
          </label>
        </div>
      </section>

      {/* Right: ROM Hash Compatibility Checker & Achievement List */}
      <section className="lg:col-span-7 rounded-xl border border-white/10 bg-[#171C24] p-6 space-y-5">
        <div>
          <h2 className="font-display text-xl font-bold text-white">ROM Hash Verification</h2>
          <p className="mt-1 text-sm text-slate-400">
            Check any cached ROM against the RetroAchievements database (iNES and SNES copier
            headers are stripped automatically).
          </p>
        </div>

        {cachedRoms.length === 0 ? (
          <div className="rounded-lg border border-white/10 bg-[#11151B] p-6 text-sm text-slate-400">
            Cache a ROM from Google Drive first to inspect its MD5 hash and achievement set.
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row gap-3">
            <select
              data-focusable="true"
              value={selectedRomId || cachedRoms[0].id}
              onChange={(e) => setSelectedRomId(e.target.value)}
              className="flex-1 rounded-lg border border-white/15 bg-[#11151B] px-3.5 py-2.5 text-sm text-white"
            >
              {cachedRoms.map((rom) => (
                <option key={rom.id} value={rom.id}>
                  {rom.title} ({SYSTEMS[rom.systemId].shortLabel})
                </option>
              ))}
            </select>
            <button
              type="button"
              data-focusable="true"
              disabled={checkingHash}
              onClick={() => void handleVerifyRom(selectedRomId || cachedRoms[0].id)}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#107C10] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#169C16] disabled:opacity-50 whitespace-nowrap"
            >
              <Search className="h-4 w-4" />
              {checkingHash ? 'Hashing...' : 'Verify ROM'}
            </button>
          </div>
        )}

        {hashError && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300">
            {hashError}
          </div>
        )}

        {gameInfo && (
          <div className="space-y-4 border-t border-white/10 pt-4">
            <div className="flex items-start gap-4">
              {gameInfo.imageIcon && (
                <img
                  src={gameInfo.imageIcon}
                  alt={gameInfo.title || 'Game icon'}
                  referrerPolicy="no-referrer"
                  className="h-14 w-14 rounded-lg border border-white/15 object-cover shrink-0"
                />
              )}
              <div className="min-w-0">
                <h3 className="font-display text-lg font-semibold text-white">
                  {gameInfo.found
                    ? gameInfo.title || `Matched Game #${gameInfo.gameId}`
                    : 'No matching achievement set found'}
                </h3>
                <p className="mt-1 text-xs text-slate-400 font-mono-tabular break-all">
                  MD5: {gameInfo.md5}
                  {gameInfo.found && gameInfo.gameId ? ` · Game ID #${gameInfo.gameId}` : ''}
                </p>
                {gameInfo.found && gameInfo.totalCount !== undefined && (
                  <p className="mt-1 text-xs text-emerald-400 font-mono-tabular">
                    {gameInfo.unlockedCount || 0} / {gameInfo.totalCount} unlocked ·{' '}
                    {gameInfo.earnedPoints || 0} / {gameInfo.totalPoints || 0} pts
                  </p>
                )}
                {gameInfo.requiresAuth && (
                  <p className="mt-1 text-xs text-amber-300">
                    Sign in to RetroAchievements on the left to load your progress and full set.
                  </p>
                )}
              </div>
            </div>

            {Array.isArray(gameInfo.achievements) && gameInfo.achievements.length > 0 && (
              <div className="divide-y divide-white/10 rounded-lg border border-white/10 bg-[#11151B] max-h-96 overflow-y-auto">
                {gameInfo.achievements.map((ach) => (
                  <div key={ach.id} className="flex items-start justify-between gap-4 px-4 py-3">
                    <div className="flex items-start gap-3 min-w-0">
                      {ach.unlocked ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400 mt-0.5 shrink-0" />
                      ) : (
                        <Lock className="h-4 w-4 text-slate-500 mt-0.5 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-white truncate">{ach.title}</div>
                        <div className="mt-0.5 text-xs text-slate-400">{ach.description}</div>
                      </div>
                    </div>
                    <span className="text-xs font-mono-tabular text-amber-300 shrink-0">
                      {ach.points} pts
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
