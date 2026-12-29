import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Copy,
  Download,
  Info,
  Megaphone,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AdCampaignDraft,
  AdNetworkId,
  AdRegistrationRecord,
  AdTargetSeed,
  PlatformId,
} from '../types/audience';
import {
  AD_NETWORKS,
  buildAdsExportCsv,
  formatAdNetworkName,
} from '../lib/adNetworks';
import { formatPlatformLabel, parseAccountInput } from '../lib/accountParser';
import { downloadCsvFile } from '../lib/csvLinks';
import { formatRelativeDate } from '../lib/growthPlan';

interface PushAdsViewProps {
  registrations: AdRegistrationRecord[];
  campaigns: AdCampaignDraft[];
  targetSeed: AdTargetSeed | null;
  onClearTargetSeed: () => void;
  onUpdateRegistration: (
    networkId: AdNetworkId,
    patch: Partial<Pick<AdRegistrationRecord, 'status' | 'accountRef' | 'customName' | 'customPortalUrl'>>,
  ) => void;
  onCreateCampaign: (campaign: Omit<AdCampaignDraft, 'id' | 'createdAtIso'>) => void;
  onUpdateCampaignStatus: (id: string, status: AdCampaignDraft['status']) => void;
  onDeleteCampaign: (id: string) => void;
}

const OBJECTIVE_LABELS: Record<AdCampaignDraft['objective'], string> = {
  follower_growth: 'Follower growth',
  profile_visits: 'Profile visits',
  content_boost: 'Content boost',
  conversions: 'Conversions',
};

const REGISTRATION_STATUS_OPTIONS: Array<{
  value: AdRegistrationRecord['status'];
  label: string;
}> = [
  { value: 'not_registered', label: 'Not registered' },
  { value: 'pending', label: 'Pending review' },
  { value: 'registered', label: 'Registered' },
  { value: 'active', label: 'Active' },
];

