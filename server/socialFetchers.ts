export type PublicPlatformId =
  | 'instagram'
  | 'tiktok'
  | 'pinterest'
  | 'x'
  | 'youtube'
  | 'snapchat'
  | 'reddit'
  | 'other';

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
  platform: PublicPlatformId;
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

const FETCH_TIMEOUT_MS = 8500;

function sanitizeExternalUrl(raw: string | undefined | null): string {
  if (!raw || typeof raw !== 'string') return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function formatHourBucket(startHour: number): string {
  if (startHour === 0) return '12 AM';
  if (startHour === 12) return '12 PM';
  return startHour < 12 ? `${startHour} AM` : `${startHour - 12} PM`;
}

function buildInsights(params: {
  followers: number;
  following: number;
  posts: NormalizedPost[];
  engagementRate: number;
  replyRatio: number;
  bestPostingHourLabel: string;
  recentFollowers: NormalizedFollower[];
}): AudienceInsight[] {
  const {
    followers,
    following,
    posts,
    engagementRate,
    replyRatio,
    bestPostingHourLabel,
    recentFollowers,
  } = params;
  const insights: AudienceInsight[] = [];
  const ratio = following > 0 ? followers / following : followers > 0 ? followers : 0;

  if (posts.length > 0) {
    const sorted = [...posts].sort((a, b) => b.totalInteractions - a.totalInteractions);
    const top = sorted[0];
    const avg = posts.reduce((sum, p) => sum + p.totalInteractions, 0) / posts.length;
    const multiplier = avg > 0 ? round(top.totalInteractions / avg, 1) : 1;

    insights.push({
      id: 'top-post-signal',
      title: 'Replicate the format of your top-performing post',
      detail: `Your strongest recent post earned ${top.totalInteractions.toLocaleString()} interactions (${multiplier}x your sample average). Turn its hook into a follow-up video, carousel, or visual pin within 72 hours.`,
      metricLabel: 'Top post lift',
      metricValue: `${multiplier}x avg`,
      priority: 'high',
    });

    const questionPosts = posts.filter((p) => p.hasQuestion);
    const statementPosts = posts.filter((p) => !p.hasQuestion);
    if (questionPosts.length >= 1 && statementPosts.length >= 1) {
      const qAvg = questionPosts.reduce((s, p) => s + p.replies, 0) / questionPosts.length;
      const sAvg = statementPosts.reduce((s, p) => s + p.replies, 0) / statementPosts.length;
      if (qAvg > sAvg && sAvg >= 0) {
        const lift = sAvg > 0 ? `${round(qAvg / sAvg, 1)}x` : `${round(qAvg, 1)} comments`;
        insights.push({
          id: 'question-reply-lift',
          title: 'Open questions lift comment activity',
          detail: `Captions ending with a question averaged ${round(qAvg, 1)} comments versus ${round(sAvg, 1)} on declarative posts. Close one post each day with a specific prompt to encourage real replies and profile visits.`,
          metricLabel: 'Comment lift',
          metricValue: lift,
          priority: 'high',
        });
      }
    }

    const shortPosts = posts.filter((p) => p.charLength > 0 && p.charLength <= 140);
    const longPosts = posts.filter((p) => p.charLength > 140);
    if (shortPosts.length >= 2 && longPosts.length >= 2) {
      const shortAvg = shortPosts.reduce((s, p) => s + p.totalInteractions, 0) / shortPosts.length;
      const longAvg = longPosts.reduce((s, p) => s + p.totalInteractions, 0) / longPosts.length;
      const winner = shortAvg >= longAvg ? 'Short captions (<=140 chars)' : 'Longer captions (>140 chars)';
      const winnerAvg = Math.max(shortAvg, longAvg);
      const loserAvg = Math.min(shortAvg, longAvg);
      const deltaPct = loserAvg > 0 ? Math.round(((winnerAvg - loserAvg) / loserAvg) * 100) : 0;
      insights.push({
        id: 'length-sweet-spot',
        title: `${winner} outperform on engagement`,
        detail: `${winner} averaged ${round(winnerAvg, 1)} interactions compared with ${round(loserAvg, 1)} for the other band${deltaPct > 0 ? ` (+${deltaPct}%)` : ''}. Match that pacing across your next 5 posts.`,
        metricLabel: 'Caption delta',
        metricValue: deltaPct > 0 ? `+${deltaPct}%` : `${round(winnerAvg, 1)} avg`,
        priority: 'medium',
      });
    }
  }

  if (bestPostingHourLabel !== '—') {
    insights.push({
      id: 'posting-window',
      title: 'Publish inside your highest-response UTC window',
      detail: `Activity clusters most strongly around ${bestPostingHourLabel} UTC. Schedule your main post 15 minutes before that window and spend 20 minutes replying to early comments.`,
      metricLabel: 'Peak window',
      metricValue: `${bestPostingHourLabel} UTC`,
      priority: 'medium',
    });
  }

  if (ratio > 0 && ratio < 0.8 && following > 100) {
    insights.push({
      id: 'follow-balance',
      title: 'Focus on saves, shares, and thoughtful comments',
      detail: `Your follower-to-following ratio is ${round(ratio, 2)}. Prioritize shareable visuals, hook clarity, and meaningful replies on active niche creators' posts.`,
      metricLabel: 'F/F ratio',
      metricValue: `${round(ratio, 2)}x`,
      priority: 'high',
    });
  } else {
    insights.push({
      id: 'engagement-benchmark',
      title:
        engagementRate >= 2
          ? 'Engagement rate supports steady discovery'
          : 'Strengthen comment-first discovery habits',
      detail:
        engagementRate >= 2
          ? `An engagement rate of ${round(engagementRate, 2)}% (${round(replyRatio * 100, 0)}% comment share) signals strong content resonance. Stay consistent inside your daily cadence to sustain +20 followers/day.`
          : `Consistent daily posting paired with genuine comments on peer creators is the most reliable organic path to reach a +20 followers/day goal.`,
      metricLabel: 'Sample eng. rate',
      metricValue: `${round(engagementRate, 2)}%`,
      priority: engagementRate >= 2 ? 'steady' : 'high',
    });
  }

  if (recentFollowers.length > 0) {
    const withBio = recentFollowers.filter((f) => f.bio.trim().length >= 12).length;
    const qualityPct = Math.round((withBio / recentFollowers.length) * 100);
    insights.push({
      id: 'follower-completeness',
      title: 'Engage complete, active audience profiles first',
      detail: `${qualityPct}% of the sampled followers include a substantive bio. Review them in the Audience tab to spark authentic conversations.`,
      metricLabel: 'Complete bios',
      metricValue: `${qualityPct}%`,
      priority: 'steady',
    });
  }

  return insights.slice(0, 5);
}

function finalizeReport(base: {
  platform: PublicPlatformId;
  source: 'public_api' | 'oauth';
  handle: string;
  displayName: string;
  bio: string;
  avatarUrl: string;
  profileUrl: string;
  followers: number;
  following: number;
  postsCount: number;
  recentPosts: NormalizedPost[];
  recentFollowers: NormalizedFollower[];
  followersNote?: string;
  statsLimited?: boolean;
}): FetchedAudienceReport {
  const { recentPosts, followers, following } = base;
  const totalInteractions = recentPosts.reduce((s, p) => s + p.totalInteractions, 0);
  const totalReplies = recentPosts.reduce((s, p) => s + p.replies, 0);
  const avgInteractions = recentPosts.length > 0 ? round(totalInteractions / recentPosts.length, 1) : 0;
  const denominator = Math.max(followers, 1);
  const engagementRate = recentPosts.length > 0 ? round((avgInteractions / denominator) * 100, 2) : 0;
  const replyRatio = totalInteractions > 0 ? round(totalReplies / totalInteractions, 2) : 0;
  const followerFollowingRatio = following > 0 ? round(followers / following, 2) : round(followers, 2);

  const bucketTotals = Array.from({ length: 6 }, (_, i) => ({
    startHour: i * 4,
    posts: 0,
    interactions: 0,
  }));

  for (const post of recentPosts) {
    const d = new Date(post.createdAt);
    if (Number.isNaN(d.getTime())) continue;
    const idx = Math.floor(d.getUTCHours() / 4);
    bucketTotals[idx].posts += 1;
    bucketTotals[idx].interactions += post.totalInteractions;
  }

  const hourlyActivity: HourlyBucket[] = bucketTotals.map((b) => ({
    hourLabel: formatHourBucket(b.startHour),
    hour: b.startHour,
    posts: b.posts,
    avgInteractions: b.posts > 0 ? round(b.interactions / b.posts, 1) : 0,
  }));

  const bestBucket = [...hourlyActivity].sort((a, b) => b.avgInteractions - a.avgInteractions)[0];
  const bestPostingHourLabel =
    bestBucket && bestBucket.avgInteractions > 0 ? bestBucket.hourLabel : '—';

  const normalizedPosts = recentPosts.map((p) => ({
    ...p,
    engagementRate: round((p.totalInteractions / denominator) * 100, 2),
  }));

  const insights = buildInsights({
    followers,
    following,
    posts: normalizedPosts,
    engagementRate,
    replyRatio,
    bestPostingHourLabel,
    recentFollowers: base.recentFollowers,
  });

  return {
    ...base,
    engagementRate,
    avgInteractions,
    replyRatio,
    followerFollowingRatio,
    bestPostingHourLabel,
    recentPosts: normalizedPosts,
    hourlyActivity,
    insights,
    fetchedAt: new Date().toISOString(),
  };
}

export async function fetchInstagramOAuthReport(accessToken: string): Promise<FetchedAudienceReport> {
  const meResp = await fetch(
    'https://graph.instagram.com/me?fields=id,username,account_type,media_count,followers_count,follows_count',
    {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    },
  );
  if (!meResp.ok) {
    throw new Error('Could not read Instagram account metrics from the linked session.');
  }
  const me = (await meResp.json()) as {
    id: string;
    username: string;
    media_count?: number;
    followers_count?: number;
    follows_count?: number;
  };

  const mediaResp = await fetch(
    'https://graph.instagram.com/me/media?fields=id,caption,permalink,timestamp,like_count,comments_count&limit=15',
    {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    },
  ).catch(() => null);

  const recentPosts: NormalizedPost[] = [];
  if (mediaResp?.ok) {
    const mediaJson = (await mediaResp.json()) as {
      data?: Array<{
        id: string;
        caption?: string;
        permalink?: string;
        timestamp?: string;
        like_count?: number;
        comments_count?: number;
      }>;
    };
    for (const item of mediaJson.data ?? []) {
      const text = (item.caption || '(Media post)').trim();
      const likes = item.like_count ?? 0;
      const replies = item.comments_count ?? 0;
      recentPosts.push({
        id: item.id,
        text,
        url: sanitizeExternalUrl(item.permalink),
        createdAt: item.timestamp || new Date().toISOString(),
        likes,
        reposts: 0,
        replies,
        quotes: 0,
        totalInteractions: likes + replies,
        engagementRate: 0,
        hasQuestion: text.includes('?'),
        charLength: text.length,
        kind: 'post',
      });
    }
  }

  return finalizeReport({
    platform: 'instagram',
    source: 'oauth',
    handle: me.username,
    displayName: `@${me.username}`,
    bio: 'Connected Instagram Professional account.',
    avatarUrl: '',
    profileUrl: `https://www.instagram.com/${encodeURIComponent(me.username)}/`,
    followers: me.followers_count ?? 0,
    following: me.follows_count ?? 0,
    postsCount: me.media_count ?? 0,
    recentPosts,
    recentFollowers: [],
    followersNote:
      'Instagram Graph API does not expose individual follower lists; account totals and media engagement are live.',
  });
}

export async function fetchTikTokOAuthReport(accessToken: string): Promise<FetchedAudienceReport> {
  const headers = { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' };
  const userResp = await fetch(
    'https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,avatar_url,bio_description,profile_deep_link,follower_count,following_count,likes_count,video_count',
    { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) },
  );
  if (!userResp.ok) {
    throw new Error('Could not read TikTok profile metrics from the linked session.');
  }
  const userJson = (await userResp.json()) as {
    data?: {
      user?: {
        open_id?: string;
        display_name?: string;
        avatar_url?: string;
        bio_description?: string;
        profile_deep_link?: string;
        follower_count?: number;
        following_count?: number;
        likes_count?: number;
        video_count?: number;
      };
    };
  };
  const user = userJson.data?.user;
  if (!user) {
    throw new Error('TikTok returned an empty profile response.');
  }

  const videoResp = await fetch(
    'https://open.tiktokapis.com/v2/video/list/?fields=id,title,create_time,share_url,like_count,comment_count,share_count,view_count',
    {
      method: 'POST',
      headers: {
        ...headers,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ max_count: 15 }),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    },
  ).catch(() => null);

  const recentPosts: NormalizedPost[] = [];
  if (videoResp?.ok) {
    const videoJson = (await videoResp.json()) as {
      data?: {
        videos?: Array<{
          id: string;
          title?: string;
          create_time?: number;
          share_url?: string;
          like_count?: number;
          comment_count?: number;
          share_count?: number;
        }>;
      };
    };
    for (const video of videoJson.data?.videos ?? []) {
      const text = (video.title || '(TikTok video)').trim();
      const likes = video.like_count ?? 0;
      const reposts = video.share_count ?? 0;
      const replies = video.comment_count ?? 0;
      recentPosts.push({
        id: video.id,
        text,
        url: sanitizeExternalUrl(video.share_url),
        createdAt: video.create_time
          ? new Date(video.create_time * 1000).toISOString()
          : new Date().toISOString(),
        likes,
        reposts,
        replies,
        quotes: 0,
        totalInteractions: likes + reposts + replies,
        engagementRate: 0,
        hasQuestion: text.includes('?'),
        charLength: text.length,
        kind: 'post',
      });
    }
  }

  const displayName = user.display_name || 'TikTok Creator';
  const handle = displayName.toLowerCase().replace(/[^a-z0-9_.]/g, '') || 'tiktok-creator';

  return finalizeReport({
    platform: 'tiktok',
    source: 'oauth',
    handle,
    displayName,
    bio: (user.bio_description || '').trim(),
    avatarUrl: sanitizeExternalUrl(user.avatar_url),
    profileUrl: sanitizeExternalUrl(user.profile_deep_link) || 'https://www.tiktok.com/',
    followers: user.follower_count ?? 0,
    following: user.following_count ?? 0,
    postsCount: user.video_count ?? 0,
    recentPosts,
    recentFollowers: [],
    followersNote:
      'TikTok Display API returns aggregate follower counts and recent video performance.',
  });
}

