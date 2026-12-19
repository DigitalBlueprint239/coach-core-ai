import {customRunKind,customRunProblem,customRunJobs,isCustomRun} from '../../football-core/customRun';
import {backChange,canConvertPass,canDrawRoute,convertPass,priorOrder} from '../../football-core/createDrawing';
import {staffDrawing} from '../../football-core/staffDrawing';
import {ROUTES} from '../../football-core/routes';
import {assignRoute} from '../../football-core/playEditsV4';
import type {RouteId} from '../../football-core/types';
import {CustomRunJobs} from './CustomRunJobs';
import {gapKind,gapJobs,gapProblem} from '../../football-core/gapPlays';
import {confirmLookChange,confirmMirror} from '../playbook2/v4/confirmPlayChange';
import { planReaction } from '../../football-core/reactionPlan';
import { MovementButton } from '../playbook2/v4/MovementEditor';
import { motionPaths, motionStart, motionIssues } from '../../football-core/preSnapPath';
import { useTeamProfile } from '../playbook2/v4/staffStorage';
import { HashPicker, SplitNote, StaffPanel } from '../playbook2/v4/StaffPanel';
import { setJurisdiction } from '../../football-core/profileEdits';
import React, { useEffect, useId, useMemo, useReducer, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, Copy, Download, FlipHorizontal2, PencilLine, Redo2, Undo2, X } from 'lucide-react';
import { confirmProgression, inspectPlayV4 } from '../../football-core/checksV4';
import { teachingLibrary } from '../../football-core/library';
import { supportsFrontCoverage } from '../../football-core/defense';
import { CallPicker } from '../playbook2/v4/CallPicker';
import { setDefensiveCall } from '../../football-core/defensiveCalls';
import { FrontPicker } from '../playbook2/v4/FrontPicker';
import { FrontStrip, TechniquePanel, useTechniqueStyle } from '../playbook2/v4/TechniquePanel';
import { useInstall } from '../playbook2/v4/useInstall';
import { InstallNotice } from '../playbook2/v4/InstallNotice';
import { DemoPrintCards } from '../playbook2/v4/OutputCards';
import { duplicatePlayDocV4, LIMITS, type PlayDocV4 } from '../../football-core/playDocumentV4';
import { resolveLivePlay } from '../../football-core/livePlay';
import { perimeter } from '../../football-core/perimeter';
import {
  describeJob, flipPlay, jobOf, movePlayer, moveRoutePoint, renamePlay, routeOf,
  setRoutePoints, setAlignmentAxis, setDefense, setDefensiveFront, setLabel, setNotes, setOnLine, zoneLineReset,
} from '../../football-core/playEditsV4';
import { DraftRouteControls, YardField } from './DraftRouteControls';
import { nextGridMark } from './yardGrid';
import { DrawRoute } from './DrawRoute';
import { DraftProtection } from './DraftProtection';
import { FormationPicker } from './FormationPicker';
import { applyTemplateToSavedDrafts } from './coachFormations';
import type { CoverageId } from '../../football-core/types';
import { editorReducerV4, initEditorV4, type EditorSource } from '../playbook2/v4/editorReducerV4';
import { FieldSheetV4 } from '../playbook2/v4/FieldSheetV4';
import { QuarterbackPanel, toggleRead, type ReadDraft } from '../playbook2/v4/QuarterbackPanel';
import { draftRef, importDraft, listDrafts, offFieldStarter, readDraft, saveDraft, type DraftHistory, type DraftRef } from './coachDraftStore';
import { draftInstallIssue,staffHold } from './installedDrafts';
import './coachDrafts.css';
import './draftActions.css';
import './editorLayout.css';

type InstallActions = {
  onInstall?: (ref: DraftRef) => boolean | void;
  isInstalled?: (ref: DraftRef) => boolean;
};
type Props = InstallActions & {
  play: PlayDocV4;
  rehearse: (play: PlayDocV4, time?: number, selected?: string) => void;
  initialDraft?: DraftRef;
  initialTechniques?: boolean;
  onDraftClose?: () => void;
  onSavedRef?: (ref: DraftRef) => void;
  hideLauncher?: boolean;
  newDrawing?: boolean;
};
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

