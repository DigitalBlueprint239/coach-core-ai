// Batch Wristband Strip & 4-Up PlayGrid Print model for the offline Field Pilot (Slice 06).
// Guarantees exact single-card projection (resolveStaffPlay), real per-play team/competition
// Staff Rulebook revision, identical blocking rules (readInstall + sidelineOutputs),
// strictly one saved version per draft across reopen/new version/duplicate names,
// multi-card pagination with zero silent omissions (13 youth / 19 adult),
// player-safe wristband output (no staff-only answers/notes/questions), and live-change detection.
import { frontName } from '../../football-core/defense';
import { installCheck, isPaused, resolveStaffPlay } from '../../football-core/installCheck';
import { jurisdictionForPlay, sidelineOutputs } from '../../football-core/jurisdiction';
import type { PlayDocV4 } from '../../football-core/playDocumentV4';
import { pressureLook } from '../../football-core/pressure';
import type { StaffRulebook } from '../../football-core/staffRulebook';
import { STATUS_BADGE } from '../../football-core/verification';
import { preSnapCall } from '../playbook2/v4/preSnapCue';
import { defensiveLook } from '../playbook2/v4/defensiveLook';
import { bookKey, readStored } from '../playbook2/v4/staffStorage';
import { readInstall } from '../playbook2/v4/useInstall';
import { DRAFTS_KEY, listDrafts, type DraftHistory } from './coachDraftStore';

export const BATCH_ORDER_KEY = 'coach-core.demo.batch-order.v1';
export const PLAYER_PAUSED_WRISTBAND_TEXT = 'PAUSED — Ask coach before running.';

export type BatchMode = 'play-grid-4up' | 'wristband';
export type WristbandSizeId = 'hs-5.5x3.5' | 'youth-4.75x2.75';
export type WristbandCellCount = 12 | 18;

export type SupportedPrintSize = {
  id: WristbandSizeId;
  label: string;
  widthIn: number;
  heightIn: number;
  maxRecommendedCells: WristbandCellCount;
};

export const SUPPORTED_WRISTBAND_SIZES: Readonly<Record<WristbandSizeId, SupportedPrintSize>> = Object.freeze({
  'hs-5.5x3.5': {
    id: 'hs-5.5x3.5',
    label: 'HS / Adult wristband (5.5" × 3.5" cut-out on US Letter)',
    widthIn: 5.5,
    heightIn: 3.5,
    maxRecommendedCells: 18,
  },
  'youth-4.75x2.75': {
    id: 'youth-4.75x2.75',
    label: 'Youth wristband (4.75" × 2.75" cut-out on US Letter)',
    widthIn: 4.75,
    heightIn: 2.75,
    maxRecommendedCells: 12,
  },
});

export const UNSUPPORTED_PRINT_SIZES: readonly string[] = Object.freeze([
  '24-cell and 36-cell single-window micro-print inserts (automatically split into multiple 12-cell or 18-cell cut-out cards instead so zero calls are omitted)',
  'A4, US Legal (8.5" × 14"), and Tabloid (11" × 17") paper layouts (only US Letter 8.5" × 11" is formatted and tested)',
  '6-up landscape diagram grids and duplex laminated booklet cuts (unverified on physical print stock)',
]);

export type BatchSavedPlay = {
  id: string;
  revision: number;
  latestRevision: number;
  play: PlayDocV4;
  /** Disambiguated label matching SavedPlays.tsx (`Name · Copy N`) only when duplicate names exist. */
  displayName: string;
  copyNumber?: number;
};

export type EvaluatedBatchItem = {
  slot: number;
  id: string;
  revision: number;
  latestRevision: number;
  sourcePlay: PlayDocV4;
  /** Exact single-card projected play (resolveStaffPlay with real team/competition Rulebook). */
  play: PlayDocV4;
  name: string;
  displayName: string;
  copyNumber?: number;
  formationLine: string;
  callLine: string;
  status: 'ready' | 'paused';
  showReadOrder: boolean;
  /** Coach-only install review reason (rendered on coach order list & coach 4-up PlayGrid only, never on player wristbands). */
  pauseReason: string;
  badge: string;
  staff: StaffRulebook;
  staffVersion: number;
  jurisdictionId: string;
  jurisdictionLabel: string;
  damagedRulebook: boolean;
};