export async function fetchPinterestOAuthReport(accessToken: string): Promise<FetchedAudienceReport> {
  const headers = { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' };
  const userResp = await fetch('https://api.pinterest.com/v5/user_account', {
    headers,
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!userResp.ok) {
    throw new Error('Could not read Pinterest account metrics from the linked session.');
  }
  const user = (await userResp.json()) as {
    username: string;
    business_name?: string;
    about?: string;
    profile_image?: string;
    follower_count?: number;
    following_count?: number;
    pin_count?: number;
  };

  const pinsResp = await fetch('https://api.pinterest.com/v5/pins?page_size=15', {
    headers,
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  }).catch(() => null);

  const recentPosts: NormalizedPost[] = [];
  if (pinsResp?.ok) {
    const pinsJson = (await pinsResp.json()) as {
      items?: Array<{
        id: string;
        title?: string;
        description?: string;
        link?: string;
        created_at?: string;
      }>;
    };
    for (const pin of pinsJson.items ?? []) {
      const text = (pin.title || pin.description || '(Pin)').trim();
      recentPosts.push({
        id: pin.id,
        text,
        url: sanitizeExternalUrl(pin.link) || `https://www.pinterest.com/pin/${encodeURIComponent(pin.id)}/`,
        createdAt: pin.created_at || new Date().toISOString(),
        likes: 0,
        reposts: 0,
        replies: 0,
        quotes: 0,
        totalInteractions: 0,
        engagementRate: 0,
        hasQuestion: text.includes('?'),
        charLength: text.length,
        kind: 'post',
      });
    }
  }

  return finalizeReport({
    platform: 'pinterest',
    source: 'oauth',
    handle: user.username,
    displayName: user.business_name || user.username,
    bio: (user.about || '').trim(),
    avatarUrl: sanitizeExternalUrl(user.profile_image),
    profileUrl: `https://www.pinterest.com/${encodeURIComponent(user.username)}/`,
    followers: user.follower_count ?? 0,
    following: user.following_count ?? 0,
    postsCount: user.pin_count ?? recentPosts.length,
    recentPosts,
    recentFollowers: [],
    followersNote:
      'Pinterest API v5 returns account follower counts, pin totals, and recent published pins.',
  });
}

export async function fetchXOAuthReport(accessToken: string): Promise<FetchedAudienceReport> {
  const headers = { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' };
  const meResp = await fetch(
    'https://api.x.com/2/users/me?user.fields=description,profile_image_url,public_metrics,url',
    { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) },
  );
  if (!meResp.ok) {
    throw new Error('Could not read X profile metrics from the linked session.');
  }
  const meJson = (await meResp.json()) as {
    data: {
      id: string;
      name: string;
      username: string;
      description?: string;
      profile_image_url?: string;
      public_metrics?: {
        followers_count?: number;
        following_count?: number;
        tweet_count?: number;
      };
    };
  };
  const me = meJson.data;

  const tweetsResp = await fetch(
    `https://api.x.com/2/users/${encodeURIComponent(me.id)}/tweets?max_results=15&tweet.fields=created_at,public_metrics&exclude=retweets`,
    { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) },
  ).catch(() => null);

  const recentPosts: NormalizedPost[] = [];
  if (tweetsResp?.ok) {
    const tweetsJson = (await tweetsResp.json()) as {
      data?: Array<{
        id: string;
        text: string;
        created_at?: string;
        public_metrics?: {
          like_count?: number;
          retweet_count?: number;
          reply_count?: number;
          quote_count?: number;
        };
      }>;
    };
    for (const t of tweetsJson.data ?? []) {
      const likes = t.public_metrics?.like_count ?? 0;
      const reposts = t.public_metrics?.retweet_count ?? 0;
      const replies = t.public_metrics?.reply_count ?? 0;
      const quotes = t.public_metrics?.quote_count ?? 0;
      recentPosts.push({
        id: t.id,
        text: t.text,
        url: `https://x.com/${encodeURIComponent(me.username)}/status/${encodeURIComponent(t.id)}`,
        createdAt: t.created_at || new Date().toISOString(),
        likes,
        reposts,
        replies,
        quotes,
        totalInteractions: likes + reposts + replies + quotes,
        engagementRate: 0,
        hasQuestion: t.text.includes('?'),
        charLength: t.text.length,
        kind: 'post',
      });
    }
  }

  return finalizeReport({
    platform: 'x',
    source: 'oauth',
    handle: me.username,
    displayName: me.name || me.username,
    bio: (me.description || '').trim(),
    avatarUrl: sanitizeExternalUrl(me.profile_image_url),
    profileUrl: `https://x.com/${encodeURIComponent(me.username)}`,
    followers: me.public_metrics?.followers_count ?? 0,
    following: me.public_metrics?.following_count ?? 0,
    postsCount: me.public_metrics?.tweet_count ?? 0,
    recentPosts,
    recentFollowers: [],
    followersNote: 'X API v2 free tier returns aggregate follower counts and your recent posts.',
  });
}

export async function fetchRedditPublicReport(
  rawHandle: string,
): Promise<FetchedAudienceReport | null> {
  const username = rawHandle.replace(/^u\//i, '').replace(/^@+/, '').trim();
  if (!/^[a-zA-Z0-9_-]+$/.test(username)) return null;

  const headers = {
    Accept: 'application/json',
    'User-Agent': 'AudienceGrid-Analytics/1.0',
  };

  try {
    const aboutResp = await fetch(
      `https://www.reddit.com/user/${encodeURIComponent(username)}/about.json`,
      { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) },
    );
    if (!aboutResp.ok) return null;

    const aboutJson = (await aboutResp.json()) as {
      data?: {
        name?: string;
        icon_img?: string;
        subreddit?: {
          display_name_prefixed?: string;
          public_description?: string;
          subscribers?: number;
        };
        total_karma?: number;
      };
    };
    const user = aboutJson.data;
    if (!user?.name) return null;

    const postsResp = await fetch(
      `https://www.reddit.com/user/${encodeURIComponent(username)}/submitted.json?limit=15`,
      { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) },
    ).catch(() => null);

    const recentPosts: NormalizedPost[] = [];
    if (postsResp?.ok) {
      const postsJson = (await postsResp.json()) as {
        data?: {
          children?: Array<{
            data?: {
              id?: string;
              title?: string;
              permalink?: string;
              created_utc?: number;
              score?: number;
              num_comments?: number;
            };
          }>;
        };
      };
      for (const child of postsJson.data?.children ?? []) {
        const post = child.data;
        if (!post?.id || !post.title) continue;
        const likes = post.score ?? 0;
        const replies = post.num_comments ?? 0;
        recentPosts.push({
          id: post.id,
          text: post.title,
          url: post.permalink ? `https://www.reddit.com${post.permalink}` : '',
          createdAt: post.created_utc
            ? new Date(post.created_utc * 1000).toISOString()
            : new Date().toISOString(),
          likes,
          reposts: 0,
          replies,
          quotes: 0,
          totalInteractions: likes + replies,
          engagementRate: 0,
          hasQuestion: post.title.includes('?'),
          charLength: post.title.length,
          kind: 'post',
        });
      }
    }

    const followers = user.subreddit?.subscribers ?? 0;
    return finalizeReport({
      platform: 'reddit',
      source: 'public_api',
      handle: user.name,
      displayName: `u/${user.name}`,
      bio: (user.subreddit?.public_description || '').trim(),
      avatarUrl: sanitizeExternalUrl(user.icon_img?.split('?')[0]),
      profileUrl: `https://www.reddit.com/user/${encodeURIComponent(user.name)}/`,
      followers,
      following: 0,
      postsCount: recentPosts.length,
      recentPosts,
      recentFollowers: [],
      statsLimited: followers === 0,
      followersNote:
        followers === 0
          ? 'Reddit hides follower counts on many profiles; public post scores and comments are live.'
          : 'Reddit public profile API returns follower count and recent submitted posts.',
    });
  } catch {
    return null;
  }
}
