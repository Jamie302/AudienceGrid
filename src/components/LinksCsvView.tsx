import { useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Download,
  FileSpreadsheet,
  Plus,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  OutreachNoteRecord,
  PlatformId,
  SavedLinkRecord,
} from '../types/audience';
import { formatPlatformLabel, parseAccountInput } from '../lib/accountParser';
import {
  buildLinksCsv,
  buildSampleTemplateCsv,
  downloadCsvFile,
  parseLinksCsv,
  type ParsedCsvRow,
} from '../lib/csvLinks';
import { formatRelativeDate } from '../lib/growthPlan';

interface LinksCsvViewProps {
  savedLinks: SavedLinkRecord[];
  outreachQueue: OutreachNoteRecord[];
  onAddSavedLinks: (
    entries: Array<{
      platform: PlatformId;
      handle: string;
      profileUrl: string;
      note: string;
      source: SavedLinkRecord['source'];
    }>,
  ) => void;
  onRemoveSavedLink: (id: string) => void;
  onPushLinksToFollowQueue: (
    entries: Array<{
      platform: PlatformId;
      handle: string;
      profileUrl: string;
      reason: string;
    }>,
  ) => Promise<number>;
  onOpenAudience: () => void;
}


export function LinksCsvView({
  savedLinks,
  outreachQueue,
  onAddSavedLinks,
  onRemoveSavedLink,
  onPushLinksToFollowQueue,
  onOpenAudience,
}: LinksCsvViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Quick manual link entry
  const [linkInput, setLinkInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [addError, setAddError] = useState<string | null>(null);

  // CSV import state
  const [rawCsvText, setRawCsvText] = useState('');
  const [importFileName, setImportFileName] = useState<string | null>(null);
  const [importRows, setImportRows] = useState<ParsedCsvRow[]>([]);
  const [importTruncated, setImportTruncated] = useState(false);
  const [selectedRowNums, setSelectedRowNums] = useState<Set<number>>(new Set());
  const [importError, setImportError] = useState<string | null>(null);
  const [pushing, setPushing] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const queuedKeys = useMemo(
    () => new Set(outreachQueue.map((item) => `${item.platform}:${item.handle.toLowerCase()}`)),
    [outreachQueue],
  );

  const unqueuedSavedLinks = useMemo(
    () =>
      savedLinks.filter(
        (link) => !queuedKeys.has(`${link.platform}:${link.handle.toLowerCase()}`),
      ),
    [savedLinks, queuedKeys],
  );

  const validImportRows = useMemo(
    () => importRows.filter((row) => row.valid && row.platform),
    [importRows],
  );

  const invalidImportCount = importRows.length - validImportRows.length;

  const showFeedback = (msg: string) => {
    setFeedbackMessage(msg);
    window.setTimeout(() => {
      setFeedbackMessage((current) => (current === msg ? null : current));
    }, 4500);
  };

  const handleAddSingleLink = (e: React.FormEvent) => {
    e.preventDefault();
    setAddError(null);
    const trimmed = linkInput.trim();
    if (!trimmed) {
      setAddError('Paste an Instagram, TikTok, Pinterest, or other social media profile link.');
      return;
    }
    const parsed = parseAccountInput(trimmed, 'auto');
    if (parsed.unsupportedReason || !parsed.platform || !parsed.handle) {
      setAddError(
        parsed.unsupportedReason ||
          'Enter a valid Instagram, TikTok, Pinterest, or other social media profile link.',
      );
      return;
    }
    const canonicalUrl = parsed.canonicalUrl || trimmed;
    onAddSavedLinks([
      {
        platform: parsed.platform,
        handle: parsed.handle,
        profileUrl: canonicalUrl,
        note: noteInput.trim().slice(0, 220),
        source: 'manual',
      },
    ]);
    setLinkInput('');
    setNoteInput('');
    showFeedback(`Saved @${parsed.handle} (${formatPlatformLabel(parsed.platform)}) to your CSV list.`);
  };

  const runCsvParse = (text: string, filename?: string) => {
    setImportError(null);
    setRawCsvText(text);
    setImportFileName(filename || null);

    if (!text.trim()) {
      setImportRows([]);
      setSelectedRowNums(new Set());
      setImportTruncated(false);
      return;
    }

    const { rows, truncated } = parseLinksCsv(text);
    setImportRows(rows);
    setImportTruncated(truncated);
    setSelectedRowNums(
      new Set(rows.filter((r) => r.valid && r.platform).map((r) => r.rowNumber)),
    );
    if (rows.length === 0) {
      setImportError('No rows detected. Paste profile links or upload a CSV file.');
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_000_000) {
      setImportError('Please upload a CSV file under 1 MB.');
      e.target.value = '';
      return;
    }
    try {
      const content = await file.text();
      runCsvParse(content, file.name);
    } catch {
      setImportError('Could not read the selected file.');
    } finally {
      e.target.value = '';
    }
  };

  const toggleRowSelection = (rowNumber: number) => {
    setSelectedRowNums((prev) => {
      const next = new Set(prev);
      if (next.has(rowNumber)) {
        next.delete(rowNumber);
      } else {
        next.add(rowNumber);
      }
      return next;
    });
  };

  const toggleAllValidRows = () => {
    if (selectedRowNums.size === validImportRows.length) {
      setSelectedRowNums(new Set());
    } else {
      setSelectedRowNums(new Set(validImportRows.map((r) => r.rowNumber)));
    }
  };

  const handleSaveSelectedToList = () => {
    const chosen = validImportRows.filter((r) => selectedRowNums.has(r.rowNumber));
    if (chosen.length === 0) return;
    onAddSavedLinks(
      chosen.map((row) => ({
        platform: row.platform as PlatformId,
        handle: row.handle,
        profileUrl: row.profileUrl,
        note: row.note,
        source: 'csv_import',
      })),
    );
    showFeedback(`Added ${chosen.length} account${chosen.length === 1 ? '' : 's'} to your CSV list.`);
  };

  const handlePushSelectedImport = async () => {
    const chosen = validImportRows.filter((r) => selectedRowNums.has(r.rowNumber));
    if (chosen.length === 0) return;
    setPushing(true);
    try {
      onAddSavedLinks(
        chosen.map((row) => ({
          platform: row.platform as PlatformId,
          handle: row.handle,
          profileUrl: row.profileUrl,
          note: row.note,
          source: 'csv_import',
        })),
      );
      const addedCount = await onPushLinksToFollowQueue(
        chosen.map((row) => ({
          platform: row.platform as PlatformId,
          handle: row.handle,
          profileUrl: row.profileUrl,
          reason:
            row.note ||
            `Recommended to follow from CSV import (${formatPlatformLabel(row.platform as PlatformId)})`,
        })),
      );
      showFeedback(
        addedCount > 0
          ? `Pushed ${addedCount} account${addedCount === 1 ? '' : 's'} to Recommendations to follow.`
          : 'Selected accounts are already in your Recommendations to follow queue.',
      );
      setImportRows([]);
      setSelectedRowNums(new Set());
      setRawCsvText('');
      setImportFileName(null);
    } finally {
      setPushing(false);
    }
  };

  const handlePushAllSaved = async () => {
    if (unqueuedSavedLinks.length === 0) return;
    setPushing(true);
    try {
      const addedCount = await onPushLinksToFollowQueue(
        unqueuedSavedLinks.map((link) => ({
          platform: link.platform,
          handle: link.handle,
          profileUrl: link.profileUrl,
          reason:
            link.note ||
            `Recommended to follow from saved CSV list (${formatPlatformLabel(link.platform)})`,
        })),
      );
      showFeedback(
        `Pushed ${addedCount} account${addedCount === 1 ? '' : 's'} to Recommendations to follow.`,
      );
    } finally {
      setPushing(false);
    }
  };

  const handlePushSingleSaved = async (link: SavedLinkRecord) => {
    setPushing(true);
    try {
      const addedCount = await onPushLinksToFollowQueue([
        {
          platform: link.platform,
          handle: link.handle,
          profileUrl: link.profileUrl,
          reason:
            link.note ||
            `Recommended to follow from saved CSV list (${formatPlatformLabel(link.platform)})`,
        },
      ]);
      if (addedCount > 0) {
        showFeedback(`Pushed @${link.handle} to Recommendations to follow.`);
      }
    } finally {
      setPushing(false);
    }
  };

  const handleExportCsv = () => {
    if (savedLinks.length === 0) return;
    const dateKey = new Date().toISOString().slice(0, 10);
    downloadCsvFile(`audiencegrid-links-${dateKey}.csv`, buildLinksCsv(savedLinks));
  };

  const handleDownloadTemplate = () => {
    downloadCsvFile('audiencegrid-import-template.csv', buildSampleTemplateCsv());
  };

  return (
    <div className="space-y-8">
      {feedbackMessage ? (
        <div
          role="status"
          className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 flex flex-wrap items-center justify-between gap-3"
        >
          <span>{feedbackMessage}</span>
          <button
            type="button"
            onClick={onOpenAudience}
            className="text-xs font-medium text-emerald-900 underline underline-offset-2 hover:text-emerald-700 whitespace-nowrap cursor-pointer"
          >
            View Recommendations to follow
          </button>
        </div>
      ) : null}

      {/* Import CSV & Convert to Recommendations to Follow */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900">
              Import CSV to recommend accounts to follow
            </h2>
            <p className="text-xs text-slate-600 max-w-2xl leading-relaxed">
              Upload a CSV file or paste profile links (one per line or with columns like{' '}
              <span className="font-mono text-slate-800">platform, handle, profile_url, note</span>
              ). Convert selected rows into your Recommendations to follow queue to review and follow manually.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              CSV template
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              onChange={(e) => void handleFileSelected(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload CSV file
            </button>
          </div>
        </div>

        <div className="space-y-2">
          <label htmlFor="csv-paste-input" className="block text-xs font-medium text-slate-700">
            Or paste CSV rows / profile links
            {importFileName ? (
              <span className="ml-2 font-mono text-slate-500">Loaded: {importFileName}</span>
            ) : null}
          </label>
          <textarea
            id="csv-paste-input"
            rows={4}
            value={rawCsvText}
            onChange={(e) => runCsvParse(e.target.value)}
            placeholder={
              'https://www.instagram.com/natgeo/\nhttps://www.tiktok.com/@khaby.lame, Study short-form hook pacing\nhttps://www.pinterest.com/pinterest/, Review seasonal board ideas'
            }
            className="w-full px-3.5 py-2.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-700 focus:outline-none resize-y"
          />
        </div>

        {importError ? (
          <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
            {importError}
          </div>
        ) : null}

        {importRows.length > 0 ? (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-slate-600 font-mono tabular-nums">
                {validImportRows.length} valid account{validImportRows.length === 1 ? '' : 's'} detected
                {invalidImportCount > 0 ? ` · ${invalidImportCount} skipped` : ''}
                {importTruncated ? ' · Capped at first 200 rows' : ''}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={selectedRowNums.size === 0 || pushing}
                  onClick={handleSaveSelectedToList}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  Save to CSV list only
                </button>
                <button
                  type="button"
                  disabled={selectedRowNums.size === 0 || pushing}
                  onClick={() => void handlePushSelectedImport()}
                  className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  {pushing
                    ? 'Pushing...'
                    : `Push ${selectedRowNums.size} to recommendations to follow`}
                </button>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4 w-10">
                      <input
                        type="checkbox"
                        checked={
                          validImportRows.length > 0 &&
                          selectedRowNums.size === validImportRows.length
                        }
                        onChange={toggleAllValidRows}
                        aria-label="Select all valid CSV rows"
                        className="rounded border-slate-300 cursor-pointer"
                      />
                    </th>
                    <th className="py-2.5 px-3">Account</th>
                    <th className="py-2.5 px-3">Platform</th>
                    <th className="py-2.5 px-4">Note / reason</th>
                    <th className="py-2.5 px-4 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {importRows.slice(0, 50).map((row) => {
                    const alreadyQueued =
                      row.valid &&
                      row.platform &&
                      queuedKeys.has(`${row.platform}:${row.handle.toLowerCase()}`);
                    return (
                      <tr key={row.rowNumber} className="hover:bg-slate-50/60">
                        <td className="py-2.5 px-4">
                          {row.valid ? (
                            <input
                              type="checkbox"
                              checked={selectedRowNums.has(row.rowNumber)}
                              onChange={() => toggleRowSelection(row.rowNumber)}
                              aria-label={`Select row ${row.rowNumber}`}
                              className="rounded border-slate-300 cursor-pointer"
                            />
                          ) : null}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-900 whitespace-nowrap">
                          {row.valid ? `@${row.handle}` : row.rawLine.slice(0, 48)}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                          {row.valid && row.platform ? formatPlatformLabel(row.platform) : '—'}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 max-w-sm truncate">
                          {row.valid
                            ? row.note || 'Recommended to follow from CSV import'
                            : row.error}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          {!row.valid ? (
                            <span className="text-red-700">Invalid link</span>
                          ) : alreadyQueued ? (
                            <span className="text-slate-500">Already queued</span>
                          ) : (
                            <span className="text-emerald-700">Ready</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {importRows.length > 50 ? (
              <p className="text-xs text-slate-500">
                Showing first 50 of {importRows.length} parsed rows. All selected rows will be processed.
              </p>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* Saved CSV Links Registry */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-0.5">
            <h2 className="text-base font-semibold text-slate-900">
              Saved links CSV list{' '}
              <span className="text-sm font-mono font-normal text-slate-500 tabular-nums">
                ({savedLinks.length})
              </span>
            </h2>
            <p className="text-xs text-slate-500">
              Store profile links here, export them as a spreadsheet-ready CSV, or push them into your Recommendations to follow queue.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={unqueuedSavedLinks.length === 0 || pushing}
              onClick={() => void handlePushAllSaved()}
              className="px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              Push all to follow ({unqueuedSavedLinks.length})
            </button>
            <button
              type="button"
              disabled={savedLinks.length === 0}
              onClick={handleExportCsv}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        {/* Add single link form */}
        <form
          onSubmit={handleAddSingleLink}
          className="px-6 py-4 bg-slate-50/60 border-b border-slate-200 flex flex-col md:flex-row gap-3"
        >
          <input
            type="text"
            value={linkInput}
            onChange={(e) => setLinkInput(e.target.value)}
            placeholder="Paste profile URL (Instagram, TikTok, Pinterest, X, YouTube, etc.)"
            aria-label="Profile URL to store"
            className="flex-1 px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
          />
          <input
            type="text"
            value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
            placeholder="Optional note or follow reason"
            aria-label="Note for saved link"
            className="md:w-64 px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
          />
          <button
            type="submit"
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add link
          </button>
        </form>

        {addError ? (
          <div className="px-6 py-2.5 text-xs text-red-700 border-b border-slate-200 bg-red-50/60">
            {addError}
          </div>
        ) : null}

        {savedLinks.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-900">No links stored yet</p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Add a profile link above, click "Save to CSV list" from Overview after looking up an account, or import a CSV file.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                  <th className="py-3 px-6">Account</th>
                  <th className="py-3 px-4">Note</th>
                  <th className="py-3 px-4 whitespace-nowrap">Source</th>
                  <th className="py-3 px-4 whitespace-nowrap">Added</th>
                  <th className="py-3 px-6 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {savedLinks.map((link) => {
                  const isQueued = queuedKeys.has(
                    `${link.platform}:${link.handle.toLowerCase()}`,
                  );
                  return (
                    <tr key={link.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-6 whitespace-nowrap">
                        <div className="font-mono text-xs font-medium text-slate-900">
                          @{link.handle}
                        </div>
                        <div className="text-xs text-slate-500">
                          {formatPlatformLabel(link.platform)}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 max-w-md">
                        {link.note || '—'}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap">
                        {link.source === 'csv_import'
                          ? 'CSV import'
                          : link.source === 'lookup'
                            ? 'Lookup'
                            : 'Manual'}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-slate-500 whitespace-nowrap">
                        {formatRelativeDate(link.addedAtIso)}
                      </td>
                      <td className="py-3 px-6">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={isQueued || pushing}
                            onClick={() => void handlePushSingleSaved(link)}
                            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:text-emerald-700 disabled:border-emerald-200 disabled:bg-emerald-50/50 rounded-md whitespace-nowrap flex items-center gap-1 cursor-pointer disabled:cursor-default"
                          >
                            {isQueued ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                Recommended
                              </>
                            ) : (
                              <>
                                <Send className="w-3.5 h-3.5" />
                                Push to follow
                              </>
                            )}
                          </button>
                          {link.profileUrl ? (
                            <a
                              href={link.profileUrl}
                              target="_blank"
                              rel="noreferrer noopener"
                              aria-label="Open profile link"
                              className="p-1.5 text-slate-500 hover:text-blue-700 rounded-md hover:bg-slate-100"
                            >
                              <ArrowUpRight className="w-4 h-4" />
                            </a>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => onRemoveSavedLink(link.id)}
                            aria-label="Remove saved link"
                            className="p-1.5 text-slate-400 hover:text-red-700 rounded-md hover:bg-slate-100 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
