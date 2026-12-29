import crypto from 'node:crypto';

export type OAuthProviderId = 'instagram' | 'tiktok' | 'pinterest' | 'x';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SESSIONS = 5000;

interface PendingStateEntry {
  provider: OAuthProviderId;
  nonceHash: string;
  codeVerifier?: string;
  expiresAt: number;
}

export interface ProviderTokenEntry {
  provider: OAuthProviderId;
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
  connectedAt: string;
}

interface SessionEntry {
  tokens: Partial<Record<OAuthProviderId, ProviderTokenEntry>>;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __cadenceOAuthPendingStates?: Map<string, PendingStateEntry>;
  __cadenceOAuthSessions?: Map<string, SessionEntry>;
};

const pendingStates = (globalStore.__cadenceOAuthPendingStates ??= new Map());
const sessions = (globalStore.__cadenceOAuthSessions ??= new Map());

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'oauth_session';

export interface OAuthProviderConfig {
  id: OAuthProviderId;
  name: string;
  clientIdEnv: string;
  clientSecretEnv: string;
  authorizeUrl: string;
  tokenUrl: string;
  scope: string;
  usePkce?: boolean;
  useBasicAuth?: boolean;
  useClientKey?: boolean;
  docsUrl: string;
  note: string;
}

export const OAUTH_PROVIDERS: Record<OAuthProviderId, OAuthProviderConfig> = {
  instagram: {
    id: 'instagram',
    name: 'Instagram',
    clientIdEnv: 'INSTAGRAM_CLIENT_ID',
    clientSecretEnv: 'INSTAGRAM_CLIENT_SECRET',
    authorizeUrl: 'https://www.instagram.com/oauth/authorize',
    tokenUrl: 'https://api.instagram.com/oauth/access_token',
    scope: 'instagram_business_basic',
    docsUrl: 'https://developers.facebook.com/apps/',
    note: 'Reads Instagram Professional profile totals and recent media engagement.',
  },
  tiktok: {
    id: 'tiktok',
    name: 'TikTok',
    clientIdEnv: 'TIKTOK_CLIENT_ID',
    clientSecretEnv: 'TIKTOK_CLIENT_SECRET',
    authorizeUrl: 'https://www.tiktok.com/v2/auth/authorize/',
    tokenUrl: 'https://open.tiktokapis.com/v2/oauth/token/',
    scope: 'user.info.basic,user.info.profile,user.info.stats,video.list',
    useClientKey: true,
    docsUrl: 'https://developers.tiktok.com/apps/',
    note: 'Reads follower counts, likes, and recent video performance via TikTok Display API v2.',
  },
  pinterest: {
    id: 'pinterest',
    name: 'Pinterest',
    clientIdEnv: 'PINTEREST_CLIENT_ID',
    clientSecretEnv: 'PINTEREST_CLIENT_SECRET',
    authorizeUrl: 'https://www.pinterest.com/oauth/',
    tokenUrl: 'https://api.pinterest.com/v5/oauth/token',
    scope: 'user_accounts:read,pins:read',
    useBasicAuth: true,
    docsUrl: 'https://developers.pinterest.com/apps/',
    note: 'Reads account followers, monthly pin metrics, and recent published pins.',
  },
  x: {
    id: 'x',
    name: 'X (Twitter)',
    clientIdEnv: 'X_CLIENT_ID',
    clientSecretEnv: 'X_CLIENT_SECRET',
    authorizeUrl: 'https://x.com/i/oauth2/authorize',
    tokenUrl: 'https://api.x.com/2/oauth2/token',
    scope: 'tweet.read users.read offline.access',
    usePkce: true,
    useBasicAuth: true,
    docsUrl: 'https://developer.x.com/en/portal/dashboard',
    note: 'Reads your own profile metrics and recent posts via OAuth 2.0 PKCE.',
  },
};

export function isOAuthProviderId(value: string): value is OAuthProviderId {
  return Object.prototype.hasOwnProperty.call(OAUTH_PROVIDERS, value);
}

