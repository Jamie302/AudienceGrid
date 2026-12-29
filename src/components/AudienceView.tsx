import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Copy,
  Download,
  Megaphone,
  MessageSquareText,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  AdTargetSeed,
  FetchedAudienceReport,
  GeminiReplyDraft,
  GrowthPreferences,
  NormalizedFollower,
  OutreachNoteRecord,
} from '../types/audience';
import { buildFollowQueueCsv, downloadCsvFile } from '../lib/csvLinks';
import { formatRelativeDate } from '../lib/growthPlan';
import { Avatar } from './Avatar';

interface AudienceViewProps {
  report: FetchedAudienceReport | null;
  preferences: GrowthPreferences;
  outreachQueue: OutreachNoteRecord[];
  isSignedIn: boolean;
  onQueueFollower: (follower: NormalizedFollower, reason: string) => void;
  onQueueAllFollowers: (followers: NormalizedFollower[]) => Promise<number>;
  onPushAdToAccount: (target: AdTargetSeed) => void;
  onUpdateNoteStatus: (noteId: string, status: OutreachNoteRecord['status']) => void;
  onDeleteNote: (noteId: string) => void;
  onOpenOverview: () => void;
  onOpenLinksCsv: () => void;
}

export function AudienceView({
  report,
  preferences,
  outreachQueue,
  isSignedIn,
  onQueueFollower,
  onQueueAllFollowers,
  onPushAdToAccount,
  onUpdateNoteStatus,
  onDeleteNote,
  onOpenOverview,
  onOpenLinksCsv,
}: AudienceViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [queueFilter, setQueueFilter] = useState<'all' | 'queued' | 'done'>('all');
  const [drafts, setDrafts] = useState<Record<string, GeminiReplyDraft>>({});
  const [draftingId, setDraftingId] = useState<string | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [batchStatus, setBatchStatus] = useState<string | null>(null);

  const queuedHandles = useMemo(
    () => new Set(outreachQueue.map((n) => `${n.platform}:${n.handle.toLowerCase()}`)),
    [outreachQueue],
  );

  const filteredFollowers = useMemo(() => {
    const followers = report?.recentFollowers ?? [];
    if (!searchQuery.trim()) return followers;
    const q = searchQuery.toLowerCase();
    return followers.filter(
      (f) =>
        f.handle.toLowerCase().includes(q) ||
        f.displayName.toLowerCase().includes(q) ||
        f.bio.toLowerCase().includes(q),
    );
  }, [report, searchQuery]);

  const filteredQueue = useMemo(() => {
    if (queueFilter === 'all') return outreachQueue;
    return outreachQueue.filter((item) => item.status === queueFilter);
  }, [outreachQueue, queueFilter]);

  const handleDraftReply = async (follower: NormalizedFollower) => {
    if (!report) return;
    setDraftError(null);
    setDraftingId(follower.id);
    try {
      const resp = await fetch('/api/gemini/draft-reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform: report.platform,
          handle: follower.handle,
          displayName: follower.displayName,
          bio: follower.bio,
          tone: preferences.tone,
          niches: preferences.niches,
        }),
      });
      const data = (await resp.json()) as GeminiReplyDraft & { error?: string };
      if (!resp.ok) {
        throw new Error(data.error || 'Could not draft a reply.');
      }
      setDrafts((prev) => ({ ...prev, [follower.id]: data }));
    } catch (err) {
      setDraftError(err instanceof Error ? err.message : 'Unable to generate reply draft.');
    } finally {
      setDraftingId(null);
    }
  };

  const handleCopyDraft = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Clipboard may be blocked inside iframe
    }
  };

  return (
    <div className="space-y-8">
      {/* Real Fetched Followers */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-0.5">
            <h2 className="text-base font-semibold text-slate-900">Recent real followers</h2>
            <p className="text-xs text-slate-500">
              {report
                ? `Fetched from ${report.platform} for @${report.handle}`
                : 'Paste an Instagram, TikTok, Pinterest, or other social media link on Overview to track your audience'}
            </p>
          </div>
          {report && report.recentFollowers.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  void onQueueAllFollowers(filteredFollowers).then((count) => {
                    const msg =
                      count > 0
                        ? `Staged ${count} follower${count === 1 ? '' : 's'} into Recommendations to follow for manual review (automated follow bots are restricted by social platforms).`
                        : 'All displayed followers are already staged in your follow queue.';
                    setBatchStatus(msg);
                    window.setTimeout(() => setBatchStatus(null), 5000);
                  });
                }}
                className="px-3 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Queue all for follow
              </button>
              <div className="relative w-full sm:w-56">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter followers..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-blue-700 focus:outline-none"
                />
              </div>
            </div>
          ) : null}
        </div>

        {batchStatus ? (
          <div role="status" className="mx-6 mt-4 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
            {batchStatus}
          </div>
        ) : null}

        {draftError ? (
          <div role="alert" className="mx-6 mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
            {draftError}
          </div>
        ) : null}

        {!report ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-slate-600">
              No social account loaded yet. Paste an Instagram, TikTok, Pinterest, or other social media link on Overview, or import a CSV list.
            </p>
            <button
              type="button"
              onClick={onOpenOverview}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
            >
              Go to account lookup
            </button>
          </div>
        ) : filteredFollowers.length === 0 ? (
          <div className="p-8 space-y-2 text-sm text-slate-600">
            <p className="font-medium text-slate-900">
              {searchQuery ? 'No matching followers in this sample.' : 'Individual follower list not returned by this platform.'}
            </p>
            <p className="text-xs text-slate-500 max-w-xl">
              {searchQuery
                ? 'Clear your search filter to inspect the rest of the fetched audience.'
                : report.followersNote ||
                  'Use your CSV list and Recommendations to follow queue below to organize accounts to follow manually.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredFollowers.map((follower) => {
              const isQueued = queuedHandles.has(
                `${report.platform}:${follower.handle.toLowerCase()}`,
              );
              const draft = drafts[follower.id];
              const isDrafting = draftingId === follower.id;
              return (
                <div key={follower.id} className="px-6 py-4 space-y-3 hover:bg-slate-50/70 transition-colors">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5 min-w-0">
                      <Avatar
                        src={follower.avatarUrl}
                        alt={`${follower.displayName} avatar`}
                        name={follower.displayName}
                        size="md"
                      />
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-baseline gap-x-2">
                          <span className="text-sm font-semibold text-slate-900 truncate">
                            {follower.displayName}
                          </span>
                          <span className="text-xs font-mono text-slate-500 truncate">
                            @{follower.handle}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 line-clamp-2 max-w-xl">
                          {follower.bio || 'No bio listed'}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isDrafting}
                        onClick={() => void handleDraftReply(follower)}
                        className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-white border border-blue-200 hover:bg-blue-50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap flex items-center gap-1 cursor-pointer"
                      >
                        {isDrafting ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <MessageSquareText className="w-3.5 h-3.5" />
                        )}
                        {isDrafting ? 'Drafting...' : draft ? 'Redraft' : 'Draft reply'}
                      </button>
                      <button
                        type="button"
                        disabled={isQueued}
                        title="Platforms block automated follow bots — this stages the account into your approved follow queue."
                        onClick={() =>
                          onQueueFollower(
                            follower,
                            draft?.reply
                              ? draft.reply.slice(0, 220)
                              : follower.bio
                                ? `Engage and follow @${follower.handle}: ${follower.bio.slice(0, 80)}`
                                : `Staged for manual follow and review (@${follower.handle})`,
                          )
                        }
                        className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-emerald-50 disabled:text-emerald-700 disabled:border disabled:border-emerald-200 disabled:cursor-default rounded-lg transition-colors whitespace-nowrap flex items-center gap-1 cursor-pointer"
                      >
                        {isQueued ? <Check className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                        {isQueued ? 'Queued follow' : 'Queue follow'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onPushAdToAccount({
                            platform: report.platform,
                            handle: follower.handle,
                            profileUrl: follower.profileUrl,
                            displayName: follower.displayName,
                          })
                        }
                        className="px-3 py-1.5 text-xs font-medium text-blue-800 bg-white border border-blue-200 hover:bg-blue-50 rounded-lg transition-colors whitespace-nowrap flex items-center gap-1 cursor-pointer"
                      >
                        <Megaphone className="w-3.5 h-3.5" />
                        Push ad to this account
                      </button>
                      {follower.profileUrl ? (
                        <a
                          href={follower.profileUrl}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap flex items-center gap-1"
                        >
                          Open
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </a>
                      ) : null}
                    </div>
                  </div>

                  {draft ? (
                    <div className="sm:ml-13 p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1">
                        <p className="text-xs font-medium text-slate-500">Gemini reply draft</p>
                        <p className="text-sm text-slate-800 leading-snug">{draft.reply}</p>
                        {draft.followUpQuestion ? (
                          <p className="text-xs text-slate-600">Follow-up: {draft.followUpQuestion}</p>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopyDraft(follower.id, draft.reply)}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md whitespace-nowrap flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        {copiedId === follower.id ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedId === follower.id ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Personal Recommendations to Follow Queue */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Recommendations to follow</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {isSignedIn
                ? 'Synced to your account. Includes queued followers and accounts pushed from your CSV list.'
                : 'Stored locally until you sign in with Google. Includes queued followers and CSV-imported accounts.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
            <button
              type="button"
              onClick={onOpenLinksCsv}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Import CSV
            </button>
            <button
              type="button"
              disabled={outreachQueue.length === 0}
              onClick={() =>
                downloadCsvFile(
                  `audiencegrid-recommendations-${new Date().toISOString().slice(0, 10)}.csv`,
                  buildFollowQueueCsv(outreachQueue),
                )
              }
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['all', 'queued', 'done'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setQueueFilter(tab)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors capitalize cursor-pointer ${
                    queueFilter === tab
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredQueue.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Queue real followers above or import a CSV list to build your daily recommendations to follow.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                  <th className="py-3 px-6">Account</th>
                  <th className="py-3 px-4">Suggested action</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredQueue.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-6 whitespace-nowrap">
                      <div className="font-mono text-xs text-slate-900 font-medium">@{item.handle}</div>
                      <div className="text-xs text-slate-500 capitalize">
                        {item.platform} · {formatRelativeDate(item.createdAtIso)}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 max-w-md">{item.reason}</td>
                    <td className="py-3 px-4 text-xs capitalize whitespace-nowrap text-slate-700">
                      {item.status === 'done'
                        ? 'Completed'
                        : item.status === 'skipped'
                          ? 'Skipped'
                          : 'Queued'}
                    </td>
                    <td className="py-3 px-6">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            onPushAdToAccount({
                              platform: item.platform,
                              handle: item.handle,
                              profileUrl: item.profileUrl,
                            })
                          }
                          aria-label="Push ad to this account"
                          title="Push ad to this account"
                          className="p-1.5 text-slate-500 hover:text-blue-700 rounded-md hover:bg-slate-100 cursor-pointer"
                        >
                          <Megaphone className="w-4 h-4" />
                        </button>
                        {item.status !== 'done' ? (
                          <button
                            type="button"
                            onClick={() => onUpdateNoteStatus(item.id, 'done')}
                            aria-label="Mark completed"
                            className="p-1.5 text-slate-500 hover:text-emerald-700 rounded-md hover:bg-slate-100 cursor-pointer"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                        ) : null}
                        {item.status === 'queued' ? (
                          <button
                            type="button"
                            onClick={() => onUpdateNoteStatus(item.id, 'skipped')}
                            aria-label="Skip reminder"
                            className="p-1.5 text-slate-500 hover:text-amber-700 rounded-md hover:bg-slate-100 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        ) : null}
                        {item.profileUrl ? (
                          <a
                            href={item.profileUrl}
                            target="_blank"
                            rel="noreferrer noopener"
                            aria-label="Open profile"
                            className="p-1.5 text-slate-500 hover:text-blue-700 rounded-md hover:bg-slate-100"
                          >
                            <ArrowUpRight className="w-4 h-4" />
                          </a>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => onDeleteNote(item.id)}
                          aria-label="Remove from queue"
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
        )}
      </section>
    </div>
  );
}
