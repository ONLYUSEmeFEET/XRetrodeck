import { Gamepad2, HardDrive, CloudDownload } from 'lucide-react';

interface SignedOutLandingProps {
  onSignInPopup: () => void;
  onSignInRedirect: () => void;
  onContinueOffline: () => void;
  lastEmail?: string | null;
  preferRedirect: boolean;
  isSigningIn: boolean;
  notice: string | null;
}

export function SignedOutLanding({
  onSignInPopup,
  onSignInRedirect,
  onContinueOffline,
  lastEmail,
  preferRedirect,
  isSigningIn,
  notice,
}: SignedOutLandingProps) {
  return (
    <div className="min-h-screen bg-[#0D1014] text-slate-100 flex flex-col justify-between">
      <header className="border-b border-white/10 px-6 lg:px-10 py-4 flex items-center justify-between gap-8">
        <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
          XRetroDeck
        </span>
        <span className="text-xs text-slate-400 font-mono-tabular whitespace-nowrap shrink-0">
          Edge Browser · Libretro WebAssembly
        </span>
      </header>

      <main className="mx-auto w-full max-w-5xl px-6 py-12 lg:py-20">
        <div className="grid gap-10 lg:grid-cols-12 items-stretch">
          <section className="lg:col-span-7 flex flex-col justify-center">
            <p className="text-sm font-medium text-emerald-400">
              Google Drive · Xbox Controller · Local Cache
            </p>
            <h1 className="mt-3 font-display text-4xl sm:text-5xl font-bold tracking-tight text-white text-balance leading-[1.12]">
              RetroArch in your Xbox One Edge browser, backed by Google Drive.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-300">
              Sign in with Google to browse your ROM folders and battery save files directly in
              Drive, or open Local Deck to drop and play ROM files offline.
            </p>

            <div className="mt-8 flex flex-col items-start gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  data-focusable="true"
                  onClick={preferRedirect ? onSignInRedirect : onSignInPopup}
                  disabled={isSigningIn}
                  className="gsi-material-button"
                >
                  <div className="gsi-material-button-content-wrapper">
                    <div className="gsi-material-button-icon">
                      <svg
                        version="1.1"
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 48 48"
                        className="block"
                      >
                        <path
                          fill="#EA4335"
                          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                        />
                        <path
                          fill="#4285F4"
                          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                        />
                        <path
                          fill="#34A853"
                          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                        />
                        <path fill="none" d="M0 0h48v48H0z" />
                      </svg>
                    </div>
                    <span>
                      {isSigningIn
                        ? 'Connecting to Google...'
                        : lastEmail
                          ? `Continue as ${lastEmail}`
                          : 'Sign in with Google'}
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  data-focusable="true"
                  onClick={onContinueOffline}
                  disabled={isSigningIn}
                  className="rounded-lg border border-white/15 bg-[#171C24] px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-[#1E2530] disabled:opacity-50 whitespace-nowrap"
                >
                  Use Local Deck (Offline)
                </button>
              </div>

              <button
                type="button"
                data-focusable="true"
                onClick={preferRedirect ? onSignInPopup : onSignInRedirect}
                disabled={isSigningIn}
                className="rounded-md px-1 py-1 text-xs text-slate-400 underline underline-offset-4 hover:text-slate-200 disabled:opacity-50"
              >
                {preferRedirect
                  ? 'Prefer a separate sign-in window?'
                  : 'Use same-tab sign-in (standalone browser)'}
              </button>
            </div>

            {notice && (
              <p className="mt-4 text-sm text-amber-300" role="alert">
                {notice}
              </p>
            )}
          </section>

          <aside className="lg:col-span-5 rounded-xl border border-white/10 bg-[#171C24] p-6 flex flex-col justify-between gap-6">
            <div className="space-y-5">
              <div className="flex items-start gap-3.5">
                <CloudDownload className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-semibold text-white">Google Drive ROMs & Saves</h2>
                  <p className="mt-1 text-sm text-slate-400 leading-relaxed">
                    Browse any folder in Drive, auto-detect matching .srm or .state saves, and
                    upload updated saves back to Drive.
                  </p>
                </div>
              </div>

              <div className="border-t border-white/10 pt-5 flex items-start gap-3.5">
                <HardDrive className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-semibold text-white">Local IndexedDB Caching</h2>
                  <p className="mt-1 text-sm text-slate-400 leading-relaxed">
                    ROM files, RetroArch WASM cores, and battery saves stay cached locally inside
                    Edge so repeat launches start immediately.
                  </p>
                </div>
              </div>

              <div className="border-t border-white/10 pt-5 flex items-start gap-3.5">
                <Gamepad2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-semibold text-white">Full Controller Support</h2>
                  <p className="mt-1 text-sm text-slate-400 leading-relaxed">
                    Move through menus with D-Pad or Left Stick, press A to launch, and hold View +
                    Menu in-game for save states and Drive sync.
                  </p>
                </div>
              </div>
            </div>

            <div className="border-t border-white/10 pt-4 text-xs text-slate-400">
              Xbox controller tip: hold Menu in Edge to switch between Game controls and browser
              cursor.
            </div>
          </aside>
        </div>
      </main>

      <footer className="border-t border-white/10 px-6 lg:px-10 py-4 text-xs text-slate-500">
        Access tokens stay in memory only and are cleared on sign-out.
      </footer>
    </div>
  );
}
