// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { confirmProgression } from '../../football-core/checksV4';
import { setDefensiveCall } from '../../football-core/defensiveCalls';
import { assignRoute, flipPlay, renamePlay, setDefense, setDefensiveFront, setNotes } from '../../football-core/playEditsV4';
import { setJurisdiction } from '../../football-core/profileEdits';
import { createStaffRulebook, exportStaffRulebook, setStaffDecision } from '../../football-core/staffRulebook';
import { bookKey, clearDemoStaff, writeStored } from '../playbook2/v4/staffStorage';
import { readInstall } from '../playbook2/v4/useInstall';
import { BatchPrintPanel } from './BatchPrintPanel';
import {
  BATCH_ORDER_KEY,
  PLAYER_PAUSED_WRISTBAND_TEXT,
  buildFourUpPages,
  buildWristbandPages,
  clearBatchOrder,
  evaluateBatchItem,
  reconcileBatchOrder,
} from './batchPrintModel';
import { plays } from './catalog';
import { DRAFTS_KEY, clearDrafts, listDrafts, readDraft, saveDraft } from './coachDraftStore';
import { freshDay } from './practice';
import { practicePlay } from './rehearsal';
import { SavedPlays } from './SavedPlays';

const sample = (id: string) => practicePlay(plays.find(p => p.id === id)!)!;
const baseSlant = sample('slant-flat');
const baseZone = sample('inside-zone@1');

const proto = HTMLDialogElement.prototype;
const oldDialog = { showModal: proto.showModal, close: proto.close };

beforeAll(() => {
  proto.showModal = function () { this.open = true; };
  proto.close = function () { this.open = false; };
});

afterAll(() => Object.assign(proto, oldDialog));

