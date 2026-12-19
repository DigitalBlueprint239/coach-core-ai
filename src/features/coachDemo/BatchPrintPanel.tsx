// Batch Wristband Cut-Out Cards & 4-Up PlayGrid Print Panel for Coach Demo saved plays (Slice 06).
// Matches single-card OutputCards.tsx projection, real per-play team/competition Rulebook revision,
// and blocking rules; keeps one saved version & order across reopen, new version, and duplicate names;
// paginates 13 youth / 19 adult calls without silent omissions; keeps player wristbands free of
// staff-only answers, review questions, and private coaching notes.
import React, { useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { ArrowDown, ArrowUp, Grid2X2, Printer, RefreshCw } from 'lucide-react';
import { inspectPlayV4 } from '../../football-core/checksV4';
import type { StaffRulebook } from '../../football-core/staffRulebook';
import { FieldSheetV4 } from '../playbook2/v4/FieldSheetV4';
import { StaffAccount, subscribeStaff } from '../playbook2/v4/staffStorage';
import {
  PLAYER_PAUSED_WRISTBAND_TEXT,
  SUPPORTED_WRISTBAND_SIZES,
  UNSUPPORTED_PRINT_SIZES,
  buildFourUpPages,
  buildWristbandPages,
  evaluateBatchItem,
  moveOrderId,
  readBatchOrder,
  readBatchStorageFingerprint,
  reconcileBatchOrder,
  safeReadSavedDrafts,
  saveBatchOrder,
  type BatchMode,
  type WristbandCellCount,
  type WristbandSizeId,
} from './batchPrintModel';
import type { DraftHistory } from './coachDraftStore';
import './batchPrint.css';

export type BatchPrintPanelProps = {
  teamName?: string;
  panelRef?: React.Ref<HTMLDetailsElement>;
  /** Optional explicit drafts list; falls back to reading live saved drafts from tab storage. */
  drafts?: DraftHistory[];
  /** Optional explicit StaffRulebook override (unit tests); defaults to live per-play Rulebook via readInstall. */
  staff?: StaffRulebook;
};

function initialOrder(): { ids: string[]; error: string } {
  try {
    return { ids: readBatchOrder(), error: '' };
  } catch (err) {
    return { ids: [], error: err instanceof Error ? err.message : 'Batch order unavailable.' };
  }
}

export const BatchPrintPanel: React.FC<BatchPrintPanelProps> = ({
  teamName = 'Harbor Falcons',
  panelRef,
  drafts,
  staff,
}) => {
  const account = useContext(StaffAccount);
  const [mode, setMode] = useState<BatchMode>('play-grid-4up');
  const [wbSize, setWbSize] = useState<WristbandSizeId>('hs-5.5x3.5');
  const [wbCells, setWbCells] = useState<WristbandCellCount>(12);
  const [orderState, setOrderState] = useState(initialOrder);
  const [excludedIds, setExcludedIds] = useState<Set<string>>(() => new Set());
  const [printing, setPrinting] = useState(false);
  const [liveDraftsState, setLiveDraftsState] = useState(() => safeReadSavedDrafts());
  const [staleNotice, setStaleNotice] = useState('');

  const sourceDrafts = drafts ?? liveDraftsState.rows;
  const draftsError = drafts ? '' : liveDraftsState.error;

  // Subscribe to Staff Rulebook & storage events so Rulebook revision changes update live.
  const storageFingerprint = useSyncExternalStore(
    subscribeStaff,
    () => readBatchStorageFingerprint(account, sourceDrafts),
    () => '',
  );
  const [ackedFingerprint, setAckedFingerprint] = useState(storageFingerprint);

  useEffect(() => {
    const stop = () => {
      setPrinting(false);
      document.body.classList.remove('demo-batch-printing');
    };
    window.addEventListener('afterprint', stop);
    return () => {
      window.removeEventListener('afterprint', stop);
      document.body.classList.remove('demo-batch-printing');
    };
  }, []);

  const ordered = useMemo(
    () => reconcileBatchOrder(sourceDrafts, orderState.ids),
    [sourceDrafts, orderState.ids],
  );
  const included = useMemo(
    () => ordered.filter(item => !excludedIds.has(item.id)),
    [ordered, excludedIds],
  );
  const slots = new Map(included.map((item, i) => [item.id, i + 1]));

  // Per-play evaluation using real team/competition Rulebook & single-card projection.
  const evalOpts = useMemo(
    () => ({ account, staff, snapshot: storageFingerprint }),
    [account, staff, storageFingerprint],
  );
  const orderedEvaluated = useMemo(
    () => ordered.map((entry, idx) => evaluateBatchItem(entry, idx + 1, mode, evalOpts)),
    [ordered, mode, evalOpts],
  );
  const fourUp = useMemo(
    () => buildFourUpPages(included, evalOpts),
    [included, evalOpts],
  );
  const wbPages = useMemo(
    () => buildWristbandPages(included, wbSize, wbCells, evalOpts),
    [included, wbSize, wbCells, evalOpts],
  );

  if (!ordered.length && !draftsError) return null;

  const readyCount = mode === 'wristband' ? wbPages.readyCount : fourUp.readyCount;
  const pausedCount = mode === 'wristband' ? wbPages.pausedCount : fourUp.pausedCount;

  function refreshFromStorage() {
    const nextDrafts = safeReadSavedDrafts();
    setLiveDraftsState(nextDrafts);
    setOrderState(initialOrder());
    setAckedFingerprint(readBatchStorageFingerprint(account, drafts ?? nextDrafts.rows));
    setStaleNotice('');
  }

  // Moving a row must never acknowledge a newer save behind an older preview.
  function checkPreview() {
    if (readBatchStorageFingerprint(account, sourceDrafts) === ackedFingerprint) return true;
    refreshFromStorage();
    setStaleNotice('Saved plays or team Rulebook changed while this preview was open. Review the updated versions and order, then try again.');
    return false;
  }

  function move(id: string, dir: 'up' | 'down') {
    if (!checkPreview()) return;
    const currentIds = ordered.map(o => o.id);
    const nextIds = moveOrderId(currentIds, id, dir);
    try {
      saveBatchOrder(nextIds);
      setOrderState({ ids: nextIds, error: '' });
      setAckedFingerprint(readBatchStorageFingerprint(account, sourceDrafts));
      setStaleNotice('');
    } catch (err) {
      setOrderState({
        ids: nextIds,
        error: err instanceof Error ? err.message : 'Could not save batch print order.',
      });
    }
  }

  function toggleInclude(id: string) {
    setExcludedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handlePrint() {
    if (readyCount === 0 || draftsError || !checkPreview()) return;
    setStaleNotice('');
    flushSync(() => setPrinting(true));
    // Measure at print width, independent of a narrow phone preview. Keep every
    // call intact and give the coach the exact slot to fix before cutting cards.
    const overflow = Array.from(document.querySelectorAll<HTMLElement>('.demo-batch-portal .demo-wb-cell[data-slot]'))
      .find(cell => cell.scrollHeight > cell.clientHeight || cell.scrollWidth > cell.clientWidth);
    if (overflow) {
      setPrinting(false);
      setStaleNotice('Call #' + overflow.dataset.slot + ' is too long for this wristband. Choose a larger size, shorten the name or uncheck the call.');
      return;
    }
    document.body.classList.add('demo-batch-printing');
    try { window.print(); }
    catch {
      document.body.classList.remove('demo-batch-printing');
      setPrinting(false);
      setStaleNotice('Printing could not start. Check your browser and try again.');
    }
  }

  const renderSurface = () => {
    if (mode === 'wristband') {
      return (
        <div className="demo-wb-sheet" aria-label="Batch wristband preview">
          {wbPages.cards.map(card => (
            <article
              key={card.cardNumber}
              className="demo-wb-surface"
              data-size={wbPages.size.id}
              data-cells={wbPages.cellsPerCard}
              data-card-number={card.cardNumber}
              aria-label={`Wristband card ${card.cardNumber} of ${wbPages.cards.length}`}
            >
              <header className="demo-wb-head">
                <strong>
                  {teamName} · Wristband Card {card.cardNumber} of {wbPages.cards.length} (Calls #{card.startSlot}–#{card.endSlot})
                </strong>
                <span>{wbPages.size.widthIn}&quot; × {wbPages.size.heightIn}&quot; · {wbPages.cellsPerCard}-cell</span>
              </header>
              <div
                className="demo-wb-grid"
                style={{ gridTemplateColumns: `repeat(${wbPages.columns}, minmax(0, 1fr))` }}
              >
                {card.cells.map(cell => {
                  if (cell.kind === 'blank') {
                    return (
                      <div key={cell.slot} className="demo-wb-cell">
                        <span className="demo-wb-slot">#{cell.slot}</span>
                        <span>—</span>
                      </div>
                    );
                  }
                  const { item } = cell;
                  return (
                    <div
                      key={cell.slot}
                      className="demo-wb-cell"
                      data-slot={cell.slot}
                      data-play-id={item.id}
                      data-revision={item.revision}
                      data-staff-version={item.staffVersion}
                      data-paused={item.status === 'paused'}
                    >
                      <div>
                        <span className="demo-wb-slot">#{cell.slot}</span>
                        <strong>{item.displayName}</strong> · Rev {item.revision}
                      </div>
                      {item.status === 'paused' ? (
                        <div className="demo-wb-meta">{PLAYER_PAUSED_WRISTBAND_TEXT}</div>
                      ) : (
                        <div className="demo-wb-meta">
                          {item.formationLine} · vs {item.callLine} · Rulebook v{item.staffVersion}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <footer className="demo-batch-stamp">
                <span>Cut along dashed border ({wbPages.size.widthIn}&quot; × {wbPages.size.heightIn}&quot;) · Card {card.cardNumber}/{wbPages.cards.length}</span>
                <span>Draft — Coach Verify · {card.readyCount} ready / {card.pausedCount} paused</span>
              </footer>
            </article>
          ))}
        </div>
      );
    }

    return (
      <div aria-label="Batch 4-up PlayGrid preview">
        {fourUp.pages.map(page => (
          <section key={page.pageNumber} className="demo-4up-page" aria-label={`4-up page ${page.pageNumber}`}>
            <header className="demo-4up-head">
              <strong>{teamName} · 4-Up PlayGrid (US Letter Landscape)</strong>
              <span>Page {page.pageNumber} of {fourUp.pages.length} · {fourUp.totalCalls} calls</span>
            </header>
            <div className="demo-4up-grid">
              {page.items.map(item => {
                const { qb, zone } = inspectPlayV4(item.play);
                return (
                  <article
                    key={item.id}
                    className="demo-4up-card"
                    data-slot={item.slot}
                    data-play-id={item.id}
                    data-revision={item.revision}
                    data-staff-version={item.staffVersion}
                    data-paused={item.status === 'paused'}
                  >
                    <div className="demo-4up-title">
                      <strong>#{item.slot} {item.displayName}</strong>
                      <span>Rev {item.revision}</span>
                    </div>
                    {item.status === 'paused' ? (
                      <p role="status"><strong>PAUSED — Review install.</strong> {item.pauseReason}</p>
                    ) : (
                      <>
                        <div className="demo-4up-sub">
                          {item.formationLine} · vs {item.callLine}
                        </div>
                        <div className="pb2 pb4 demo-4up-diagram">
                          <FieldSheetV4 play={item.play} readOrder={item.showReadOrder ? qb.orderedIds : []} zone={zone} readOnly />
                        </div>
                      </>
                    )}
                    <div className="demo-batch-stamp">
                      <span>Rev {item.revision} · Rulebook v{item.staffVersion} · {item.jurisdictionLabel}</span>
                      <span>{item.badge}</span>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    );
  };

  return (
    <details
      ref={panelRef}
      className="demo-batch-print"
      onToggle={e => {
        if (e.currentTarget.open) refreshFromStorage();
      }}
    >
      <summary>
        <Grid2X2 size={16} aria-hidden="true" /> Batch print wristband &amp; 4-up PlayGrid ({ordered.length} saved)
      </summary>

      {draftsError && (
        <p role="alert" className="demo-batch-alert">{draftsError}</p>
      )}
      {orderState.error && (
        <p role="alert" className="demo-batch-alert">{orderState.error}</p>
      )}
      {staleNotice && (
        <p role="alert" className="demo-batch-alert">{staleNotice}</p>
      )}

      {!draftsError && (
        <>
          <p>Latest saved versions only. For the exact versions installed for practice, use Print a set in Team install.</p>
          <div className="demo-batch-bar">
            <label>
              Batch layout
              <select aria-label="Batch layout" value={mode} onChange={e => setMode(e.target.value as BatchMode)}>
                <option value="play-grid-4up">4-Up PlayGrid (US Letter Landscape)</option>
                <option value="wristband">Wristband Strip (US Letter cut-out)</option>
              </select>
            </label>

            {mode === 'wristband' && (
              <>
                <label>
                  Wristband size
                  <select
                    aria-label="Wristband size"
                    value={wbSize}
                    onChange={e => {
                      const nextSize = e.target.value as WristbandSizeId;
                      setWbSize(nextSize);
                      if (SUPPORTED_WRISTBAND_SIZES[nextSize].maxRecommendedCells < wbCells) {
                        setWbCells(12);
                      }
                    }}
                  >
                    {Object.values(SUPPORTED_WRISTBAND_SIZES).map(s => (
                      <option key={s.id} value={s.id}>{s.label}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Cells per card
                  <select
                    aria-label="Wristband cells"
                    value={wbCells}
                    onChange={e => setWbCells(Number(e.target.value) as WristbandCellCount)}
                  >
                    <option value={12}>12 cells per card</option>
                    {SUPPORTED_WRISTBAND_SIZES[wbSize].maxRecommendedCells >= 18 && (
                      <option value={18}>18 cells per card</option>
                    )}
                  </select>
                </label>
              </>
            )}

            <span role="status">
              {readyCount} ready{pausedCount > 0 ? ` · ${pausedCount} paused` : ''}
              {mode === 'wristband' ? ` · ${wbPages.cards.length} ${wbPages.cards.length === 1 ? 'card' : 'cards'}` : ` · ${fourUp.pages.length} ${fourUp.pages.length === 1 ? 'page' : 'pages'}`}
            </span>

            <button type="button" onClick={refreshFromStorage} title="Refresh saved plays and Rulebook">
              <RefreshCw size={15} aria-hidden="true" /> Refresh
            </button>

            <button
              type="button"
              disabled={readyCount === 0}
              onClick={handlePrint}
            >
              <Printer size={16} aria-hidden="true" /> Print / Save PDF
            </button>
          </div>

          {readyCount > 0 && pausedCount > 0 && (
            <p role="status" className="demo-batch-mixed">
              Mixed readiness: {pausedCount} included {pausedCount === 1 ? 'play is' : 'plays are'} paused and will print only a pause notice (never its diagram or call). Uncheck paused plays below to remove them from the sheet.
            </p>
          )}

          <ol className="demo-batch-order" aria-label="Batch print order">
            {orderedEvaluated.map((item, idx) => (
              <li key={item.id}>
                <div className="demo-batch-order-main">
                  <input
                    type="checkbox"
                    aria-label={`Include ${item.displayName}`}
                    checked={!excludedIds.has(item.id)}
                    onChange={() => toggleInclude(item.id)}
                  />
                  <span>
                    <strong>{slots.has(item.id) ? '#' + slots.get(item.id) : 'Excluded ·'} {item.displayName}</strong> · Rev {item.revision} · Rulebook v{item.staffVersion} ·{' '}
                    {item.status === 'paused' ? `PAUSED (${item.pauseReason})` : `${item.play.formation.strength} · ${item.callLine}`}
                  </span>
                </div>
                <div className="demo-batch-order-actions">
                  <button
                    type="button"
                    aria-label={`Move ${item.displayName} up`}
                    disabled={idx === 0}
                    onClick={() => move(item.id, 'up')}
                  >
                    <ArrowUp size={15} aria-hidden="true" /> Up
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${item.displayName} down`}
                    disabled={idx === ordered.length - 1}
                    onClick={() => move(item.id, 'down')}
                  >
                    <ArrowDown size={15} aria-hidden="true" /> Down
                  </button>
                </div>
              </li>
            ))}
          </ol>

          {included.length === 0 ? (
            <p role="status">Check at least one saved play to preview the batch layout.</p>
          ) : (
            <div className="demo-batch-preview">{renderSurface()}</div>
          )}

          <div className="demo-batch-unsupported">
            <strong>Unsupported print formats (honest limits):</strong>{' '}
            {UNSUPPORTED_PRINT_SIZES.join('; ')}.
          </div>
        </>
      )}

      {printing && createPortal(
        <div className="pb2 pb4 demo-batch-portal" aria-hidden="true">
          {renderSurface()}
        </div>,
        document.body,
      )}
    </details>
  );
};
