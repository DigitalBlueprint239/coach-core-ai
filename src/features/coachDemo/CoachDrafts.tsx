import { useTeamProfile } from '../playbook2/v4/staffStorage';
import { HashPicker, SplitNote, StaffPanel } from '../playbook2/v4/StaffPanel';
import { setJurisdiction } from '../../football-core/profileEdits';
import React, { useEffect, useId, useMemo, useReducer, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, Copy, Download, FlipHorizontal2, PencilLine, Redo2, Undo2, X } from 'lucide-react';
import { confirmProgression, inspectPlayV4 } from '../../football-core/checksV4';
import { teachingLibrary } from '../../football-core/library';
import { useInstall } from '../playbook2/v4/useInstall';
import { InstallNotice } from '../playbook2/v4/InstallNotice';
import { DemoPrintCards } from '../playbook2/v4/OutputCards';
import { duplicatePlayDocV4, LIMITS, type PlayDocV4 } from '../../football-core/playDocumentV4';
import { resolveLivePlay } from '../../football-core/livePlay';
import {
  assignRoute, describeJob, flipPlay, jobOf, movePlayer, moveRoutePoint, renamePlay, routeOf,
  setAlignmentAxis, setDefense, setLabel, setNotes, setOnLine, setRouteDepth,
} from '../../football-core/playEditsV4';
import { minimumRouteDepth, ROUTES } from '../../football-core/routes';
import type { CoverageId, RouteId } from '../../football-core/types';
import { editorReducerV4, initEditorV4, type EditorSource } from '../playbook2/v4/editorReducerV4';
import { FieldSheetV4 } from '../playbook2/v4/FieldSheetV4';
import { QuarterbackPanel } from '../playbook2/v4/QuarterbackPanel';
import { draftRef, importDraft, listDrafts, readDraft, saveDraft, type DraftHistory, type DraftRef } from './coachDraftStore';
import './coachDrafts.css';

type Props = { play: PlayDocV4; rehearse: (play: PlayDocV4, time?: number, selected?: string) => void };
type Edit = (apply: (p: PlayDocV4) => PlayDocV4) => void;
type Start = { play: PlayDocV4; source: EditorSource; selected?: string };
const copyOf = (play: PlayDocV4, sourceId: string): Start => ({
  play: duplicatePlayDocV4(play, sourceId, (play.name.slice(0, LIMITS.nameChars - 7) + ' · Copy')),
  source: { kind: 'new' },
});
const stored = (play: PlayDocV4, ref: DraftRef): Start => ({ play, source: { kind: 'stored', ...ref } });
const failed = (err: unknown) => err instanceof Error ? err.message : 'Could not access this tab’s plays.';

function library() {
  try { return { rows: listDrafts(), error: '' }; }
  catch (err) { return { rows: [], error: failed(err) }; }
}

export function CoachDrafts({ play, rehearse }: Props) {
  const defaults = useTeamProfile(play.teamId);
  const [shelf, refresh] = useState(library);
  const [start, open] = useState<Start>();
  const last = useRef<(DraftRef & { selected?: string }) | undefined>(undefined);
  function resume() {
    const recent = last.current;
    const pinned = recent && readDraft(recent.id, recent.revision);
    const first = shelf.rows[0];
    const next = pinned ?? first?.revisions[first.revisions.length - 1];
    const ref = next && draftRef(next);
    if (next && ref) open({ ...stored(next, ref), selected: pinned ? recent?.selected : undefined });
    else refresh(library());
  }
  return <div className="draft-launch">
    <button type="button" aria-haspopup="dialog" onClick={() => open(copyOf(defaults.id ? setJurisdiction(play, defaults.id) : play, play.install?.id ?? play.concept?.id ?? 'example'))}>
      <PencilLine aria-hidden size={17}/> Edit a copy
    </button>
    {!!shelf.rows.length && <button type="button" aria-haspopup="dialog" onClick={resume}>My plays ({shelf.rows.length})</button>}
    {shelf.error && <span role="alert">{shelf.error}</span>}
    {start && createPortal(<Editor start={start} rows={shelf.rows}
      done={(ref, selected, run) => {
        if (ref) last.current = { ...ref, selected };
        refresh(library());
        open(undefined);
        if (run) rehearse(run, 0, selected);
      }}/>, document.body)}
  </div>;
}