export type BatchGridPage = {
  pageNumber: number;
  items: EvaluatedBatchItem[];
};

export type BatchWristbandCell =
  | { kind: 'play'; slot: number; item: EvaluatedBatchItem }
  | { kind: 'blank'; slot: number };

export type BatchWristbandCard = {
  cardNumber: number;
  startSlot: number;
  endSlot: number;
  cells: BatchWristbandCell[];
  readyCount: number;
  pausedCount: number;
};

export type EvaluateBatchOptions = {
  account?: string | null;
  /** Optional explicit Rulebook override (unit tests); defaults to live readInstall() per play. */
  staff?: StaffRulebook;
  /** Optional storage fingerprint used by React memoization to recompute on live Rulebook edits. */
  snapshot?: string;
};

export function readBatchOrder(): string[] {
  let raw: string | null;
  try {
    raw = sessionStorage.getItem(BATCH_ORDER_KEY);
  } catch {
    throw new Error('This browser blocked batch print order storage.');
  }
  if (raw === null) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || !parsed.every(v => typeof v === 'string' && v.length > 0)) {
      throw new Error();
    }
    return [...new Set(parsed)];
  } catch {
    throw new Error('Saved batch print order could not be read. Stored data was left intact; showing default order.');
  }
}

export function saveBatchOrder(ids: readonly string[]): void {
  const clean = [...new Set(ids.filter(id => typeof id === 'string' && id.length > 0))];
  try {
    sessionStorage.setItem(BATCH_ORDER_KEY, JSON.stringify(clean));
  } catch {
    throw new Error('Could not save batch print order in this tab.');
  }
}

export function clearBatchOrder(): boolean {
  try {
    sessionStorage.removeItem(BATCH_ORDER_KEY);
    return true;
  } catch {
    return false;
  }
}

/** Read saved drafts safely without mutating damaged storage. */
export function safeReadSavedDrafts(): { rows: DraftHistory[]; error: string } {
  try {
    return { rows: listDrafts(), error: '' };
  } catch (err) {
    return {
      rows: [],
      error: err instanceof Error ? err.message : 'Saved plays could not be read. Your stored data was left intact.',
    };
  }
}

/**
 * Deterministic fingerprint of all saved drafts, batch order, and every referenced
 * team/competition Staff Rulebook so changes made while the print panel is open
 * cannot silently print stale revisions or outdated rules.
 */
export function readBatchStorageFingerprint(
  account: string | null,
  drafts: readonly DraftHistory[],
): string {
  let rawDrafts: string | null = null;
  let rawOrder: string | null = null;
  try {
    rawDrafts = sessionStorage.getItem(DRAFTS_KEY);
    rawOrder = sessionStorage.getItem(BATCH_ORDER_KEY);
  } catch {
    rawDrafts = '__storage_blocked__';
  }
  const bookKeys = new Set<string>();
  for (const row of drafts) {
    const latest = row.revisions[row.revisions.length - 1];
    if (latest) bookKeys.add(bookKey(account, latest.teamId, latest.ruleProfileId));
  }
  const books = [...bookKeys].sort().map(k => [k, readStored(k)]);
  return JSON.stringify({ rawDrafts, rawOrder, books });
}

/**
 * Reconcile persisted draft order with current saved drafts:
 * - Emits strictly ONE saved version per draft ID (its latest revision).
 * - Preserves intended sequence across reopen and new-version saves.
 * - Disambiguates duplicate play names (`Name · Copy N`) identically to SavedPlays.tsx.
 */
