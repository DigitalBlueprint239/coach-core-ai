import { applyTerminology } from '../../../football-core/terminology';
// A one-page play card for printing (or "Save as PDF" in the browser's print dialog). It is built from the same
// stored document and the same field component as the editor, so the paper matches the screen.
import React from 'react';
import type { PlayDocV4 } from '../../../football-core';
import { FieldSheetV4 } from './FieldSheetV4';
import { inspectPlayV4 } from '../../../football-core/checksV4';
import {staffDrawing} from '../../../football-core/staffDrawing';
import { coachingRows, protectionGaps } from './coachingSheet';
import { hotAnswer, pressureLook } from '../../../football-core/pressure';
import './offense.css';
import { useInstall } from './useInstall';
import { PlayStamp } from './PlayStamp';
import { defensiveLook } from './defensiveLook';
import { frontName } from '../../../football-core/defense';

export type CardProps = { play: PlayDocV4; teamName: string; draft?: boolean; latestRevision?: number };
export const PlayCard: React.FC<CardProps> = ({ play: source, teamName, draft, latestRevision }) => {
  const { projected: play, badge, staff, jurisdiction } = useInstall(source);
  const { qb, zone, findings, protection } = inspectPlayV4(play);
  const answer = hotAnswer(play,qb);
  const adjusted = play.defense?.rotation || play.defense?.pressureIds?.length;
  const system = !!(play.install || protection || adjusted || play.releases?.length);
  const all = coachingRows(play, zone);
  const rows = all.filter(row => row.text);
  const roleLabel = (label: string) => {
    const term = applyTerminology(label,staff,jurisdiction.season,'offense');
    return label === term ? label : label + ' · ' + term;
  };
  const gaps = qb.kind === 'none' ? [] : protectionGaps(play);
  const missing = all.filter((row, i) => !row.primary && !(qb.kind !== 'none' &&
    (play.players[i].role === 'QB' || gaps.some(role => role === play.players[i].role))));
  const concerns = findings.filter(f => f.severity === 'error' || f.code === 'field.route-out-of-bounds');
  return (
    <article className={'pb4-card' + (system ? ' pb4-system-card' : '')} aria-label={`Play card: ${play.name}`}>
      <header className="pb4-card-head">
        <h2 className="pb4-card-title">{play.name}</h2>
        <p className="pb4-card-meta">
          {teamName} · {draft ? 'Unsaved draft' : `Revision ${play.revision}`} · {play.formation.name} · {play.formation.personnel} personnel · strength {play.formation.strength} · {play.ball.hash} hash
          {adjusted&&!play.defense?.packageId ? ' · '+frontName(play.defense?.frontId)+' · '+pressureLook(play) : play.defense?.coverageId ? ' · vs '+defensiveLook(play) : ''}
        </p>
      </header>
      <div className="pb4-card-status">
        <strong>{zone ? 'Inside Zone' : staffDrawing(play)?'Staff rehearsal only':'Staff notes'}</strong>
        {qb.kind === 'review' && <> · <strong>QB review required</strong> · {qb.reason}</>}
        {zone && !zone.paused && (play.defense?.frontId !== '43-over'||play.defense.packageId
          ? <> · {zone.warnings[0]}</>
          : play.releases?.length ? ' · Secure the down defender before releasing. Check the backside and perimeter.' : ' · Confirm combo releases, backside and perimeter jobs.')}
        {protection && <strong> · {protection.title}</strong>}
        {zone?.pendingReleases.map(message => <div key={message}>{message}</div>)}
        {protection?.valid && protection.warnings.map(w=><div key={w}>{w}</div>)}
        {answer ? <div><strong>Hot · </strong>{answer}</div> :
          !play.defense?.packageId && (!!play.hot || !!play.defense?.pressureIds?.length) &&
          <div>Hot answer unconfirmed. Check pressure with the QB.</div>}
        {concerns.filter(f => f.message !== qb.reason).map((f, i) => <div key={i}>{f.message}</div>)}
      </div>
      <FieldSheetV4 play={play} readOrder={qb.orderedIds} zone={zone} readOnly />
      <table className="pb4-card-table">
        <caption>Assignments</caption>
        <thead>
          <tr>
            <th scope="col">Player</th>
            <th scope="col">Assignment</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={2}>No assignments yet.</td>
            </tr>
          )}
          {rows.map(row => (
            <tr key={row.id}>
              <th scope="row">{roleLabel(row.label)}</th>
              <td>{row.open ? <strong>{row.text}</strong> : applyTerminology(row.text,staff,jurisdiction.season,'defense')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {missing.length > 0 && <p className="pb4-card-meta">No primary assignment recorded for {missing.map(p => p.label).join(', ')}.</p>}
      {gaps.length > 0 && <p className="pb4-card-meta">Protection still open · {gaps.join(' · ')}</p>}
      {play.unresolved.length > 0 && <p className="pb4-card-meta">Unmatched assignments from conversion · {play.unresolved.length}</p>}
      {qb.lines.length > 0 && (
        <section>
          <h3 className="pb4-card-sub">Quarterback read · {qb.kind === 'coach' ? 'Coach selected' : qb.title ?? 'Smash'}</h3>
          <p className="pb4-card-meta">{qb.reason}</p>
          <ol className="pb4-card-read">
            {qb.lines.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ol>
        </section>
      )}
      {play.notes.trim() && (
        <section>
          <h3 className="pb4-card-sub">Coaching notes</h3>
          <p className="pb4-card-notes">{play.notes}</p>
        </section>
      )}
      {play.tags.length > 0 && <p className="pb4-card-meta">Tags: {play.tags.join(', ')}</p>}
      <PlayStamp play={play} staffVersion={staff.version} badge={badge} latestRevision={latestRevision} />
    </article>
  );
};
