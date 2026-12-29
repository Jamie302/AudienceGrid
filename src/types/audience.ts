export type PlatformId =
  | 'instagram'
  | 'tiktok'
  | 'pinterest'
  | 'x'
  | 'youtube'
  | 'snapchat'
  | 'reddit'
  | 'other';
export type OAuthProviderId = 'instagram' | 'tiktok' | 'pinterest' | 'x';

export interface NormalizedPost {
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
}

export interface NormalizedFollower {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl: string;
  bio: string;
  profileUrl: string;
  sourceLabel: string;
}

export interface AudienceInsight {
  id: string;
  title: string;
  detail: string;
  metricLabel: string;
  metricValue: string;
  priority: 'high' | 'medium' | 'steady';
}

export interface HourlyBucket {
  hourLabel: string;
  hour: number;
  posts: number;
  avgInteractions: number;
}

export interface FetchedAudienceReport {
  platform: PlatformId;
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
  recentPosts: NormalizedPost[];
  recentFollowers: NormalizedFollower[];
  hourlyActivity: HourlyBucket[];
  insights: AudienceInsight[];
  fetchedAt: string;
  followersNote?: string;
  statsLimited?: boolean;
}

export interface ManualLinkNotice {
  platform: PlatformId;
  handle: string;
  canonicalUrl: string;
  message: string;
}

export interface GeminiInsightsResult {
  summary: string;
  insights: Array<{
    title: string;
    detail: string;
    expectedImpact: string;
    priority: 'high' | 'medium' | 'steady';
  }>;
  contentIdeas: Array<{
    format: string;
    hook: string;
    whyItWorks: string;
  }>;
  replyTemplates: string[];
  generatedAt: string;
}

export interface GeminiReplyDraft {
  reply: string;
  followUpQuestion: string;
}

export interface OAuthProviderStatus {
  id: OAuthProviderId;
  name: string;
  clientIdEnv: string;
  clientSecretEnv: string;
  docsUrl: string;
  note: string;
  configured: boolean;
  connected: boolean;
}

export interface GrowthPreferences {
  targetDailyFollowers: number;
  niches: string[];
  tone: 'conversational' | 'analytical' | 'educational' | 'storytelling';
  dailyMinutes: 15 | 30 | 45 | 60;
  focusPlatform: PlatformId;
}

export interface AudienceSnapshotRecord {
  id: string;
  platform: PlatformId;
  handle: string;
  followers: number;
  following: number;
  postsCount: number;
  engagementRate: number;
  avgInteractions: number;
  source: 'public_api' | 'oauth';
  capturedAtIso: string;
}

export interface DailyActionItem {
  id: string;
  category: 'Reply' | 'Publish' | 'Connect' | 'Audit';
  title: string;
  description: string;
  expectedReachImpact: string;
  estimatedMinutes: number;
  outboundUrl?: string;
  outboundLabel?: string;
}

export interface DailyPlanRecord {
  dateKey: string;
  targetFollowers: number;
  actualGain: number;
  completedItemIds: string[];
  totalCount: number;
}

export interface OutreachNoteRecord {
  id: string;
  platform: PlatformId;
  handle: string;
  profileUrl: string;
  reason: string;
  status: 'queued' | 'done' | 'skipped';
  createdAtIso: string;
}

export interface SavedLinkRecord {
  id: string;
  platform: PlatformId;
  handle: string;
  profileUrl: string;
  note: string;
  source: 'lookup' | 'manual' | 'csv_import';
  addedAtIso: string;
}

export type AdNetworkId =
  | 'microsoft'
  | 'google'
  | 'amazon'
  | 'apple'
  | 'meta'
  | 'tiktok'
  | 'pinterest'
  | 'reddit'
  | 'temu'
  | 'other';

export interface AdRegistrationRecord {
  networkId: AdNetworkId;
  status: 'not_registered' | 'pending' | 'registered' | 'active';
  accountRef: string;
  customName?: string;
  customPortalUrl?: string;
  updatedAtIso: string;
}

export interface AdCampaignDraft {
  id: string;
  name: string;
  targetPlatform: PlatformId;
  targetHandle: string;
  targetProfileUrl: string;
  networks: AdNetworkId[];
  objective: 'follower_growth' | 'profile_visits' | 'content_boost' | 'conversions';
  dailyBudgetUsd: number;
  headline: string;
  cta: string;
  status: 'draft' | 'ready' | 'launched';
  createdAtIso: string;
}

export interface AdTargetSeed {
  platform: PlatformId;
  handle: string;
  profileUrl: string;
  displayName?: string;
}

export type AppView =
  | 'overview'
  | 'audience'
  | 'links'
  | 'ads'
  | 'plan'
  | 'connections'
  | 'preferences';