export function reconcileBatchOrder(drafts: readonly DraftHistory[], savedOrder: readonly string[]): BatchSavedPlay[] {
  const validRows = drafts.filter(r => r.revisions.length > 0);
  const nameCounts = new Map<string, number>();
  for (const row of validRows) {
    const n = row.revisions[row.revisions.length - 1].name;
    nameCounts.set(n, (nameCounts.get(n) ?? 0) + 1);
  }

  const byId = new Map<string, BatchSavedPlay>();
  validRows.forEach((row, index) => {
    const latest = row.revisions[row.revisions.length - 1];
    const hasDuplicateName = (nameCounts.get(latest.name) ?? 0) > 1;
    const copyNumber = hasDuplicateName ? validRows.length - index : undefined;
    byId.set(row.id, {
      id: row.id,
      revision: latest.revision,
      latestRevision: row.revisions.length,
      play: latest,
      displayName: copyNumber !== undefined ? `${latest.name} · Copy ${copyNumber}` : latest.name,
      copyNumber,
    });
  });

  const ordered: BatchSavedPlay[] = [];
  const seen = new Set<string>();
  for (const id of savedOrder) {
    const item = byId.get(id);
    if (item && !seen.has(id)) {
      ordered.push(item);
      seen.add(id);
    }
  }
  for (const row of validRows) {
    const item = byId.get(row.id);
    if (item && !seen.has(row.id)) {
      ordered.push(item);
      seen.add(row.id);
    }
  }
  return ordered;
}

