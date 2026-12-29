import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  BarChart3,
  CheckSquare,
  FileSpreadsheet,
  Link2,
  LogOut,
  Megaphone,
  Menu,
  RefreshCw,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import {
  addOutreachNote,
  auth,
  deleteOutreachNote,
  loadAudienceSnapshots,
  loadDailyPlan,
  loadOutreachNotes,
  loadUserPreferences,
  saveAudienceSnapshot,
  saveDailyPlan,
  saveUserPreferences,
  signInWithGoogle,
  signOutUser,
  testFirestoreConnection,
  updateOutreachStatus,
} from './lib/firebase';
import {
  DEFAULT_PREFERENCES,
  buildDailyActionPlan,
  getTodayKey,
} from './lib/growthPlan';
import { formatPlatformLabel } from './lib/accountParser';
import { getDefaultAdRegistrations } from './lib/adNetworks';
import type {
  AdCampaignDraft,
  AdNetworkId,
  AdRegistrationRecord,
  AdTargetSeed,
  AppView,
  AudienceSnapshotRecord,
  DailyPlanRecord,
  FetchedAudienceReport,
  GeminiInsightsResult,
  GrowthPreferences,
  ManualLinkNotice,
  NormalizedFollower,
  OAuthProviderId,
  OAuthProviderStatus,
  OutreachNoteRecord,
  PlatformId,
  SavedLinkRecord,
} from './types/audience';
import { Avatar } from './components/Avatar';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OverviewView } from './components/OverviewView';
import { AudienceView } from './components/AudienceView';
import { LinksCsvView } from './components/LinksCsvView';
import { PushAdsView } from './components/PushAdsView';
import { GrowthPlanView } from './components/GrowthPlanView';
import { ConnectionsView } from './components/ConnectionsView';
import { PreferencesView } from './components/PreferencesView';

const STORAGE_KEYS = {
  prefs: 'cadence_prefs_v1',
  snapshots: 'cadence_snapshots_v1',
  plan: 'cadence_daily_plan_v1',
  queue: 'cadence_outreach_queue_v1',
  savedLinks: 'cadence_saved_links_v1',
  adRegistrations: 'cadence_ad_registrations_v1',
  adCampaigns: 'cadence_ad_campaigns_v1',
};

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocal<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

const NAV_ITEMS: Array<{ id: AppView; label: string; icon: typeof BarChart3 }> = [
  { id: 'overview', label: 'Overview', icon: BarChart3 },
  { id: 'audience', label: 'Audience', icon: Users },
  { id: 'links', label: 'Links & CSV', icon: FileSpreadsheet },
  { id: 'ads', label: 'Push Ads', icon: Megaphone },
  { id: 'plan', label: 'Daily Plan', icon: CheckSquare },
  { id: 'connections', label: 'Connections', icon: Link2 },
  { id: 'preferences', label: 'Preferences', icon: SlidersHorizontal },
];