function exportFile(play: PlayDocV4) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(play)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = (play.name.replace(/[^a-z0-9-]+/gi, '-').slice(0, 60) || 'Play') + '-v4.json';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function PlayerEdits({ play, id, choose, edit }: { play: PlayDocV4; id: string; choose: (id: string) => void; edit: Edit }) {
  const player = play.players.find(p => p.id === id)!;
  const job = jobOf(play, id), route = routeOf(play, id);
  const template = route?.template;
  const depth = template && (template.depth ?? ROUTES[template.routeId].defaultDepth);
  return <div className="draft-fields">
    <label>Player
      <select value={id} onChange={e => choose(e.target.value)}>
        {play.players.map(p => <option key={p.id} value={p.id}>{p.role}{p.label && ' · ' + p.label}</option>)}
      </select>
    </label>
    <label>Label
      <input value={player.label ?? ''} maxLength={12} placeholder={player.role}
        onChange={e => { const value = e.target.value; edit(p => setLabel(p, id, value)); }}/>
    </label>
    {(['x', 'y'] as const).map(axis => <label key={axis}>{axis === 'x' ? 'Across (yd)' : 'Upfield (yd)'}
      <input type="number" min={-80} max={80} step="0.5" value={player.at[axis]}
        onChange={e => {const n = e.target.valueAsNumber; edit(p => setAlignmentAxis(p, id, axis, n));}}/>
    </label>)}
    <label className="draft-wide draft-check">
      <input type="checkbox" checked={player.onLine} onChange={() => edit(p => setOnLine(p, id, !player.onLine))}/>
      On the line of scrimmage
    </label>
    {route && <>
      <label>Route
        <select value={template?.routeId ?? ''} onChange={e => {
          const value = e.target.value as RouteId;
          edit(p => assignRoute(p, id, value));
        }}>
          {!template && <option value="">Custom</option>}
          {Object.entries(ROUTES).map(([key, r]) => <option key={key} value={key}>{r.name}</option>)}
        </select>
      </label>
      {template && <label>Depth (yd)
        <input type="number" step="0.5" min={minimumRouteDepth(template.routeId)} max={40} value={depth}
          onChange={e => {const n = e.target.valueAsNumber; edit(p => setRouteDepth(p, id, n));}}/>
      </label>}
    </>}
    <p className="draft-wide"><strong>{player.role}</strong> · {job ? describeJob(play, job) : player.role === 'QB' ? 'See the read below' : 'No job assigned'}</p>
  </div>;
}

function RevisionPicker({ rows, source, load }: { rows: DraftHistory[]; source: EditorSource; load: (s: Start) => void }) {
  const current = source.kind === 'stored' ? source.id + '/' + source.revision : '';
  return <label>My plays
    <select value={current} onChange={e => {
      const [id, n] = e.target.value.split('/');
      const play = rows.find(r => r.id === id)?.revisions[Number(n) - 1];
      if (play) load(stored(play, { id, revision: Number(n) }));
    }}>
      {!current && <option disabled value="">New copy</option>}
      {rows.map(({ id, revisions }) =>
        <optgroup key={id} label={revisions[revisions.length - 1].name + ' · ' + id.slice(-5)}>
          {[...revisions].reverse().map(p =>
            <option key={p.revision} value={id + '/' + p.revision}>
              {p.name} · v{p.revision}{p.revision === revisions.length ? ' (latest)' : ''}
            </option>)}
        </optgroup>)}
    </select>
  </label>;
}

