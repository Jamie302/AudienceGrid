import type { PlatformId } from '../types/audience';

export interface ParsedAccountLink {
  platform: PlatformId | null;
  handle: string;
  isUrl: boolean;
  canonicalUrl?: string;
  unsupportedReason?: string;
}

function isDomainOrSubdomain(host: string, baseDomain: string): boolean {
  return host === baseDomain || host.endsWith(`.${baseDomain}`);
}

const BLOCKED_DOMAINS = [
  'github.com',
  'gitlab.com',
  'linkedin.com',
  'threads.net',
  'threads.com',
  'facebook.com',
  'fb.com',
  'bsky.app',
  'mastodon.social',
  'hachyderm.io',
  'fosstodon.org',
];

const KNOWN_SOCIAL_HOST_RE =
  /^(?:[a-z0-9-]+\.)*(instagram\.com|tiktok\.com|pinterest\.[a-z.]+|pin\.it|x\.com|twitter\.com|youtube\.com|youtu\.be|snapchat\.com|reddit\.com|github\.com|gitlab\.com|linkedin\.com|threads\.net|threads\.com|facebook\.com|fb\.com|bsky\.app|mastodon\.social|hachyderm\.io|fosstodon\.org)\//i;

export function formatPlatformLabel(platform: PlatformId | string | null | undefined): string {
  switch (platform) {
    case 'instagram':
      return 'Instagram';
    case 'tiktok':
      return 'TikTok';
    case 'pinterest':
      return 'Pinterest';
    case 'x':
      return 'X';
    case 'youtube':
      return 'YouTube';
    case 'snapchat':
      return 'Snapchat';
    case 'reddit':
      return 'Reddit';
    case 'other':
      return 'Social media';
    default:
      return 'Social media';
  }
}