function sanitizePortalUrl(raw: string | undefined): string {
  if (!raw || !raw.trim()) return '';
  try {
    const parsed = new URL(/^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : '';
  } catch {
    return '';
  }
}

export function PushAdsView({
  registrations,
  campaigns,
  targetSeed,
  onClearTargetSeed,
  onUpdateRegistration,
  onCreateCampaign,
  onUpdateCampaignStatus,
  onDeleteCampaign,
}: PushAdsViewProps) {
  const [campaignName, setCampaignName] = useState('');
  const [targetInput, setTargetInput] = useState('');
  const [targetPlatform, setTargetPlatform] = useState<PlatformId>('instagram');
  const [targetHandle, setTargetHandle] = useState('');
  const [selectedNetworks, setSelectedNetworks] = useState<AdNetworkId[]>([
    'meta',
    'tiktok',
    'pinterest',
  ]);
  const [objective, setObjective] = useState<AdCampaignDraft['objective']>('follower_growth');
  const [dailyBudgetUsd, setDailyBudgetUsd] = useState('15');
  const [headline, setHeadline] = useState('');
  const [cta, setCta] = useState('Follow for daily tips');
  const [formError, setFormError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Pre-fill brief when user clicked "Push ad to this account"
  useEffect(() => {
    if (!targetSeed) return;
    setTargetInput(targetSeed.profileUrl || `@${targetSeed.handle}`);
    setTargetPlatform(targetSeed.platform);
    setTargetHandle(targetSeed.handle);
    setCampaignName(
      `${formatPlatformLabel(targetSeed.platform)} boost · @${targetSeed.handle}`,
    );
    setHeadline(`Follow @${targetSeed.handle} on ${formatPlatformLabel(targetSeed.platform)}`);

    const matchingNet: AdNetworkId | null =
      targetSeed.platform === 'instagram'
        ? 'meta'
        : targetSeed.platform === 'tiktok'
          ? 'tiktok'
          : targetSeed.platform === 'pinterest'
            ? 'pinterest'
            : targetSeed.platform === 'reddit'
              ? 'reddit'
              : targetSeed.platform === 'youtube'
                ? 'google'
                : null;
    if (matchingNet) {
      setSelectedNetworks((prev) =>
        prev.includes(matchingNet) ? prev : [matchingNet, ...prev],
      );
    }
  }, [targetSeed]);

  const registeredCount = registrations.filter(
    (r) => r.status === 'registered' || r.status === 'active',
  ).length;

  const toggleNetwork = (id: AdNetworkId) => {
    setSelectedNetworks((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleSubmitCampaign = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const trimmedTarget = targetInput.trim();
    if (!trimmedTarget) {
      setFormError('Enter a target social account link or handle.');
      return;
    }
    if (selectedNetworks.length === 0) {
      setFormError('Select at least one ad network below.');
      return;
    }
    const budget = Number(dailyBudgetUsd);
    if (!Number.isFinite(budget) || budget <= 0) {
      setFormError('Enter a valid daily budget in USD.');
      return;
    }

    const parsed = parseAccountInput(trimmedTarget, 'auto');
    const resolvedPlatform = parsed.platform || targetPlatform;
    const resolvedHandle =
      parsed.handle || targetHandle || trimmedTarget.replace(/^@+/, '').slice(0, 80);
    const resolvedUrl =
      parsed.canonicalUrl || sanitizePortalUrl(trimmedTarget) || '';

    if (parsed.unsupportedReason) {
      setFormError(parsed.unsupportedReason);
      return;
    }

    const resolvedName =
      campaignName.trim() ||
      `${formatPlatformLabel(resolvedPlatform)} ad · @${resolvedHandle}`;

    onCreateCampaign({
      name: resolvedName.slice(0, 120),
      targetPlatform: resolvedPlatform,
      targetHandle: resolvedHandle.slice(0, 120),
      targetProfileUrl: resolvedUrl.slice(0, 300),
      networks: selectedNetworks,
      objective,
      dailyBudgetUsd: Math.round(budget * 100) / 100,
      headline: headline.trim().slice(0, 180) || `Discover @${resolvedHandle}`,
      cta: cta.trim().slice(0, 60) || 'Visit profile',
      status: 'ready',
    });

    setSavedNotice(`Campaign "${resolvedName}" saved as Ready to launch.`);
    window.setTimeout(() => setSavedNotice(null), 4000);
    setCampaignName('');
    setHeadline('');
    onClearTargetSeed();
  };

  const handleCopyBrief = async (campaign: AdCampaignDraft) => {
    const netNames = campaign.networks
      .map((id) => formatAdNetworkName(id, registrations))
      .join(', ');
    const text = [
      `Campaign: ${campaign.name}`,
      `Target account: @${campaign.targetHandle} (${formatPlatformLabel(campaign.targetPlatform)})`,
      campaign.targetProfileUrl ? `Profile URL: ${campaign.targetProfileUrl}` : '',
      `Networks: ${netNames}`,
      `Objective: ${OBJECTIVE_LABELS[campaign.objective]}`,
      `Daily budget: $${campaign.dailyBudgetUsd} USD`,
      `Headline: ${campaign.headline}`,
      `CTA: ${campaign.cta}`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(campaign.id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Clipboard may be blocked in restricted iframes
    }
  };

  const handleExportAdsCsv = () => {
    const dateKey = new Date().toISOString().slice(0, 10);
    downloadCsvFile(
      `audiencegrid-ads-${dateKey}.csv`,
      buildAdsExportCsv(registrations, campaigns),
    );
  };

  return (
    <div className="space-y-8">
      {/* Honest note */}
      <div className="px-4 py-3 rounded-xl bg-white border border-slate-200 flex items-start gap-2.5 text-xs text-slate-600 leading-relaxed">
        <Info className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
        <span>
          Register all ad accounts in one place and prepare campaigns for any social profile. For security, no ad passwords or billing details are stored here—campaigns are launched directly inside each official ad portal.
        </span>
      </div>

      {savedNotice ? (
        <div
          role="status"
          className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-900"
        >
          {savedNotice}
        </div>
      ) : null}

      {/* Push Ad Campaign Builder */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="text-base font-semibold text-slate-900">
              Push ad to account
            </h2>
            <p className="text-xs text-slate-500">
              Prepare a campaign brief targeting any fetched follower, CSV link, or your own social account.
            </p>
          </div>
          {targetSeed ? (
            <button
              type="button"
              onClick={onClearTargetSeed}
              className="text-xs text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 self-start sm:self-auto cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Clear pre-filled @{targetSeed.handle}
            </button>
          ) : null}
        </div>

        <form onSubmit={handleSubmitCampaign} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label htmlFor="ad-target-account" className="block text-xs font-medium text-slate-700">
                Target social account link or handle
              </label>
              <input
                id="ad-target-account"
                type="text"
                value={targetInput}
                onChange={(e) => setTargetInput(e.target.value)}
                placeholder="https://www.instagram.com/natgeo/ or @handle"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="ad-campaign-name" className="block text-xs font-medium text-slate-700">
                Campaign name
              </label>
              <input
                id="ad-campaign-name"
                type="text"
                value={campaignName}
                onChange={(e) => setCampaignName(e.target.value)}
                placeholder="e.g. Q1 Creator Follower Boost"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label htmlFor="ad-objective" className="block text-xs font-medium text-slate-700">
                Objective
              </label>
              <select
                id="ad-objective"
                value={objective}
                onChange={(e) => setObjective(e.target.value as AdCampaignDraft['objective'])}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:bg-white focus:border-blue-700 focus:outline-none"
              >
                <option value="follower_growth">Follower growth</option>
                <option value="profile_visits">Profile visits</option>
                <option value="content_boost">Content boost</option>
                <option value="conversions">Conversions</option>
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="ad-budget" className="block text-xs font-medium text-slate-700">
                Daily budget (USD)
              </label>
              <input
                id="ad-budget"
                type="number"
                min={1}
                step="any"
                value={dailyBudgetUsd}
                onChange={(e) => setDailyBudgetUsd(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:bg-white focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="ad-cta" className="block text-xs font-medium text-slate-700">
                Call to action
              </label>
              <input
                id="ad-cta"
                type="text"
                value={cta}
                onChange={(e) => setCta(e.target.value)}
                placeholder="Follow for daily tips"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:bg-white focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="ad-headline" className="block text-xs font-medium text-slate-700">
              Ad headline / hook
            </label>
            <input
              id="ad-headline"
              type="text"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="Write a concise hook to introduce this account to new audiences"
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-700 focus:outline-none"
            />
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-slate-700">
              Select ad networks ({selectedNetworks.length} selected)
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
              {AD_NETWORKS.map((net) => {
                const active = selectedNetworks.includes(net.id);
                const label = formatAdNetworkName(net.id, registrations);
                return (
                  <button
                    key={net.id}
                    type="button"
                    onClick={() => toggleNetwork(net.id)}
                    className={`px-3 py-2 text-xs font-medium rounded-lg border text-left transition-colors truncate cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {formError ? (
            <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {formError}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer"
            >
              <Megaphone className="w-3.5 h-3.5" />
              Save & prepare ad push
            </button>
          </div>
        </form>
      </section>

      {/* Saved Ad Campaigns */}
      {campaigns.length > 0 ? (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Prepared ad campaigns{' '}
                <span className="font-mono font-normal text-slate-500 tabular-nums">
                  ({campaigns.length})
                </span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Copy any brief directly into your registered ad network portal.
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportAdsCsv}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Ads CSV
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                  <th className="py-3 px-6">Campaign & target</th>
                  <th className="py-3 px-4">Networks</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Daily budget</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-6 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {campaigns.map((campaign) => (
                  <tr key={campaign.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-6 max-w-sm">
                      <div className="font-semibold text-slate-900 truncate">{campaign.name}</div>
                      <div className="text-slate-500 font-mono truncate">
                        @{campaign.targetHandle} · {formatPlatformLabel(campaign.targetPlatform)} ·{' '}
                        {formatRelativeDate(campaign.createdAtIso)}
                      </div>
                      <div className="text-slate-600 line-clamp-1 mt-0.5">{campaign.headline}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-700 max-w-xs">
                      {campaign.networks
                        .map((id) => formatAdNetworkName(id, registrations))
                        .join(', ')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                      ${campaign.dailyBudgetUsd}/day
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <select
                        value={campaign.status}
                        aria-label={`Status for ${campaign.name}`}
                        onChange={(e) =>
                          onUpdateCampaignStatus(
                            campaign.id,
                            e.target.value as AdCampaignDraft['status'],
                          )
                        }
                        className="px-2 py-1 text-xs bg-white border border-slate-200 rounded-md text-slate-800 focus:border-blue-700 focus:outline-none cursor-pointer"
                      >
                        <option value="draft">Draft</option>
                        <option value="ready">Ready to launch</option>
                        <option value="launched">Launched</option>
                      </select>
                    </td>
                    <td className="py-3 px-6">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleCopyBrief(campaign)}
                          aria-label="Copy campaign brief"
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          {copiedId === campaign.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-700" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copiedId === campaign.id ? 'Copied' : 'Copy brief'}
                        </button>
                        {campaign.targetProfileUrl ? (
                          <a
                            href={campaign.targetProfileUrl}
                            target="_blank"
                            rel="noreferrer noopener"
                            aria-label="Open target account"
                            className="p-1.5 text-slate-500 hover:text-blue-700 rounded-md hover:bg-slate-100"
                          >
                            <ArrowUpRight className="w-4 h-4" />
                          </a>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => onDeleteCampaign(campaign.id)}
                          aria-label="Delete campaign"
                          className="p-1.5 text-slate-400 hover:text-red-700 rounded-md hover:bg-slate-100 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/* Unified Ad Networks Registration Hub */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-0.5">
            <h2 className="text-base font-semibold text-slate-900">
              All ad registrations{' '}
              <span className="font-mono font-normal text-sm text-slate-500 tabular-nums">
                ({registeredCount}/{AD_NETWORKS.length} registered)
              </span>
            </h2>
            <p className="text-xs text-slate-500">
              Track registration status and non-secret account IDs for Microsoft Advertising, Google Ads, Amazon Ads, Apple Search Ads, Meta Ads, TikTok Ads, Pinterest Ads, Reddit Ads, Temu Ads, and any other ad network.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportAdsCsv}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>

        <div className="divide-y divide-slate-200">
          {AD_NETWORKS.map((net) => {
            const reg = registrations.find((r) => r.networkId === net.id) || {
              networkId: net.id,
              status: 'not_registered' as const,
              accountRef: '',
              customName: '',
              customPortalUrl: '',
              updatedAtIso: new Date().toISOString(),
            };
            const portalUrl =
              net.id === 'other'
                ? sanitizePortalUrl(reg.customPortalUrl)
                : net.portalUrl;

            return (
              <div
                key={net.id}
                className="px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/60 transition-colors"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <h3 className="text-sm font-semibold text-slate-900">
                      {net.id === 'other' && reg.customName?.trim()
                        ? reg.customName.trim()
                        : net.name}
                    </h3>
                    <span
                      className={`text-xs font-medium ${
                        reg.status === 'active'
                          ? 'text-emerald-700'
                          : reg.status === 'registered'
                            ? 'text-blue-700'
                            : reg.status === 'pending'
                              ? 'text-amber-700'
                              : 'text-slate-500'
                      }`}
                    >
                      {REGISTRATION_STATUS_OPTIONS.find((o) => o.value === reg.status)?.label}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 max-w-xl">{net.description}</p>
                  {net.id === 'other' ? (
                    <div className="flex flex-col sm:flex-row gap-2 pt-1.5 max-w-xl">
                      <input
                        type="text"
                        value={reg.customName || ''}
                        onChange={(e) =>
                          onUpdateRegistration('other', { customName: e.target.value })
                        }
                        placeholder="Custom network name (e.g. Snapchat Ads)"
                        aria-label="Custom ad network name"
                        className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:border-blue-700 focus:outline-none"
                      />
                      <input
                        type="text"
                        value={reg.customPortalUrl || ''}
                        onChange={(e) =>
                          onUpdateRegistration('other', { customPortalUrl: e.target.value })
                        }
                        placeholder="https://ads.example.com"
                        aria-label="Custom ad portal URL"
                        className="flex-1 px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-md focus:border-blue-700 focus:outline-none"
                      />
                    </div>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <input
                    type="text"
                    value={reg.accountRef}
                    onChange={(e) =>
                      onUpdateRegistration(net.id, { accountRef: e.target.value })
                    }
                    placeholder="Account ID / note"
                    aria-label={`${net.name} account ID or note`}
                    className="w-40 px-2.5 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-700 focus:outline-none"
                  />
                  <select
                    value={reg.status}
                    aria-label={`${net.name} registration status`}
                    onChange={(e) =>
                      onUpdateRegistration(net.id, {
                        status: e.target.value as AdRegistrationRecord['status'],
                      })
                    }
                    className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-800 focus:border-blue-700 focus:outline-none cursor-pointer"
                  >
                    {REGISTRATION_STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  {portalUrl ? (
                    <a
                      href={portalUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap inline-flex items-center gap-1"
                    >
                      Open portal
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </a>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
