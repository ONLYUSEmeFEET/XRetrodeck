import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.file',
];

export interface AuthUser {
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

const OAUTH_STATE_KEY = 'xretrodeck_oauth_state';
const LAST_EMAIL_KEY = 'xretrodeck_last_email_v1';
const LOCAL_DECK_USED_KEY = 'xretrodeck_local_deck_v1';
const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_USERINFO_ENDPOINT = 'https://www.googleapis.com/drive/v3/about?fields=user';
const GOOGLE_OIDC_USERINFO_ENDPOINT = 'https://www.googleapis.com/oauth2/v3/userinfo';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

let isSigningIn = false;
let cachedAccessToken: string | null = null;
let cachedUser: AuthUser | null = null;
let cachedTokenExpiresAt: number | null = null;
let cachedGrantedScopes: string[] | null = null;

export function hasDriveReadScope(): boolean | null {
  if (!cachedGrantedScopes) return null;
  return cachedGrantedScopes.some(
    (s) =>
      s === 'https://www.googleapis.com/auth/drive.readonly' ||
      s === 'https://www.googleapis.com/auth/drive'
  );
}

export function getLastSignedInEmail(): string | null {
  try {
    const val = localStorage.getItem(LAST_EMAIL_KEY);
    return val && val.includes('@') ? val : null;
  } catch {
    return null;
  }
}

export function saveLastSignedInEmail(email: string | null): void {
  try {
    if (email && email.includes('@')) {
      localStorage.setItem(LAST_EMAIL_KEY, email.trim());
    }
  } catch {
    // ignore storage errors
  }
}

export function clearLastSignedInEmail(): void {
  try {
    localStorage.removeItem(LAST_EMAIL_KEY);
  } catch {
    // ignore
  }
}

export function markLocalDeckUsed(): void {
  try {
    localStorage.setItem(LOCAL_DECK_USED_KEY, '1');
  } catch {
    // ignore
  }
}

export function hasLocalDeckBeenUsed(): boolean {
  try {
    return localStorage.getItem(LOCAL_DECK_USED_KEY) === '1' || Boolean(getLastSignedInEmail());
  } catch {
    return false;
  }
}

function createGoogleProvider(options?: {
  forceAccountChooser?: boolean;
  forceConsent?: boolean;
}): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of DRIVE_SCOPES) {
    provider.addScope(scope);
  }
  const lastEmail =
    options?.forceAccountChooser || options?.forceConsent ? null : getLastSignedInEmail();
  if (options?.forceConsent) {
    provider.setCustomParameters({
      prompt: 'consent select_account',
    });
  } else if (lastEmail) {
    provider.setCustomParameters({
      login_hint: lastEmail,
    });
  } else {
    provider.setCustomParameters({
      prompt: 'select_account',
    });
  }
  return provider;
}

function toAuthUser(user: User): AuthUser {
  return {
    email: user.email,
    displayName: user.displayName,
    photoURL: user.photoURL,
  };
}