export function parseAccountInput(
  rawInput: string,
  fallbackPlatform: 'instagram' | 'tiktok' | 'pinterest' | 'auto' = 'auto',
): ParsedAccountLink {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { platform: null, handle: '', isUrl: false };
  }

  const looksLikeUrl =
    /^https?:\/\//i.test(trimmed) ||
    KNOWN_SOCIAL_HOST_RE.test(trimmed) ||
    /^[a-z0-9-]+(\.[a-z0-9-]+)+\/\S+/i.test(trimmed);

  if (looksLikeUrl) {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    } catch {
      return {
        platform: null,
        handle: '',
        isUrl: true,
        unsupportedReason: 'Enter a valid social media account link URL.',
      };
    }

    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      return {
        platform: null,
        handle: '',
        isUrl: true,
        unsupportedReason: 'Use an https:// social media profile link.',
      };
    }

    const host = parsedUrl.hostname.toLowerCase().replace(/^www\./, '');
    const segments = parsedUrl.pathname.split('/').filter(Boolean);

    if (BLOCKED_DOMAINS.some((domain) => isDomainOrSubdomain(host, domain))) {
      return {
        platform: null,
        handle: '',
        isUrl: true,
        unsupportedReason:
          'That platform is disabled in this workspace. Paste an Instagram, TikTok, Pinterest, X, YouTube, Snapchat, Reddit, or other social media link.',
      };
    }

    if (isDomainOrSubdomain(host, 'instagram.com')) {
      const username = decodeURIComponent(segments[0] || '').replace(/^@+/, '').trim();
      return {
        platform: 'instagram',
        handle: username || 'instagram-profile',
        isUrl: true,
        canonicalUrl: username
          ? `https://www.instagram.com/${encodeURIComponent(username)}/`
          : 'https://www.instagram.com/',
      };
    }

    if (isDomainOrSubdomain(host, 'tiktok.com')) {
      const first = decodeURIComponent(segments[0] || '').replace(/^@+/, '').trim();
      return {
        platform: 'tiktok',
        handle: first || 'tiktok-profile',
        isUrl: true,
        canonicalUrl: first
          ? `https://www.tiktok.com/@${encodeURIComponent(first)}`
          : 'https://www.tiktok.com/',
      };
    }

    if (
      host === 'pinterest.com' ||
      host.endsWith('.pinterest.com') ||
      /^pinterest\.[a-z]{2}(\.[a-z]{2})?$/.test(host) ||
      host === 'pin.it'
    ) {
      const username = decodeURIComponent(segments[0] || '').replace(/^@+/, '').trim();
      return {
        platform: 'pinterest',
        handle: username || 'pinterest-profile',
        isUrl: true,
        canonicalUrl:
          host === 'pin.it'
            ? parsedUrl.toString()
            : username
              ? `https://www.pinterest.com/${encodeURIComponent(username)}/`
              : 'https://www.pinterest.com/',
      };
    }

    if (isDomainOrSubdomain(host, 'x.com') || isDomainOrSubdomain(host, 'twitter.com')) {
      const username = decodeURIComponent(segments[0] || '').replace(/^@+/, '').trim();
      return {
        platform: 'x',
        handle: username || 'x-profile',
        isUrl: true,
        canonicalUrl: username
          ? `https://x.com/${encodeURIComponent(username)}`
          : 'https://x.com/',
      };
    }

    if (isDomainOrSubdomain(host, 'youtube.com') || isDomainOrSubdomain(host, 'youtu.be')) {
      const first = decodeURIComponent(segments[0] || '').trim();
      const second = decodeURIComponent(segments[1] || '').trim();
      const rawHandle =
        first.startsWith('@')
          ? first.slice(1)
          : ['c', 'channel', 'user'].includes(first.toLowerCase()) && second
            ? second
            : first || 'youtube-channel';
      return {
        platform: 'youtube',
        handle: rawHandle.replace(/^@+/, '') || 'youtube-channel',
        isUrl: true,
        canonicalUrl: parsedUrl.toString(),
      };
    }

    if (isDomainOrSubdomain(host, 'snapchat.com')) {
      const first = decodeURIComponent(segments[0] || '').toLowerCase();
      const second = decodeURIComponent(segments[1] || '').replace(/^@+/, '').trim();
      const username = first === 'add' && second ? second : first.replace(/^@+/, '');
      return {
        platform: 'snapchat',
        handle: username || 'snapchat-profile',
        isUrl: true,
        canonicalUrl: parsedUrl.toString(),
      };
    }

    if (isDomainOrSubdomain(host, 'reddit.com')) {
      const first = (segments[0] || '').toLowerCase();
      const second = decodeURIComponent(segments[1] || '').trim();
      const username =
        (first === 'user' || first === 'u') && second
          ? second
          : first.replace(/^u\//, '') || 'reddit-user';
      return {
        platform: 'reddit',
        handle: username,
        isUrl: true,
        canonicalUrl: `https://www.reddit.com/user/${encodeURIComponent(username)}/`,
      };
    }

    // Any other valid social media profile link (e.g. Twitch, Tumblr, Substack, Vimeo, Kick)
    const lastSeg = decodeURIComponent(segments[segments.length - 1] || '')
      .replace(/^@+/, '')
      .trim();
    const fallbackHandle = (lastSeg || host.split('.')[0] || 'profile').slice(0, 100);
    return {
      platform: 'other',
      handle: fallbackHandle,
      isUrl: true,
      canonicalUrl: parsedUrl.toString(),
    };
  }

  const noLeadingAt = trimmed.replace(/^@+/, '');
  if (fallbackPlatform === 'tiktok') {
    return {
      platform: 'tiktok',
      handle: noLeadingAt,
      isUrl: false,
      canonicalUrl: `https://www.tiktok.com/@${encodeURIComponent(noLeadingAt)}`,
    };
  }
  if (fallbackPlatform === 'pinterest') {
    return {
      platform: 'pinterest',
      handle: noLeadingAt,
      isUrl: false,
      canonicalUrl: `https://www.pinterest.com/${encodeURIComponent(noLeadingAt)}/`,
    };
  }

  return {
    platform: 'instagram',
    handle: noLeadingAt,
    isUrl: false,
    canonicalUrl: `https://www.instagram.com/${encodeURIComponent(noLeadingAt)}/`,
  };
}
