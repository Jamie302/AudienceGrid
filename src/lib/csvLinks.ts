import type {
  OutreachNoteRecord,
  PlatformId,
  SavedLinkRecord,
} from '../types/audience';
import { parseAccountInput } from './accountParser';

export interface ParsedCsvRow {
  rowNumber: number;
  rawLine: string;
  valid: boolean;
  platform: PlatformId | null;
  handle: string;
  profileUrl: string;
  note: string;
  error?: string;
}

const VALID_PLATFORMS: PlatformId[] = [
  'instagram',
  'tiktok',
  'pinterest',
  'x',
  'youtube',
  'snapchat',
  'reddit',
  'other',
];

const MAX_IMPORT_ROWS = 200;

function sanitizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(
      /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`,
    );
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

/**
 * Neutralize spreadsheet formula injection and apply RFC 4180 quoting.
 */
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

/**
 * RFC 4180-compatible CSV parser returning rows of string cells.
 */
function splitCsvRows(text: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField.trim());
      currentField = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentField.trim());
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentField.trim());
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    rows.push(currentRow);
  }

  return rows.filter((row) => row.some((cell) => cell.trim().length > 0));
}

function normalizeHeader(cell: string): string {
  return cell.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function looksLikeHeaderRow(row: string[]): boolean {
  const headerKeys = new Set([
    'url',
    'link',
    'profileurl',
    'accountlink',
    'accounturl',
    'profile',
    'platform',
    'network',
    'handle',
    'username',
    'account',
    'note',
    'notes',
    'reason',
    'source',
    'status',
    'addedat',
    'createdat',
  ]);
  const matches = row.filter((cell) => headerKeys.has(normalizeHeader(cell))).length;
  const containsUrl = row.some((cell) => /^https?:\/\//i.test(cell.trim()));
  return matches > 0 && !containsUrl;
}

export function parseLinksCsv(rawText: string): {
  rows: ParsedCsvRow[];
  truncated: boolean;
} {
  const allRows = splitCsvRows(rawText);
  if (allRows.length === 0) {
    return { rows: [], truncated: false };
  }

  let startIndex = 0;
  let urlIdx = -1;
  let platformIdx = -1;
  let handleIdx = -1;
  let noteIdx = -1;

  if (looksLikeHeaderRow(allRows[0])) {
    startIndex = 1;
    allRows[0].forEach((header, idx) => {
      const key = normalizeHeader(header);
      if (
        urlIdx === -1 &&
        ['url', 'link', 'profileurl', 'accountlink', 'accounturl', 'profile'].includes(key)
      ) {
        urlIdx = idx;
      } else if (platformIdx === -1 && ['platform', 'network'].includes(key)) {
        platformIdx = idx;
      } else if (
        handleIdx === -1 &&
        ['handle', 'username', 'account', 'user'].includes(key)
      ) {
        handleIdx = idx;
      } else if (noteIdx === -1 && ['note', 'notes', 'reason', 'comment'].includes(key)) {
        noteIdx = idx;
      }
    });
  }

  const dataRows = allRows.slice(startIndex);
  const truncated = dataRows.length > MAX_IMPORT_ROWS;
  const limited = dataRows.slice(0, MAX_IMPORT_ROWS);

  const parsed: ParsedCsvRow[] = limited.map((cells, idx) => {
    const rowNumber = idx + startIndex + 1;
    const rawLine = cells.join(', ');

    let candidateUrl = urlIdx >= 0 ? cells[urlIdx] || '' : '';
    let candidatePlatform = platformIdx >= 0 ? (cells[platformIdx] || '').toLowerCase() : '';
    let candidateHandle = handleIdx >= 0 ? cells[handleIdx] || '' : '';
    let candidateNote = noteIdx >= 0 ? cells[noteIdx] || '' : '';

    if (!candidateUrl && urlIdx === -1) {
      const detectedUrlCellIdx = cells.findIndex(
        (c) =>
          /^https?:\/\//i.test(c) ||
          /^[a-z0-9-]+(\.[a-z0-9-]+)+\/\S+/i.test(c),
      );
      if (detectedUrlCellIdx >= 0) {
        candidateUrl = cells[detectedUrlCellIdx];
        if (!candidateNote && cells[detectedUrlCellIdx + 1]) {
          candidateNote = cells[detectedUrlCellIdx + 1];
        }
      } else if (cells.length === 1) {
        candidateUrl = cells[0];
      } else if (cells.length >= 2) {
        const firstLower = cells[0].toLowerCase();
        if (VALID_PLATFORMS.includes(firstLower as PlatformId)) {
          candidatePlatform = firstLower;
          candidateHandle = cells[1];
          candidateNote = cells[2] || '';
        } else {
          candidateUrl = cells[0];
          candidateNote = cells[1];
        }
      }
    }

    const fallbackPlatform: 'instagram' | 'tiktok' | 'pinterest' | 'auto' =
      candidatePlatform === 'tiktok'
        ? 'tiktok'
        : candidatePlatform === 'pinterest'
          ? 'pinterest'
          : candidatePlatform === 'instagram'
            ? 'instagram'
            : 'auto';

    if (candidateUrl) {
      const result = parseAccountInput(candidateUrl, fallbackPlatform);
      if (result.unsupportedReason) {
        return {
          rowNumber,
          rawLine,
          valid: false,
          platform: null,
          handle: '',
          profileUrl: '',
          note: '',
          error: result.unsupportedReason,
        };
      }
      if (result.platform && result.handle) {
        const canonical = sanitizeUrl(result.canonicalUrl || candidateUrl);
        return {
          rowNumber,
          rawLine,
          valid: true,
          platform: result.platform,
          handle: result.handle.slice(0, 120),
          profileUrl: canonical.slice(0, 300),
          note: candidateNote.trim().slice(0, 220),
        };
      }
    }

    if (candidatePlatform && VALID_PLATFORMS.includes(candidatePlatform as PlatformId) && candidateHandle) {
      const cleanHandle = candidateHandle.replace(/^@+/, '').trim().slice(0, 120);
      if (!cleanHandle) {
        return {
          rowNumber,
          rawLine,
          valid: false,
          platform: null,
          handle: '',
          profileUrl: '',
          note: '',
          error: 'Missing account handle.',
        };
      }
      const platform = candidatePlatform as PlatformId;
      const defaultUrl =
        platform === 'instagram'
          ? `https://www.instagram.com/${encodeURIComponent(cleanHandle)}/`
          : platform === 'tiktok'
            ? `https://www.tiktok.com/@${encodeURIComponent(cleanHandle)}`
            : platform === 'pinterest'
              ? `https://www.pinterest.com/${encodeURIComponent(cleanHandle)}/`
              : platform === 'x'
                ? `https://x.com/${encodeURIComponent(cleanHandle)}`
                : platform === 'youtube'
                  ? `https://www.youtube.com/@${encodeURIComponent(cleanHandle)}`
                  : platform === 'snapchat'
                    ? `https://www.snapchat.com/add/${encodeURIComponent(cleanHandle)}`
                    : platform === 'reddit'
                      ? `https://www.reddit.com/user/${encodeURIComponent(cleanHandle)}/`
                      : '';

      return {
        rowNumber,
        rawLine,
        valid: true,
        platform,
        handle: cleanHandle,
        profileUrl: defaultUrl.slice(0, 300),
        note: candidateNote.trim().slice(0, 220),
      };
    }

    return {
      rowNumber,
      rawLine,
      valid: false,
      platform: null,
      handle: '',
      profileUrl: '',
      note: '',
      error: 'Could not detect an Instagram, TikTok, Pinterest, or social media link.',
    };
  });

  return { rows: parsed, truncated };
}