export default function App() {
  const [view, setView] = useState<AppView>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Firebase Auth state
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  // Live report state
  const [report, setReport] = useState<FetchedAudienceReport | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [manualLinkNotice, setManualLinkNotice] = useState<ManualLinkNotice | null>(null);
  const [geminiInsights, setGeminiInsights] = useState<GeminiInsightsResult | null>(null);
  const [geminiLoading, setGeminiLoading] = useState(false);
  const [geminiError, setGeminiError] = useState<string | null>(null);
  const [savingSnapshot, setSavingSnapshot] = useState(false);
  const [snapshotSavedLabel, setSnapshotSavedLabel] = useState<string | null>(null);

  // OAuth providers state
  const [providers, setProviders] = useState<OAuthProviderStatus[]>([]);
  const [redirectUri, setRedirectUri] = useState('');
  const [loadingProvider, setLoadingProvider] = useState<OAuthProviderId | null>(null);

  // User data (Firestore when signed in, localStorage when browsing)
  const todayKey = getTodayKey();
  const [preferences, setPreferences] = useState<GrowthPreferences>(() => {
    const saved = readLocal<GrowthPreferences>(STORAGE_KEYS.prefs, DEFAULT_PREFERENCES);
    const rawPlatform = saved.focusPlatform as string;
    if (
      rawPlatform === 'github' ||
      rawPlatform === 'gitlab' ||
      rawPlatform === 'bluesky' ||
      rawPlatform === 'mastodon' ||
      rawPlatform === 'linkedin' ||
      rawPlatform === 'threads' ||
      rawPlatform === 'facebook'
    ) {
      return { ...saved, focusPlatform: 'instagram' };
    }
    return saved;
  });
  const [snapshots, setSnapshots] = useState<AudienceSnapshotRecord[]>(() =>
    readLocal(STORAGE_KEYS.snapshots, []),
  );
  const [dailyPlan, setDailyPlan] = useState<DailyPlanRecord>(() => {
    const saved = readLocal<DailyPlanRecord | null>(STORAGE_KEYS.plan, null);
    if (saved && saved.dateKey === todayKey) return saved;
    return {
      dateKey: todayKey,
      targetFollowers: DEFAULT_PREFERENCES.targetDailyFollowers,
      actualGain: 0,
      completedItemIds: [],
      totalCount: 6,
    };
  });
  const [outreachQueue, setOutreachQueue] = useState<OutreachNoteRecord[]>(() =>
    readLocal(STORAGE_KEYS.queue, []),
  );
  const [savedLinks, setSavedLinks] = useState<SavedLinkRecord[]>(() =>
    readLocal<SavedLinkRecord[]>(STORAGE_KEYS.savedLinks, []).filter((item) => {
      const p = item.platform as string;
      return (
        p !== 'github' &&
        p !== 'gitlab' &&
        p !== 'linkedin' &&
        p !== 'threads' &&
        p !== 'facebook' &&
        p !== 'bluesky' &&
        p !== 'mastodon'
      );
    }),
  );
  const [linkSavedToCsvLabel, setLinkSavedToCsvLabel] = useState<string | null>(null);
  const [adRegistrations, setAdRegistrations] = useState<AdRegistrationRecord[]>(() => {
    const saved = readLocal<AdRegistrationRecord[] | null>(STORAGE_KEYS.adRegistrations, null);
    if (!saved || !Array.isArray(saved) || saved.length === 0) {
      return getDefaultAdRegistrations();
    }
    const defaults = getDefaultAdRegistrations();
    return defaults.map((def) => saved.find((s) => s.networkId === def.networkId) || def);
  });
  const [adCampaigns, setAdCampaigns] = useState<AdCampaignDraft[]>(() =>
    readLocal(STORAGE_KEYS.adCampaigns, []),
  );
  const [adTargetSeed, setAdTargetSeed] = useState<AdTargetSeed | null>(null);

  // Test Firestore connection on boot and subscribe to auth state
  useEffect(() => {
    void testFirestoreConnection();
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Load persisted data once authenticated
  useEffect(() => {
    if (!authReady || !user) return;
    let active = true;
    const uid = user.uid;

    void (async () => {
      try {
        const [remotePrefs, remoteSnapshots, remotePlan, remoteQueue] = await Promise.all([
          loadUserPreferences(uid),
          loadAudienceSnapshots(uid),
          loadDailyPlan(uid, todayKey),
          loadOutreachNotes(uid),
        ]);
        if (!active) return;
        if (remotePrefs) setPreferences(remotePrefs);
        setSnapshots(remoteSnapshots);
        if (remotePlan) {
          setDailyPlan(remotePlan);
        } else {
          setDailyPlan({
            dateKey: todayKey,
            targetFollowers: remotePrefs?.targetDailyFollowers ?? preferences.targetDailyFollowers,
            actualGain: 0,
            completedItemIds: [],
            totalCount: 6,
          });
        }
        setOutreachQueue(remoteQueue);
      } catch (err) {
        console.error('Failed loading user data:', err);
      }
    })();

    return () => {
      active = false;
    };
  }, [authReady, user, todayKey]);

  const fetchProvidersStatus = useCallback(async () => {
    try {
      const resp = await fetch('/api/auth/providers', { credentials: 'include' });
      if (!resp.ok) return;
      const data = (await resp.json()) as {
        redirectUri: string;
        providers: OAuthProviderStatus[];
      };
      setRedirectUri(data.redirectUri || '');
      setProviders(data.providers || []);
    } catch {
      // Ignore transient network errors during boot
    }
  }, []);

  useEffect(() => {
    void fetchProvidersStatus();
  }, [fetchProvidersStatus]);

  const handleLookup = useCallback(
    async (platform: 'auto' | 'instagram' | 'tiktok' | 'pinterest', input: string) => {
      setLookupError(null);
      setManualLinkNotice(null);
      setGeminiInsights(null);
      setGeminiError(null);
      setLookupLoading(true);
      setSnapshotSavedLabel(null);
      try {
        const resp = await fetch(
          `/api/lookup?platform=${encodeURIComponent(platform)}&input=${encodeURIComponent(input)}`,
          { credentials: 'include' },
        );
        const data = (await resp.json()) as FetchedAudienceReport & {
          error?: string;
          status?: string;
          platform?: string;
          handle?: string;
          canonicalUrl?: string;
          message?: string;
        };
        if (!resp.ok) {
          throw new Error(data.error || 'Could not load that social media account.');
        }
        if (data.status === 'requires_oauth') {
          const allowedNoticePlatforms: PlatformId[] = [
            'instagram',
            'tiktok',
            'pinterest',
            'x',
            'youtube',
            'snapchat',
            'reddit',
            'other',
          ];
          const noticePlatform = allowedNoticePlatforms.includes(data.platform as PlatformId)
            ? (data.platform as PlatformId)
            : 'other';
          setManualLinkNotice({
            platform: noticePlatform,
            handle: data.handle || input.trim(),
            canonicalUrl: data.canonicalUrl || input.trim(),
            message:
              data.message ||
              'Log your current follower count to track daily progress, save this link to your CSV list, or generate a Gemini strategy.',
          });
          return;
        }
        setReport(data);
      } catch (err) {
        setLookupError(err instanceof Error ? err.message : 'Unable to check account right now.');
      } finally {
        setLookupLoading(false);
      }
    },
    [],
  );

  const handleGenerateGemini = useCallback(
    async (opts?: { accountLink?: string; platformHint?: string }) => {
      setGeminiError(null);
      setGeminiLoading(true);
      try {
        const resp = await fetch('/api/gemini/insights', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            report: opts?.accountLink ? undefined : report || undefined,
            accountLink: opts?.accountLink,
            platformHint: opts?.platformHint,
            preferences: {
              targetDailyFollowers: preferences.targetDailyFollowers,
              niches: preferences.niches,
              tone: preferences.tone,
              dailyMinutes: preferences.dailyMinutes,
            },
          }),
        });
        const data = (await resp.json()) as GeminiInsightsResult & { error?: string };
        if (!resp.ok) {
          throw new Error(data.error || 'Could not generate Gemini insights.');
        }
        setGeminiInsights(data);
      } catch (err) {
        setGeminiError(err instanceof Error ? err.message : 'Unable to reach Gemini right now.');
      } finally {
        setGeminiLoading(false);
      }
    },
    [report, preferences],
  );

  const handleLoadOAuthReport = useCallback(async (provider: OAuthProviderId) => {
    setLookupError(null);
    setManualLinkNotice(null);
    setGeminiInsights(null);
    setGeminiError(null);
    setLoadingProvider(provider);
    setSnapshotSavedLabel(null);
    try {
      const resp = await fetch(`/api/oauth/${encodeURIComponent(provider)}/report`, {
        credentials: 'include',
      });
      const data = (await resp.json()) as FetchedAudienceReport & { error?: string };
      if (!resp.ok) {
        throw new Error(data.error || 'Could not fetch connected profile metrics.');
      }
      setReport(data);
      setView('overview');
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Failed to sync connected account.');
    } finally {
      setLoadingProvider(null);
    }
  }, []);

  const handleSaveSnapshot = useCallback(async () => {
    if (!report) return;
    setSavingSnapshot(true);
    try {
      let record: AudienceSnapshotRecord;
      if (user) {
        record = await saveAudienceSnapshot(user.uid, report);
      } else {
        record = {
          id: `local-${Date.now()}`,
          platform: report.platform,
          handle: report.handle,
          followers: report.followers,
          following: report.following,
          postsCount: report.postsCount,
          engagementRate: report.engagementRate,
          avgInteractions: report.avgInteractions,
          source: report.source,
          capturedAtIso: report.fetchedAt,
        };
      }
      setSnapshots((prev) => {
        const next = [record, ...prev].slice(0, 30);
        if (!user) writeLocal(STORAGE_KEYS.snapshots, next);
        return next;
      });
      setSnapshotSavedLabel('Snapshot saved');
      window.setTimeout(() => setSnapshotSavedLabel(null), 2200);
    } catch (err) {
      console.error('Snapshot save error:', err);
    } finally {
      setSavingSnapshot(false);
    }
  }, [report, user]);

  const handleSaveManualBaseline = useCallback(
    async (target: {
      platform: PlatformId;
      handle: string;
      profileUrl: string;
      followers: number;
      following?: number;
      postsCount?: number;
      displayName?: string;
      avatarUrl?: string;
    }) => {
      const followers = Math.max(0, Math.round(target.followers));
      const following = Math.max(0, Math.round(target.following ?? 0));
      const postsCount = Math.max(0, Math.round(target.postsCount ?? 0));
      const ratio =
        following > 0 ? Number((followers / following).toFixed(2)) : followers;
      const isUpdatingSameReport =
        report &&
        report.platform === target.platform &&
        report.handle === target.handle;
      const platformLabel = formatPlatformLabel(target.platform);
      const nowIso = new Date().toISOString();

      const nextReport: FetchedAudienceReport = {
        platform: target.platform,
        source: isUpdatingSameReport ? report.source : 'public_api',
        handle: target.handle,
        displayName:
          target.displayName ||
          (isUpdatingSameReport ? report.displayName : `@${target.handle}`),
        bio: isUpdatingSameReport
          ? report.bio
          : `Manually logged ${platformLabel} baseline for daily organic growth tracking.`,
        avatarUrl:
          target.avatarUrl || (isUpdatingSameReport ? report.avatarUrl : ''),
        profileUrl:
          target.profileUrl || (isUpdatingSameReport ? report.profileUrl : ''),
        followers,
        following,
        postsCount,
        engagementRate: 0,
        avgInteractions: 0,
        replyRatio: 0,
        followerFollowingRatio: ratio,
        bestPostingHourLabel: '—',
        recentPosts: isUpdatingSameReport ? report.recentPosts : [],
        recentFollowers: isUpdatingSameReport ? report.recentFollowers : [],
        hourlyActivity: isUpdatingSameReport ? report.hourlyActivity : [],
        insights: [
          {
            id: 'manual-baseline-tracked',
            title: `Baseline logged for ${platformLabel}`,
            detail: `Your current count of ${followers.toLocaleString()} followers is saved as a tracking baseline. Update it each evening or run Gemini strategy to plan your daily +${preferences.targetDailyFollowers} organic growth actions.`,
            metricLabel: 'Daily target',
            metricValue: `+${preferences.targetDailyFollowers}/day`,
            priority: 'high',
          },
          {
            id: 'manual-baseline-api-scope',
            title: 'Why post-level metrics are blank',
            detail: `${platformLabel} restricts automated public follower and post scraping. Save updated counts here to chart real follower growth over time while using your Daily Plan and Gemini strategy for execution.`,
            metricLabel: 'Data mode',
            metricValue: 'Logged baseline',
            priority: 'steady',
          },
        ],
        fetchedAt: nowIso,
        followersNote: `Follower count manually logged on ${new Date(nowIso).toLocaleDateString()}.`,
        statsLimited: false,
      };

      setReport(nextReport);
      setManualLinkNotice(null);
      setLookupError(null);
      setSavingSnapshot(true);

      try {
        let record: AudienceSnapshotRecord;
        if (user) {
          record = await saveAudienceSnapshot(user.uid, nextReport);
        } else {
          record = {
            id: `local-${Date.now()}`,
            platform: nextReport.platform,
            handle: nextReport.handle,
            followers: nextReport.followers,
            following: nextReport.following,
            postsCount: nextReport.postsCount,
            engagementRate: nextReport.engagementRate,
            avgInteractions: nextReport.avgInteractions,
            source: nextReport.source,
            capturedAtIso: nextReport.fetchedAt,
          };
        }
        setSnapshots((prev) => {
          const next = [record, ...prev].slice(0, 30);
          if (!user) writeLocal(STORAGE_KEYS.snapshots, next);
          return next;
        });
        setSnapshotSavedLabel('Baseline saved');
        window.setTimeout(() => setSnapshotSavedLabel(null), 2200);
      } catch (err) {
        console.error('Baseline snapshot save error:', err);
      } finally {
        setSavingSnapshot(false);
      }
    },
    [report, user, preferences.targetDailyFollowers],
  );

  const planItems = useMemo(
    () => buildDailyActionPlan(report, preferences),
    [report, preferences],
  );

  const persistPlan = useCallback(
    async (nextPlan: DailyPlanRecord) => {
      setDailyPlan(nextPlan);
      if (user) {
        await saveDailyPlan(user.uid, nextPlan);
      } else {
        writeLocal(STORAGE_KEYS.plan, nextPlan);
      }
    },
    [user],
  );

  const handleTogglePlanItem = useCallback(
    (itemId: string) => {
      const exists = dailyPlan.completedItemIds.includes(itemId);
      const completedItemIds = exists
        ? dailyPlan.completedItemIds.filter((id) => id !== itemId)
        : [...dailyPlan.completedItemIds, itemId].slice(0, 25);
      const next: DailyPlanRecord = {
        ...dailyPlan,
        dateKey: todayKey,
        targetFollowers: preferences.targetDailyFollowers,
        completedItemIds,
        totalCount: planItems.length,
      };
      void persistPlan(next);
    },
    [dailyPlan, todayKey, preferences.targetDailyFollowers, planItems.length, persistPlan],
  );

  const handleUpdateActualGain = useCallback(
    (actualGain: number) => {
      const next: DailyPlanRecord = {
        ...dailyPlan,
        dateKey: todayKey,
        targetFollowers: preferences.targetDailyFollowers,
        actualGain,
        totalCount: planItems.length,
      };
      void persistPlan(next);
    },
    [dailyPlan, todayKey, preferences.targetDailyFollowers, planItems.length, persistPlan],
  );

  const handleSavePreferences = useCallback(
    async (nextPrefs: GrowthPreferences) => {
      setPreferences(nextPrefs);
      if (user) {
        await saveUserPreferences(user.uid, nextPrefs);
      } else {
        writeLocal(STORAGE_KEYS.prefs, nextPrefs);
      }
    },
    [user],
  );

  const handleQueueFollower = useCallback(
    async (follower: NormalizedFollower, reason: string) => {
      if (!report) return;
      if (user) {
        const saved = await addOutreachNote(user.uid, {
          platform: report.platform,
          handle: follower.handle,
          profileUrl: follower.profileUrl,
          reason,
          status: 'queued',
        });
        setOutreachQueue((prev) => [saved, ...prev]);
      } else {
        const localNote: OutreachNoteRecord = {
          id: `local-${Date.now()}-${follower.id}`,
          platform: report.platform,
          handle: follower.handle,
          profileUrl: follower.profileUrl,
          reason,
          status: 'queued',
          createdAtIso: new Date().toISOString(),
        };
        setOutreachQueue((prev) => {
          const next = [localNote, ...prev].slice(0, 40);
          writeLocal(STORAGE_KEYS.queue, next);
          return next;
        });
      }
    },
    [report, user],
  );

  const handleUpdateNoteStatus = useCallback(
    async (noteId: string, status: OutreachNoteRecord['status']) => {
      setOutreachQueue((prev) => {
        const next = prev.map((item) => (item.id === noteId ? { ...item, status } : item));
        if (!user) writeLocal(STORAGE_KEYS.queue, next);
        return next;
      });
      if (user && !noteId.startsWith('local-')) {
        await updateOutreachStatus(user.uid, noteId, status);
      }
    },
    [user],
  );

  const handleDeleteNote = useCallback(
    async (noteId: string) => {
      setOutreachQueue((prev) => {
        const next = prev.filter((item) => item.id !== noteId);
        if (!user) writeLocal(STORAGE_KEYS.queue, next);
        return next;
      });
      if (user && !noteId.startsWith('local-')) {
        await deleteOutreachNote(user.uid, noteId);
      }
    },
    [user],
  );

  const handleAddSavedLinks = useCallback(
    (
      entries: Array<{
        platform: PlatformId;
        handle: string;
        profileUrl: string;
        note: string;
        source: SavedLinkRecord['source'];
      }>,
    ) => {
      if (entries.length === 0) return;
      const nowIso = new Date().toISOString();
      setSavedLinks((prev) => {
        const byKey = new Map(
          prev.map((item) => [`${item.platform}:${item.handle.toLowerCase()}`, item]),
        );
        for (const entry of entries) {
          const handle = entry.handle.trim().slice(0, 120);
          if (!handle) continue;
          const key = `${entry.platform}:${handle.toLowerCase()}`;
          const existing = byKey.get(key);
          if (existing) {
            if (!existing.note && entry.note.trim()) {
              byKey.set(key, {
                ...existing,
                note: entry.note.trim().slice(0, 220),
              });
            }
            continue;
          }
          byKey.set(key, {
            id: `link-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            platform: entry.platform,
            handle,
            profileUrl: entry.profileUrl.trim().slice(0, 300),
            note: entry.note.trim().slice(0, 220),
            source: entry.source,
            addedAtIso: nowIso,
          });
        }
        const next = Array.from(byKey.values())
          .sort((a, b) => b.addedAtIso.localeCompare(a.addedAtIso))
          .slice(0, 500);
        writeLocal(STORAGE_KEYS.savedLinks, next);
        return next;
      });
      setLinkSavedToCsvLabel('Saved to CSV list');
      window.setTimeout(() => setLinkSavedToCsvLabel(null), 2200);
    },
    [],
  );

  const handleRemoveSavedLink = useCallback((id: string) => {
    setSavedLinks((prev) => {
      const next = prev.filter((item) => item.id !== id);
      writeLocal(STORAGE_KEYS.savedLinks, next);
      return next;
    });
  }, []);

  const handlePushLinksToFollowQueue = useCallback(
    async (
      entries: Array<{
        platform: PlatformId;
        handle: string;
        profileUrl: string;
        reason: string;
      }>,
    ): Promise<number> => {
      const existingKeys = new Set(
        outreachQueue.map((item) => `${item.platform}:${item.handle.toLowerCase()}`),
      );
      const uniqueEntries = entries.filter((entry) => {
        const key = `${entry.platform}:${entry.handle.toLowerCase()}`;
        if (existingKeys.has(key)) return false;
        existingKeys.add(key);
        return true;
      });
      if (uniqueEntries.length === 0) return 0;

      if (user) {
        const created: OutreachNoteRecord[] = [];
        for (const entry of uniqueEntries) {
          const saved = await addOutreachNote(user.uid, {
            platform: entry.platform,
            handle: entry.handle,
            profileUrl: entry.profileUrl,
            reason: entry.reason.slice(0, 240) || 'Recommended to follow from CSV list',
            status: 'queued',
          });
          created.push(saved);
        }
        setOutreachQueue((prev) => [...created.reverse(), ...prev]);
        return created.length;
      }

      const nowIso = new Date().toISOString();
      const localItems: OutreachNoteRecord[] = uniqueEntries.map((entry, idx) => ({
        id: `local-${Date.now()}-${idx}-${entry.handle}`,
        platform: entry.platform,
        handle: entry.handle.trim().slice(0, 120),
        profileUrl: /^https?:\/\//i.test(entry.profileUrl)
          ? entry.profileUrl.slice(0, 300)
          : '',
        reason: entry.reason.slice(0, 240) || 'Recommended to follow from CSV list',
        status: 'queued',
        createdAtIso: nowIso,
      }));
      setOutreachQueue((prev) => {
        const next = [...localItems, ...prev].slice(0, 100);
        writeLocal(STORAGE_KEYS.queue, next);
        return next;
      });
      return localItems.length;
    },
    [outreachQueue, user],
  );

  const handleQueueAllFollowers = useCallback(
    async (followers: NormalizedFollower[]): Promise<number> => {
      if (!report || followers.length === 0) return 0;
      return handlePushLinksToFollowQueue(
        followers.map((f) => ({
          platform: report.platform,
          handle: f.handle,
          profileUrl: f.profileUrl,
          reason: f.bio
            ? `Staged for follow & reply: ${f.bio.slice(0, 100)}`
            : `Staged for manual follow and review (@${f.handle})`,
        })),
      );
    },
    [report, handlePushLinksToFollowQueue],
  );

  const handlePushAdToAccount = useCallback((target: AdTargetSeed) => {
    setAdTargetSeed(target);
    setView('ads');
  }, []);

  const handleUpdateAdRegistration = useCallback(
    (
      networkId: AdNetworkId,
      patch: Partial<
        Pick<AdRegistrationRecord, 'status' | 'accountRef' | 'customName' | 'customPortalUrl'>
      >,
    ) => {
      const nowIso = new Date().toISOString();
      setAdRegistrations((prev) => {
        const next = prev.map((reg) =>
          reg.networkId === networkId
            ? { ...reg, ...patch, updatedAtIso: nowIso }
            : reg,
        );
        writeLocal(STORAGE_KEYS.adRegistrations, next);
        return next;
      });
    },
    [],
  );

  const handleCreateAdCampaign = useCallback(
    (draft: Omit<AdCampaignDraft, 'id' | 'createdAtIso'>) => {
      const newCampaign: AdCampaignDraft = {
        ...draft,
        id: `ad-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        createdAtIso: new Date().toISOString(),
      };
      setAdCampaigns((prev) => {
        const next = [newCampaign, ...prev].slice(0, 100);
        writeLocal(STORAGE_KEYS.adCampaigns, next);
        return next;
      });
    },
    [],
  );

  const handleUpdateAdCampaignStatus = useCallback(
    (id: string, status: AdCampaignDraft['status']) => {
      setAdCampaigns((prev) => {
        const next = prev.map((c) => (c.id === id ? { ...c, status } : c));
        writeLocal(STORAGE_KEYS.adCampaigns, next);
        return next;
      });
    },
    [],
  );

  const handleDeleteAdCampaign = useCallback((id: string) => {
    setAdCampaigns((prev) => {
      const next = prev.filter((c) => c.id !== id);
      writeLocal(STORAGE_KEYS.adCampaigns, next);
      return next;
    });
  }, []);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in could not be completed.');
    }
  };

  const handleRefreshActive = () => {
    if (!report) {
      setView('overview');
      return;
    }
    if (
      report.source === 'oauth' &&
      (report.platform === 'instagram' ||
        report.platform === 'tiktok' ||
        report.platform === 'pinterest' ||
        report.platform === 'x')
    ) {
      void handleLoadOAuthReport(report.platform);
    } else if (
      report.platform === 'instagram' ||
      report.platform === 'tiktok' ||
      report.platform === 'pinterest'
    ) {
      void handleLookup(report.platform, report.profileUrl || report.handle);
    } else {
      void handleLookup('auto', report.profileUrl || report.handle);
    }
  };

  const activeNavLabel = NAV_ITEMS.find((i) => i.id === view)?.label || 'Overview';
  const connectedCount = providers.filter((p) => p.connected).length;

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      <div className="h-16 px-6 flex items-center justify-between border-b border-slate-200">
        <span className="text-lg font-bold tracking-tight text-slate-900 font-display whitespace-nowrap">
          AudienceGrid
        </span>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 p-3 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setView(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-slate-100 text-slate-900'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-blue-700' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </span>
              {item.id === 'connections' && connectedCount > 0 ? (
                <span className="text-xs font-mono tabular-nums text-emerald-700">
                  {connectedCount}
                </span>
              ) : null}
              {item.id === 'audience' && outreachQueue.filter((q) => q.status === 'queued').length > 0 ? (
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {outreachQueue.filter((q) => q.status === 'queued').length}
                </span>
              ) : null}
              {item.id === 'links' && savedLinks.length > 0 ? (
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {savedLinks.length}
                </span>
              ) : null}
              {item.id === 'ads' &&
              adRegistrations.filter((r) => r.status === 'registered' || r.status === 'active')
                .length > 0 ? (
                <span className="text-xs font-mono tabular-nums text-emerald-700">
                  {
                    adRegistrations.filter(
                      (r) => r.status === 'registered' || r.status === 'active',
                    ).length
                  }
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 space-y-3">
        {user ? (
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar
                src={user.photoURL || undefined}
                alt={user.displayName || 'User profile'}
                name={user.displayName || user.email || 'User'}
                size="sm"
              />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 truncate">
                  {user.displayName || 'Account'}
                </div>
                <div className="text-[11px] text-slate-500 truncate">{user.email}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void signOutUser()}
              aria-label="Sign out"
              className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md hover:bg-slate-100 shrink-0 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-xs text-slate-500 leading-snug">
              Sign in with Google to save snapshots and daily plans across devices.
            </p>
            <button
              type="button"
              onClick={() => void handleSignIn()}
              className="w-full px-3 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Sign in with Google
            </button>
            {authError ? (
              <p className="text-xs text-red-700 leading-snug">{authError}</p>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-slate-50 flex">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:block w-62 shrink-0 h-screen sticky top-0">
          {sidebarContent}
        </aside>

        {/* Mobile Drawer */}
        {mobileMenuOpen ? (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-slate-900/40"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <div className="relative w-72 max-w-[85vw] h-full z-10">{sidebarContent}</div>
          </div>
        ) : null}

        {/* Main Workspace */}
        <div className="flex-1 min-w-0 flex flex-col">
          <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation"
                className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md cursor-pointer"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="flex items-center gap-2 text-sm min-w-0 whitespace-nowrap">
                <span className="text-slate-500 hidden sm:inline">Workspace</span>
                <span className="text-slate-300 hidden sm:inline">/</span>
                <h1 className="font-semibold text-slate-900 truncate">{activeNavLabel}</h1>
                {report ? (
                  <>
                    <span className="text-slate-300 hidden md:inline">·</span>
                    <span className="text-xs font-mono text-slate-500 hidden md:inline truncate max-w-[200px]">
                      @{report.handle}
                    </span>
                  </>
                ) : null}
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={handleRefreshActive}
                disabled={lookupLoading || Boolean(loadingProvider)}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${lookupLoading || loadingProvider ? 'animate-spin' : ''}`}
                />
                {report ? 'Refresh metrics' : 'Look up profile'}
              </button>
            </div>
          </header>

          <main className="flex-1 p-4 sm:p-8 max-w-6xl w-full mx-auto">
            {view === 'overview' ? (
              <OverviewView
                report={report}
                loading={lookupLoading}
                error={lookupError}
                manualLinkNotice={manualLinkNotice}
                geminiInsights={geminiInsights}
                geminiLoading={geminiLoading}
                geminiError={geminiError}
                onLookup={(p, h) => void handleLookup(p, h)}
                onSaveManualBaseline={(target) => void handleSaveManualBaseline(target)}
                onDismissNotice={() => setManualLinkNotice(null)}
                onGenerateGemini={(opts) => void handleGenerateGemini(opts)}
                onSaveSnapshot={() => void handleSaveSnapshot()}
                savingSnapshot={savingSnapshot}
                snapshotSavedLabel={snapshotSavedLabel}
                onSaveLinkToCsv={(entry) => handleAddSavedLinks([entry])}
                linkSavedToCsvLabel={linkSavedToCsvLabel}
                onPushAdToAccount={handlePushAdToAccount}
                onOpenPlan={() => setView('plan')}
                onOpenAudience={() => setView('audience')}
                onOpenConnections={() => setView('connections')}
              />
            ) : null}

            {view === 'audience' ? (
              <AudienceView
                report={report}
                preferences={preferences}
                outreachQueue={outreachQueue}
                isSignedIn={Boolean(user)}
                onQueueFollower={(f, r) => void handleQueueFollower(f, r)}
                onQueueAllFollowers={handleQueueAllFollowers}
                onPushAdToAccount={handlePushAdToAccount}
                onUpdateNoteStatus={(id, status) => void handleUpdateNoteStatus(id, status)}
                onDeleteNote={(id) => void handleDeleteNote(id)}
                onOpenOverview={() => setView('overview')}
                onOpenLinksCsv={() => setView('links')}
              />
            ) : null}

            {view === 'links' ? (
              <LinksCsvView
                savedLinks={savedLinks}
                outreachQueue={outreachQueue}
                onAddSavedLinks={handleAddSavedLinks}
                onRemoveSavedLink={handleRemoveSavedLink}
                onPushLinksToFollowQueue={handlePushLinksToFollowQueue}
                onOpenAudience={() => setView('audience')}
              />
            ) : null}

            {view === 'ads' ? (
              <PushAdsView
                registrations={adRegistrations}
                campaigns={adCampaigns}
                targetSeed={adTargetSeed}
                onClearTargetSeed={() => setAdTargetSeed(null)}
                onUpdateRegistration={handleUpdateAdRegistration}
                onCreateCampaign={handleCreateAdCampaign}
                onUpdateCampaignStatus={handleUpdateAdCampaignStatus}
                onDeleteCampaign={handleDeleteAdCampaign}
              />
            ) : null}

            {view === 'plan' ? (
              <GrowthPlanView
                planItems={planItems}
                dailyPlan={dailyPlan}
                preferences={preferences}
                snapshots={snapshots}
                onToggleItem={handleTogglePlanItem}
                onUpdateActualGain={handleUpdateActualGain}
                onEditPreferences={() => setView('preferences')}
              />
            ) : null}

            {view === 'connections' ? (
              <ConnectionsView
                providers={providers}
                redirectUri={redirectUri}
                onRefreshStatus={() => void fetchProvidersStatus()}
                onLoadOAuthReport={(provider) => void handleLoadOAuthReport(provider)}
                loadingProvider={loadingProvider}
              />
            ) : null}

            {view === 'preferences' ? (
              <PreferencesView
                preferences={preferences}
                isSignedIn={Boolean(user)}
                onSave={handleSavePreferences}
              />
            ) : null}
          </main>
        </div>
      </div>
    </ErrorBoundary>
  );
}