function generateRandomState(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function saveOAuthState(state: string): void {
  try {
    sessionStorage.setItem(OAUTH_STATE_KEY, state);
  } catch {
    // ignore storage errors
  }
}

function consumeOAuthState(): string | null {
  try {
    const val = sessionStorage.getItem(OAUTH_STATE_KEY);
    sessionStorage.removeItem(OAUTH_STATE_KEY);
    return val;
  } catch {
    return null;
  }
}

async function fetchGoogleUserInfo(accessToken: string): Promise<AuthUser> {
  try {
    const res = await fetch(GOOGLE_OIDC_USERINFO_ENDPOINT, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (res.ok) {
      const data = await res.json();
      const email = typeof data.email === 'string' ? data.email : null;
      if (email) saveLastSignedInEmail(email);
      return {
        email,
        displayName: typeof data.name === 'string' ? data.name : null,
        photoURL: typeof data.picture === 'string' ? data.picture : null,
      };
    }
  } catch {
    // fall through to Drive about fallback
  }

  try {
    const res = await fetch(GOOGLE_USERINFO_ENDPOINT, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (res.ok) {
      const data = await res.json();
      const email = typeof data?.user?.emailAddress === 'string' ? data.user.emailAddress : null;
      if (email) saveLastSignedInEmail(email);
      return {
        email,
        displayName: typeof data?.user?.displayName === 'string' ? data.user.displayName : null,
        photoURL: typeof data?.user?.photoLink === 'string' ? data.user.photoLink : null,
      };
    }
  } catch {
    // ignore
  }
  return { email: getLastSignedInEmail(), displayName: null, photoURL: null };
}

function consumeOAuthCallbackFromUrl(): {
  handled: boolean;
  accessToken?: string;
  expiresIn?: number;
  scopes?: string[];
  error?: string;
} {
  const rawHash = window.location.hash;
  if (!rawHash || rawHash.length < 2) {
    return { handled: false };
  }
  const params = new URLSearchParams(rawHash.slice(1));
  const accessToken = params.get('access_token');
  const expiresInRaw = Number(params.get('expires_in') || 0);
  const expiresIn = Number.isFinite(expiresInRaw) && expiresInRaw > 0 ? expiresInRaw : 3600;
  const scopeRaw = params.get('scope');
  const scopes = scopeRaw ? scopeRaw.split(/\s+/).filter(Boolean) : undefined;
  const oauthError = params.get('error');
  const returnedState = params.get('state');

  if (!accessToken && !oauthError) {
    return { handled: false };
  }

  // Strip the OAuth hash fragment from the URL immediately so tokens never stay in history.
  try {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  } catch {
    window.location.hash = '';
  }

  const expectedState = consumeOAuthState();
  if (!expectedState || returnedState !== expectedState) {
    return {
      handled: true,
      error: 'Sign-in session check did not match. Please try signing in again.',
    };
  }

  if (oauthError) {
    const description = params.get('error_description');
    if (oauthError === 'access_denied') {
      return { handled: true, error: 'Google sign-in was cancelled.' };
    }
    return {
      handled: true,
      error: description || `Google sign-in failed (${oauthError}).`,
    };
  }

  if (!accessToken) {
    return {
      handled: true,
      error: 'Google sign-in returned without an access token. Please try again.',
    };
  }

  return { handled: true, accessToken, expiresIn, scopes };
}

export function initAuth(
  onAuthSuccess?: (user: AuthUser, token: string) => void,
  onAuthFailure?: () => void,
  onAuthError?: (message: string) => void
) {
  let cancelled = false;

  // 1. Handle direct same-tab Google OAuth callback first (bypasses Firebase cross-site iframe).
  const callback = consumeOAuthCallbackFromUrl();
  if (callback.handled) {
    if (callback.accessToken) {
      const token = callback.accessToken;
      cachedAccessToken = token;
      cachedTokenExpiresAt = Date.now() + (callback.expiresIn || 3600) * 1000;
      cachedGrantedScopes = callback.scopes || null;
      markLocalDeckUsed();
      void fetchGoogleUserInfo(token).then((info) => {
        if (cancelled) return;
        cachedUser = info;
        onAuthSuccess?.(info, token);
      });
      return () => {
        cancelled = true;
      };
    }
    if (callback.error) {
      onAuthError?.(callback.error);
    }
    cachedAccessToken = null;
    cachedUser = null;
    onAuthFailure?.();
    return () => {
      cancelled = true;
    };
  }

  // 2. Otherwise track in-memory Firebase popup session.
  const unsubscribe = onAuthStateChanged(auth, (user: User | null) => {
    if (cancelled) return;
    if (cachedAccessToken && cachedUser) {
      onAuthSuccess?.(cachedUser, cachedAccessToken);
      return;
    }
    if (user && cachedAccessToken) {
      const mapped = toAuthUser(user);
      cachedUser = mapped;
      if (mapped.email) saveLastSignedInEmail(mapped.email);
      markLocalDeckUsed();
      onAuthSuccess?.(mapped, cachedAccessToken);
      return;
    }
    if (isSigningIn) {
      return;
    }
    cachedAccessToken = null;
    cachedUser = null;
    onAuthFailure?.();
  });

  return () => {
    cancelled = true;
    unsubscribe();
  };
}

export async function googleSignIn(options?: {
  forceAccountChooser?: boolean;
  forceConsent?: boolean;
}): Promise<{ user: AuthUser; accessToken: string } | null> {
  try {
    isSigningIn = true;
    const provider = createGoogleProvider(options);
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Failed to obtain Google Drive access token');
    }
    cachedAccessToken = credential.accessToken;
    cachedTokenExpiresAt = Date.now() + 3600 * 1000;
    cachedGrantedScopes = null;
    cachedUser = toAuthUser(result.user);
    if (cachedUser.email) saveLastSignedInEmail(cachedUser.email);
    markLocalDeckUsed();
    return { user: cachedUser, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function googleSignInRedirect(options?: {
  forceAccountChooser?: boolean;
  forceConsent?: boolean;
}): Promise<void> {
  const clientId = firebaseConfig.oAuthClientId;
  if (!clientId) {
    throw new Error('Missing Google OAuth client ID configuration.');
  }
  const state = generateRandomState();
  saveOAuthState(state);

  const lastEmail =
    options?.forceAccountChooser || options?.forceConsent ? null : getLastSignedInEmail();
  const scopes = ['openid', 'email', 'profile', ...DRIVE_SCOPES].join(' ');
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: window.location.origin,
    response_type: 'token',
    scope: scopes,
    include_granted_scopes: 'true',
    state,
  });
  if (options?.forceConsent) {
    params.set('prompt', 'consent select_account');
  } else if (lastEmail) {
    params.set('login_hint', lastEmail);
  } else {
    params.set('prompt', 'select_account');
  }

  window.location.assign(`${GOOGLE_AUTH_ENDPOINT}?${params.toString()}`);
}

export async function getAccessToken(): Promise<string | null> {
  if (cachedTokenExpiresAt && Date.now() >= cachedTokenExpiresAt) {
    return null;
  }
  return cachedAccessToken;
}

export function getTokenExpiresAt(): number | null {
  return cachedTokenExpiresAt;
}

export function clearAccessToken(): void {
  cachedAccessToken = null;
  cachedUser = null;
  cachedTokenExpiresAt = null;
  cachedGrantedScopes = null;
}

export async function logout(): Promise<void> {
  cachedAccessToken = null;
  cachedUser = null;
  cachedTokenExpiresAt = null;
  cachedGrantedScopes = null;
  clearLastSignedInEmail();
  consumeOAuthState();
  try {
    await auth.signOut();
  } catch {
    // ignore if session came from direct OAuth rather than Firebase Auth
  }
}
