import React, { useEffect, useState } from 'react';
import { ArrowUpRight, Check, Download, LockKeyhole } from 'lucide-react';
import type { Day, Role } from './practice';
import { ruleCards } from './rules';
import {handoff} from './filmAssets';
import {
  canInvite, caseStatus, caseSummary, changeDuty, duties, editReview, flagRule,
  handleIncident, incidentTitle, isFilmCase, playbackTicket, reportPlayback, revisionNotes, selectIncident,
  selectPerson, selectReview, setInvitation, sourceHold, type Duty,
} from './oversightState';
import './oversight.css';

type Props = { day: Day; change: (d: Day) => void };

function Workspace<T extends string | number>({ title, rows, current, onPick, summary, children, extra }: {
  title: string;
  rows: { id: T; title: string; compactTitle?: string; detail: string }[];
  current: T;
  onPick: (id: T) => void;
  summary: string;
  children: React.ReactNode;
  extra?: React.ReactNode;
}) {
  return <div className="hub-grid desk">
    <label className="desk-switch">{title}
      <select value={current} onChange={e => onPick(rows[e.target.selectedIndex].id)}>
        {rows.map(row => <option key={row.id} value={row.id}>{row.compactTitle ?? row.title}</option>)}
      </select>
      <small>{summary}</small>
    </label>
    <section className="hub-wide">{children}</section>
    <div className="hub-narrow">
      <section className="desk-queue">
        <h2>{title}</h2><small>{summary}</small>
        <div>{rows.map(row => <button key={row.id} aria-pressed={current === row.id} onClick={() => onPick(row.id)}>
          <strong>{row.title}</strong><small>{row.detail}</small>
        </button>)}</div>
      </section>
      {extra}
    </div>
  </div>;
}

function Owner({ day, change }: Props) {
  const { staffIndex, people, changes } = day.oversight;
  const person = people[staffIndex];
  const duty = duties[person.duty];
  const state = person.state;
  const rows = people.map((p, id) => ({
    id, title: p.name,
    detail: p.state === 'Open' ? 'No invitation' : duties[p.duty].title + ' · ' + p.state,
  }));
  const count = (s: typeof state) => people.filter(p => p.state === s).length;
  const history = <section>
    <h2>Access history</h2>
    {changes.length ? <ol className="desk-log" aria-label="Newest change first">
      {changes.map((entry, i) => <li key={changes.length - i}>
        <b>{entry.state}</b><span>{entry.name}<small>{duties[entry.duty].title}</small></span>
      </li>)}
    </ol> : <p>Create an invitation to track its progress here.</p>}
  </section>;
  return <Workspace title="Staff directory" rows={rows} extra={history} current={staffIndex}
    summary={count('Accepted') + ' accepted · ' + count('Pending') + ' pending'}
    onPick={id => change(selectPerson(day, id))}>
    <div className="hub-line"><h2>{person.name}</h2>
      <strong className="desk-state" role="status">{state === 'Open' ? 'No invitation' : state}</strong>
    </div>
    <label>Staff role
      <select value={person.duty} disabled={!canInvite(person)} onChange={e => change(changeDuty(day, e.target.value as Duty))}>
        {Object.entries(duties).map(([id, value]) => <option key={id} value={id}>{value.title}</option>)}
      </select>
    </label>
    <div className="desk-scope">
      <h3>Included duties</h3>
      {duty.tasks.map(task => <span key={task}><Check aria-hidden/>{task}</span>)}
      <small><LockKeyhole aria-hidden/>Excluded · {duty.excluded}</small>
    </div>
    <p>{canInvite(person) ? 'Create a 48-hour sample invitation. No email or access grant leaves this demo.'
      : state === 'Pending' ? 'Only a verified staff member should accept. Revoke first to change the role.'
      : 'Revoke to end this sample assignment. Downloaded copies stay with the recipient.'}</p>
    <div className="hub-tabs">
      {canInvite(person) ? <button className="hub-primary" onClick={() => change(setInvitation(day, 'Pending'))}>Create demo invite</button>
        : <>
          {state === 'Pending' && <>
            <button className="hub-primary" onClick={() => change(setInvitation(day, 'Accepted'))}>Simulate verified acceptance</button>
            <button onClick={() => change(setInvitation(day, 'Expired'))}>Simulate expiry</button>
          </>}
          <button onClick={() => change(setInvitation(day, 'Revoked'))}>Revoke</button>
        </>}
    </div>
  </Workspace>;
}