afterEach(() => {
  cleanup();
  clearDrafts();
  clearBatchOrder();
  clearDemoStaff();
  sessionStorage.clear();
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('Slice 06 · Field Pilot Batch Wristbands & 4-Up PlayGrid Integration', () => {
  it('refreshes a newer revision before reordering and never prints the stale drawing', () => {
    const first = saveDraft({ ...baseSlant, name: 'Red' }, { kind: 'new' });
    saveDraft({ ...baseSlant, name: 'Blue' }, { kind: 'new' });
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    render(<BatchPrintPanel />);
    fireEvent.click(screen.getByText(/Batch print wristband/i));
    expect(screen.getByText(/Latest saved versions only/)).toBeTruthy();
    const prev = readDraft(first.id)!;
    act(() => { saveDraft(renamePlay(prev, 'Red left'), {kind:'stored', ...first}, prev); });
    fireEvent.click(screen.getByRole('button', {name:'Move Red up'}));
    expect(screen.getByRole('alert').textContent).toMatch(/changed while/);
    expect(sessionStorage.getItem(BATCH_ORDER_KEY)).toBeNull();
    fireEvent.click(screen.getByRole('button', {name:'Move Red left up'}));
    fireEvent.click(screen.getByRole('button', {name:/Print \/ Save PDF/i}));
    expect(print).toHaveBeenCalledTimes(1);
    const card = document.querySelector('.demo-batch-portal .demo-4up-card');
    expect(card?.getAttribute('data-revision')).toBe('2');
    expect(card?.textContent).toContain('#1 Red left');
  });

  it('keeps checklist numbers aligned with both layouts after excluding a call', () => {
    for (const name of ['Red', 'Blue', 'Green']) saveDraft({ ...baseSlant, name }, { kind:'new' });
    render(<BatchPrintPanel />);
    fireEvent.click(screen.getByText(/Batch print wristband/i));
    fireEvent.click(screen.getByRole('checkbox', {name:'Include Green'}));
    const list = screen.getByRole('list', {name:'Batch print order'});
    for (const text of ['Excluded · Green', '#1 Blue', '#2 Red']) expect(within(list).getByText(text)).toBeTruthy();
    expect(document.querySelector('.demo-4up-card')?.textContent).toContain('#1 Blue');
    fireEvent.change(screen.getByLabelText('Batch layout'), {target:{value:'wristband'}});
    expect(document.querySelector('.demo-wb-cell[data-slot="1"]')?.textContent).toContain('Blue');
    expect(document.querySelector('.demo-wb-cell[data-slot="2"]')?.textContent).toContain('Red');
  });

  it('hides unconfirmed QB targets on otherwise printable four-up diagrams', () => {
    const pass = setDefense(setDefensiveFront(baseSlant, 'nickel-425'), 'cover-2');
    expect(readInstall(pass).paused('player-check')).toBe(true);
    saveDraft(pass, { kind:'new' });
    const x = baseSlant.players.find(p => p.role === 'X')!.id;
    const z = baseSlant.players.find(p => p.role === 'Z')!.id;
    saveDraft(confirmProgression(assignRoute(baseSlant, x, 'hitch', 7), [x, z]), { kind:'new' });
    expect(buildFourUpPages(reconcileBatchOrder(listDrafts(), [])).pages[0].items.map(i => i.showReadOrder))
      .toEqual([true, false]);
    render(<BatchPrintPanel />);
    fireEvent.click(screen.getByText(/Batch print wristband/i));
    const cards = document.querySelectorAll('.demo-4up-card');
    expect(cards[0].querySelector('[data-read-order]')).toBeTruthy();
    expect(cards[1].getAttribute('data-paused')).toBe('false');
    expect(cards[1].querySelector('[data-read-order]')).toBeNull();
  });

  it('blocks a clipped call at print size and removes the temporary surface', () => {
    saveDraft({ ...baseSlant, name: 'W'.repeat(120) }, {kind:'new'});
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    render(<BatchPrintPanel />);
    fireEvent.click(screen.getByText(/Batch print wristband/i));
    fireEvent.change(screen.getByLabelText('Batch layout'), {target:{value:'wristband'}});
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(95);
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(40);
    fireEvent.click(screen.getByRole('button', {name:/Print \/ Save PDF/i}));
    expect(screen.getByRole('alert').textContent).toMatch(/Call #1 is too long/);
    expect(print).not.toHaveBeenCalled();
    expect(document.querySelector('.demo-batch-portal')).toBeNull();
    expect(document.body.classList.contains('demo-batch-printing')).toBe(false);
  });

  it('is reachable from SavedPlays and preserves one saved version and order across reopen, new version, and duplicate names', () => {
    // Two distinct drafts with the SAME duplicate name plus a third play
    const dupA = saveDraft({ ...baseSlant, name: 'Blue Slant Flat' }, { kind: 'new' });
    const mid = saveDraft({ ...baseSlant, name: 'Middle Hitch Concept' }, { kind: 'new' });
    const dupB = saveDraft({ ...baseSlant, name: 'Blue Slant Flat' }, { kind: 'new' });

    const { unmount } = render(
      <SavedPlays day={freshDay()} recent={dupB} onSavedRef={vi.fn()} rehearse={vi.fn()} onInstall={vi.fn()} />,
    );

    // Reachable directly inside Saved plays
    fireEvent.click(screen.getByText(/Batch print wristband & 4-up PlayGrid \(3 saved\)/i));

    // Duplicate names are disambiguated cleanly matching SavedPlays.tsx
    const orderList = screen.getByRole('list', { name: 'Batch print order' });
    const initialItems = within(orderList).getAllByRole('listitem');
    expect(initialItems).toHaveLength(3);
    expect(initialItems[0].textContent).toContain('Blue Slant Flat · Copy 3');
    expect(initialItems[1].textContent).toContain('Middle Hitch Concept');
    expect(initialItems[2].textContent).toContain('Blue Slant Flat · Copy 1');

    // Reorder: move Copy 1 up to #1 -> [Copy 1, Copy 3, Middle], then Middle up -> [Copy 1 (#1), Middle (#2), Copy 3 (#3)]
    fireEvent.click(screen.getByRole('button', { name: 'Move Blue Slant Flat · Copy 1 up' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move Blue Slant Flat · Copy 1 up' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move Middle Hitch Concept up' }));

    // Save a NEW VERSION (Rev 2) of the middle play (7-yd X hitch + confirmed read + mirror + long Nickel double-blitz + 2 stunts)
    const curMid = readDraft(mid.id)!;
    const xId = curMid.players.find(p => p.role === 'X')!.id;
    const zId = curMid.players.find(p => p.role === 'Z')!.id;
    const editedMid = flipPlay(
      setDefensiveCall(
        setDefensiveFront(confirmProgression(assignRoute(curMid, xId, 'hitch', 7), [xId, zId]), 'nickel-425'),
        'double-fire+tex+opp-et+roll-3',
      ),
    );
    let rev2!: { id: string; revision: number };
    act(() => {
      rev2 = saveDraft(
        { ...editedMid, name: 'Middle Hitch Concept' },
        { kind: 'stored', id: mid.id, revision: curMid.revision },
        curMid,
      );
    });
    expect(rev2.revision).toBe(2);

    // Unmount & remount (reopen / SavedPlays key remount on new version)
    unmount();
    render(
      <SavedPlays day={freshDay()} recent={rev2} onSavedRef={vi.fn()} rehearse={vi.fn()} onInstall={vi.fn()} />,
    );
    fireEvent.click(screen.getByText(/Batch print wristband & 4-up PlayGrid \(3 saved\)/i));

    // Strictly ONE saved version per draft (3 total, NOT 4!) and exact custom order preserved
    const afterReopen = within(screen.getByRole('list', { name: 'Batch print order' })).getAllByRole('listitem');
    expect(afterReopen).toHaveLength(3);
    expect(afterReopen[0].textContent).toContain('#1 Blue Slant Flat · Copy 1');
    expect(afterReopen[0].textContent).toContain('Rev 1');
    expect(afterReopen[1].textContent).toContain('#2 Middle Hitch Concept');
    expect(afterReopen[1].textContent).toContain('Rev 2');
    expect(afterReopen[2].textContent).toContain('#3 Blue Slant Flat · Copy 3');
    expect(afterReopen[2].textContent).toContain('Rev 1');

    // Both duplicate copies keep distinct IDs on 4-up PlayGrid & middle card is Rev 2 with long defensive call
    const cards = Array.from(document.querySelectorAll('.demo-4up-card'));
    expect(cards).toHaveLength(3);
    expect(cards.map(c => c.getAttribute('data-play-id'))).toEqual([dupA.id, mid.id, dupB.id]);
    expect(cards[1].getAttribute('data-revision')).toBe('2');
    expect(cards[1].textContent).toContain('4-2-5 Nickel');
    expect(cards[1].textContent).toContain('Strength left');
  });

  it('matches single-card projection, real per-play team/competition Rulebook revision, and blocking rules', () => {
    const rbBase = createStaffRulebook('local-example', 'eleven-player@1');
    const rbV2 = setStaffDecision(rbBase, 'inside-zone-strong-dt@1', 'center-to-mike');
    writeStored(bookKey(null, 'local-example', 'eleven-player@1'), exportStaffRulebook(rbV2));

    const izRef = saveDraft({ ...baseZone, name: 'IZ Real Book' }, { kind: 'new' });
    const sfNfhsRef = saveDraft({ ...setJurisdiction(baseSlant, 'nfhs-11@2026'), name: 'Slant NFHS' }, { kind: 'new' });

    const singleIz = readInstall(readDraft(izRef.id, 1)!, null);
    const singleSf = readInstall(readDraft(sfNfhsRef.id, 1)!, null);
    const ordered = reconcileBatchOrder(listDrafts(), [izRef.id, sfNfhsRef.id]);

    const evalIz = evaluateBatchItem(ordered[0], 1, 'play-grid-4up');
    const evalSf = evaluateBatchItem(ordered[1], 2, 'play-grid-4up');

    expect(evalIz.staffVersion).toBe(2);
    expect(evalIz.play).toEqual(singleIz.projected);
    expect(evalSf.staffVersion).toBe(1);
    expect(evalSf.jurisdictionId).toBe('nfhs-11@2026');
    expect(evalSf.play).toEqual(singleSf.projected);

    // Pop Warner 8U (`pw-8u@2026`) against head-up NT (3-4 Odd) blocks print & wristband cleanly
    const pw8uHeadUp = setDefensiveFront(setJurisdiction(baseSlant, 'pw-8u@2026'), '34-base');
    const wbEval = evaluateBatchItem(
      { id: 'draft-pw', revision: 1, latestRevision: 1, play: { ...pw8uHeadUp, name: 'PW 8U Head-Up' }, displayName: 'PW 8U Head-Up' },
      1,
      'wristband',
    );
    expect(wbEval.status).toBe('paused');
    expect(wbEval.pauseReason.length).toBeGreaterThan(0);
  });

  it('keeps player wristband output free of staff-only answers, coach notes, and internal review questions', () => {
    const SECRET_STAFF_NOTE = 'COACH-PRIVATE-RUBRIC-DO-NOT-SHOW-PLAYERS';
    const readyPlay = setNotes({ ...baseSlant, name: 'Player Safe Ready Call' }, SECRET_STAFF_NOTE);
    const pausedPlay = setNotes(
      { ...setDefensiveFront(setJurisdiction(baseSlant, 'pw-8u@2026'), '34-base'), name: 'Player Safe Paused Call' },
      SECRET_STAFF_NOTE,
    );
    const pausedEval = evaluateBatchItem(
      { id: 'draft-p', revision: 1, latestRevision: 1, play: pausedPlay, displayName: pausedPlay.name },
      1,
      'wristband',
    );
    expect(pausedEval.status).toBe('paused');

    saveDraft(readyPlay, { kind: 'new' });
    saveDraft(pausedPlay, { kind: 'new' });

    render(<BatchPrintPanel />);
    fireEvent.click(screen.getByText(/Batch print wristband/i));
    fireEvent.change(screen.getByLabelText('Batch layout'), { target: { value: 'wristband' } });

    const wristbandPreview = screen.getByLabelText('Batch wristband preview');
    const wbText = wristbandPreview.textContent || '';

    // Ready call appears with clean player-safe formation/call metadata only
    expect(wbText).toContain('Player Safe Ready Call');
    // Paused call shows ONLY player-safe notice, NOT staff-only review questions or coach notes
    expect(wbText).toContain(PLAYER_PAUSED_WRISTBAND_TEXT);
    expect(wbText).not.toContain(pausedEval.pauseReason);
    expect(wbText).not.toContain(SECRET_STAFF_NOTE);
    // No QB read answer key or quiz answers on player wristband output
    expect(wbText).not.toMatch(/Quarterback read|1\.\s*right Z\/Y|Verify after the snap/i);
  });

  it('paginates 13 youth calls (2 cards) and 19 adult calls (2 cards) with long defensive calls and zero silent omissions', () => {
    const densePlay = setDefensiveCall(
      setDefensiveFront(baseSlant, 'nickel-425'),
      'double-fire+tex+opp-et+roll-3',
    );

    const youth13 = Array.from({ length: 13 }, (_, i) => ({
      id: `draft-y-${String(i + 1).padStart(2, '0')}`,
      revision: 1,
      latestRevision: 1,
      play: { ...(i % 3 === 0 ? densePlay : baseSlant), name: `Youth Call ${i + 1}` },
      displayName: `Youth Call ${i + 1}`,
    }));
    const yPages = buildWristbandPages(youth13, 'youth-4.75x2.75', 12);
    expect(yPages.omittedCount).toBe(0);
    expect(yPages.totalCalls).toBe(13);
    expect(yPages.cards).toHaveLength(2);
    expect(yPages.cards[0].cells.filter(c => c.kind === 'play')).toHaveLength(12);
    expect(yPages.cards[1].cells.filter(c => c.kind === 'play')).toHaveLength(1);
    expect(yPages.cards[0].cells[0].kind === 'play' && yPages.cards[0].cells[0].item.callLine).toContain('4-2-5 Nickel');

    const adult19 = Array.from({ length: 19 }, (_, i) => ({
      id: `draft-a-${String(i + 1).padStart(2, '0')}`,
      revision: 1,
      latestRevision: 1,
      play: { ...(i % 3 === 0 ? densePlay : baseSlant), name: `Adult Call ${i + 1}` },
      displayName: `Adult Call ${i + 1}`,
    }));
    const aPages = buildWristbandPages(adult19, 'hs-5.5x3.5', 18);
    expect(aPages.omittedCount).toBe(0);
    expect(aPages.totalCalls).toBe(19);
    expect(aPages.cards).toHaveLength(2);
    expect(aPages.cards[0].cells.filter(c => c.kind === 'play')).toHaveLength(18);
    expect(aPages.cards[1].cells.filter(c => c.kind === 'play')).toHaveLength(1);
  });

  it('handles damaged Rulebook / drafts / batch order safely and blocks stale printing when storage changes while open', () => {
    const ref = saveDraft({ ...baseSlant, name: 'Stale Guard Play' }, { kind: 'new' });
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    render(<BatchPrintPanel />);
    fireEvent.click(screen.getByText(/Batch print wristband/i));

    // Mutate saved draft to Rev 2 while panel stays open
    const cur = readDraft(ref.id)!;
    act(() => {
      saveDraft(renamePlay(cur, 'Stale Guard Updated'), { kind: 'stored', id: ref.id, revision: 1 }, cur);
    });

    // First click must block stale print and refresh preview
    fireEvent.click(screen.getByRole('button', { name: /Print \/ Save PDF/i }));
    expect(printSpy).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toMatch(/changed while this preview was open/i);
    expect(document.querySelector('.demo-4up-card')?.getAttribute('data-revision')).toBe('2');

    // Second click prints updated Rev 2
    fireEvent.click(screen.getByRole('button', { name: /Print \/ Save PDF/i }));
    expect(printSpy).toHaveBeenCalledTimes(1);

    // Damaged Rulebook pauses 4-up without mutating stored string
    const damagedKey = bookKey(null, baseSlant.teamId, baseSlant.ruleProfileId);
    localStorage.setItem(damagedKey, '{bad-json');
    const fourUp = buildFourUpPages(reconcileBatchOrder(listDrafts(), [ref.id]));
    expect(fourUp.pausedCount).toBe(1);
    expect(localStorage.getItem(damagedKey)).toBe('{bad-json');

    // Damaged drafts & batch order leave raw strings untouched and surface both alerts cleanly
    cleanup();
    sessionStorage.setItem(DRAFTS_KEY, '{corrupt-drafts');
    sessionStorage.setItem(BATCH_ORDER_KEY, '{corrupt-order');
    render(<BatchPrintPanel />);
    const alerts = screen.getAllByRole('alert');
    expect(alerts.length).toBeGreaterThanOrEqual(2);
    expect(alerts.map(a => a.textContent).join(' ')).toMatch(/Saved plays could not be read/i);
    expect(alerts.map(a => a.textContent).join(' ')).toMatch(/Saved batch print order could not be read/i);
    expect(sessionStorage.getItem(DRAFTS_KEY)).toBe('{corrupt-drafts');
    expect(sessionStorage.getItem(BATCH_ORDER_KEY)).toBe('{corrupt-order');
  });
});
