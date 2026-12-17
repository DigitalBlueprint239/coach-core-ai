// Smart Playbook editor on the canonical v4 play (docs/smart-playbook/SCHEMA_V4.md).
// Behind REACT_APP_ENABLE_PLAYBOOK_V4. One play model throughout: every edit is a pure v4 operation addressed by
// player id, the field draws resolved geometry, and saving goes through playStoreV4 (revision + history).
import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import '../theme.css';
import './playbook4.css';
import { useAuth } from '../../../components/AuthProvider';
import { useTeam } from '../../../contexts/TeamContext';
import type { PracticePlayFocus } from '../../../coach-workflow/practiceFocus';
import { ArrowLeft, CalendarPlus, Copy, FileClock, FlipHorizontal2, HardDrive, Printer, Redo2, Save, ShieldCheck, Trash2, Undo2 } from 'lucide-react';
import {
  ROUTES, addRoutePoint, assignRoute, buildTimeline, createPlayDocV4, describeAssignment, duplicatePlayDocV4, flipPlay, jobOf, motionOf, setBall,
  movePlayer, moveRoutePoint, playFromConceptV4, positionsAt, publishedLibrary, removeJob, removeRoutePoint, renamePlay, resolveGeometry, routeOf, setBlock,
  setAlignmentAxis, setDefense, setLabel, setMotion, setNotes, setOnLine, setProtect, setRouteDepth, setTags, snapYd,
} from '../../../football-core';
import type { BlockRule, CoverageId, PlayDocV4, PlayerId, ProtectionRule, RouteId } from '../../../football-core';
import { isLineman, pathD, sx, sy } from '../field/geometry';
import {
  REVISION_RETENTION, deletePlayV4, isPlayConflict, loadPlayDocV4, loadPlayDocsV4, loadPlayRevisionV4, savePlayDocV4,
  type ListedPlayDocV4,
} from '../playStoreV4';
import { editorReducerV4, initEditorV4, type EditorSource } from './editorReducerV4';
import { FieldSheetV4 } from './FieldSheetV4';
import { PlaybackBar } from './PlaybackBar';
import { PlayCard } from './PlayCard';
import { FootballLibrary } from './FootballLibrary';
import { RehearsalDialog } from './RehearsalDialog';
import { newZoneRehearsal, resolveRehearsal } from '../../../football-core/zoneRehearsal';
import { confirmProgression, inspectPlayV4 } from '../../../football-core/checksV4';
import { QuarterbackPanel } from './QuarterbackPanel';
import { OffensePanel } from './OffensePanel';
import { installPass, PASS_INSTALLS } from '../../../football-core/passInstall';
import { COVERAGES } from '../../../football-core/content/defense.43';
import { RouteDepth } from './RouteDepth';
import { coachingRows } from './coachingSheet';
import { Box, Route } from 'lucide-react';
import { newDraftKey, useDraftV4, type Recovery } from './useDraftV4';

const Trends = React.lazy(() => import('./SituationalTrends').then(m => ({ default: m.SituationalTrends })));
const trends = <React.Suspense fallback={<p role="status">Loading historical plays…</p>}><Trends /></React.Suspense>;

const LIBRARY = publishedLibrary();
const ROUTE_IDS = Object.keys(ROUTES) as RouteId[];
const BLOCK_RULES: BlockRule[] = ['unspecified', 'base', 'down', 'combo', 'zone-playside', 'zone-backside', 'pull-kick', 'pull-lead'];
const PROTECT_RULES: ProtectionRule[] = ['unspecified', 'man', 'slide', 'big-on-big', 'check-release'];
const MOTIONS = ['jet', 'orbit', 'across', 'return'] as const;
const words = (s: string) => (s === 'unspecified' ? 'Not specified' : s.replace(/-/g, ' '));

/** The stored play without the list bookkeeping fields. */
function toPlay(listed: ListedPlayDocV4): PlayDocV4 {
  const { id: _id, sourceSchemaVersion: _version, ...play } = listed;
  void _id;
  void _version;
  return play;
}
const sourceOf = (listed: ListedPlayDocV4): EditorSource =>
  listed.sourceSchemaVersion === 4
    ? { kind: 'stored', id: listed.id, revision: listed.revision }
    : { kind: 'new', convertedFrom: { id: listed.id, schemaVersion: listed.sourceSchemaVersion } };

type WorkspaceProps = { onPlanPractice?: (focus: PracticePlayFocus) => void; volatileDraft?: React.RefObject<boolean> };
const PlaybookV4Screen: React.FC<WorkspaceProps> = ({ onPlanPractice, volatileDraft }) => {
  const { user } = useAuth();
  const { currentTeam, loading, error } = useTeam();
  if (!user || user.isAnonymous) {
    return (
      <div className="pb2 pb4 pb2-empty">
        <p className="pb2-empty-text">Sign in to build your playbook.</p>
      </div>
    );
  }
  if (loading) return <p role="status">Checking team access…</p>;
  if (error) return <p role="alert">Couldn’t verify team access. Reconnect and reload to try again.</p>;
  if (!currentTeam) {
    return (
      <div className="pb2 pb4 pb2-empty">
        <p className="pb2-empty-text">Pick a team to build its playbook.</p>
        <p className="pb2-muted">Open the Teams tab to create or choose one.</p>
      </div>
    );
  }
  if (currentTeam.archived) return <p role="alert">Restore this team before opening its playbook.</p>;
  if (currentTeam.ownerId !== user.uid) {
    return <p role="alert">Only the team owner can open this playbook. Choose another team in Teams.</p>;
  }
  return <Workspace key={JSON.stringify([user.uid, currentTeam.id])} uid={user.uid} teamId={currentTeam.id} teamName={currentTeam.name} onPlanPractice={onPlanPractice} volatileDraft={volatileDraft} />;
};

type Banner = { kind: 'ok' | 'error'; text: string };