export function CoachDrafts({ play, rehearse, onInstall, isInstalled, initialDraft, initialTechniques, onDraftClose, onSavedRef, hideLauncher, newDrawing }: Props) {
  const defaults = useTeamProfile(play.teamId);
  const [shelf, refresh] = useState(library);
  const [start, open] = useState<Start|undefined>(()=>newDrawing?
    {play,source:{kind:'new'},selected:play.players.find(p=>p.role==='X')?.id}:undefined);
  const last = useRef<(DraftRef & { selected?: string }) | undefined>(undefined);
  const [requestError, setRequestError] = useState('');
  const requestId = initialDraft?.id, requestRevision = initialDraft?.revision;
  useEffect(() => {
    if (hideLauncher) return;
    const reload = () => refresh(library());
    window.addEventListener('coachcore:drafts-change', reload);
    // Playbook restore writes session storage directly, then signals a staff change.
    window.addEventListener('coachcore:staff-change', reload);
    return () => {
      window.removeEventListener('coachcore:drafts-change', reload);
      window.removeEventListener('coachcore:staff-change', reload);
    };
  }, [hideLauncher]);
  useEffect(() => {
    setRequestError('');
    if (requestId === undefined || requestRevision === undefined) return;
    const exact = readDraft(requestId, requestRevision);
    if (!exact) {
      setRequestError('That saved revision is unavailable in this tab. Check My plays or restore a backup.');
      return;
    }
    refresh(library());
    open(current => current ?? stored(exact, {id:requestId, revision:requestRevision}));
  }, [requestId, requestRevision]);
  function resume() {
    // My plays follows the most recent version. Only an explicit request above
    // opens an older pin for Practice or revision review.
    const fresh = library();
    refresh(fresh);
    const recent = last.current;
    const row = fresh.rows.find(r => r.id === recent?.id) ?? fresh.rows[0];
    const next = row?.revisions.at(-1);
    const ref = next && draftRef(next);
    if (!next || !ref) return;
    const selected = recent?.id === ref.id && next.players.some(p => p.id === recent.selected)
      ? recent.selected : undefined;
    open({ ...stored(next, ref), selected });
  }
  return <>
    {!hideLauncher && <div className="draft-launch">
      <button type="button" aria-haspopup="dialog" onClick={() => open(copyOf(defaults.id ? setJurisdiction(play, defaults.id) : play, play.install?.id ?? play.concept?.id ?? 'example'))}>
        <PencilLine aria-hidden size={17}/> Edit a copy
      </button>
      {!!shelf.rows.length && <button type="button" aria-haspopup="dialog" onClick={resume}>My plays ({shelf.rows.length})</button>}
      {shelf.error && <span role="alert">{shelf.error}</span>}
    </div>}
    {requestError && <span role="alert">{requestError} {onDraftClose && <button type="button" onClick={onDraftClose}>Dismiss</button>}</span>}
    {start && createPortal(<Editor start={start} rows={shelf.rows} onInstall={onInstall} isInstalled={isInstalled} initialTechniques={initialTechniques}
      done={(ref, selected, run) => {
        if (ref) last.current = { ...ref, selected };
        refresh(library());
        open(undefined);
        if (ref && readDraft(ref.id, ref.revision)) onSavedRef?.(ref);
        onDraftClose?.();
        if (run) rehearse(run, motionPaths(run).length ? motionStart(run) : 0, selected);
      }}/>, document.body)}
  </>;
}