export function buildLinksCsv(records: SavedLinkRecord[]): string {
  const header = ['platform', 'handle', 'profile_url', 'note', 'source', 'added_at'].join(',');
  const lines = records.map((row) =>
    [
      escapeCsvCell(row.platform),
      escapeCsvCell(row.handle),
      escapeCsvCell(row.profileUrl),
      escapeCsvCell(row.note),
      escapeCsvCell(row.source),
      escapeCsvCell(row.addedAtIso),
    ].join(','),
  );
  return [header, ...lines].join('\r\n');
}

export function buildFollowQueueCsv(items: OutreachNoteRecord[]): string {
  const header = ['platform', 'handle', 'profile_url', 'reason', 'status', 'created_at'].join(',');
  const lines = items.map((item) =>
    [
      escapeCsvCell(item.platform),
      escapeCsvCell(item.handle),
      escapeCsvCell(item.profileUrl),
      escapeCsvCell(item.reason),
      escapeCsvCell(item.status),
      escapeCsvCell(item.createdAtIso),
    ].join(','),
  );
  return [header, ...lines].join('\r\n');
}

export function buildSampleTemplateCsv(): string {
  return [
    'platform,handle,profile_url,note',
    'instagram,natgeo,https://www.instagram.com/natgeo/,Engage on daily visual storytelling post',
    'tiktok,khaby.lame,https://www.tiktok.com/@khaby.lame,Study short-form hook pacing',
    'pinterest,pinterest,https://www.pinterest.com/pinterest/,Review trending seasonal board ideas',
  ].join('\r\n');
}

export function downloadCsvFile(filename: string, csvContent: string): void {
  const blob = new Blob(['\uFEFF' + csvContent], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
