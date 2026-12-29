import 'dotenv/config';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import { createServer as createViteServer } from 'vite';
import {
  OAUTH_PROVIDERS,
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteSession,
  disconnectProvider,
  getConnectedProviders,
  getProviderToken,
  getRedirectUri,
  isAllowedRequestOrigin,
  isOAuthProviderId,
  isProviderConfigured,
  renderOAuthCallbackHtml,
  saveProviderToken,
  type OAuthProviderId,
} from './server/oauthHelpers.ts';
import {
  fetchInstagramOAuthReport,
  fetchPinterestOAuthReport,
  fetchRedditPublicReport,
  fetchTikTokOAuthReport,
  fetchXOAuthReport,
} from './server/socialFetchers.ts';
import {
  draftGeminiFollowerReply,
  generateGeminiAudienceInsights,
} from './server/geminiService.ts';
import { parseAccountInput } from './src/lib/accountParser.ts';

const app = express();
// Trust Nginx reverse proxy so Secure SameSite=None cookies emit correctly over HTTPS
app.set('trust proxy', 1);
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

// Public discovery endpoint for OAuth provider setup & session status (no secrets returned)
app.get('/api/auth/providers', (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const connectedSet = new Set(getConnectedProviders(sid));
  const providers = (Object.keys(OAUTH_PROVIDERS) as OAuthProviderId[]).map((id) => {
    const cfg = OAUTH_PROVIDERS[id];
    return {
      id: cfg.id,
      name: cfg.name,
      clientIdEnv: cfg.clientIdEnv,
      clientSecretEnv: cfg.clientSecretEnv,
      docsUrl: cfg.docsUrl,
      note: cfg.note,
      configured: isProviderConfigured(id),
      connected: connectedSet.has(id),
    };
  });

  res.json({
    redirectUri: getRedirectUri('/auth/callback'),
    providers,
  });
});

app.get('/api/auth/status', (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const connected = getConnectedProviders(sid);
  res.json({ connected: connected.length > 0, providers: connected });
});

// Start OAuth 2.0 popup flow for a specific provider
app.get('/api/auth/:provider/url', (req, res) => {
  const providerParam = String(req.params['provider'] || '');
  if (!isOAuthProviderId(providerParam)) {
    res.status(400).json({ error: 'Unsupported OAuth provider.' });
    return;
  }

  const cfg = OAUTH_PROVIDERS[providerParam];
  const clientId = process.env[cfg.clientIdEnv]?.trim();
  const clientSecret = process.env[cfg.clientSecretEnv]?.trim();
  if (!clientId || !clientSecret) {
    res.status(400).json({
      error: `${cfg.name} OAuth is not configured yet. Add ${cfg.clientIdEnv} and ${cfg.clientSecretEnv} in Settings > Secrets.`,
    });
    return;
  }

  const { state, nonce, codeChallenge } = createOAuthState(providerParam, Boolean(cfg.usePkce));
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_OPTIONS,
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    redirect_uri: getRedirectUri('/auth/callback'),
    response_type: 'code',
    scope: cfg.scope,
    state,
  });

  if (cfg.useClientKey) {
    params.set('client_key', clientId);
  } else {
    params.set('client_id', clientId);
  }

  if (cfg.usePkce && codeChallenge) {
    params.set('code_challenge', codeChallenge);
    params.set('code_challenge_method', 'S256');
  }

  res.json({ url: `${cfg.authorizeUrl}?${params.toString()}` });
});

// Shared OAuth 2.0 callback handler (registered with and without trailing slash)
app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_OPTIONS);

  const consumed = consumeOAuthState(state, stateNonce);
  if (error || !code || !consumed) {
    res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackHtml(false, consumed?.provider, error || 'Invalid or expired OAuth state.'));
    return;
  }

  const cfg = OAUTH_PROVIDERS[consumed.provider];
  const clientId = process.env[cfg.clientIdEnv]?.trim() || '';
  const clientSecret = process.env[cfg.clientSecretEnv]?.trim() || '';

  try {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
    };

    const bodyParams = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: getRedirectUri('/auth/callback'),
    });

    if (cfg.useClientKey) {
      bodyParams.set('client_key', clientId);
      bodyParams.set('client_secret', clientSecret);
    } else if (cfg.useBasicAuth) {
      const creds = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
      headers['Authorization'] = `Basic ${creds}`;
      bodyParams.set('client_id', clientId);
    } else {
      bodyParams.set('client_id', clientId);
      bodyParams.set('client_secret', clientSecret);
    }

    if (cfg.usePkce && consumed.codeVerifier) {
      bodyParams.set('code_verifier', consumed.codeVerifier);
    }

    const tokenResp = await fetch(cfg.tokenUrl, {
      method: 'POST',
      headers,
      body: bodyParams,
      signal: AbortSignal.timeout(10000),
    });

    const rawText = await tokenResp.text();
    let tokenData: {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };
    try {
      tokenData = JSON.parse(rawText);
    } catch {
      throw new Error('Provider returned an unexpected non-JSON response.');
    }

    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || 'Token exchange failed');
    }

    const existingSid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const newSid = saveProviderToken(
      existingSid,
      consumed.provider,
      tokenData.access_token,
      tokenData.refresh_token,
      tokenData.expires_in,
    );

    res.cookie(SESSION_COOKIE_NAME, newSid, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.type('html').send(renderOAuthCallbackHtml(true, consumed.provider));
  } catch (err) {
    console.error(`OAuth callback error (${consumed.provider}):`, err);
    // Avoid 502/503/504 because the reverse proxy replaces them with warmup pages
    res
      .status(500)
      .type('html')
      .send(renderOAuthCallbackHtml(false, consumed.provider, 'Unable to complete token exchange.'));
  }
});