function Editor({ start, rows, done }: {
  start: Start; rows: DraftHistory[]; done: (ref?: DraftRef, selected?: string, run?: PlayDocV4) => void;
}) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [history, sync] = useState(rows);
  const [message, warn] = useState('');
  const [state, dispatch] = useReducer(editorReducerV4, start, s => ({
    ...initEditorV4(s.play, s.source), selected: s.selected,
  }));
  const { play, source, dirty, invalid } = state;
  const id = state.selected ?? play.players.find(p => routeOf(play, p.id))?.id ?? play.players[0].id;
  const ref = source.kind === 'stored' ? source : undefined;
  const older = ref && history.find(r => r.id === ref.id)?.revisions.length !== ref.revision;
  const install = useInstall(play);
  const { qb, zone, findings } = useMemo(() => inspectPlayV4(install.projected), [install.projected]);
  const concern = findings.find(f => f.severity === 'error' || (!zone && f.code === 'assignment.missing'))?.message;
  const saved = !!ref && !dirty;
  const canRun = useMemo(() => saved && !concern && qb.kind !== 'review' && !install.paused('3d') &&
    !!resolveLivePlay(install.projected).finish, [saved, concern, qb.kind, install]);
  const reason = invalid[0] || (!play.name.trim() ? 'Give this play a name.' : '');
  const guidance = concern || (qb.kind === 'review' ? 'Check the QB read below before rehearsal.' :
    saved && !canRun ? '2D only. A full finish is unavailable for these assignments.' : '');

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  const edit: Edit = apply => { warn(''); dispatch({ type: 'edit', apply }); };
  const choose = (player?: string) => dispatch({ type: 'select', id: player });
  const discard = () => !dirty || window.confirm('Discard unsaved changes to ' + (play.name || 'this play') + '?');
  function load(next: Start, keepEdits = false) {
    if (!keepEdits && !discard()) return;
    warn('');
    dispatch({ type: 'open', ...next, dirty: keepEdits });
    dialog.current?.querySelector('input')?.focus();
  }
  async function importFile(file: File) {
    try {
      if (file.size > LIMITS.bytes) throw new Error('Choose a V4 play smaller than 64 KB.');
      const next = importDraft(await file.text());
      if (dialog.current?.open) load({ play: next, source: { kind: 'new' } });
    } catch (err) { warn(failed(err)); }
  }
  function save() {
    try {
      const result = saveDraft(play, source);
      sync(listDrafts());
      dispatch({ type: 'saved', play, ...result });
      warn('');
    } catch (err) {
      warn(failed(err));
      sync(library().rows);
    }
  }
  function close(run = false) {
    if (!discard()) return;
    const exact = run && ref ? readDraft(ref.id, ref.revision) : undefined;
    if (run && (!exact || JSON.stringify(exact) !== JSON.stringify(play))) {
      warn('The saved version is unavailable. Duplicate to save this drawing again.');
      return;
    }
    dialog.current?.close();
    done(ref, id, exact);
  }
  return <dialog className="pb2 pb4 draft-editor" ref={dialog} aria-labelledby={title}
    onCancel={e => { e.preventDefault(); close(); }}
    onKeyDown={e => {
      if (!(e.metaKey || e.ctrlKey) || /INPUT|TEXTAREA/.test((e.target as Element).tagName)) return;
      if (['z','y'].includes(e.key.toLowerCase())) {
        e.preventDefault();
        dispatch({ type: e.shiftKey || e.key.toLowerCase() === 'y' ? 'redo' : 'undo' });
      }
    }}>
    <div className="draft-head">
      <h2 id={title}>Edit play</h2>
      <span role="status">{saved ? 'Saved · v' + ref?.revision : ref ? 'Unsaved changes' : 'New copy'}</span>
      <button type="button" onClick={() => close()} aria-label="Close editor"><X aria-hidden size={20}/></button>
    </div>
    <div className="draft-body">
      <span>{install.badge}</span>
      <SplitNote play={play}/>
      <StaffPanel play={play} edit={edit}/>
      <InstallNotice play={play}/>
      <DemoPrintCards play={play} draft={!saved} latestRevision={history.find(r => r.id === ref?.id)?.revisions.length}/>
      <div className="draft-meta">
        <label>Play name
          <input value={play.name} maxLength={LIMITS.nameChars}
            onChange={e => {const value = e.target.value; edit(p => renamePlay(p, value));}}/>
        </label>
        {!!history.length && <RevisionPicker rows={history} source={source} load={load}/>}
        <button type="button" onClick={() => load(copyOf(play, ref?.id ?? 'unsaved'), true)}>
          <Copy aria-hidden size={17}/> Duplicate
        </button>
      </div>
      <div className="draft-layout">
        <div>
          <div className="draft-tools">
            <button type="button" disabled={!state.past.length} onClick={() => dispatch({ type: 'undo' })}><Undo2 aria-hidden size={17}/> Undo</button>
            <button type="button" disabled={!state.future.length} onClick={() => dispatch({ type: 'redo' })}><Redo2 aria-hidden size={17}/> Redo</button>
            <button type="button" onClick={() => edit(flipPlay)}><FlipHorizontal2 aria-hidden size={17}/> Mirror play</button>
          </div>
          <FieldSheetV4 play={play} selected={id} onSelect={choose} zone={zone} readOrder={qb.orderedIds}
            onMovePlayer={(pid, at) => edit(p => movePlayer(p, pid, at))}
            onMoveRoutePoint={(pid, i, offset) => edit(p => moveRoutePoint(p, pid, i, offset))}/>
          <p>Drag a player or route point. Arrow keys move it half a yard.</p>
        </div>
        <div className="draft-settings">
          <label htmlFor={title+'-spot'}>Ball spot<HashPicker id={title+'-spot'} play={play} edit={edit}/></label>
          <PlayerEdits play={play} id={id} choose={choose} edit={edit}/>
          <label>Defense
            <select value={play.defense?.coverageId} onChange={e => {
              const next = e.target.value as CoverageId;
              edit(p => setDefense(p, next));
            }}>
              {teachingLibrary().coverages.filter(c => !zone || c.id !== 'cover-0').map(c =>
                <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <p>4–3 Over teaching example. Defenders stay put when you move a player.</p>
          <button type="button" onClick={() => edit(p => setDefense(p, p.defense!.coverageId!))}>Realign defense</button>
        </div>
      </div>
      <QuarterbackPanel play={play} qb={qb} onConfirm={ids => edit(p => confirmProgression(p, ids))}/>
      <details>
        <summary>Coach notes and files</summary>
        <label>Coach notes
          <textarea rows={3} maxLength={LIMITS.notesChars} value={play.notes}
            onChange={e => { const value = e.target.value; edit(p => setNotes(p, value)); }}/>
        </label>
        <p>Use sample data only. Export a file before closing this tab or resetting the demo. Import opens a new copy.</p>
        <div className="draft-meta">
          <label>Import demo play (V4 JSON)
            <input type="file" accept=".json,application/json" onChange={e => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void importFile(file);
            }}/>
          </label>
          <button type="button" disabled={!!reason} onClick={() => exportFile(play)}><Download aria-hidden size={17}/> Export V4 JSON</button>
        </div>
      </details>
    </div>
    <div className="draft-foot">
      <div aria-live="polite">
        {message || reason || (older && !saved ? 'Duplicate to keep these edits as a new play.' : guidance)
          || (saved ? 'Play saved in this tab. Rulebook saved separately.' : 'Play copies stay in this tab. Team calls stay in this browser.')}
      </div>
      <button type="button" className={!saved ? 'draft-cta' : ''} disabled={!!reason || saved || !!older} onClick={save}>Save play</button>
      <button type="button" className={saved ? 'draft-cta' : ''} disabled={!canRun} onClick={() => close(true)}>
        Rehearse saved play <ArrowRight size={17} aria-hidden/>
      </button>
    </div>
  </dialog>;
}
