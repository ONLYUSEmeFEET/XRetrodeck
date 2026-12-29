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
const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_USERINFO_ENDPOINT = 'https://www.googleapis.com/oauth2/v3/userinfo';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of DRIVE_SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({
  prompt: 'select_account',
});

let isSigningIn = false;
let cachedAccessToken: string | null = null;
let cachedUser: AuthUser | null = null;
let cachedTokenExpiresAt: number | null = null;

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
    const res = await fetch(GOOGLE_USERINFO_ENDPOINT, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) {
      return { email: null, displayName: null, photoURL: null };
    }
    const data = await res.json();
    return {
      email: typeof data.email === 'string' ? data.email : null,
      displayName: typeof data.name === 'string' ? data.name : null,
      photoURL: typeof data.picture === 'string' ? data.picture : null,
    };
  } catch {
    return { email: null, displayName: null, photoURL: null };
  }
}

function consumeOAuthCallbackFromUrl(): {
  handled: boolean;
  accessToken?: string;
  expiresIn?: number;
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

  return { handled: true, accessToken, expiresIn };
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

export async function googleSignIn(): Promise<{ user: AuthUser; accessToken: string } | null> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Failed to obtain Google Drive access token');
    }
    cachedAccessToken = credential.accessToken;
    cachedUser = toAuthUser(result.user);
    return { user: cachedUser, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function googleSignInRedirect(): Promise<void> {
  const clientId = firebaseConfig.oAuthClientId;
  if (!clientId) {
    throw new Error('Missing Google OAuth client ID configuration.');
  }
  const state = generateRandomState();
  saveOAuthState(state);

  const scopes = ['openid', 'email', 'profile', ...DRIVE_SCOPES].join(' ');
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: window.location.origin,
    response_type: 'token',
    scope: scopes,
    include_granted_scopes: 'true',
    prompt: 'select_account',
    state,
  });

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
}

export async function logout(): Promise<void> {
  cachedAccessToken = null;
  cachedUser = null;
  cachedTokenExpiresAt = null;
  consumeOAuthState();
  try {
    await auth.signOut();
  } catch {
    // ignore if session came from direct OAuth rather than Firebase Auth
  }
}