export function RuleFollowup({ day, change, id }: Props & { id: string }) {
  const entry = day.oversight.reviews.find(r => r.id === id);
  return <div className="desk-note">
    <small role="status">{entry?.decision === 'Revision requested' ? 'Revision requested · ' + entry.reason
      : entry?.decision ? 'Recommended for editorial review · Unpublished'
      : entry?.staff ? 'In the content reviewer’s queue' : 'Unsure about this rule?'}</small>
    <button disabled={entry?.staff && !entry.decision} onClick={() => change(flagRule(day, id))}>
      {entry?.decision ? 'Request another review' : entry?.staff ? 'Review pending' : 'Flag for review'}
    </button>
  </div>;
}

function Reviewer({ day, change }: Props) {
  const { reviewId, reviews } = day.oversight;
  const current = reviews.find(r => r.id === reviewId)!;
  const card = ruleCards.find(c => c.id === reviewId)!;
  const hold = sourceHold(card);
  const rows = reviews.map(r => {
    const rule = ruleCards.find(c => c.id === r.id)!;
    const level = rule.level === 'NFL FLAG Regionals' ? 'NFL FLAG'
      : rule.level === 'Rookie Tackle' ? 'Rookie 8' : rule.level;
    return {
      id: r.id, title: rule.level + ' · ' + rule.topic,
      compactTitle: level + ' · ' + rule.topic,
      detail: rule.edition + ' · ' + (r.decision ?? (r.staff ? 'Staff request' : 'Awaiting review')),
    };
  });
  const open = reviews.filter(r => !r.decision);
  const next = open.find(r => r.id !== reviewId);
  return <Workspace title="Rule queue" rows={rows} current={reviewId}
    summary={open.length + ' awaiting review · ' + (reviews.length - open.length) + ' decided'}
    onPick={id => change(selectReview(day, id))}>
    <small>{card.level} · {card.edition}{current.staff ? ' · Staff request' : ''}</small>
    <h2>{card.topic}</h2>
    <blockquote>{card.summary}</blockquote>
    <a href={card.source} target="_blank" rel="noreferrer">Check source · {card.section} <ArrowUpRight aria-hidden/></a>
    <p className={hold ? 'desk-attention' : ''}>{hold ||
      'Check the section and exceptions in the linked edition. Source access requires a connection.'}</p>
    <div className="desk-divider" role="status">
      <strong>{current.decision ?? 'Awaiting your review'}</strong>
      {current.decision === 'Revision requested' && <p>{current.reason}</p>}
      <small>Recommendations stay in this demo. An editor must review changes before publication.</small>
    </div>
    {current.decision ? <div className="hub-tabs">
      {next && <button className="hub-primary" onClick={() => change(selectReview(day, next.id))}>Next open rule</button>}
      <button onClick={() => change(editReview(day, 'reopen'))}>Reopen review</button>
    </div> : <>
      <label>Revision note
        <select value={current.reason} onChange={e => change(editReview(day, { reason: revisionNotes[e.target.selectedIndex] }))}>
          {revisionNotes.map(note => <option key={note}>{note}</option>)}
        </select>
      </label>
      {!hold && <label className="hub-check">
        <input type="checkbox" checked={current.checked} onChange={e => change(editReview(day, { checked: e.target.checked }))}/>
        I checked the source and exceptions
      </label>}
      <div className="hub-tabs">
        <button onClick={() => change(editReview(day, 'revise'))}>Request revision</button>
        {!hold && <button disabled={!current.checked} className={current.checked ? 'hub-primary' : ''}
          onClick={() => change(editReview(day, 'recommend'))}>Recommend approval</button>}
      </div>
    </>}
  </Workspace>;
}

export function PlaybackHelp({ day, change }: Props) {
  const incident = playbackTicket(day);
  return <details className="desk-help">
    <summary>Playback help</summary>
    <p>Try the clip again. If it still won’t play, ask your coach to walk you through the play.</p>
    <p role="status">{incident ? 'Demo case ' + incident.id + ' · ' + caseStatus(incident) : 'Report a sample issue without including your name or team.'}</p>
    {(!incident || incident.state === 'Resolved') && <button onClick={() => change(reportPlayback(day))}>
      {incident ? 'Report again' : 'Report playback problem'}
    </button>}
  </details>;
}

