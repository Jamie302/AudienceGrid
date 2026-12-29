import type {
  AdCampaignDraft,
  AdNetworkId,
  AdRegistrationRecord,
} from '../types/audience';

export interface AdNetworkMeta {
  id: AdNetworkId;
  name: string;
  portalUrl: string;
  description: string;
}

export const AD_NETWORKS: AdNetworkMeta[] = [
  {
    id: 'microsoft',
    name: 'Microsoft Advertising',
    portalUrl: 'https://ads.microsoft.com/',
    description: 'Search, Audience Network, and Bing shopping placements.',
  },
  {
    id: 'google',
    name: 'Google Ads',
    portalUrl: 'https://ads.google.com/',
    description: 'Search, YouTube video promotion, and Performance Max campaigns.',
  },
  {
    id: 'amazon',
    name: 'Amazon Ads',
    portalUrl: 'https://advertising.amazon.com/',
    description: 'Sponsored Products, Brands, and display retargeting.',
  },
  {
    id: 'apple',
    name: 'Apple Search Ads',
    portalUrl: 'https://searchads.apple.com/',
    description: 'App Store discovery and search placement campaigns.',
  },
  {
    id: 'meta',
    name: 'Meta Ads',
    portalUrl: 'https://adsmanager.facebook.com/',
    description: 'Instagram Reels, Stories, and feed ad campaigns.',
  },
  {
    id: 'tiktok',
    name: 'TikTok Ads',
    portalUrl: 'https://ads.tiktok.com/',
    description: 'Spark Ads, In-Feed video boosts, and creator promotions.',
  },
  {
    id: 'pinterest',
    name: 'Pinterest Ads',
    portalUrl: 'https://ads.pinterest.com/',
    description: 'Promoted Pins, Idea Ads, and visual shopping traffic.',
  },
  {
    id: 'reddit',
    name: 'Reddit Ads',
    portalUrl: 'https://ads.reddit.com/',
    description: 'Community-targeted promoted posts and conversation ads.',
  },
  {
    id: 'temu',
    name: 'Temu Ads',
    portalUrl: 'https://seller.temu.com/',
    description: 'Merchant promotion and marketplace sponsored listings.',
  },
  {
    id: 'other',
    name: 'Other Ads',
    portalUrl: '',
    description: 'Register any additional ad network with a custom name and portal URL.',
  },
];

export function formatAdNetworkName(
  networkId: AdNetworkId,
  registrations?: AdRegistrationRecord[],
): string {
  if (networkId === 'other') {
    const custom = registrations?.find((r) => r.networkId === 'other')?.customName?.trim();
    return custom || 'Other Ads';
  }
  return AD_NETWORKS.find((n) => n.id === networkId)?.name || networkId;
}

export function getDefaultAdRegistrations(): AdRegistrationRecord[] {
  const nowIso = new Date().toISOString();
  return AD_NETWORKS.map((net) => ({
    networkId: net.id,
    status: 'not_registered',
    accountRef: '',
    customName: net.id === 'other' ? '' : undefined,
    customPortalUrl: net.id === 'other' ? '' : undefined,
    updatedAtIso: nowIso,
  }));
}

function escapeCsvCell(value: string | number | undefined | null): string {
  const raw = String(value ?? '');
  const trimmedStart = raw.replace(/^\s+/, '');
  const needsFormulaGuard =
    trimmedStart.length > 0 &&
    (raw.startsWith('=') ||
      raw.startsWith('+') ||
      raw.startsWith('-') ||
      raw.startsWith('@') ||
      raw.startsWith('\t') ||
      raw.startsWith('\r'));
  const guarded = needsFormulaGuard ? `'${raw}` : raw;
  if (/[",\n\r]/.test(guarded)) {
    return `"${guarded.replace(/"/g, '""')}"`;
  }
  return guarded;
}

export function buildAdsExportCsv(
  registrations: AdRegistrationRecord[],
  campaigns: AdCampaignDraft[],
): string {
  const lines: string[] = [
    'record_type,network_or_campaign,status,account_ref_or_target,portal_or_url,budget_usd,objective,notes_or_headline,updated_at',
  ];

  for (const reg of registrations) {
    const meta = AD_NETWORKS.find((n) => n.id === reg.networkId);
    const label =
      reg.networkId === 'other' && reg.customName?.trim()
        ? reg.customName.trim()
        : meta?.name || reg.networkId;
    const portal =
      reg.networkId === 'other' ? reg.customPortalUrl || '' : meta?.portalUrl || '';
    lines.push(
      [
        escapeCsvCell('registration'),
        escapeCsvCell(label),
        escapeCsvCell(reg.status),
        escapeCsvCell(reg.accountRef),
        escapeCsvCell(portal),
        escapeCsvCell(''),
        escapeCsvCell(''),
        escapeCsvCell(''),
        escapeCsvCell(reg.updatedAtIso),
      ].join(','),
    );
  }

  for (const c of campaigns) {
    const networkLabels = c.networks
      .map((id) => formatAdNetworkName(id, registrations))
      .join(' | ');
    lines.push(
      [
        escapeCsvCell('campaign'),
        escapeCsvCell(c.name),
        escapeCsvCell(c.status),
        escapeCsvCell(`@${c.targetHandle} (${c.targetPlatform})`),
        escapeCsvCell(c.targetProfileUrl),
        escapeCsvCell(c.dailyBudgetUsd),
        escapeCsvCell(c.objective),
        escapeCsvCell(`${networkLabels} — ${c.headline}`),
        escapeCsvCell(c.createdAtIso),
      ].join(','),
    );
  }

  return lines.join('\r\n');
}