function exportFile(play: PlayDocV4) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(play)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = (play.name.replace(/[^a-z0-9-]+/gi, '-').slice(0, 60) || 'Play') + '-v4.json';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function PlayerEdits({ play, id, choose, edit, assignment }: { play: PlayDocV4; id: string; choose: (id: string) => void; edit: Edit; assignment?: string }) {
  const player = play.players.find(p => p.id === id)!;
  const job = jobOf(play, id), route = routeOf(play, id);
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
    {canDrawRoute(play,id)&&<label className="draft-wide">Route for {player.role}
      <select value="" onChange={e=>{
        const routeId=e.target.value as RouteId;
        if(Object.hasOwn(ROUTES,routeId))edit(p=>assignRoute(p,id,routeId));
      }}><option value="">Choose a route…</option>
        {Object.entries(ROUTES).map(([value,r])=><option key={value} value={value}>{r.name}</option>)}
      </select>
    </label>}
    {route && <DraftRouteControls play={play} id={id} edit={edit}/>}
    {(['x', 'y'] as const).map(axis => <YardField key={id + axis}
      label={axis === 'x' ? 'Across (yd)' : 'Upfield (yd)'}
      decrease={axis === 'x' ? 'Move left' : 'Move back'}
      increase={axis === 'x' ? 'Move right' : 'Move upfield'}
      min={-80} max={80} value={player.at[axis]}
      change={n => edit(p => setAlignmentAxis(p, id, axis, n))}/>)}
    <label className="draft-wide draft-check">
      <input type="checkbox" checked={player.onLine} onChange={() => edit(p => setOnLine(p, id, !player.onLine))}/>
      On the line of scrimmage
    </label>
    <p className="draft-wide"><strong>{player.role}</strong> · {assignment ?? (job ? describeJob(play, job) : player.role === 'QB' ? 'See the read below' : 'No job assigned')}</p>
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

function Editor({ start, rows, done, onInstall, isInstalled, initialTechniques = false }: InstallActions & {
  initialTechniques?: boolean;
  start: Start; rows: DraftHistory[]; done: (ref?: DraftRef, selected?: string, run?: PlayDocV4) => void;
}) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const qbPanel = useRef<HTMLDivElement>(null);
  const playerPanel = useRef<HTMLDivElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const matchup = useRef<HTMLDivElement>(null);
  const tools = useRef<HTMLDivElement>(null);
  const rules = useRef<HTMLDivElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const [drawing,draw] = useState(false);
  const [moving,setMoving] = useState(false);
  const [readChoice,setReadChoice] = useState<ReadDraft>();
  const choosingRead = !!readChoice;
  const focusField = useRef(false);
  const focusSave = useRef(false);
  const focusNext = useRef(false);
  const saveButton = useRef<HTMLButtonElement>(null);
  const [choosingCall,setChoosingCall] = useState(false);
  const [choosingFront,setChoosingFront] = useState(false);
  const [choosingProtection,setChoosingProtection] = useState(false);
  const outstanding = choosingRead ? 'QB read' : choosingFront ? 'defensive front' :
    choosingCall ? 'defensive call' : choosingProtection ? 'pass protection' : undefined;
  const [original,remember] = useState(start.play);
  function jump(panel:HTMLDivElement|null, selector:string) {
    const target=panel?.querySelector<HTMLElement>(selector);
    (target??panel)?.focus({preventScroll:true});
    panel?.scrollIntoView?.({block:'start'});
  }
  function reuse() {
    const picker=tools.current?.querySelector<HTMLDetailsElement>('.draft-formations');
    if(picker){
      picker.open=true;
      picker.querySelector('summary')?.focus({preventScroll:true});
      picker.scrollIntoView?.({block:'start'});
    }
  }
  function reviewRead(){
    jump(qbPanel.current,choosingRead ? '.qb-targets button' : 'button:not(:disabled)');
  }
  function finishChoice(){
    if(choosingRead)return reviewRead();
    const query=choosingFront ? '.pb-front-confirm' : choosingCall ? '.pb-mix, .pb-call .pb-front-confirm' : 'details[open]';
    const target=matchup.current?.querySelector<HTMLElement>(query);
    if(!target)return jump(matchup.current,'select');
    target.querySelector<HTMLElement>('button:not(:disabled)')?.focus({preventScroll:true});
    target.scrollIntoView?.({block:'start'});
  }
  const [history, sync] = useState(rows);
  const [message, warn] = useState('');
  const [importError, showImportError] = useState('');
  const fileField = useRef<HTMLInputElement>(null);
  const request = useRef(0);
  const generation = useRef(0);
  const [state, dispatch] = useReducer(editorReducerV4, start, s => ({
    ...initEditorV4(s.play, s.source), selected: s.selected,
  }));
  const { play, source, invalid } = state;
  React.useLayoutEffect(() => { generation.current++; }, [play, source, outstanding, drawing, moving]);
  const id = state.selected ?? play.players.find(p => routeOf(play, p.id))?.id ?? play.players[0].id;
  const position = play.players.find(p => p.id === id)?.role;
  const hasRoute = !!routeOf(play, id);
  const customPass=play.concept?.id==='custom-pass@1';
  const changeBack=useMemo(()=>backChange(play),[play]);
  const needsRoute=canDrawRoute(play,id);
  const unassigned=customPass?play.players.filter(p=>canDrawRoute(play,p.id)):[];
  function goToPlayer() {
    const panel = playerPanel.current;
    panel?.querySelector<HTMLSelectElement>(hasRoute ? '.draft-route select' : '.draft-fields select')?.focus({preventScroll:true});
    panel?.scrollIntoView?.({block:'start'});
  }
  function goToDrawing() {
    const field = board.current?.querySelector<SVGSVGElement>('.pb4-sheet');
    const selected = Array.from(field?.querySelectorAll<SVGGElement>('g[data-player][role="button"]') ?? [])
      .find(g => g.dataset.player === id);
    const receiver = field?.querySelector<SVGGElement>('g[data-player][role="button"]');
    (selected ?? receiver)?.focus({preventScroll:true});
    field?.scrollIntoView?.({block:'center'});
  }
  const ref = source.kind === 'stored' ? {id:source.id, revision:source.revision} : undefined;
  const openId = ref?.id;
  const targets = useMemo(() => history.flatMap(row=>{
    const latest=row.revisions.at(-1);
    if(!latest || row.id===openId)return [];
    const draft={id:row.id,revision:latest.revision};
    return [{...draft,play:latest,installed:isInstalled?.(draft)}];
  }),[history,openId,isInstalled]);
  const versions = ref && history.find(r => r.id === ref.id)?.revisions;
  const older = ref && versions?.length !== ref.revision;
  const snapshot = ref && original;
  // Undo can restore the saved drawing. Compare the whole V4 revision, including its read.
  const dirty = state.dirty && (!snapshot || JSON.stringify(snapshot) !== JSON.stringify(play));
  const install = useInstall(play);
  const [showTech,setShowTech] = useState(initialTechniques);
  const techniqueStyle = useTechniqueStyle(play);
  const { qb, zone, protection, findings } = useMemo(() => {
    const review = inspectPlayV4(install.projected);
    // Perimeter blocks belong to the supported look. Never write them into a coach's drawing.
    const edge = review.zone && !review.zone.paused && perimeter(install.projected);
    return edge && review.zone ? { ...review, zone: { ...review.zone, jobs: { ...review.zone.jobs, ...edge.jobs } } } : review;
  }, [install.projected]);
  const order = readChoice?.play === play && qb.kind !== 'none' ? readChoice.ids : undefined;
  const orderLabel = order?.map(target => qb.options.find(o => o.id === target)?.role).join(' → ');
  function openRead() {
    if (order) return goToDrawing();
    if (outstanding || qb.kind !== 'review' || !qb.options.length || outside) return reviewRead();
    focusField.current = true;
    setReadChoice({play, ids: qb.orderedIds});
  }
  React.useLayoutEffect(() => {
    if (focusNext.current) {
      focusNext.current = false;
      const footer = saveButton.current?.closest('.draft-foot');
      footer?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({preventScroll:true});
    }
    if (focusField.current && order) {
      focusField.current = false;
      goToDrawing();
    }
    if (focusSave.current && !choosingRead) {
      focusSave.current = false;
      if (saveButton.current?.disabled) reviewRead();
      else saveButton.current?.focus();
    }
  });
  const missing = zone && !zone.paused ? play.players.filter(p => !zone.jobs[p.id] && !zone.openJobs[p.id] && !jobOf(play, p.id)) : [];
  const concern = findings.find(f => f.severity === 'error' || (!zone && f.code === 'assignment.missing'))?.message;
  const saved = !!ref && !dirty && !outstanding;
  const previousOrder=useMemo(()=>qb.kind==='review'?priorOrder(play,state.past):undefined,[play,qb.kind,state.past]);
  const held=useMemo(()=>saved&&staffHold(play),[saved,play]);
  const canRun = useMemo(() => saved && !offFieldStarter(play) && !concern && qb.kind !== 'review' && !install.paused('3d') &&
    (held||!!resolveLivePlay(install.projected).finish), [saved, play, concern, qb.kind, install,held]);
  const outside = offFieldStarter(play);
  const recover = useMemo(() => {
    if (!outside || !play.players.some(p => p.id === outside.id)) return;
    for (let i = state.past.length - 1; i >= 0; i--) {
      const before = state.past[i];
      if (before.ball.hash !== play.ball.hash || before.fieldProfileId !== play.fieldProfileId ||
          before.formation.strength !== play.formation.strength) continue;
      const player = before.players.find(p => p.id === outside.id && p.role === outside.role);
      if (!player || !Number.isInteger(player.at.x * 2)) continue;
      const next = setAlignmentAxis(play, player.id, 'x', player.at.x);
      if (offFieldStarter(next)?.id !== player.id) return next;
    }
  },[play, outside, state.past]);
  const reason = invalid[0] || (!play.name.trim() ? 'Give this play a name.' :
    outside ? outside.role + ' is out of bounds.' + (recover ? '' : ' Check the split or ball spot.') : '');
  const installed = !!(saved && ref && isInstalled?.(ref));
  const issue = onInstall && saved && !older ? draftInstallIssue(play) : undefined;
  const canInstall = !!onInstall && canRun && !reason && !issue && !older && !installed;
  const lineReset = zoneLineReset(play);
  const customRun=isCustomRun(play);
  const gap=gapKind(play)??customRunKind(play);
  const dragon=play.concept?.id==='dragon-over';
  const gapIssue=customRun?customRunProblem(play):gap&&gapProblem(play,gap);
  const gapSheet=gap&&!gapIssue?(customRun?customRunJobs(play):gapJobs(play,gap)):undefined;
  const lineRoles = lineReset?.roles.join(', ');
  const movementIssue = useMemo(()=>{
    const issue=motionIssues(play)[0]?.message;
    if(issue||!play.reaction)return issue;
    const response=planReaction(play);
    return response.status==='blocked'?response.message+' Open Motion & shifts to change the response.':undefined;
  },[play]);
  const drawingHold=customPass&&install.check.findings.find(f=>f.pauses.includes('3d'))?.message;
  const guidance = held?'No throw · Rehearse the covered read with staff. Practice and player lessons are off.':
    unassigned.length?'Add a route for '+unassigned.map(p=>p.role).join(', ')+'.':
    drawingHold?drawingHold:movementIssue ? movementIssue : gapIssue ? '2D only. '+gapIssue : lineReset ? '2D only. The '+lineRoles+' alignment changed. Keep it for the drawing or restore it for rehearsal.' : concern || (missing.length ? '2D only. Check the splits and defense. Review jobs for ' + missing.map(p => p.role).join(', ') + '.' :
    qb.kind === 'review' ? (saved ? 'Draft saved. Confirm the QB read before rehearsal.' : 'Save a draft or confirm the QB read.') :
    saved && !canRun ? '2D only. A full finish is unavailable for these assignments.' : '');

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    if (start.source.kind !== 'stored' && !window.matchMedia?.('(pointer: coarse)').matches) {
      nameInput.current?.focus({preventScroll:true});
      nameInput.current?.select();
    }
    return () => element.close();
  }, [start.source.kind]);
  const edit: Edit = apply => { warn(''); dispatch({ type: 'edit', apply }); };
  function choose(player?: string) {
    dispatch({ type: 'select', id: player });
    // On wider screens the field stays put while settings scroll alongside it.
    const panel = playerPanel.current;
    if (player && panel && window.matchMedia?.('(min-width: 841px)').matches &&
      panel.getBoundingClientRect().top < panel.closest('.draft-body')!.getBoundingClientRect().top) {
      panel.scrollIntoView?.({block:'start'});
    }
  }
  const discard = () => (!dirty && !outstanding) ||
    window.confirm('Discard ' + (outstanding?'your unfinished '+outstanding+(dirty?' and edits':''):'unsaved changes') + ' to ' + (play.name || 'this play') + '?');
  function load(next: Start, keepEdits = false) {
    if (!keepEdits && !discard()) return;
    warn('');
    request.current++;
    showImportError('');
    remember(next.play);
    dispatch({ type: 'open', ...next, dirty: keepEdits });
    if (next.selected) dispatch({type:'select', id:next.selected});
    nameInput.current?.focus({preventScroll:true});
    nameInput.current?.select();
    const body=dialog.current?.querySelector('.draft-body');
    if(body)body.scrollTop=0;
  }
  async function importFile(file: File) {
    const token = ++request.current, started = generation.current;
    showImportError('');
    try {
      if (file.size > LIMITS.bytes) throw new Error('Choose one play under 64 KB. For a playbook, use Home → Back up or restore.');
      const text = await file.text();
      if (!dialog.current?.open || token !== request.current) return;
      if (started !== generation.current) throw new Error('The drawing changed. Choose the file again to import.');
      const next = importDraft(text);
      load({ play: next, source: { kind: 'new' } });
    } catch (err) {
      if (dialog.current?.open && token === request.current)
        showImportError(err instanceof DOMException ? 'Could not read this file. Choose the play again.' : failed(err));
    }
  }
  function save() {
    try {
      if(outstanding || reason || older || saved)return;
      const result = saveDraft(play, source, original);
      remember({...play,revision:result.revision});
      sync(listDrafts());
      focusNext.current = document.activeElement === saveButton.current;
      dispatch({ type: 'saved', play, ...result });
      warn('');
    } catch (err) {
      warn(failed(err));
      sync(library().rows);
    }
  }
  function close(run = false) {
    if (run && !canRun) return;
    if (!discard()) return;
    const exact = run && ref ? readDraft(ref.id, ref.revision) : undefined;
    if (run && (!exact || JSON.stringify(exact) !== JSON.stringify(play))) {
      warn('The saved version is unavailable. Duplicate to save this drawing again.');
      return;
    }
    dialog.current?.close();
    done(ref, id, exact);
  }
  function installSaved() {
    if (!canInstall || !ref || !onInstall) return;
    // Restores and other editors can change the saved version while this dialog is open.
    const exact = readDraft(ref.id);
    if (!exact || exact.revision !== ref.revision || JSON.stringify(exact) !== JSON.stringify(play)) {
      warn('The saved play changed. Reopen the latest version in My plays before installing.');
      sync(library().rows);
      return;
    }
    const blocked = draftInstallIssue(exact);
    if (blocked) { warn(blocked); return; }
    try {
      if (onInstall(ref) === false) {
        warn('Could not add this revision. Check Practice and try again.');
        return;
      }
    }
    catch (err) { warn(failed(err)); return; }
    close();
  }
  return <dialog className="pb2 pb4 draft-editor" ref={dialog} aria-labelledby={title}
    onCancel={e => { e.preventDefault(); close(); }}
    onKeyDown={e => {
      if (!(e.metaKey || e.ctrlKey)) return;
      if (e.key.toLowerCase() === 's' && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        if (!saved && !reason && !older && !outstanding) save();
        else if (outstanding) finishChoice();
        return;
      }
      if (/INPUT|TEXTAREA/.test((e.target as Element).tagName)) return;
      if (['z','y'].includes(e.key.toLowerCase())) {
        e.preventDefault();
        dispatch({ type: e.shiftKey || e.key.toLowerCase() === 'y' ? 'redo' : 'undo' });
      }
    }}>
    <div className="draft-head">
      <h2 id={title}>Edit play</h2>
      <span role="status">{outstanding ? 'Preview' : saved ? 'Saved · v' + ref?.revision : ref ? 'Unsaved changes' : dirty ? 'Unsaved copy' : 'New copy'}</span>
      <nav aria-label="Editor shortcuts">
        <button type="button" onClick={goToPlayer}>Player</button>
        <button type="button" onClick={()=>jump(matchup.current,'select')}>Defense</button>
        {qb.kind!=='none' && <button type="button" onClick={openRead} data-review={qb.kind==='review'}>QB read</button>}
        {play.concept?.family==='pass' && <button type="button" onClick={reuse}>Reuse</button>}
        <button type="button" onClick={()=>jump(tools.current,'select')}>Tools</button>
      </nav>
      <button className="draft-exit" type="button" onClick={() => close()} aria-label="Close editor"><X aria-hidden size={20}/></button>
    </div>
    <div className="draft-body">
      <div className="draft-meta draft-identity">
        <label>Play name
          <input ref={nameInput} value={play.name} maxLength={LIMITS.nameChars}
            onChange={e => {const value = e.target.value; edit(p => renamePlay(p, value));}}/>
        </label>
        <button type="button" className="draft-skip-field"
          onClick={() => hasRoute ? jump(playerPanel.current,'.draft-quick button:not(:disabled)') : goToPlayer()}>
          Jump to {position} {hasRoute ? 'routes' : 'alignment'}
        </button>
        {!!history.length && <RevisionPicker rows={history} source={source} load={load}/>}
      </div>
      <div className="draft-layout">
        <div ref={board} className="draft-board">
          <div className="draft-tools">
            <button type="button" disabled={!state.past.length} onClick={() => {warn('');dispatch({ type: 'undo' });}}><Undo2 aria-hidden size={17}/> Undo</button>
            <button type="button" disabled={!state.future.length} onClick={() => {warn('');dispatch({ type: 'redo' });}}><Redo2 aria-hidden size={17}/> Redo</button>
            <button type="button" onClick={() => {if(confirmMirror(play))edit(flipPlay);}}><FlipHorizontal2 aria-hidden size={17}/> Mirror play</button>
            <MovementButton play={play} selected={id} edit={edit} select={choose} disabled={!!outstanding} onOpenChange={setMoving}/>
          </div>
          <FieldSheetV4 play={play} selected={order ? undefined : id} zone={zone} readOrder={order ?? qb.orderedIds}
            techniqueStyle={showTech ? techniqueStyle : undefined}
            readTargets={order ? qb.options.map(o => o.id) : undefined}
            onSelect={order ? target => {
              if (target && qb.options.some(o => o.id === target)) setReadChoice({play, ids:toggleRead(order, target)});
            } : choose}
            onMovePlayer={order ? undefined : (pid, at) => edit(p => movePlayer(p, pid, at))}
            onStepPlayer={(pid,axis,direction) => {
              if(pid!==id)choose(pid);
              edit(p => {
                const player=p.players.find(item=>item.id===pid);
                return player?setAlignmentAxis(p,pid,axis,nextGridMark(player.at[axis],direction)):p;
              });
            }}
            onMoveRoutePoint={order ? undefined : (pid, i, offset) => edit(p => moveRoutePoint(p, pid, i, offset))}/>
          {showTech&&!order&&<FrontStrip play={play} style={techniqueStyle}/>}
          {order ? <div className="draft-field-help draft-order">
            <p>Tap receivers in order. Tap again to remove.</p>
            <button type="button" className="draft-player-link" onClick={reviewRead}>Review order <ArrowRight size={16} aria-hidden/></button>
          </div> : <div className="draft-field-help">
            <button type="button" className="draft-player-link" onClick={goToPlayer}>
              Edit {position}{hasRoute||needsRoute ? ' route' : ' alignment'} <ArrowRight size={16} aria-hidden/>
            </button>
            <p>Pick a player or drag to move. Arrows step to the next ½ yd mark.</p>
            {(hasRoute||needsRoute)&&<button className="draft-sketch" type="button" disabled={!!outstanding}
              onClick={()=>draw(true)} aria-haspopup="dialog">
              <PencilLine size={16} aria-hidden/>Draw {position} route
            </button>}
          </div>}
          <div className="draft-tags"><span>{install.badge}</span><span>{play.formation.name} · {play.formation.strength} strength</span></div>
        </div>
        <div className="draft-settings">
          {customRun&&<CustomRunJobs play={play} edit={edit}/>}
          {unassigned.length>0&&<div className="creator-missing" role="group" aria-label="Choose a receiver">
            <strong>Needs a route</strong>
            {unassigned.map(p=><button key={p.id} type="button" aria-pressed={p.id===id}
              onClick={()=>choose(p.id)}>{p.role}</button>)}
          </div>}
          <div ref={playerPanel} className="draft-player-panel">
            <button type="button" className="draft-player-link" onClick={goToDrawing}>
              Back to drawing · {position}
            </button>
            <PlayerEdits play={play} id={id} choose={choose} edit={edit}
              assignment={gapSheet?.[id]?.title ?? zone?.openJobs[id]?.title ?? zone?.jobs[id]?.title ?? protection?.jobs[id]?.title}/>
          </div>
          <div ref={matchup} className="draft-section draft-matchup">
            <h3>{play.concept?.family==='run'?'Defense':'Defense & protection'}</h3>
            <label htmlFor={title+'-spot'}>Ball spot<HashPicker id={title+'-spot'} play={play} edit={edit}/></label>
            {customPass?<p>4–3 Over · Choose a base coverage. Check your QB order after edits.</p>:dragon?<p>4–3 Over · H runs to the flat. The back stays in protection.</p>:gap?<p>4–3 Over · Called handoff. Adjust the backfield depth or receiver splits and check each job.</p>:
              <FrontPicker play={play} onPending={setChoosingFront} change={front=>edit(p=>setDefensiveFront(p,front))}/>}
            {play.defense && <TechniquePanel play={play} active={showTech} onToggle={setShowTech}/>}
            {!gap&&!dragon&&!customPass&&<CallPicker play={play} onPending={setChoosingCall} change={id=>edit(p=>setDefensiveCall(p,id))}/>}
            <label>Coverage
              <select disabled={!!play.defense?.packageId} value={play.defense?.coverageId} onChange={e => {
                const next = e.target.value as CoverageId;
                if(!confirmLookChange(play,setDefense(play,next)))return;
                  edit(p => setDefense(p, next));
              }}>
                {teachingLibrary().coverages.filter(c => ((!gap&&!dragon&&!customPass) || c.id==='cover-2'||c.id==='cover-3') && (!zone || c.id !== 'cover-0') &&
                  supportsFrontCoverage(play.defense?.frontId, c.id)).map(c =>
                  <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            {play.defense?.frontId==='43-over'&&!play.defense.packageId&&!gap&&!dragon&&!customPass?<>
              <p>Defenders stay put when you move a player.</p>
              <button type="button" onClick={() => {const next=setDefense(play,play.defense!.coverageId!);if(confirmLookChange(play,next))edit(()=>next);}}>Realign defense</button>
            </>:<p>Defenders realign when you move a player. Check the assignments before teaching.</p>}
            {canConvertPass(play)&&play.defense?.frontId==='43-over'&&!play.defense.packageId&&!play.defense.rotation&&!play.defense.pressureIds?.length&&
              (play.defense.coverageId==='cover-2'||play.defense.coverageId==='cover-3')&&
              <details className="creator-convert"><summary>Use my own pass concept</summary>
                <p>Keep these players, routes and protection. Clear the installed read and staff overrides. Choose your own QB order for staff rehearsal only.</p>
                <button type="button" disabled={!!outstanding} onClick={()=>edit(convertPass)}>Make custom pass</button>
              </details>}
            {changeBack&&<details className="creator-convert">
              <summary>RB · {changeBack.release?'In protection':'Running a route'}</summary>
              <p>{changeBack.release?'Give the back an editable swing route. The line takes five with MIKE as the point.':
                'Replace the RB route with six-man protection. Half slide '+play.formation.strength+'.'} Confirm the QB order again.</p>
              <button type="button" disabled={!!outstanding} onClick={()=>{
                edit(p=>p===play?changeBack.play:p);
                choose(changeBack.id);
              }}>{changeBack.release?'Release RB · Five protect':'Keep RB in · Six protect'}</button>
            </details>}
            <DraftProtection play={play} edit={edit} onPending={setChoosingProtection}/>
            <SplitNote play={play}/>
          </div>
          <div ref={qbPanel} className="draft-reads" tabIndex={-1}>
            {gap?<p>{gapSheet?.[play.players.find(p=>p.role==='QB')!.id]?.detail??'Check the fit before rehearsing this run.'}</p>:<QuarterbackPanel play={play} qb={qb} picker={{draft:readChoice, set:setReadChoice, showField:goToDrawing}}
              onConfirm={ids => {
                focusSave.current = true;
                edit(p => confirmProgression(p, ids));
              }}/> }
          </div>
          <div ref={rules} className="draft-rules" tabIndex={-1}>
            <InstallNotice play={play} readEditor={qb.kind === 'review' && qb.options.length > 0}/>
          </div>
          <div ref={tools} className="draft-section draft-extras">
            <h3>Print &amp; play tools</h3>
            <fieldset disabled={!!outstanding} className="draft-print">
              <DemoPrintCards play={play} draft={!saved} latestRevision={versions?.length}/>
            </fieldset>
            {play.concept?.family === 'pass' &&
              <FormationPicker key={openId??'new'} play={play} edit={edit} currentDraftId={openId}
                savedDrafts={targets}
                onApplyDrafts={items=>{
                  const result=applyTemplateToSavedDrafts(items);
                  const shelf=library();
                  if(shelf.error)warn(shelf.error);
                  else sync(shelf.rows);
                  return result;
                }}/>}
            <StaffPanel play={play} edit={edit}/>
            <div className="draft-branch">
              <h4>Start another play</h4>
              <p>Keep this drawing or flip it into a new copy. Your saved version stays put.</p>
              <div className="draft-copies">
                <button type="button" disabled={!!outstanding} onClick={() => load({...copyOf(play, ref?.id ?? 'unsaved'), selected:id}, true)}>
                  <Copy aria-hidden size={16}/> Duplicate
                </button>
                <button type="button" disabled={!!outstanding} onClick={() => {
                  if(!confirmMirror(play))return;
                  const copy=copyOf(flipPlay(play),ref?.id??'unsaved');
                  load({...copy, play:renamePlay(copy.play,play.name.slice(0,LIMITS.nameChars-9)+' · Mirror'),selected:id},true);
                }}><FlipHorizontal2 aria-hidden size={16}/> Mirror copy</button>
              </div>
            </div>
            <details>
              <summary>Coach notes and files</summary>
              <label>Coach notes
                <textarea rows={3} maxLength={LIMITS.notesChars} value={play.notes}
                  onChange={e => { const value = e.target.value; edit(p => setNotes(p, value)); }}/>
              </label>
              <p>Use sample data only. Export a file before closing this tab or resetting the demo. Import opens a new copy.</p>
              <div className="draft-meta">
                <label>Import demo play (V4 JSON)
                  <input ref={fileField} type="file" accept=".json,application/json"
                    aria-invalid={!!importError} aria-describedby={importError ? title+'-import' : undefined}
                    onChange={e => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) void importFile(file);
                  }}/>
                </label>
                <button type="button" disabled={!!reason || !!outstanding} onClick={() => exportFile(play)}><Download aria-hidden size={17}/> Export V4 JSON</button>
              </div>
              {importError && <div className="draft-import-alert">
                <p role="alert" id={title+'-import'}>Play not imported. {importError} Your drawing is unchanged.</p>
                <button type="button" aria-label="Dismiss import error" onClick={()=>{
                  showImportError(''); fileField.current?.focus();
                }}>Dismiss</button>
              </div>}
            </details>
          </div>
        </div>
      </div>
    </div>
    {drawing && <DrawRoute play={play} id={id} cancel={()=>draw(false)}
      apply={points=>{draw(false);edit(p=>setRoutePoints(p,id,points));}}/>}
    <div className={'draft-foot'+(onInstall?' draft-install-actions':'')}>
      <div aria-live="polite" id={title+'-next'}>
        {outstanding ? <>{order ? (orderLabel ? 'QB read · ' + orderLabel : 'Pick the first receiver.') :
          'Confirm or cancel the ' + outstanding + ' first.'}
          <button className="draft-jump" type="button" onClick={finishChoice}>Finish choice</button></> :
          message || reason || (older && !saved ? 'Duplicate to keep these edits as a new play.' : guidance || issue)
          || (older ? 'Earlier revision. Choose the latest version in My plays for practice.' :
            installed ? 'This revision is already in Practice. Save changes as a new revision to update it.' :
            saved && canInstall ? play.name + ' · v' + ref?.revision + ' is ready for Practice. No lesson is sent.' :
            saved&&(staffDrawing(play)||install.paused('player-check'))?'Saved for staff review. Player lessons are off.':
            saved ? 'Saved in this tab. To draft a lesson, rehearse this play and choose Prepare lesson.' :
              'Play copies stay in this tab. Team calls stay in this browser.')}
        {!outstanding && outside && recover && <button type="button" className="draft-jump"
          onClick={() => edit(current => current === play ? recover : current)}>Restore {outside.role} split</button>}
        {!outstanding&&!outside&&!concern&&!!previousOrder?.length&&<button type="button" className="draft-jump"
          onClick={()=>{focusSave.current=true;edit(p=>confirmProgression(p,previousOrder));}}>
          Keep {previousOrder.map(key=>play.players.find(p=>p.id===key)?.role).join(' → ')}
        </button>}
        {!outstanding && !outside && qb.kind === 'review' && qb.options.length > 0 && <button type="button" className="draft-jump"
          onClick={reviewRead}>
          Review QB read
        </button>}
        {!outstanding && !recover && lineReset && <button type="button" className="draft-jump"
          onClick={()=>edit(lineReset.restore)}>Restore {lineRoles} alignment</button>}
        {!outstanding && !outside && !lineReset && qb.kind!=='review' && install.check.findings.some(f=>f.options?.length) &&
          <button type="button" className="draft-jump" onClick={()=>jump(rules.current,'button:not(:disabled)')}>Review team choices</button>}
      </div>
      <button ref={saveButton} type="button" className={!saved ? 'draft-cta' : ''} disabled={!!reason || saved || !!older || !!outstanding} onClick={save}>Save play</button>
      <button type="button" className={saved && !canInstall ? 'draft-cta' : ''} aria-describedby={title+'-next'} disabled={!canRun} onClick={() => close(true)}>
        Rehearse saved play <ArrowRight size={17} aria-hidden/>
      </button>
      {onInstall && <button type="button" className={canInstall ? 'draft-cta' : ''} aria-describedby={title+'-next'}
        disabled={!canInstall} onClick={installSaved}>{installed ? 'In Practice · v'+ref?.revision : 'Add to Practice'}</button>}
    </div>
  </dialog>;
}
