import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Check, Copy, Link2, RefreshCw, Unlink } from 'lucide-react';
import type { OAuthProviderId, OAuthProviderStatus } from '../types/audience';
import { isTrustedOAuthOrigin } from '../lib/growthPlan';

interface ConnectionsViewProps {
  providers: OAuthProviderStatus[];
  redirectUri: string;
  onRefreshStatus: () => void;
  onLoadOAuthReport: (provider: OAuthProviderId) => void;
  loadingProvider: OAuthProviderId | null;
}

export function ConnectionsView({
  providers,
  redirectUri,
  onRefreshStatus,
  onLoadOAuthReport,
  loadingProvider,
}: ConnectionsViewProps) {
  const [connecting, setConnecting] = useState<OAuthProviderId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const popupRef = useRef<Window | null>(null);
  const pollRef = useRef<number | null>(null);

  const stopPolling = () => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(null);
        setError(null);
        onRefreshStatus();
        if (event.data.provider) {
          onLoadOAuthReport(event.data.provider as OAuthProviderId);
        }
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(null);
        setError(event.data.error || 'Account connection failed.');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [onRefreshStatus, onLoadOAuthReport]);

  const handleConnect = async (provider: OAuthProviderId) => {
    setError(null);
    setConnecting(provider);
    try {
      const resp = await fetch(`/api/auth/${encodeURIComponent(provider)}/url`, {
        credentials: 'include',
      });
      const data = (await resp.json()) as { url?: string; error?: string };
      if (!resp.ok || !data.url) {
        throw new Error(data.error || 'Could not start OAuth authorization.');
      }

      const popup = window.open(data.url, 'oauth_popup', 'width=600,height=720');
      if (!popup) {
        setConnecting(null);
        setError('Please allow popups for this site to complete OAuth sign-in.');
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(null);
        onRefreshStatus();
      }, 500);
    } catch (err) {
      setConnecting(null);
      setError(err instanceof Error ? err.message : 'Unable to start connection.');
    }
  };

  const handleDisconnect = async (provider: OAuthProviderId) => {
    setError(null);
    try {
      const resp = await fetch(`/api/auth/${encodeURIComponent(provider)}/disconnect`, {
        method: 'POST',
        credentials: 'include',
      });
      if (!resp.ok) {
        const data = (await resp.json()) as { error?: string };
        throw new Error(data.error || 'Could not disconnect provider.');
      }
      onRefreshStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Disconnect failed.');
    }
  };

  const displayCallbackUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : redirectUri;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(displayCallbackUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable inside restricted iframes
    }
  };

  return (
    <div className="space-y-8">
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-slate-900">Secure OAuth 2.0 account linking</h2>
          <p className="text-sm text-slate-600 max-w-2xl leading-relaxed">
            Tokens are exchanged exclusively on the server and held in an HTTP-only session cookie — never exposed to browser storage or client scripts. Connect Instagram, TikTok, Pinterest, or X to sync live metrics, or log baseline follower counts for any social account from Overview.
          </p>
        </div>

        <div className="pt-2 flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-slate-500 mb-1">Registered callback URL</p>
            <code className="block px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-800 truncate">
              {displayCallbackUrl}
            </code>
          </div>
          <button
            type="button"
            onClick={handleCopy}
            className="sm:mt-5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy URI'}
          </button>
        </div>

        {error ? (
          <div
            role="alert"
            className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800"
          >
            {error}
          </div>
        ) : null}
      </section>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {providers.map((provider) => {
          const isBusy = connecting === provider.id || loadingProvider === provider.id;
          return (
            <div
              key={provider.id}
              className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-5"
            >
              <div className="space-y-2">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="text-base font-semibold text-slate-900">{provider.name}</h3>
                  <span
                    className={`text-xs font-medium ${
                      provider.connected
                        ? 'text-emerald-700'
                        : provider.configured
                          ? 'text-blue-700'
                          : 'text-slate-500'
                    }`}
                  >
                    {provider.connected
                      ? 'Connected'
                      : provider.configured
                        ? 'Ready to link'
                        : 'Keys required'}
                  </span>
                </div>
                <p className="text-sm text-slate-600 leading-relaxed">{provider.note}</p>
                {!provider.configured ? (
                  <p className="text-xs text-slate-500 font-mono pt-1">
                    Secrets: {provider.clientIdEnv} · {provider.clientSecretEnv}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200">
                <a
                  href={provider.docsUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 flex items-center gap-1 whitespace-nowrap"
                >
                  Developer portal
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </a>

                <div className="flex items-center gap-2">
                  {provider.connected ? (
                    <>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onLoadOAuthReport(provider.id)}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                        Sync metrics
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDisconnect(provider.id)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap flex items-center gap-1 cursor-pointer"
                      >
                        <Unlink className="w-3.5 h-3.5" />
                        Disconnect
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy || !provider.configured}
                      onClick={() => handleConnect(provider.id)}
                      className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      {connecting === provider.id ? 'Connecting...' : 'Connect account'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}
