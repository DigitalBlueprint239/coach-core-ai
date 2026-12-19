import React,{useState} from 'react';
import {inspectPlayV4} from '../../football-core/checksV4';
import {allFilmJobs} from '../../football-core/filmJobs';
import {resolveLivePlay} from '../../football-core/livePlay';
import type {PlayDocV4} from '../../football-core/playDocumentV4';
import {labelFor} from '../../football-core/terminology';
import {useInstall} from '../playbook2/v4/useInstall';

export function SavedPlayCheck({play,held}:{play:PlayDocV4;held?:string}){
  const [show,open]=useState(false);
  return <details className="saved-diff" onToggle={e=>open(e.currentTarget.open)}>
    <summary>Check this play</summary>
    {show&&<Check play={play} held={held}/>}
  </details>;
}

// This read-only check never updates the play, installs a revision or approves a lesson.
function Check({play,held}:{play:PlayDocV4;held?:string}){
  const book=useInstall(play);
  if(book.damaged)return <p>Restore the Staff Rulebook before reviewing assignments.</p>;
  const {projected,staff,jurisdiction}=book;
  const review=inspectPlayV4(projected);
  const flags=new Set([
    ...review.findings.map(f=>f.message),
    ...(review.protection?.warnings??[]),
    ...book.check.findings.filter(f=>f.pauses.length).map(f=>f.message),
  ]);
  if(held)flags.add(held);
  const rows=held||book.paused('3d')?[]:allFilmJobs(projected,resolveLivePlay(projected));
  return <>
    <strong>Rev {play.revision} · Draft — Coach Verify</strong>
    {flags.size?<><p>Review with your staff</p>
      <ul>{Array.from(flags).map(message=><li key={message}>{message}</li>)}</ul></>:
      <p>Check the alignment and assignments against the opponent before teaching.</p>}
    {rows.length>0&&<>
      {review.qb.kind==='coach'&&<p>QB order · {review.qb.lines.join(' → ')}</p>}
      {(['offense','defense'] as const).map(side=>{
        const players=rows.filter(row=>row.side===side);
        return <details key={side} className="saved-jobs">
          <summary>{side==='offense'?'Offense':'Defense'} · {players.length} jobs</summary>
          <dl>{players.map(row=>{
            const term=labelFor(row.label,staff,jurisdiction.season,side);
            return <div key={row.id}>
              <dt>{term}{term!==row.label?' ('+row.label+')':''} · {row.job}</dt>
              <dd>{row.first} {row.next}</dd>
            </div>;
          })}</dl>
        </details>;
      })}
    </>}
  </>;
}
