import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowUpRight,
  BookmarkPlus,
  FileSpreadsheet,
  Info,
  Link2,
  Megaphone,
  RefreshCw,
  X,
} from 'lucide-react';
import type {
  AdTargetSeed,
  FetchedAudienceReport,
  GeminiInsightsResult,
  ManualLinkNotice,
  PlatformId,
} from '../types/audience';
import { formatPlatformLabel, parseAccountInput } from '../lib/accountParser';
import { formatCompactNumber, formatRelativeDate } from '../lib/growthPlan';
import { Avatar } from './Avatar';

interface ManualBaselineInput {
  platform: PlatformId;
  handle: string;
  profileUrl: string;
  followers: number;
  following?: number;
  postsCount?: number;
  displayName?: string;
  avatarUrl?: string;
}

type LookupMode = 'auto' | 'instagram' | 'tiktok' | 'pinterest';

interface OverviewViewProps {
  report: FetchedAudienceReport | null;
  loading: boolean;
  error: string | null;
  manualLinkNotice: ManualLinkNotice | null;
  geminiInsights: GeminiInsightsResult | null;
  geminiLoading: boolean;
  geminiError: string | null;
  onLookup: (platform: LookupMode, input: string) => void;
  onSaveManualBaseline: (target: ManualBaselineInput) => void;
  onDismissNotice: () => void;
  onGenerateGemini: (opts?: { accountLink?: string; platformHint?: string }) => void;
  onSaveSnapshot: () => void;
  savingSnapshot: boolean;
  snapshotSavedLabel: string | null;
  onSaveLinkToCsv: (entry: {
    platform: PlatformId;
    handle: string;
    profileUrl: string;
    note: string;
    source: 'lookup' | 'manual';
  }) => void;
  linkSavedToCsvLabel: string | null;
  onPushAdToAccount: (target: AdTargetSeed) => void;
  onOpenPlan: () => void;
  onOpenAudience: () => void;
  onOpenConnections: () => void;
}

const LOOKUP_MODES: Array<{ id: LookupMode; label: string; placeholder: string }> = [
  {
    id: 'auto',
    label: 'Account link',
    placeholder: 'Paste link (Instagram, TikTok, Pinterest, X, YouTube, Snapchat, Reddit, or other)',
  },
  {
    id: 'instagram',
    label: 'Instagram',
    placeholder: 'Instagram link or handle (e.g. natgeo)',
  },
  {
    id: 'tiktok',
    label: 'TikTok',
    placeholder: 'TikTok link or handle (e.g. @khaby.lame)',
  },
  {
    id: 'pinterest',
    label: 'Pinterest',
    placeholder: 'Pinterest link or username (e.g. pinterest)',
  },
];

const SAMPLE_LINKS = [
  { label: 'instagram.com/natgeo', mode: 'auto' as const, value: 'https://www.instagram.com/natgeo/' },
  { label: 'tiktok.com/@khaby.lame', mode: 'auto' as const, value: 'https://www.tiktok.com/@khaby.lame' },
  { label: 'pinterest.com/pinterest', mode: 'auto' as const, value: 'https://www.pinterest.com/pinterest/' },
];