export function isProviderConfigured(provider: OAuthProviderId): boolean {
  const cfg = OAUTH_PROVIDERS[provider];
  return Boolean(process.env[cfg.clientIdEnv]?.trim() && process.env[cfg.clientSecretEnv]?.trim());
}

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  try {
    return originHeader === getExpectedOrigin();
  } catch {
    return false;
  }
}

export function getRedirectUri(callbackPath = '/auth/callback'): string {
  return `${getAppUrl()}${callbackPath}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function toBase64Url(buffer: Buffer): string {
  return buffer.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function createOAuthState(
  provider: OAuthProviderId,
  usePkce = false,
): { state: string; nonce: string; codeVerifier?: string; codeChallenge?: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }

  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  let codeVerifier: string | undefined;
  let codeChallenge: string | undefined;
  if (usePkce) {
    codeVerifier = toBase64Url(crypto.randomBytes(32));
    codeChallenge = toBase64Url(crypto.createHash('sha256').update(codeVerifier).digest());
  }

  pendingStates.set(state, {
    provider,
    nonceHash: sha256Hex(nonce),
    codeVerifier,
    expiresAt: now + STATE_TTL_MS,
  });

  return { state, nonce, codeVerifier, codeChallenge };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
): { provider: OAuthProviderId; codeVerifier?: string } | null {
  if (!incomingState || !cookieNonce) return null;
  const entry = pendingStates.get(incomingState);
  if (!entry) return null;
  pendingStates.delete(incomingState); // Single-use
  if (entry.expiresAt <= Date.now()) return null;

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  if (expectedBuf.length !== actualBuf.length) return null;
  if (!crypto.timingSafeEqual(expectedBuf, actualBuf)) return null;

  return { provider: entry.provider, codeVerifier: entry.codeVerifier };
}

export function saveProviderToken(
  existingSessionId: string | undefined,
  provider: OAuthProviderId,
  accessToken: string,
  refreshToken?: string,
  expiresInSeconds?: number,
): string {
  const now = Date.now();
  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }

  const sessionId =
    existingSessionId && /^[a-f0-9]{64}$/.test(existingSessionId) && sessions.has(existingSessionId)
      ? existingSessionId
      : crypto.randomBytes(32).toString('hex');

  const current = sessions.get(sessionId) ?? { tokens: {}, expiresAt: now + SESSION_TTL_MS };
  current.tokens[provider] = {
    provider,
    accessToken,
    refreshToken,
    expiresAt: expiresInSeconds ? now + expiresInSeconds * 1000 : undefined,
    connectedAt: new Date().toISOString(),
  };
  current.expiresAt = now + SESSION_TTL_MS;
  sessions.set(sessionId, current);
  return sessionId;
}

export function getProviderToken(
  sessionId: string | undefined,
  provider: OAuthProviderId,
): ProviderTokenEntry | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry.tokens[provider] ?? null;
}

export function getConnectedProviders(sessionId: string | undefined): OAuthProviderId[] {
  if (!sessionId) return [];
  const entry = sessions.get(sessionId);
  if (!entry) return [];
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return [];
  }
  return (Object.keys(entry.tokens) as OAuthProviderId[]).filter((key) => Boolean(entry.tokens[key]));
}

export function disconnectProvider(sessionId: string | undefined, provider: OAuthProviderId): void {
  if (!sessionId) return;
  const entry = sessions.get(sessionId);
  if (!entry) return;
  delete entry.tokens[provider];
  if (Object.keys(entry.tokens).length === 0) {
    sessions.delete(sessionId);
  }
}

export function deleteSession(sessionId: string | undefined): void {
  if (sessionId) sessions.delete(sessionId);
}

export function renderOAuthCallbackHtml(
  success: boolean,
  provider?: OAuthProviderId,
  errorMessage?: string,
): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS', provider }
    : { type: 'OAUTH_AUTH_ERROR', provider, error: errorMessage || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Account connected successfully. This window will close automatically.'
    : 'Connection could not be completed. You can close this window and try again.';

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>AudienceGrid — Account Connection</title></head>
  <body style="font-family:system-ui,-apple-system,sans-serif;padding:32px;color:#0f172a;background:#f8fafc;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p style="font-size:14px;line-height:1.5;">${statusText}</p>
  </body>
</html>`;
}
