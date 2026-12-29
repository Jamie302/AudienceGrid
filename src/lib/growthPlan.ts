import type { DailyActionItem, FetchedAudienceReport, GrowthPreferences } from '../types/audience';

export function getTodayKey(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isTrustedOAuthOrigin(origin: string): boolean {
  return origin === window.location.origin;
}

export function buildDailyActionPlan(
  report: FetchedAudienceReport | null,
  prefs: GrowthPreferences,
): DailyActionItem[] {
  const primaryNiche = prefs.niches[0] || 'your core topic';
  const secondaryNiche = prefs.niches[1] || 'adjacent creators';
  const target = prefs.targetDailyFollowers;
  const peakHour = report?.bestPostingHourLabel || '12 PM';
  const platformNameMap: Record<string, string> = {
    instagram: 'Instagram',
    tiktok: 'TikTok',
    pinterest: 'Pinterest',
    x: 'X',
    youtube: 'YouTube',
    snapchat: 'Snapchat',
    reddit: 'Reddit',
    other: 'Social media',
  };
  const platformName =
    platformNameMap[report?.platform || prefs.focusPlatform] || 'Instagram';

  const replyQuota = Math.max(4, Math.round(prefs.dailyMinutes / 3));
  const peerQuota = Math.max(3, Math.round(target / 4));
  const topPost = report?.recentPosts
    ? [...report.recentPosts].sort((a, b) => b.totalInteractions - a.totalInteractions)[0]
    : undefined;

  const tonePrompt =
    prefs.tone === 'analytical'
      ? 'Include one concrete metric, benchmark, or lesson learned.'
      : prefs.tone === 'educational'
        ? 'Break down one step-by-step takeaway readers can bookmark.'
        : prefs.tone === 'storytelling'
          ? 'Open with a brief real moment before sharing the takeaway.'
          : 'Write in plain first-person voice and end with a genuine question.';

  return [
    {
      id: 'reply-active-threads',
      category: 'Reply',
      title: `Leave ${replyQuota} thoughtful replies on active ${primaryNiche} threads`,
      description: `Focus on posts under 2 hours old from accounts with active comment sections. ${tonePrompt}`,
      expectedReachImpact: `Supports +${Math.max(4, Math.round(target * 0.35))} profile visits/day`,
      estimatedMinutes: Math.max(8, Math.round(prefs.dailyMinutes * 0.35)),
      outboundUrl: report?.profileUrl || undefined,
      outboundLabel: report ? `Open ${platformName}` : undefined,
    },
    {
      id: 'publish-peak-post',
      category: 'Publish',
      title: `Publish 1 flagship post around ${peakHour} UTC`,
      description: topPost
        ? `Build on the momentum of "${topPost.text.slice(0, 68)}${topPost.text.length > 68 ? '...' : ''}". ${tonePrompt}`
        : `Ship one focused post about ${primaryNiche} designed to invite replies. ${tonePrompt}`,
      expectedReachImpact: `Supports +${Math.max(5, Math.round(target * 0.3))} followers/day`,
      estimatedMinutes: Math.max(6, Math.round(prefs.dailyMinutes * 0.25)),
      outboundUrl: topPost?.url || undefined,
      outboundLabel: topPost?.url ? 'Review top item' : undefined,
    },
    {
      id: 'welcome-recent-followers',
      category: 'Connect',
      title: `Review and engage ${peerQuota} real followers or peers in ${secondaryNiche}`,
      description:
        report && report.recentFollowers.length > 0
          ? `Open ${report.recentFollowers.slice(0, 3).map((f) => `@${f.handle}`).join(', ')} (or others in your Audience list) and reply naturally to something they shared.`
          : `Check your newest notifications and reply personally to genuine commenters so warm followers stay active.`,
      expectedReachImpact: `Higher repeat engagement`,
      estimatedMinutes: Math.max(5, Math.round(prefs.dailyMinutes * 0.2)),
    },
    {
      id: 'reply-to-comments',
      category: 'Reply',
      title: 'Respond to every comment within 45 minutes of publishing',
      description:
        'Early back-and-forth conversations signal relevance to ranking feeds and double the chance a reader clicks through to follow.',
      expectedReachImpact: `Supports +${Math.max(2, Math.round(target * 0.15))} followers/day`,
      estimatedMinutes: 5,
    },
    {
      id: 'curate-bio-pin',
      category: 'Audit',
      title: 'Verify your bio value proposition matches your pinned post',
      description: `Confirm a first-time visitor from ${primaryNiche} knows in 3 seconds what they will get by following your ${platformName} profile.`,
      expectedReachImpact: `Improves profile-to-follow rate`,
      estimatedMinutes: 3,
      outboundUrl: report?.profileUrl || undefined,
      outboundLabel: report?.profileUrl ? 'Inspect profile' : undefined,
    },
    {
      id: 'log-daily-snapshot',
      category: 'Audit',
      title: 'Sync a live snapshot to measure your actual daily follower delta',
      description:
        'Compare real fetched follower counts over time instead of guessing. Record your actual net gain below to track progress toward your daily goal.',
      expectedReachImpact: 'Accurate trend baseline',
      estimatedMinutes: 2,
    },
  ];
}

export function formatCompactNumber(value: number): string {
  if (Math.abs(value) >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (Math.abs(value) >= 10_000) return `${(value / 1_000).toFixed(1)}K`;
  return value.toLocaleString();
}

export function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const diffMs = Date.now() - date.getTime();
  const diffHours = Math.floor(diffMs / 3_600_000);
  if (diffHours < 1) return 'Just now';
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export const DEFAULT_PREFERENCES: GrowthPreferences = {
  targetDailyFollowers: 20,
  niches: ['lifestyle & design', 'short-form video'],
  tone: 'conversational',
  dailyMinutes: 30,
  focusPlatform: 'instagram',
};