const Workspace: React.FC<WorkspaceProps & { uid: string; teamId: string; teamName: string }> = ({ uid, teamId, teamName, onPlanPractice, volatileDraft }) => {
  const ids = useId();
  const [plays, setPlays] = useState<ListedPlayDocV4[]>([]);
  const [skipped, setSkipped] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [view, setView] = useState<'library' | 'editor'>('library');
  const [search, setSearch] = useState('');
  const [tag, setTag] = useState('');
  const [newFormation, setNewFormation] = useState(LIBRARY.formations[0]?.id ?? '');
  const [newConcept, setNewConcept] = useState('');
  const [side, setSide] = useState<'strong' | 'weak'>('strong');
  const [rehearse, setRehearse] = useState(false);
  const [busy, setBusy] = useState<'save' | 'delete' | 'load' | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [discarding, setDiscarding] = useState<Recovery | null>(null);
  const [showRecovery, setShowRecovery] = useState(false);
  const [historyRevision, setHistoryRevision] = useState<number | null>(null);
  const operation = useRef(0);
  const listRequest = useRef(0);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; name: string; revision: number } | null>(null);

  const [state, dispatch] = useReducer(editorReducerV4, undefined, () =>
    initEditorV4(createPlayDocV4(teamId, LIBRARY.formations[0]), { kind: 'new' }),
  );
  const { play, source, dirty, selected, invalid, past, future } = state;
  const { findings, qb, zone, protection } = useMemo(() => inspectPlayV4(play), [play]);
  const checks = findings.filter(f => f.code !== 'qb.review' && !f.code.startsWith('run.'));
  const timeline = useMemo(() => buildTimeline(play), [play]);
  const exchange = useMemo(() => zone && !zone.paused ? resolveRehearsal(play) : undefined, [play,zone]);
  const [time, setTime] = useState<number | null>(null);
  const frame = time === null ? undefined : exchange?.sample(time);
  // Any change to the play ends playback, so what is on screen is always the play being edited.
  useEffect(() => setTime(null), [play]);
  const draft = useMemo(() => ({ play, source }), [play, source]);
  const recovery = useDraftV4(uid, teamId, slot, draft, dirty && view === 'editor');
  useLayoutEffect(() => {
    if (!volatileDraft) return;
    volatileDraft.current = recovery.failed && dirty && view === 'editor';
    return () => { volatileDraft.current = false; };
  }, [volatileDraft, recovery.failed, dirty, view]);
  const latest = useRef(draft);
  useLayoutEffect(() => { latest.current = draft; }, [draft]);
  useLayoutEffect(() => () => { operation.current++; listRequest.current++; }, []);

  const reload = useCallback(async () => {
    const request = ++listRequest.current;
    setLoading(true);
    setLoadingMore(false);
    setLoadError(null);
    try {
      const result = await loadPlayDocsV4(teamId);
      if (request !== listRequest.current) return;
      setPlays(result.plays);
      setSkipped(result.skipped);
      setNextCursor(result.nextCursor);
    } catch {
      if (request === listRequest.current) setLoadError("Couldn't load your plays. Check your connection and team access, then try again.");
    } finally {
      if (request === listRequest.current) setLoading(false);
    }
  }, [teamId]);
  useEffect(() => {
    void reload();
  }, [reload]);

  const loadMore = async () => {
    if (!nextCursor || loading || loadingMore) return;
    const request = listRequest.current;
    setLoadingMore(true);
    try {
      const result = await loadPlayDocsV4(teamId, nextCursor);
      if (request !== listRequest.current) return;
      setPlays(list => [...list, ...result.plays.filter(p => !list.some(known => known.id === p.id))]);
      setSkipped(count => count + result.skipped);
      setNextCursor(result.nextCursor);
    } catch {
      if (request === listRequest.current) setBanner({ kind: 'error', text: "Couldn't load more plays. The ones shown are still here." });
    } finally {
      if (request === listRequest.current) setLoadingMore(false);
    }
  };

  const edit = useCallback((apply: (p: PlayDocV4) => PlayDocV4) => {
    setBanner(null);
    dispatch({ type: 'edit', apply });
  }, []);

  const canLeave = () => !recovery.failed || !dirty || window.confirm('Your latest edits are only in memory. Leave and lose those edits?');
  const changeSession = (next: string | null) => {
    operation.current++;
    setBusy(null);
    setSlot(next);
    setRehearse(false);
    recovery.refresh();
    setDiscarding(null);
    setShowRecovery(false);
    setHistoryRevision(null);
    setConflict(null);
    setBanner(null);
    setConfirmDelete(null);
    setTime(null);
  };
  const open = (next: PlayDocV4, nextSource: EditorSource, asDirty = false, item?: Recovery) => {
    if (next.teamId !== teamId || !canLeave()) return;
    const key = newDraftKey(uid, teamId);
    if (item && !recovery.recover(item, key)) {
      setBanner({ kind: 'error', text: 'Couldn’t restore this draft. Check browser storage and the latest draft list.' });
      return;
    }
    changeSession(key);
    dispatch({ type: 'open', play: next, source: nextSource, dirty: asDirty });
    setView('editor');
  };
  const backToLibrary = () => {
    if (!canLeave()) return;
    changeSession(null);
    setView('library');
  };

  const startNew = () => {
    const formation = LIBRARY.formations.find(f => f.id === newFormation);
    if (!formation) return;
    if (newConcept.startsWith('staff:')) {
      const installed = installPass(createPlayDocV4(teamId,formation),newConcept.slice(6));
      if (!installed.install) {
        setBanner({kind:'error',text:'Choose a concept that fits this formation.'});
        return;
      }
      open(installed, {kind:'new'}, true);
      return;
    }
    const concept = LIBRARY.concepts.find(c => c.id === newConcept);
    if (!concept) {
      open(createPlayDocV4(teamId, formation), { kind: 'new' }, true);
      return;
    }
    const { play: created, missing } = playFromConceptV4(teamId, concept, formation);
    open(created, { kind: 'new' }, true);
    if (missing.length) setBanner({ kind: 'error', text: `${concept.name} needs a receiver this formation does not have (${missing.join(', ')}). Those assignments were left out.` });
  };

  const save = async (asNew = false) => {
    if (busy || !slot || play.teamId !== teamId) return;
    if (invalid.length) {
      setBanner({ kind: 'error', text: `This play can't be saved yet: ${invalid[0]}` });
      return;
    }
    const sent = play;
    const target = !asNew && source.kind === 'stored'
      ? { id: source.id, expectedRevision: source.revision, expectedTeamId: teamId }
      : { expectedTeamId: teamId };
    const request = ++operation.current;
    setBusy('save');
    setHistoryRevision(null);
    setBanner(null);
    try {
      const result = await savePlayDocV4(sent, uid, target);
      if (request !== operation.current) return;
      dispatch({ type: 'saved', play: sent, id: result.id, revision: result.revision });
      const unchanged = latest.current.play === sent;
      if (unchanged) recovery.clear(slot);
      setConflict(null);
      setBanner({ kind: 'ok', text: unchanged ? (target.id ? 'Saved.' : 'Saved as a new play.')
        : `Revision ${result.revision} saved. Your newer edits still need saving.` });
      void reload();
    } catch (e) {
      if (request !== operation.current) return;
      if (isPlayConflict(e)) setConflict(e.message);
      else setBanner({ kind: 'error', text: "Couldn't save. Your changes are still here. Check your team access and connection before retrying." });
    } finally {
      if (request === operation.current) setBusy(null);
    }
  };

  const loadSavedVersion = async () => {
    if (source.kind !== 'stored' || busy) return;
    const request = ++operation.current;
    setBusy('load');
    let stored: ListedPlayDocV4 | null;
    try {
      stored = await loadPlayDocV4(source.id, teamId);
    } catch {
      if (request !== operation.current) return;
      setBanner({ kind: 'error', text: "Couldn't load the saved version. Your changes are still here." });
      return;
    } finally {
      if (request === operation.current) setBusy(null);
    }
    if (request !== operation.current) return;
    if (latest.current !== draft) {
      setBanner({ kind: 'error', text: 'You edited this play during loading. Your edits are still open. Load again to switch versions.' });
      return;
    }
    if (!stored || stored.teamId !== teamId || stored.id !== source.id || stored.sourceSchemaVersion !== 4) {
      setBanner({ kind: 'error', text: 'The saved version is unavailable. Your version is still here.' });
      return;
    }
    open(toPlay(stored), sourceOf(stored));
    setShowRecovery(true);
    void reload();
  };

  const duplicate = (from: PlayDocV4, fromId: string) => {
    open(duplicatePlayDocV4(from, fromId, `${from.name} (copy)`.slice(0, 120)), { kind: 'new' }, true);
    setBanner({ kind: 'ok', text: 'This is a copy. Rename it and save.' });
  };

  // Read only the requested immutable copy. A successful recovery always starts a new play.
  const openEarlierVersion = async () => {
    if (source.kind !== 'stored' || dirty || busy || !historyRevision || historyRevision >= source.revision ||
        historyRevision <= source.revision - REVISION_RETENTION) return;
    const request = ++operation.current;
    setBusy('load');
    setBanner(null);
    try {
      const saved = await loadPlayRevisionV4(teamId, source.id, historyRevision);
      if (request !== operation.current) return;
      if (latest.current !== draft) {
        setBanner({ kind: 'error', text: 'You edited this play while the earlier version loaded. Your edits are still open.' });
        return;
      }
      const suffix = ` (rev ${historyRevision} copy)`;
      const copy = duplicatePlayDocV4(saved, source.id, saved.name.slice(0, 120 - suffix.length) + suffix);
      open(copy, { kind: 'new' }, true);
      setBanner({ kind: 'ok', text: `Opened a copy of revision ${historyRevision}. Save it as a new play. Existing practice links stay unchanged.` });
    } catch {
      if (request === operation.current) {
        setBanner({ kind: 'error', text: `Couldn’t verify revision ${historyRevision}. It may have expired. Check access and reconnect to try again.` });
      }
    } finally {
      if (request === operation.current) setBusy(null);
    }
  };

  const removePlay = async (id: string, revision: number) => {
    if (busy || (view === 'editor' && !canLeave())) return;
    const request = ++operation.current;
    setBusy('delete');
    setConfirmDelete(null);
    try {
      await deletePlayV4(teamId, id, revision, uid);
      if (request !== operation.current) return;
      setPlays(list => list.filter(p => p.id !== id));
      if (view === 'editor' && source.kind === 'stored' && source.id === id && latest.current === draft) {
        changeSession(null);
        setView('library');
      }
      setBanner({ kind: 'ok', text: 'Play deleted.' });
      void reload();
    } catch (e) {
      if (request !== operation.current) return;
      setBanner({ kind: 'error', text: isPlayConflict(e) ? 'The saved play changed. Reopen it before deleting.' : "Couldn't delete the play. Nothing was removed." });
      if (isPlayConflict(e)) void reload();
    } finally {
      if (request === operation.current) setBusy(null);
    }
  };

  const allTags = useMemo(() => [...new Set(plays.flatMap(p => p.tags))].sort(), [plays]);
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return plays
      .filter(p => !tag || p.tags.includes(tag))
      .filter(p => !q || [p.name, p.formation.name, ...p.tags].some(text => text.toLowerCase().includes(q)))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [plays, search, tag]);

  const banners = (
    <>
      {loadError && (
        <p className="pb2-banner pb2-banner-error" role="alert">
          {loadError}{' '}
          <button type="button" className="pb2-btn" onClick={() => void reload()}>Try again</button>
        </p>
      )}
      {banner && (
        <p className={`pb2-banner${banner.kind === 'error' ? ' pb2-banner-error' : ''}`} role={banner.kind === 'error' ? 'alert' : 'status'}>
          {banner.text}
        </p>
      )}
      {recovery.failed && (
        <p className="pb2-banner pb2-banner-error" role="alert">Latest edits are only in memory. Check the play and browser storage, or save to the team before leaving.</p>
      )}
      {recovery.unavailable && !recovery.failed && <p className="pb2-banner pb2-banner-error" role="alert">Local drafts are unavailable in this browser.</p>}
      {recovery.cleanupFailed && <p className="pb2-banner pb2-banner-error" role="alert">Couldn’t remove a local draft. Check browser storage.</p>}
      {recovery.unreadable > 0 && <p className="pb2-banner" role="status">Some local drafts couldn’t be verified. They were left untouched.</p>}
      {recovery.drafts.length > 0 && (view === 'library' || (showRecovery && !dirty)) && (
        <div className="pb4-recovery">
          <h3><FileClock size={18} aria-hidden="true" /> Local drafts <span>{recovery.drafts.length}</span></h3>
          {recovery.drafts.map(item => (
            <section key={item.key} className="pb4-draft" aria-label="Unsaved play">
              <div>
                <strong>{item.play.name || 'Untitled play'}</strong>
                <small>{item.source.kind === 'stored' ? `Based on revision ${item.source.revision}` : 'New play'}
                  {item.updatedAt > 0 && ` · ${new Date(item.updatedAt).toLocaleString()}`}</small>
              </div>
              {discarding?.key === item.key && discarding.raw === item.raw ? (
                <div className="pb4-inline" role="alertdialog" aria-label="Discard local draft">
                  <span>Remove this draft from this browser?</span>
                  <button type="button" className="pb2-btn" onClick={() => setDiscarding(null)}>Keep draft</button>
                  <button type="button" className="pb2-btn pb4-danger" onClick={() => { recovery.discard(item); setDiscarding(null); }}>Discard draft</button>
                </div>
              ) : (
                <div className="pb4-inline">
                  <button type="button" className="pb2-btn" onClick={() => open(item.play, item.source, true, item)}>Restore</button>
                  <button type="button" className="pb2-btn pb2-quiet" onClick={() => setDiscarding(item)}>Discard</button>
                </div>
              )}
            </section>
          ))}
        </div>
      )}
      {confirmDelete && (
        <section className="pb2-banner pb2-banner-error" role="alertdialog" aria-label="Delete play">
          <span>Delete <strong>{confirmDelete.name}</strong> (revision {confirmDelete.revision}) from {teamName}? Its saved history is removed too. Linked practice cards may become unavailable. This can&apos;t be undone.</span>
          <span className="pb2-banner-actions">
            <button type="button" className="pb2-btn pb4-danger" disabled={!!busy} onClick={() => void removePlay(confirmDelete.id, confirmDelete.revision)}>Delete play</button>
            <button type="button" className="pb2-btn" onClick={() => setConfirmDelete(null)}>Keep it</button>
          </span>
        </section>
      )}
    </>
  );

  if (view === 'library') {
    return (
      <div className="pb2 pb4">
        <div className="pb4-context">
          <strong>{teamName}</strong><span>Play library</span>
          <span className="pb4-spacer" /><FootballLibrary trends={trends} />
          <ShieldCheck size={16} aria-hidden="true" /> Owner only
        </div>
        {banners}
        <section className="pb4-library" aria-label="Your plays">
          <div className="pb4-library-head">
            <div className="pb4-row">
              <label htmlFor={`${ids}-search`}>Search plays</label>
              <input id={`${ids}-search`} className="pb2-input" type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Name, formation or tag" />
            </div>
            <div className="pb4-row">
              <label htmlFor={`${ids}-tag`}>Tag</label>
              <select id={`${ids}-tag`} className="pb2-select" value={tag} onChange={e => setTag(e.target.value)}>
                <option value="">All tags</option>
                {allTags.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <span className="pb4-spacer" />
            <div className="pb4-row">
              <label htmlFor={`${ids}-nf`}>Formation</label>
              <select id={`${ids}-nf`} className="pb2-select" value={newFormation} onChange={e => {
                setNewFormation(e.target.value);
                if (newConcept.startsWith('staff:')) setNewConcept('');
              }}>
                {LIBRARY.formations.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
            </div>
            <div className="pb4-row">
              <label htmlFor={`${ids}-nc`}>Start from</label>
              <select id={`${ids}-nc`} className="pb2-select" value={newConcept} onChange={e => setNewConcept(e.target.value)}>
                <option value="">Blank play</option>
                {LIBRARY.concepts.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                <optgroup label="Staff concepts · review before use">
                  {PASS_INSTALLS.filter(c=>c.formation === (newFormation==='trips-right' ? 'trips' : newFormation)).map(c=>
                    <option key={c.id} value={'staff:'+c.id}>{c.name} · staff</option>)}
                </optgroup>
              </select>
            </div>
            <button type="button" className="pb2-btn pb2-primary" onClick={startNew} disabled={!newFormation}>New play</button>
          </div>

          <section className="ccr-entry" aria-label="Inside Zone study">
            <Route size={32} aria-hidden="true" />
            <div>
              <h2>Inside Zone · 4–3 Over</h2>
              <p>Doubles against Cover 3. Rehearse the handoff and check each block in 2D or 3D. Private research draft, pending review.</p>
            </div>
            <select className="pb2-select" aria-label="Run side" value={side}
              onChange={e => setSide(e.target.value as 'strong' | 'weak')}>
              <option value="strong">Strong side</option><option value="weak">Weak side</option>
            </select>
            <button type="button" className="pb2-btn pb2-primary" onClick={() => {
              open(newZoneRehearsal(teamId, side), { kind: 'new' }, true);
              setRehearse(true);
            }}><Box size={18} />Try Inside Zone</button>
          </section>
          {loading && <p className="pb2-muted" role="status">Loading your plays…</p>}
          {!loading && !loadError && plays.length === 0 && <p className="pb2-empty-text">No plays yet. Pick a formation and start your first one.</p>}
          {!loading && plays.length > 0 && visible.length === 0 && <p className="pb2-muted">No plays match that search.</p>}
          {skipped > 0 && (
            <p className="pb2-muted">
              {skipped} older {skipped === 1 ? 'play was' : 'plays were'} drawn in a format this editor can&apos;t read as football. {skipped === 1 ? 'It is' : 'They are'} untouched and still in your account.
            </p>
          )}
          <ul className="pb4-grid">
            {visible.map(p => (
              <li key={p.id} className="pb4-playcard">
                <PlayPreview play={p} />
                <h3>{p.name}</h3>
                <p className="pb2-muted">
                  {p.formation.name}
                  {p.tags.length ? ` · ${p.tags.join(', ')}` : ''}
                  {p.sourceSchemaVersion !== 4 ? ' · older version' : ` · Revision ${p.revision}`}
                </p>
                <div className="pb4-inline">
                  <button type="button" className="pb2-btn" aria-label={`Open ${p.name}`} onClick={() => open(toPlay(p), sourceOf(p))}>Open</button>
                  <button type="button" className="pb2-btn pb2-quiet" aria-label={`Duplicate ${p.name}`} onClick={() => duplicate(toPlay(p), p.id)}>Duplicate</button>
                  {p.sourceSchemaVersion === 4 && (
                    <button type="button" disabled={!!busy} className="pb2-btn pb2-quiet pb4-danger" aria-label={`Delete ${p.name}`} onClick={() => setConfirmDelete({ id: p.id, name: p.name, revision: p.revision })}>Delete</button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {nextCursor && (
            <div className="pb4-inline">
              <button type="button" className="pb2-btn" onClick={() => void loadMore()} disabled={loadingMore}>
                {loadingMore ? 'Loading…' : 'Load more plays'}
              </button>
              <span className="pb2-muted">Search and tags cover the {plays.length} plays loaded so far.</span>
            </div>
          )}
        </section>
      </div>
    );
  }

  const player = selected ? play.players.find(p => p.id === selected) : undefined;
  const job = selected ? jobOf(play, selected) : undefined;
  const route = selected ? routeOf(play, selected) : undefined;
  const template = route?.template && ROUTE_IDS.includes(route.template.routeId) ? route.template : undefined;
  const motion = selected ? motionOf(play, selected) : undefined;
  const jobKind = job?.kind === 'route' || job?.kind === 'block' || job?.kind === 'protect' ? job.kind : job ? 'other' : 'none';
  const assigned = coachingRows(play, zone).filter(row => row.text);
  const selectedJob = selected ? zone?.openJobs[selected] ?? zone?.jobs[selected] ?? protection?.jobs[selected] : undefined;

  const chooseJob = (id: PlayerId, kind: string) => {
    if (kind === 'none') edit(p => removeJob(p, id));
    else if (kind === 'route') edit(p => assignRoute(p, id, 'hitch'));
    else if (kind === 'block') edit(p => setBlock(p, id, 'unspecified'));
    else if (kind === 'protect') edit(p => setProtect(p, id, 'unspecified'));
  };

  return (
    <div className="pb2 pb4">
      <div className="pb4-context">
        <strong>{teamName}</strong>
        <span>{source.kind === 'stored' ? `Revision ${source.revision}` : 'New play'}</span>
        {source.kind === 'stored' && source.revision > 1 && !dirty && !conflict && !confirmDelete && (
          <button type="button" className="pb2-btn pb2-quiet" disabled={!!busy}
            aria-expanded={historyRevision !== null} aria-controls={historyRevision === null ? undefined : `${ids}-history`}
            onClick={() => setHistoryRevision(historyRevision === null ? source.revision - 1 : null)}>
            Earlier versions
          </button>
        )}
        <span>{time === null ? 'Editing' : '2D playback'}</span>
        <span className="pb4-spacer" />
        <FootballLibrary play={play} trends={trends} />
        <span className="pb4-state" role="status">
          {dirty ? <HardDrive size={16} aria-hidden="true" /> : <ShieldCheck size={16} aria-hidden="true" />}
          {busy === 'save' ? 'Saving to team…' : dirty ? (recovery.failed ? 'In memory only' : 'Saved locally') :
            source.kind === 'stored' ? 'Saved to team' : 'Converted preview'}
        </span>
      </div>
      {source.kind === 'stored' && historyRevision !== null && !dirty && !conflict && !confirmDelete && (
        <section className="pb4-recovery" aria-label="Earlier versions" id={`${ids}-history`}>
          <p>Open an earlier version as a separate play. Your current play and practice links stay unchanged.</p>
          <div className="pb4-draft">
            <label className="pb4-inline">Saved revision
              <select className="pb2-select" disabled={!!busy} value={historyRevision}
                onChange={event => setHistoryRevision(Number(event.target.value))}>
                {Array.from({ length: Math.min(source.revision, REVISION_RETENTION) - 1 }, (_, i) => source.revision - 1 - i)
                  .map(rev => <option key={rev} value={rev}>Revision {rev}</option>)}
              </select>
            </label>
            <button type="button" className="pb2-btn" disabled={!!busy} onClick={() => void openEarlierVersion()}>
              {busy === 'load' ? 'Checking saved version…' : 'Open as new draft'}
            </button>
          </div>
        </section>
      )}
      <header className="pb4-toolbar">
        <button type="button" className="pb2-btn pb2-quiet pb4-back" onClick={backToLibrary}><ArrowLeft size={17} aria-hidden="true" />All plays</button>
        <div className="pb4-row pb4-name">
          <label className="pb2-sr" htmlFor={`${ids}-name`}>Play name</label>
          <input id={`${ids}-name`} className="pb2-input" value={play.name} maxLength={120} onChange={e => { const name = e.target.value; edit(p => renamePlay(p, name)); }} />
        </div>
        {dirty && <span className="pb2-sr">Unsaved</span>}
        <div className="pb4-tools" role="group" aria-label="Edit formation">
          <button type="button" className="pb2-btn" aria-label="Undo" title="Undo" onClick={() => dispatch({ type: 'undo' })} disabled={past.length === 0}><Undo2 size={18} /></button>
          <button type="button" className="pb2-btn" aria-label="Redo" title="Redo" onClick={() => dispatch({ type: 'redo' })} disabled={future.length === 0}><Redo2 size={18} /></button>
          <button type="button" className="pb2-btn" aria-label="Flip" title="Mirror the play" onClick={() => edit(flipPlay)}><FlipHorizontal2 size={18} /></button>
        </div>
        <div className="pb4-row pb4-defense">
          <select className="pb2-select" aria-label="Ball hash" value={play.ball.hash} onChange={e => {
            const hash = e.target.value as PlayDocV4['ball']['hash'];
            edit(p => setBall(p, hash));
          }}>
            <option value="left">Left hash</option>
            <option value="middle">Middle</option>
            <option value="right">Right hash</option>
          </select>
          <label className="pb2-sr" htmlFor={`${ids}-def`}>Defense shown</label>
          <select
            id={`${ids}-def`}
            className="pb2-select"
            value={play.defense?.coverageId ?? ''}
            onChange={e => { const value = e.target.value; edit(p => setDefense(p, value ? (value as CoverageId) : null)); }}
          >
            <option value="">No defense</option>
            {COVERAGES.map(c => <option key={c.id} value={c.id}>{c.name}{c.verification.status !== 'verified' ? ' · staff' : ''}</option>)}
          </select>
        </div>
        <div className="pb4-tools" role="group" aria-label="Play actions">
          <button type="button" className="pb2-btn" aria-label="Duplicate" title="Duplicate" onClick={() => duplicate(play, source.kind === 'stored' ? source.id : 'unsaved')}><Copy size={17} /></button>
          <button type="button" className="pb2-btn" aria-label="Print play card" title="Print play card" onClick={() => window.print()}><Printer size={18} /></button>
          {source.kind === 'stored' && (
            <button type="button" className="pb2-btn pb4-danger" aria-label="Delete" title="Delete" disabled={!!busy} onClick={() => setConfirmDelete({ id: source.id, name: play.name, revision: source.revision })}><Trash2 size={17} /></button>
          )}
        </div>
        {onPlanPractice && source.kind === 'stored' && !dirty && !conflict && (
          <button type="button" className="pb2-btn pb4-plan" disabled={!!busy} onClick={() => onPlanPractice({
            teamId, playId: source.id, playName: play.name, schemaVersion: 4, revision: source.revision,
          })}><CalendarPlus size={17} aria-hidden="true" />Plan practice</button>
        )}
        <button type="button" className="pb2-btn ccr-open" disabled={!!busy}
          onClick={() => setRehearse(true)}><Box size={17} aria-hidden="true" />Rehearse</button>
        <button type="button" className="pb2-btn pb2-primary" data-primary="true" onClick={() => void save()} disabled={!!busy}>
          <Save size={17} aria-hidden="true" /> {busy === 'save' ? 'Saving…' : 'Save play'}
        </button>
      </header>

      {banners}
      {rehearse && <RehearsalDialog play={play} initialPlayer={selected} initialTime={time ?? 0}
        context={dirty || source.kind === 'new' ? 'Unsaved draft' : 'Playbook · Rev ' + source.revision}
        onClose={(id, cursor) => {
          setRehearse(false);
          dispatch({ type: 'select', id });
          if (time !== null) setTime(Math.min((exchange ?? timeline).duration, Math.max(0, cursor)));
        }} />}
      <OffensePanel play={play} selected={selected} onSelect={id=>dispatch({type:'select',id})}
        onChange={next=>edit(current=>current === play ? next : current)}/>
      <QuarterbackPanel play={play} qb={qb} onConfirm={ids => edit(p => confirmProgression(p, ids))}/>
      {zone && <section className="qb-panel qb-run" data-review={zone.issues.length > 0} aria-label="Blocking review">
        <h3>Inside Zone · Unreviewed research draft</h3>
        {zone.issues.map((issue, i) => <p key={i}><strong>{issue.message}</strong></p>)}
        {zone.pendingReleases.map(message => <p key={message}>{message}</p>)}
        {!zone.paused && <p>Check the backside edge, perimeter and who releases to the linebacker.</p>}
        <div className="qb-front">
          {play.players.filter(p => isLineman(p.role)).sort((a,b) => a.at.x - b.at.x).map(p => (
            <button key={p.id} type="button" data-open={!!zone.openJobs[p.id]} aria-pressed={selected === p.id}
              onClick={() => dispatch({ type: 'select', id: p.id })}>
              <b>{p.role}</b>{(zone.openJobs[p.id] ?? zone.jobs[p.id])?.title ?? 'Check job'}
            </button>
          ))}
        </div>
      </section>}
      {source.kind === 'new' && source.convertedFrom && (
        <p className="pb2-banner" role="status">
          This play was made in an older version. Saving keeps the original and adds an updated copy.
        </p>
      )}
      {conflict && (
        <section className="pb2-banner pb2-banner-error" role="alert" aria-label="Save conflict">
          <span>{conflict}</span>
          <span className="pb2-banner-actions">
            <button type="button" className="pb2-btn" disabled={!!busy} onClick={() => void save(true)}>Save mine as a new play</button>
            <button type="button" className="pb2-btn" disabled={!!busy} onClick={() => void loadSavedVersion()}>Load the saved version</button>
            <button type="button" className="pb2-btn pb2-quiet" disabled={!!busy} onClick={() => setConflict(null)}>Keep editing</button>
          </span>
        </section>
      )}

      <div className="pb2-main">
        <div className="pb2-desk">
          <FieldSheetV4
            play={play}
            readOrder={qb.orderedIds}
            zone={zone}
            selected={time === null ? selected : undefined}
            positions={time === null ? undefined : frame?.positions ?? positionsAt(timeline, time)}
            ball={frame?.ball}
            readOnly={time !== null}
            onSelect={id => dispatch({ type: 'select', id })}
            onMovePlayer={(id, at) => edit(p => movePlayer(p, id, at))}
            onMoveRoutePoint={(id, index, offset) => edit(p => moveRoutePoint(p, id, index, offset))}
          />
          <PlaybackBar key={rehearse ? 'paused' : 'editor'} timeline={exchange ?? timeline} time={time} onTime={setTime} run={!!exchange} />
          {checks.length > 0 && (
            <ul className="pb2-problems" aria-label="Play checks">
              {checks.map(f => (
                <li key={`${f.code}:${f.playerIds.join()}:${f.message}`}>
                  {f.message}
                  {f.provisional ? ' (Coaching suggestion, not yet reviewed.)' : f.basis && f.basis.authority !== 'verified' ? ' (Draft rule, not yet checked against the rule book.)' : ''}
                </li>
              ))}
            </ul>
          )}
        </div>

        <aside className="pb2-side">
          <section className="pb4-panel" aria-label="Selected player">
            {!player && <p className="pb2-muted">Tap a player on the field to give him an assignment.</p>}
            {player && selected && (
              <>
                <h3 className="pb4-position"><span>{player.role}</span>{player.label || (isLineman(player.role) ? 'Lineman' : 'Selected player')}</h3>
                {selectedJob && <p className="pb2-muted">{selectedJob.detail}</p>}
                <div className="pb4-coordinates">
                  {(['x', 'y'] as const).map(axis => (
                    <label key={axis} className="pb4-row">
                      {axis === 'x' ? 'Lateral (yd)' : 'Depth (yd)'}
                      <input type="number" className="pb2-input" step="0.5" inputMode="decimal"
                        key={`${selected}:${player.at[axis]}`} defaultValue={player.at[axis]}
                        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                        onBlur={event => {
                          const value = event.currentTarget.valueAsNumber;
                          const min = axis === 'x' ? -26.67 : -15;
                          const max = axis === 'x' ? 26.67 : 30;
                          if (!Number.isFinite(value) || value < min || value > max) {
                            event.currentTarget.value = String(player.at[axis]);
                            setBanner({ kind: 'error', text: `Enter a value between ${min} and ${max} yards.` });
                          } else if (value !== player.at[axis]) {
                            const snapped = snapYd(value);
                            event.currentTarget.value = String(snapped);
                            if (snapped !== player.at[axis]) edit(p => setAlignmentAxis(p, selected, axis, snapped));
                          }
                        }} />
                    </label>
                  ))}
                </div>
                <div className="pb4-row">
                  <label htmlFor={`${ids}-label`}>Label</label>
                  <input id={`${ids}-label`} className="pb2-input" value={player.label ?? ''} maxLength={12} placeholder={player.role} onChange={e => { const text = e.target.value; edit(p => setLabel(p, selected, text)); }} />
                </div>
                <label className="pb4-check">
                  <input type="checkbox" checked={player.onLine} onChange={e => { const on = e.target.checked; edit(p => setOnLine(p, selected, on)); }} />
                  On the line of scrimmage
                </label>
                <div className="pb4-row">
                  <label htmlFor={`${ids}-job`}>Assignment</label>
                  <select id={`${ids}-job`} className="pb2-select" value={jobKind} onChange={e => chooseJob(selected, e.target.value)}>
                    <option value="none">None</option>
                    <option value="route">Route</option>
                    <option value="block">Block</option>
                    <option value="protect">Pass protect</option>
                    {jobKind === 'other' && job && <option value="other">{describeAssignment(job)}</option>}
                  </select>
                </div>

                {route && (
                  <>
                    <div className="pb4-row">
                      <label htmlFor={`${ids}-route`}>Route</label>
                      <select id={`${ids}-route`} className="pb2-select" value={template?.routeId ?? ''} onChange={e => { const value = e.target.value; if (value) edit(p => assignRoute(p, selected, value as RouteId)); }}>
                        {!template && <option value="">{route.template ? 'Saved route' : 'Custom route'}</option>}
                        {ROUTE_IDS.map(id => <option key={id} value={id}>{ROUTES[id].name}</option>)}
                      </select>
                    </div>
                    {route.template && !template && <p className="pb2-muted">This template is unavailable. The saved path is unchanged.</p>}
                    {template && <RouteDepth id={`${ids}-depth`} key={selected + template.routeId}
                      routeId={template.routeId} depth={template.depth ?? ROUTES[template.routeId].defaultDepth}
                      onChange={depth => edit(p => setRouteDepth(p, selected, depth))}/>}
                    {template && findings.some(f => f.code === 'route.wrong-side' && f.playerIds.includes(selected)) &&
                      <button type="button" className="pb2-btn"
                        onClick={() => edit(p => assignRoute(p, selected, template.routeId, template.depth))}>
                        Reapply route on this side
                      </button>}
                    <p className="pb2-muted">Drag a square handle or focus it and use the arrow keys to move it half a yard.</p>
                    <div className="pb4-inline">
                      <button type="button" className="pb2-btn" onClick={() => edit(p => addRoutePoint(p, selected))}>Add route point</button>
                      <button type="button" className="pb2-btn" disabled={route.points.length <= 1} onClick={() => edit(p => removeRoutePoint(p, selected, route.points.length - 1))}>Remove last point</button>
                    </div>
                  </>
                )}
                {job?.kind === 'block' && (
                  <div className="pb4-row">
                    <label htmlFor={`${ids}-block`}>Block type</label>
                    <select id={`${ids}-block`} className="pb2-select" value={job.rule} onChange={e => { const rule = e.target.value as BlockRule; edit(p => setBlock(p, selected, rule)); }}>
                      {BLOCK_RULES.map(r => <option key={r} value={r}>{words(r)}</option>)}
                    </select>
                  </div>
                )}
                {job?.kind === 'protect' && (
                  <div className="pb4-row">
                    <label htmlFor={`${ids}-protect`}>Protection</label>
                    <select id={`${ids}-protect`} className="pb2-select" value={job.rule} onChange={e => { const rule = e.target.value as ProtectionRule; edit(p => setProtect(p, selected, rule)); }}>
                      {PROTECT_RULES.map(r => <option key={r} value={r}>{words(r)}</option>)}
                    </select>
                  </div>
                )}
                {!isLineman(player.role) && (
                  <div className="pb4-row">
                    <label htmlFor={`${ids}-motion`}>Pre-snap motion</label>
                    <select id={`${ids}-motion`} className="pb2-select" value={motion?.motion ?? ''} onChange={e => { const value = e.target.value; edit(p => setMotion(p, selected, value ? (value as (typeof MOTIONS)[number]) : null)); }}>
                      <option value="">None</option>
                      {MOTIONS.map(m => <option key={m} value={m}>{m[0].toUpperCase() + m.slice(1)}</option>)}
                    </select>
                  </div>
                )}
                {job && <button type="button" className="pb2-btn pb4-danger" onClick={() => edit(p => removeJob(p, selected))}>Remove assignment</button>}
              </>
            )}
          </section>

          <section className="pb4-panel" aria-label="Assignments">
            <h3>Assignments</h3>
            {assigned.length === 0 && <p className="pb2-muted">Nobody has an assignment yet.</p>}
            <ul className="pb4-list">
              {assigned.map(p => (
                <li key={p.id}>
                  <button type="button" className="pb2-btn pb2-quiet" aria-pressed={selected === p.id} onClick={() => dispatch({ type: 'select', id: p.id })}>
                    <strong>{p.label}</strong>: {p.text}
                  </button>
                </li>
              ))}
            </ul>
            {play.unresolved.length > 0 && (
              <p className="pb2-muted">
                {play.unresolved.length} assignment{play.unresolved.length === 1 ? '' : 's'} from the older version could not be matched to a player and {play.unresolved.length === 1 ? 'is' : 'are'} not shown. Assign {play.unresolved.length === 1 ? 'it' : 'them'} by hand if needed.
              </p>
            )}
          </section>

          <section className="pb4-panel" aria-label="Play details">
            <div className="pb4-row">
              <label htmlFor={`${ids}-tags`}>Tags (separate with commas)</label>
              <TagsInput id={`${ids}-tags`} tags={play.tags} onCommit={tags => edit(p => setTags(p, tags))} />
            </div>
            <div className="pb4-row">
              <label htmlFor={`${ids}-notes`}>Coaching notes</label>
              <textarea id={`${ids}-notes`} className="pb2-input" rows={3} maxLength={5000} value={play.notes} onChange={e => { const text = e.target.value; edit(p => setNotes(p, text)); }} />
            </div>
          </section>
        </aside>
      </div>

      <div className="pb4-print" aria-hidden="true">
        <PlayCard play={play} teamName={teamName} draft={dirty || source.kind === 'new'} />
      </div>
    </div>
  );
};

/** A compact, non-interactive preview. Fit the actual saved routes, including deep breaks. */
const PlayPreview = React.memo(function PlayPreview({ play }: { play: PlayDocV4 }) {
  const { players, routes, defenders } = resolveGeometry(play);
  const points = [...players.map(p => p.at), ...defenders.map(d => d.at), ...routes.flatMap(r => r.path)];
  const xs = points.map(p => sx(p.x));
  const ys = points.map(p => sy(p.y));
  const width = Math.max(420, Math.max(...xs) - Math.min(...xs) + 48);
  const top = Math.min(...ys) - 24;
  const height = Math.max(160, Math.max(...ys) + 24 - top);
  const left = (Math.min(...xs) + Math.max(...xs) - width) / 2;
  return (
    <svg aria-hidden="true" className="pb4-preview" viewBox={`${left} ${top} ${width} ${height}`}>
      {Array.from({ length: 9 }, (_, i) => sy((i - 2) * 5)).map(y =>
        <line key={y} x1={left - height} x2={left + width + height} y1={y} y2={y} stroke={y === sy(0) ? 'var(--pb-signal)' : 'var(--pb-line-soft)'} strokeWidth="2" />)}
      {defenders.map(d => <path key={d.id} transform={`translate(${sx(d.at.x)} ${sy(d.at.y)})`} stroke="var(--pb-line)" strokeWidth="3" d="M-5 -5L5 5M-5 5L5 -5" />)}
      {routes.map(r => <path key={r.playerId} d={pathD(r.path)} stroke="var(--pb-line-solid)" strokeWidth="4" fill="none" />)}
      {players.map(p => <circle key={p.id} cx={sx(p.at.x)} cy={sy(p.at.y)} r="7" fill="var(--pb-sheet)" stroke="var(--pb-line-solid)" strokeWidth="3" />)}
    </svg>
  );
});

/** Free-text tags, committed when the coach leaves the field so typing a comma does not fight the cursor. */
const TagsInput: React.FC<{ id: string; tags: string[]; onCommit(tags: string[]): void }> = ({ id, tags, onCommit }) => {
  const joined = tags.join(', ');
  const [text, setText] = useState(joined);
  useEffect(() => setText(joined), [joined]);
  const commit = () => {
    if (text !== joined) onCommit(text.split(','));
  };
  return <input id={id} className="pb2-input" value={text} onChange={e => setText(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') commit(); }} />;
};

export default PlaybookV4Screen;