// Read a single known pixel. Never inspect the player's actual canvas or device identity.
function checkGraphics(): boolean {
  let gl: WebGL2RenderingContext | null = null;
  try {
    const probe = document.createElement('canvas');
    probe.width = probe.height = 1;
    gl = probe.getContext('webgl2', { antialias: false });
    if (!gl) return false;
    const pixel = new Uint8Array(4);
    gl.clearColor(0, 1, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    return !gl.isContextLost() && pixel[0] === 0 && pixel[1] === 255 && pixel[2] === 0 && pixel[3] === 255;
  } catch {
    return false;
  } finally {
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

// Decode a frame and seek in a bundled clip, independent of the player's assignment.
function checkVideo(done: (passed: boolean) => void) {
  if (!handoff) { done(false); return () => {}; }
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  const timeout = window.setTimeout(() => finish(false), 5000);
  function cleanup() {
    window.clearTimeout(timeout);
    video.onloadeddata = video.onseeked = video.onerror = null;
    video.removeAttribute('src');
    video.load();
  }
  function finish(passed: boolean) {
    cleanup();
    done(passed);
  }
  video.onerror = () => finish(false);
  video.onloadeddata = () => {
    if (!(Number.isFinite(video.duration) && video.duration > 0)) return finish(false);
    video.currentTime = Math.min(0.25, video.duration / 2);
  };
  video.onseeked = () => finish(video.currentTime > 0 && video.readyState >= 2 && video.videoWidth > 0);
  video.src = handoff;
  video.load();
  return cleanup;
}

function Operator({ day, change }: Props) {
  const { caseId, incidents } = day.oversight;
  const film = isFilmCase(caseId);
  const [checking, setChecking] = useState(false);
  useEffect(() => {
    if (!checking || !film) return;
    return checkVideo(probe => {
      setChecking(false);
      change(handleIncident(day, { probe }));
    });
  }, [checking, film, day, change]);
  const current = incidents.find(r => r.id === caseId)!;
  const last = current.probes.at(-1);
  const rows = incidents.map(c => ({
    id: c.id, title: 'Case ' + c.id, detail: caseStatus(c) + ' · ' + incidentTitle(c.id),
  }));
  const active = incidents.filter(c => c.state !== 'Resolved').length;
  return <Workspace title="Support queue" rows={rows} current={caseId}
    summary={active + ' open · ' + (incidents.length - active) + ' resolved'}
    onPick={id => { setChecking(false); change(selectIncident(day, id)); }}>
    <div className="hub-line"><small>Sample incident {caseId}</small>
      <strong className="desk-state" role="status">{caseStatus(current)}</strong></div>
    <h2>{incidentTitle(caseId)}</h2>
    <p>{film ? 'An anonymous report came from the film assignment. No player or team records were attached.'
      : 'A sample device lost its graphics connection while opening a play in 3D.'}</p>
    <div className="desk-divider">
      <h3>{film ? 'Local video check' : 'Local graphics check'}</h3>
      <p>{film ? 'Test an H.264 clip in this browser. Confirm playback on the affected device separately.'
        : 'Test one pixel with WebGL 2 in this browser. Confirm the 3D playbook opens on the affected device separately.'}</p>
      {checking ? <strong role="status">Checking sample video…</strong>
        : last !== undefined && <strong role="status" className={last ? 'desk-success' : 'desk-attention'}>
        Check {current.probes.length} · {film ? (last ? 'Sample video decoded' : handoff ? 'Unable to decode video' : 'Sample unavailable in this build')
          : (last ? 'Test pixel matched' : 'Unable to verify rendering')}
      </strong>}
    </div>
    {!checking && current.state === 'Investigating' && <p>{current.escalated
      ? 'Flagged for the ' + (film ? 'video' : 'rendering') + ' team in this demo. Retest after a fix.'
      : last ? 'Close the sample case if recovery is confirmed. Escalate if the issue persists.'
      : film && !handoff ? 'This review build excludes game footage.' : film ? 'Try a browser that supports H.264 video, then retest or escalate.'
      : 'Try a browser with WebGL 2 enabled, then retest or escalate.'}</p>}
    <div className="hub-tabs">
      {current.state === 'Resolved' ? <button onClick={() => change(handleIncident(day, 'reopen'))}>Reopen ticket</button> : <>
        <button disabled={checking} className={last ? '' : 'hub-primary'}
          onClick={() => film ? setChecking(true) : change(handleIncident(day, { probe: checkGraphics() }))}>
          {last === undefined ? 'Start investigation' : film ? 'Retest video' : 'Retest graphics'}
        </button>
        {!checking && last && <button className="hub-primary" onClick={() => change(handleIncident(day, 'resolve'))}>Mark resolved</button>}
        {!checking && last !== undefined && !current.escalated && <button onClick={() => change(handleIncident(day, 'escalate'))}>Escalate</button>}
      </>}
    </div>
    <a download={'Coach-Core-' + caseId + '.txt'} href={'data:text/plain;charset=utf-8,' + encodeURIComponent(caseSummary(current))}>
      <Download aria-hidden/>Download case note
    </a>
  </Workspace>;
}

export function Oversight({ role, ...props }: Props & { role: Role }) {
  switch (role) {
    case 'Owner': return <Owner {...props}/>;
    case 'Reviewer': return <Reviewer {...props}/>;
    case 'Operator': return <Operator {...props}/>;
    default: return null;
  }
}