export function moveOrderId(ids: readonly string[], id: string, direction: 'up' | 'down'): string[] {
  const index = ids.indexOf(id);
  if (index < 0) return [...ids];
  const target = direction === 'up' ? index - 1 : index + 1;
  if (target < 0 || target >= ids.length) return [...ids];
  const next = [...ids];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

function formatCallLine(play: PlayDocV4): string {
  const d = play.defense;
  if (!d) return 'Offense only';
  const adjusted = Boolean(d.rotation || d.pressureIds?.length);
  if (adjusted && !d.packageId) return `${frontName(d.frontId)} · ${pressureLook(play)}`;
  return d.coverageId ? defensiveLook(play) : 'Offense only';
}

/**
 * Evaluates and projects one play identically to OutputCards.tsx (`useOutput` + `readInstall`):
 * - Uses the play's real persisted team + competition Staff Rulebook via `readInstall(play, account)`.
 * - Projects the play via `resolveStaffPlay(play, staff, jurisdiction)` so diagrams, reads, and calls
 *   reflect active Staff Rulebook decisions and terminology.
 * - Enforces identical print/wristband blocking rules, including damaged Staff Rulebook storage
 *   and competition sidelineOutputs().wristband restrictions.
 */
export function evaluateBatchItem(
  entry: BatchSavedPlay,
  slot: number,
  mode: BatchMode,
  opts: EvaluateBatchOptions = {},
): EvaluatedBatchItem {
  const sourcePlay = entry.play;
  const output = mode === 'wristband' ? 'wristband' : 'print';

  let projected: PlayDocV4;
  let staff: StaffRulebook;
  let badge: string;
  let showReadOrder: boolean;
  let damagedRulebook = false;
  let pauseReason = '';
  const jurisdiction = jurisdictionForPlay(sourcePlay);

  if (opts.staff) {
    staff = opts.staff;
    const check = installCheck(sourcePlay, { jurisdiction, staff, playId: entry.id });
    showReadOrder = !isPaused(check, 'player-check');
    projected = resolveStaffPlay(sourcePlay, staff, jurisdiction);
    badge = STATUS_BADGE[check.weakest];
    const pauseFinding = check.findings.find(f => f.pauses.includes(output));
    if (isPaused(check, output)) {
      pauseReason = pauseFinding?.question || pauseFinding?.message || 'Review the install before printing.';
    } else if (output === 'wristband' && !sidelineOutputs(jurisdiction).wristband) {
      pauseReason = 'The selected rules do not allow this card.';
    }
  } else {
    const install = readInstall(sourcePlay, opts.account ?? null);
    showReadOrder = !install.paused('player-check');
    staff = install.staff;
    projected = install.projected;
    badge = install.badge;
    damagedRulebook = install.damaged;
    const pauseFinding = install.check.findings.find(f => f.pauses.includes(output));
    if (install.paused(output)) {
      pauseReason = pauseFinding?.question || pauseFinding?.message || 'Review the install before printing.';
    } else if (output === 'wristband' && !sidelineOutputs(install.jurisdiction).wristband) {
      pauseReason = 'The selected rules do not allow this card.';
    }
  }

  const hashLabel = projected.ball.hash === 'middle'
    ? 'Middle'
    : projected.ball.hash === 'left'
      ? 'Left hash'
      : 'Right hash';

  const displayName = entry.copyNumber !== undefined
    ? `${projected.name} · Copy ${entry.copyNumber}`
    : projected.name;

  return {
    slot,
    id: entry.id,
    revision: entry.revision,
    latestRevision: entry.latestRevision,
    sourcePlay,
    play: projected,
    name: projected.name,
    displayName,
    copyNumber: entry.copyNumber,
    formationLine: `${projected.formation.name} · Strength ${projected.formation.strength} · ${hashLabel}`,
    callLine: [formatCallLine(projected), preSnapCall(projected,mode!=='wristband')].filter(Boolean).join(' · '),
    status: pauseReason ? 'paused' : 'ready',
    showReadOrder,
    pauseReason,
    badge,
    staff,
    staffVersion: staff.version,
    jurisdictionId: jurisdiction.id,
    jurisdictionLabel: `${jurisdiction.governingBody} ${jurisdiction.season}`,
    damagedRulebook,
  };
}

export function buildFourUpPages(
  entries: readonly BatchSavedPlay[],
  opts: EvaluateBatchOptions = {},
): { pages: BatchGridPage[]; readyCount: number; pausedCount: number; totalCalls: number } {
  const items = entries.map((e, i) => evaluateBatchItem(e, i + 1, 'play-grid-4up', opts));
  const pages: BatchGridPage[] = [];
  for (let i = 0; i < items.length; i += 4) {
    pages.push({ pageNumber: pages.length + 1, items: items.slice(i, i + 4) });
  }
  return {
    pages,
    readyCount: items.filter(x => x.status === 'ready').length,
    pausedCount: items.filter(x => x.status === 'paused').length,
    totalCalls: items.length,
  };
}

/**
 * Paginates wristband calls across as many cut-out cards as needed (12 cells per Youth card,
 * 12 or 18 cells per HS/Adult card) so 13-call and 19-call batches NEVER silently omit a play.
 */
export function buildWristbandPages(
  entries: readonly BatchSavedPlay[],
  sizeId: WristbandSizeId,
  cellCount: WristbandCellCount,
  opts: EvaluateBatchOptions = {},
): {
  size: SupportedPrintSize;
  cellsPerCard: WristbandCellCount;
  columns: number;
  cards: BatchWristbandCard[];
  totalCalls: number;
  omittedCount: 0;
  readyCount: number;
  pausedCount: number;
} {
  const size = SUPPORTED_WRISTBAND_SIZES[sizeId];
  const cellsPerCard = Math.min(cellCount, size.maxRecommendedCells) as WristbandCellCount;
  const columns = cellsPerCard <= 12 ? 2 : 3;
  const items = entries.map((e, i) => evaluateBatchItem(e, i + 1, 'wristband', opts));

  const cardCount = Math.max(1, Math.ceil(items.length / cellsPerCard));
  const cards: BatchWristbandCard[] = [];
  for (let c = 0; c < cardCount; c++) {
    const startIdx = c * cellsPerCard;
    const slice = items.slice(startIdx, startIdx + cellsPerCard);
    const cells: BatchWristbandCell[] = Array.from({ length: cellsPerCard }, (_, offset) => {
      const slot = startIdx + offset + 1;
      const item = slice[offset];
      return item ? { kind: 'play', slot, item } : { kind: 'blank', slot };
    });
    cards.push({
      cardNumber: c + 1,
      startSlot: startIdx + 1,
      endSlot: startIdx + cellsPerCard,
      cells,
      readyCount: slice.filter(x => x.status === 'ready').length,
      pausedCount: slice.filter(x => x.status === 'paused').length,
    });
  }

  return {
    size,
    cellsPerCard,
    columns,
    cards,
    totalCalls: items.length,
    omittedCount: 0,
    readyCount: items.filter(x => x.status === 'ready').length,
    pausedCount: items.filter(x => x.status === 'paused').length,
  };
}