export function OverviewView({
  report,
  loading,
  error,
  manualLinkNotice,
  geminiInsights,
  geminiLoading,
  geminiError,
  onLookup,
  onSaveManualBaseline,
  onDismissNotice,
  onGenerateGemini,
  onSaveSnapshot,
  savingSnapshot,
  snapshotSavedLabel,
  onSaveLinkToCsv,
  linkSavedToCsvLabel,
  onPushAdToAccount,
  onOpenPlan,
  onOpenAudience,
  onOpenConnections,
}: OverviewViewProps) {
  const [mode, setMode] = useState<LookupMode>('auto');
  const [accountInput, setAccountInput] = useState('');
  const [baselineFollowers, setBaselineFollowers] = useState('');
  const [baselineFollowing, setBaselineFollowing] = useState('');
  const [baselineError, setBaselineError] = useState<string | null>(null);
  const hasPostMetrics = Boolean(report && report.recentPosts.length > 0);
  const isStatsLimited = Boolean(report?.statsLimited);

  const activeModeMeta = LOOKUP_MODES.find((p) => p.id === mode) || LOOKUP_MODES[0];
  const parsedPreview = accountInput.trim() ? parseAccountInput(accountInput, mode) : null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountInput.trim()) return;
    onLookup(mode, accountInput.trim());
  };

  const submitBaseline = (
    e: React.FormEvent,
    target: {
      platform: PlatformId;
      handle: string;
      profileUrl: string;
      displayName?: string;
      avatarUrl?: string;
    },
  ) => {
    e.preventDefault();
    const cleanedFollowers = baselineFollowers.replace(/,/g, '').trim();
    const parsedFollowers = Number(cleanedFollowers);
    if (!cleanedFollowers || !Number.isFinite(parsedFollowers) || parsedFollowers < 0) {
      setBaselineError('Enter your current follower count as a number (e.g. 1240).');
      return;
    }
    const cleanedFollowing = baselineFollowing.replace(/,/g, '').trim();
    const parsedFollowing = cleanedFollowing ? Number(cleanedFollowing) : 0;
    if (cleanedFollowing && (!Number.isFinite(parsedFollowing) || parsedFollowing < 0)) {
      setBaselineError('Following count must be zero or a positive number.');
      return;
    }
    setBaselineError(null);
    onSaveManualBaseline({
      platform: target.platform,
      handle: target.handle,
      profileUrl: target.profileUrl,
      followers: Math.round(parsedFollowers),
      following: Math.round(parsedFollowing),
      displayName: target.displayName,
      avatarUrl: target.avatarUrl,
    });
    setBaselineFollowers('');
    setBaselineFollowing('');
  };

  const engagementChartData = report
    ? report.recentPosts
        .slice(0, 10)
        .reverse()
        .map((p, idx) => ({
          name: `#${idx + 1}`,
          likes: p.likes,
          reposts: p.reposts,
          replies: p.replies,
        }))
    : [];

  return (
    <div className="space-y-8">
      {/* Add or Track Social Media Account Link */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-slate-900">Track social media account link</h2>
            <p className="text-sm text-slate-600 max-w-2xl">
              Paste an Instagram, TikTok, Pinterest, X, YouTube, Snapchat, Reddit, or other social media URL to sync metrics, log real follower baselines, save links to CSV, or generate a Gemini growth strategy.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start lg:self-auto shrink-0 overflow-x-auto max-w-full">
            {LOOKUP_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === m.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Link2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={accountInput}
              onChange={(e) => setAccountInput(e.target.value)}
              placeholder={activeModeMeta.placeholder}
              aria-label="Social media account link or handle"
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-700 focus:outline-none transition-colors"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !accountInput.trim()}
            className="px-5 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-2 cursor-pointer"
          >
            {loading ? <RefreshCw className="w-4 h-4 animate-spin" /> : null}
            {loading ? 'Checking...' : 'Load account'}
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
          {parsedPreview && parsedPreview.platform && parsedPreview.handle && !parsedPreview.unsupportedReason ? (
            <span className="font-mono text-slate-700">
              Detected: {formatPlatformLabel(parsedPreview.platform)} · @{parsedPreview.handle}
            </span>
          ) : (
            <>
              <span>Try example link:</span>
              {SAMPLE_LINKS.map((sample) => (
                <button
                  key={sample.value}
                  type="button"
                  onClick={() => {
                    setMode(sample.mode);
                    setAccountInput(sample.value);
                    onLookup(sample.mode, sample.value);
                  }}
                  className="font-mono text-blue-700 hover:text-blue-900 underline underline-offset-2 cursor-pointer whitespace-nowrap"
                >
                  {sample.label}
                </button>
              ))}
            </>
          )}
        </div>

        {manualLinkNotice ? (
          <div className="p-5 rounded-lg bg-slate-50 border border-slate-200 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <Info className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <h3 className="text-sm font-semibold text-slate-900">
                      {formatPlatformLabel(manualLinkNotice.platform)} account detected
                    </h3>
                    <span className="text-xs font-mono text-slate-500">
                      @{manualLinkNotice.handle}
                    </span>
                    {manualLinkNotice.canonicalUrl ? (
                      <a
                        href={manualLinkNotice.canonicalUrl}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="text-xs text-blue-700 hover:text-blue-900 inline-flex items-center gap-0.5"
                      >
                        Open profile
                        <ArrowUpRight className="w-3 h-3" />
                      </a>
                    ) : null}
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
                    {manualLinkNotice.message}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onDismissNotice}
                aria-label="Dismiss account notice"
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) =>
                submitBaseline(e, {
                  platform: manualLinkNotice.platform,
                  handle: manualLinkNotice.handle,
                  profileUrl: manualLinkNotice.canonicalUrl,
                })
              }
              className="flex flex-col sm:flex-row sm:items-end gap-3 pt-1"
            >
              <div className="space-y-1 flex-1 max-w-[220px]">
                <label
                  htmlFor="manual-baseline-followers"
                  className="block text-xs font-medium text-slate-700"
                >
                  Current follower count
                </label>
                <input
                  id="manual-baseline-followers"
                  type="text"
                  inputMode="numeric"
                  value={baselineFollowers}
                  onChange={(e) => setBaselineFollowers(e.target.value)}
                  placeholder="e.g. 1240"
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
                />
              </div>
              <div className="space-y-1 flex-1 max-w-[180px]">
                <label
                  htmlFor="manual-baseline-following"
                  className="block text-xs font-medium text-slate-700"
                >
                  Following (optional)
                </label>
                <input
                  id="manual-baseline-following"
                  type="text"
                  inputMode="numeric"
                  value={baselineFollowing}
                  onChange={(e) => setBaselineFollowing(e.target.value)}
                  placeholder="e.g. 320"
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={savingSnapshot}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {savingSnapshot ? 'Saving...' : 'Save baseline & track'}
              </button>
            </form>

            {baselineError ? (
              <p className="text-xs text-red-700">{baselineError}</p>
            ) : null}

            <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-200">
              <button
                type="button"
                disabled={geminiLoading}
                onClick={() =>
                  onGenerateGemini({
                    accountLink: manualLinkNotice.canonicalUrl,
                    platformHint: formatPlatformLabel(manualLinkNotice.platform),
                  })
                }
                className="px-3 py-1.5 text-xs font-medium text-blue-800 bg-white border border-blue-200 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
              >
                {geminiLoading ? 'Generating strategy...' : 'Build Gemini strategy for this link'}
              </button>
              <button
                type="button"
                onClick={() =>
                  onPushAdToAccount({
                    platform: manualLinkNotice.platform,
                    handle: manualLinkNotice.handle,
                    profileUrl: manualLinkNotice.canonicalUrl,
                  })
                }
                className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Megaphone className="w-3.5 h-3.5" />
                Push ad to this account
              </button>
              <button
                type="button"
                onClick={() =>
                  onSaveLinkToCsv({
                    platform: manualLinkNotice.platform,
                    handle: manualLinkNotice.handle,
                    profileUrl: manualLinkNotice.canonicalUrl,
                    note: `Saved from ${formatPlatformLabel(manualLinkNotice.platform)} link lookup`,
                    source: 'lookup',
                  })
                }
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                {linkSavedToCsvLabel || 'Save to CSV list'}
              </button>
              {(manualLinkNotice.platform === 'instagram' ||
                manualLinkNotice.platform === 'tiktok' ||
                manualLinkNotice.platform === 'pinterest' ||
                manualLinkNotice.platform === 'x') ? (
                <button
                  type="button"
                  onClick={onOpenConnections}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                >
                  Connect via OAuth
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {error ? (
          <div
            role="alert"
            className="p-4 rounded-lg bg-red-50 border border-red-200 text-sm text-red-900"
          >
            <p>{error}</p>
          </div>
        ) : null}
      </section>

      {/* Loading skeleton */}
      {loading && !report ? (
        <div className="space-y-6 animate-pulse">
          <div className="h-24 bg-white border border-slate-200 rounded-xl" />
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-28 bg-white border border-slate-200 rounded-xl" />
            ))}
          </div>
          <div className="h-72 bg-white border border-slate-200 rounded-xl" />
        </div>
      ) : null}

      {/* Empty state */}
      {!loading && !report ? (
        <section className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-4">
          <h3 className="text-base font-semibold text-slate-900">No social account loaded yet</h3>
          <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
            Paste an Instagram, TikTok, Pinterest, X, YouTube, Snapchat, Reddit, or other social media link above, or connect Instagram, TikTok, Pinterest, or X in Connections to sync live metrics.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => {
                setAccountInput('https://www.instagram.com/natgeo/');
                onLookup('auto', 'https://www.instagram.com/natgeo/');
              }}
              className="px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Add Instagram link
            </button>
            <button
              type="button"
              onClick={onOpenConnections}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Open OAuth Connections
            </button>
          </div>
        </section>
      ) : null}

      {/* Populated report */}
      {report ? (
        <>
          {/* Active Profile Header Strip */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="flex items-start gap-4 min-w-0">
              <Avatar
                src={report.avatarUrl}
                alt={`${report.displayName} avatar`}
                name={report.displayName}
                size="lg"
              />
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                  <h2 className="text-xl font-bold text-slate-900 truncate">{report.displayName}</h2>
                  <span className="text-sm font-mono text-slate-500">@{report.handle}</span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                  <span>{formatPlatformLabel(report.platform)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{report.source === 'oauth' ? 'Linked OAuth session' : 'Tracked social account'}</span>
                  <span aria-hidden="true">·</span>
                  <span>Updated {formatRelativeDate(report.fetchedAt)}</span>
                </div>
                {report.bio ? (
                  <p className="text-sm text-slate-600 line-clamp-2 max-w-2xl pt-0.5">{report.bio}</p>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() =>
                  onPushAdToAccount({
                    platform: report.platform,
                    handle: report.handle,
                    profileUrl: report.profileUrl,
                    displayName: report.displayName,
                  })
                }
                className="px-3.5 py-2 text-xs font-medium text-blue-800 bg-white border border-blue-200 hover:bg-blue-50 rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer"
              >
                <Megaphone className="w-3.5 h-3.5" />
                Push ad to account
              </button>
              <button
                type="button"
                onClick={() =>
                  onSaveLinkToCsv({
                    platform: report.platform,
                    handle: report.handle,
                    profileUrl: report.profileUrl,
                    note: `Saved from ${formatPlatformLabel(report.platform)} lookup`,
                    source: 'lookup',
                  })
                }
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                {linkSavedToCsvLabel || 'Save to CSV list'}
              </button>
              <button
                type="button"
                onClick={onSaveSnapshot}
                disabled={savingSnapshot}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                {snapshotSavedLabel || (savingSnapshot ? 'Saving...' : 'Save snapshot')}
              </button>
              <button
                type="button"
                onClick={onOpenPlan}
                className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                Open daily plan
              </button>
              {report.profileUrl ? (
                <a
                  href={report.profileUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap flex items-center gap-1"
                >
                  Profile
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </a>
              ) : null}
            </div>
          </section>

          {/* Limited baseline inline entry */}
          {isStatsLimited ? (
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-start gap-2.5">
                <Info className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Log your real {formatPlatformLabel(report.platform)} follower count
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
                    {report.followersNote ||
                      'Enter your current follower count below to save real snapshots and track daily growth.'}
                  </p>
                </div>
              </div>
              <form
                onSubmit={(e) =>
                  submitBaseline(e, {
                    platform: report.platform,
                    handle: report.handle,
                    profileUrl: report.profileUrl,
                    displayName: report.displayName,
                    avatarUrl: report.avatarUrl,
                  })
                }
                className="flex flex-col sm:flex-row sm:items-end gap-3"
              >
                <div className="space-y-1 flex-1 max-w-[220px]">
                  <label
                    htmlFor="oauth-baseline-followers"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Current followers
                  </label>
                  <input
                    id="oauth-baseline-followers"
                    type="text"
                    inputMode="numeric"
                    value={baselineFollowers}
                    onChange={(e) => setBaselineFollowers(e.target.value)}
                    placeholder="e.g. 1250"
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-700 focus:outline-none"
                  />
                </div>
                <div className="space-y-1 flex-1 max-w-[180px]">
                  <label
                    htmlFor="oauth-baseline-following"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Following (optional)
                  </label>
                  <input
                    id="oauth-baseline-following"
                    type="text"
                    inputMode="numeric"
                    value={baselineFollowing}
                    onChange={(e) => setBaselineFollowing(e.target.value)}
                    placeholder="e.g. 420"
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-700 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingSnapshot}
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {savingSnapshot ? 'Saving...' : 'Save baseline'}
                </button>
              </form>
              {baselineError ? (
                <p className="text-xs text-red-700">{baselineError}</p>
              ) : null}
            </section>
          ) : null}

          {/* 4-column Tabular KPI Strip */}
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
            <div className="p-5 space-y-1.5">
              <p className="text-xs font-medium text-slate-500">Real followers</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                {isStatsLimited ? '—' : formatCompactNumber(report.followers)}
              </p>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                {isStatsLimited
                  ? 'Manual baseline'
                  : report.following > 0
                    ? `${formatCompactNumber(report.following)} following · ${report.followerFollowingRatio}x ratio`
                    : report.followersNote || 'Tracked baseline'}
              </p>
            </div>

            <div className="p-5 space-y-1.5">
              <p className="text-xs font-medium text-slate-500">Engagement rate</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                {hasPostMetrics && !isStatsLimited ? `${report.engagementRate.toFixed(2)}%` : '—'}
              </p>
              <p className="text-xs text-slate-500">
                {isStatsLimited && hasPostMetrics
                  ? 'Requires follower count'
                  : hasPostMetrics
                    ? `Across ${report.recentPosts.length} recent posts`
                    : 'No post metrics synced'}
              </p>
            </div>

            <div className="p-5 space-y-1.5">
              <p className="text-xs font-medium text-slate-500">Avg interactions / post</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                {hasPostMetrics ? report.avgInteractions.toLocaleString() : '—'}
              </p>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                {hasPostMetrics
                  ? `${Math.round(report.replyRatio * 100)}% comment share`
                  : 'Connect OAuth for posts'}
              </p>
            </div>

            <div className="p-5 space-y-1.5">
              <p className="text-xs font-medium text-slate-500">Peak activity window</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                {hasPostMetrics && report.bestPostingHourLabel !== '—'
                  ? `${report.bestPostingHourLabel} UTC`
                  : '—'}
              </p>
              <p className="text-xs text-slate-500">
                {report.postsCount > 0
                  ? `${formatCompactNumber(report.postsCount)} total published posts`
                  : 'Use daily plan cadence'}
              </p>
            </div>
          </section>

          {/* Charts Row */}
          {report.recentPosts.length > 0 ? (
            <section className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">
              <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-4">
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">Recent post interactions</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Likes, shares, and comments per post
                    </p>
                  </div>
                  <span className="text-xs text-slate-500 font-mono">Oldest → Latest</span>
                </div>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={engagementChartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="name" tick={{ fill: '#64748b', fontSize: 12 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fill: '#64748b', fontSize: 12 }} axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#ffffff',
                          border: '1px solid #e2e8f0',
                          borderRadius: '8px',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="likes" name="Likes" stackId="a" fill="#1d4ed8" />
                      <Bar dataKey="reposts" name="Shares" stackId="a" fill="#64748b" />
                      <Bar dataKey="replies" name="Comments" stackId="a" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-4">
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">Average interactions by UTC window</h3>
                    <p className="text-xs text-slate-500 mt-0.5">Derived from fetched publish timestamps</p>
                  </div>
                  <span className="text-xs font-mono text-blue-700">Peak: {report.bestPostingHourLabel}</span>
                </div>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={report.hourlyActivity} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="hourLabel" tick={{ fill: '#64748b', fontSize: 12 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fill: '#64748b', fontSize: 12 }} axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#ffffff',
                          border: '1px solid #e2e8f0',
                          borderRadius: '8px',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="avgInteractions" name="Avg interactions" fill="#0f172a" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </section>
          ) : null}

          {/* Actionable Organic Growth Insights */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Actionable organic growth insights</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Computed from this social account's signals and growth target
                </p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={onOpenAudience}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap cursor-pointer"
                >
                  Open follow queue
                </button>
                <button
                  type="button"
                  disabled={geminiLoading}
                  onClick={() => onGenerateGemini()}
                  className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer"
                >
                  {geminiLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : null}
                  {geminiLoading ? 'Analyzing with Gemini...' : geminiInsights ? 'Refresh Gemini strategy' : 'Analyze with Gemini'}
                </button>
              </div>
            </div>
            <div className="divide-y divide-slate-200">
              {report.insights.map((insight, index) => (
                <div
                  key={insight.id}
                  className="px-6 py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="space-y-1 max-w-3xl">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono tabular-nums">0{index + 1}.</span>
                      <span>
                        {insight.priority === 'high'
                          ? 'High leverage'
                          : insight.priority === 'medium'
                            ? 'Recommended'
                            : 'Steady habit'}
                      </span>
                    </div>
                    <h4 className="text-sm font-semibold text-slate-900">{insight.title}</h4>
                    <p className="text-sm text-slate-600 leading-relaxed">{insight.detail}</p>
                  </div>
                  <div className="sm:text-right shrink-0 space-y-0.5">
                    <p className="text-xs text-slate-500">{insight.metricLabel}</p>
                    <p className="text-sm font-semibold font-mono tabular-nums text-slate-900">
                      {insight.metricValue}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </>
      ) : null}

      {/* Gemini Growth Strategy Section */}
      {geminiError ? (
        <div role="alert" className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
          {geminiError}
        </div>
      ) : null}

      {geminiInsights ? (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-baseline justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Gemini audience strategy</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Tailored to your growth preferences · Generated {formatRelativeDate(geminiInsights.generatedAt)}
              </p>
            </div>
          </div>

          <div className="p-6 space-y-6">
            <p className="text-sm text-slate-800 leading-relaxed max-w-3xl">{geminiInsights.summary}</p>

            {geminiInsights.insights.length > 0 ? (
              <div className="space-y-3">
                <h4 className="text-xs font-semibold text-slate-500">Prioritized recommendations</h4>
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                  {geminiInsights.insights.map((item, idx) => (
                    <div key={idx} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 bg-white">
                      <div className="space-y-1 max-w-2xl">
                        <div className="text-xs text-slate-500 font-mono">
                          0{idx + 1}. {item.priority === 'high' ? 'High leverage' : item.priority === 'medium' ? 'Recommended' : 'Steady'}
                        </div>
                        <div className="text-sm font-semibold text-slate-900">{item.title}</div>
                        <p className="text-sm text-slate-600 leading-relaxed">{item.detail}</p>
                      </div>
                      <span className="text-xs font-medium text-blue-700 sm:text-right shrink-0">
                        {item.expectedImpact}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {geminiInsights.contentIdeas.length > 0 ? (
              <div className="space-y-3">
                <h4 className="text-xs font-semibold text-slate-500">Post ideas for your daily cadence</h4>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {geminiInsights.contentIdeas.map((idea, idx) => (
                    <div key={idx} className="p-4 border border-slate-200 rounded-lg bg-slate-50/50 space-y-1.5">
                      <div className="text-xs font-medium text-slate-500">{idea.format}</div>
                      <div className="text-sm font-semibold text-slate-900 leading-snug">{idea.hook}</div>
                      <p className="text-xs text-slate-600 leading-relaxed">{idea.whyItWorks}</p>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {geminiInsights.replyTemplates.length > 0 ? (
              <div className="space-y-2.5">
                <h4 className="text-xs font-semibold text-slate-500">Authentic comment frameworks</h4>
                <div className="space-y-2">
                  {geminiInsights.replyTemplates.map((tpl, idx) => (
                    <div key={idx} className="px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700">
                      {tpl}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* Content Performance Table */}
      {report && report.recentPosts.length > 0 ? (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">Fetched post performance</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                  <th className="py-3 px-6">Content</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Likes</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Shares</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Comments</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Eng. rate</th>
                  <th className="py-3 px-6 text-right whitespace-nowrap">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {report.recentPosts.slice(0, 12).map((post) => (
                  <tr key={post.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-6 max-w-md">
                      <div className="flex items-start gap-2">
                        <span className="text-slate-800 line-clamp-2 leading-snug">{post.text}</span>
                        {post.url ? (
                          <a
                            href={post.url}
                            target="_blank"
                            rel="noreferrer noopener"
                            aria-label="Open post on platform"
                            className="text-slate-400 hover:text-blue-700 shrink-0 mt-0.5"
                          >
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </a>
                        ) : null}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {post.likes.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {post.reposts.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {post.replies.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 font-medium">
                      {post.engagementRate.toFixed(2)}%
                    </td>
                    <td className="py-3 px-6 text-right text-xs text-slate-500 whitespace-nowrap font-mono">
                      {formatRelativeDate(post.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