// Disconnect a single OAuth provider or log out all OAuth sessions
app.post('/api/auth/:provider/disconnect', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const providerParam = String(req.params['provider'] || '');
  if (!isOAuthProviderId(providerParam)) {
    res.status(400).json({ error: 'Unsupported provider.' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  disconnectProvider(sid, providerParam);
  if (getConnectedProviders(sid).length === 0) {
    res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
  }
  res.json({ ok: true });
});

app.post('/api/auth/logout', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  deleteSession(sid);
  res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
  res.json({ ok: true });
});

// Fetch live metrics for an OAuth-linked account
app.get('/api/oauth/:provider/report', async (req, res) => {
  const providerParam = String(req.params['provider'] || '');
  if (!isOAuthProviderId(providerParam)) {
    res.status(400).json({ error: 'Unsupported provider.' });
    return;
  }

  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const tokenEntry = getProviderToken(sid, providerParam);
  if (!tokenEntry) {
    res.status(401).json({ error: `Connect your ${OAUTH_PROVIDERS[providerParam].name} account first.` });
    return;
  }

  try {
    let report;
    if (providerParam === 'instagram') {
      report = await fetchInstagramOAuthReport(tokenEntry.accessToken);
    } else if (providerParam === 'tiktok') {
      report = await fetchTikTokOAuthReport(tokenEntry.accessToken);
    } else if (providerParam === 'pinterest') {
      report = await fetchPinterestOAuthReport(tokenEntry.accessToken);
    } else {
      report = await fetchXOAuthReport(tokenEntry.accessToken);
    }
    res.json(report);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to fetch linked profile metrics.';
    res.status(400).json({ error: message });
  }
});

// Detect & fetch social media account metrics from a link or handle
app.get('/api/lookup', async (req, res) => {
  const requestedPlatform = String(req.query['platform'] || 'auto').toLowerCase();
  const rawInput = String(req.query['input'] || req.query['handle'] || '').trim();
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;

  if (!rawInput) {
    res.status(400).json({ error: 'Paste a social media account link or enter a handle.' });
    return;
  }

  const fallback =
    requestedPlatform === 'instagram' ||
    requestedPlatform === 'tiktok' ||
    requestedPlatform === 'pinterest'
      ? requestedPlatform
      : 'auto';
  const parsed = parseAccountInput(rawInput, fallback);

  if (parsed.unsupportedReason) {
    res.status(400).json({ error: parsed.unsupportedReason });
    return;
  }

  const targetPlatform = parsed.platform || 'instagram';
  const handle = parsed.handle;

  if (!handle) {
    res.status(400).json({ error: 'Could not extract an account handle from that link.' });
    return;
  }

  const labelMap: Record<string, string> = {
    instagram: 'Instagram',
    tiktok: 'TikTok',
    pinterest: 'Pinterest',
    x: 'X',
    youtube: 'YouTube',
    snapchat: 'Snapchat',
    reddit: 'Reddit',
    other: 'This platform',
  };

  try {
    if (
      targetPlatform === 'instagram' ||
      targetPlatform === 'tiktok' ||
      targetPlatform === 'pinterest' ||
      targetPlatform === 'x'
    ) {
      const oauthToken = getProviderToken(sid, targetPlatform)?.accessToken;
      if (oauthToken) {
        const report =
          targetPlatform === 'instagram'
            ? await fetchInstagramOAuthReport(oauthToken)
            : targetPlatform === 'tiktok'
              ? await fetchTikTokOAuthReport(oauthToken)
              : targetPlatform === 'pinterest'
                ? await fetchPinterestOAuthReport(oauthToken)
                : await fetchXOAuthReport(oauthToken);
        res.json(report);
        return;
      }
      const platformLabel = labelMap[targetPlatform] || 'This platform';
      res.status(200).json({
        status: 'requires_oauth',
        platform: targetPlatform,
        handle,
        canonicalUrl: parsed.canonicalUrl || rawInput,
        message: `${platformLabel} restricts unauthenticated public scraping. Connect ${platformLabel} in Connections for live OAuth metrics, or log your current follower count below to save to your CSV list and track daily growth.`,
      });
      return;
    }

    if (targetPlatform === 'reddit') {
      const redditReport = await fetchRedditPublicReport(handle);
      if (redditReport) {
        res.json(redditReport);
        return;
      }
    }

    const platformLabel = labelMap[targetPlatform] || 'This social media account';
    res.status(200).json({
      status: 'requires_oauth',
      platform: targetPlatform,
      handle,
      canonicalUrl: parsed.canonicalUrl || rawInput,
      message: `${platformLabel} link detected. Log your current follower count below to track daily progress, save it to your CSV list, or generate a Gemini growth strategy for this account.`,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to fetch profile metrics right now.';
    res.status(400).json({ error: message });
  }
});

// Gemini-powered organic audience strategy & post ideas
app.post('/api/gemini/insights', async (req, res) => {
  try {
    const body = (req.body || {}) as {
      report?: {
        platform: 'instagram' | 'tiktok' | 'pinterest' | 'x' | 'youtube' | 'snapchat' | 'reddit' | 'other';
        source: 'public_api' | 'oauth';
        handle: string;
        displayName: string;
        bio: string;
        avatarUrl: string;
        profileUrl: string;
        followers: number;
        following: number;
        postsCount: number;
        engagementRate: number;
        avgInteractions: number;
        replyRatio: number;
        followerFollowingRatio: number;
        bestPostingHourLabel: string;
        recentPosts: Array<{
          id: string;
          text: string;
          url: string;
          createdAt: string;
          likes: number;
          reposts: number;
          replies: number;
          quotes: number;
          totalInteractions: number;
          engagementRate: number;
          hasQuestion: boolean;
          charLength: number;
          kind: 'post';
        }>;
        recentFollowers: never[];
        hourlyActivity: never[];
        insights: never[];
        fetchedAt: string;
      };
      accountLink?: string;
      platformHint?: string;
      preferences?: {
        targetDailyFollowers?: number;
        niches?: string[];
        tone?: string;
        dailyMinutes?: number;
      };
    };

    const preferences = {
      targetDailyFollowers: Math.max(1, Math.min(200, Number(body.preferences?.targetDailyFollowers ?? 20))),
      niches: Array.isArray(body.preferences?.niches)
        ? body.preferences.niches.map((n) => String(n).slice(0, 40)).slice(0, 8)
        : [],
      tone: String(body.preferences?.tone || 'conversational').slice(0, 32),
      dailyMinutes: Math.max(15, Math.min(60, Number(body.preferences?.dailyMinutes ?? 30))),
    };

    const result = await generateGeminiAudienceInsights({
      report: body.report,
      accountLink: typeof body.accountLink === 'string' ? body.accountLink.slice(0, 240) : undefined,
      platformHint: typeof body.platformHint === 'string' ? body.platformHint.slice(0, 40) : undefined,
      preferences,
    });
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to generate Gemini insights.';
    res.status(500).json({ error: message });
  }
});

// Gemini-powered genuine conversation opener draft
app.post('/api/gemini/draft-reply', async (req, res) => {
  try {
    const body = (req.body || {}) as {
      platform?: string;
      handle?: string;
      displayName?: string;
      bio?: string;
      tone?: string;
      niches?: string[];
    };
    if (!body.handle) {
      res.status(400).json({ error: 'Account handle is required to draft a reply.' });
      return;
    }

    const result = await draftGeminiFollowerReply({
      platform: String(body.platform || 'social').slice(0, 32),
      handle: String(body.handle).slice(0, 120),
      displayName: String(body.displayName || body.handle).slice(0, 120),
      bio: String(body.bio || '').slice(0, 300),
      tone: String(body.tone || 'conversational').slice(0, 32),
      niches: Array.isArray(body.niches) ? body.niches.map((n) => String(n).slice(0, 40)).slice(0, 8) : [],
    });
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to draft a reply with Gemini.';
    res.status(500).json({ error: message });
  }
});

async function startServer() {
  const port = Number(process.env['PORT'] || 3000);
  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`AudienceGrid server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
