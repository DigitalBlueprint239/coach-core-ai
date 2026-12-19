import React from 'react';
import {clockText,endOf,focus,going,locations,stations,type Day} from './practice';
import type {PlayDocV4} from '../../football-core';
import {staffDrawing} from '../../football-core/staffDrawing';
import {customRunJobs,isCustomRun} from '../../football-core/customRun';
import {inspectPlayV4} from '../../football-core/checksV4';
import {preSnapCall} from '../playbook2/v4/preSnapCue';
import {FieldSheetV4} from '../playbook2/v4/FieldSheetV4';
import {defensiveLook} from '../playbook2/v4/defensiveLook';
import {useInstall} from '../playbook2/v4/useInstall';
import {isDraftCall,installedName,resolveInstalledDraft} from './installedDrafts';
import {demoRead} from './rehearsal';
import {lesson,needsReview} from './training';
import {currentReports,latestReply,LEGACY_AUTHOR} from './stationHistory';
import {callPlan,stationLog,periodKey,totals} from './staffState';
import {pickupPoint} from './logistics';
import {topics} from './lessonTopics';

export function groups(d:Day){
  return Object.entries(focus).map(([rep,item])=>{
    const group=d.roster.filter(p=>lesson(d,p.number).rep===rep);
    const responses=group.map(p=>lesson(d,p.number));
    return {rep,title:item.title,group,review:responses.filter(needsReview).length,
      observed:responses.filter(a=>!!a.field).length,
      repeat:responses.filter(a=>a.field==='Walk through again'||a.field==='With a cue').length};
  }).filter(row=>row.group.length);
}

// Practice, station and paper all read the same saved revision. Only the staff
// screen gets a rehearsal callback. Never recreate a missing draft from a catalog ID.
export function InstalledCall({day,id,rehearse}:{day:Day;id:string;rehearse?:(play:PlayDocV4)=>void}){
  const {play,reason,newer}=resolveInstalledDraft(day,id);
  const install=useInstall(play);
  const title=installedName(day,id);
  const output=rehearse?'3d':'print';
  const held=install?.check.findings.find(f=>f.pauses.includes(output));
  if (!play||!install||reason||install.paused(output)) return <div className="staff-pinned">
    <strong>{title}</strong>
    <p role="status">{rehearse?'Rehearsal paused.':'Print paused.'} {reason||held?.question||'Review the saved play in Playbook.'}</p>
  </div>;
  const {projected,badge,staff}=install;
  const {qb,zone}=inspectPlayV4(projected);
  const keyHold=install.check.findings.find(f=>f.pauses.includes('player-check'));
  const custom=staffDrawing(projected);
  const qbReview=qb.kind==='review'||zone?.paused||(!custom&&install.paused('player-check'));
  const movement=preSnapCall(projected);
  const handoff=isCustomRun(projected)?customRunJobs(projected)[projected.players.find(p=>p.role==='QB')!.id].detail:
    zone&&!qbReview?demoRead(projected)?.answer:undefined;
  return <div className="staff-pinned">
    <strong>{title}</strong>
    {newer&&newer>play.revision&&<p className="staff-wait">Rev {newer} is saved in Playbook. Practice still uses Rev {play.revision}.</p>}
    <small>{projected.formation.name} · strength {projected.formation.strength} · {projected.ball.hash} hash · vs {defensiveLook(projected)}</small>
    {rehearse&&<button type="button" className="hub-primary" onClick={()=>rehearse(play)}>Run in 3D</button>}
    <div className="pb2 pb4 staff-pinned-sheet">
      <FieldSheetV4 play={projected} readOrder={qbReview?[]:qb.orderedIds} zone={zone} readOnly/>
    </div>
    {movement&&<p><b>Before the snap</b> · {movement}</p>}
    <small>{badge} · Staff v{staff.version}{custom?' · Staff rehearsal only. No player lesson.':''}</small>
    {qbReview?<p>QB review needed. {qb.kind==='review'?qb.reason:keyHold?.message||'Confirm the assignment in Playbook.'}</p>:
      handoff?<p><b>QB</b> · {handoff}</p>:qb.lines.length>0&&<>
        <p><b>QB read</b> · {qb.reason}</p>
        <ol>{qb.lines.map((line,i)=><li key={i}>{line}</li>)}</ol>
      </>}
  </div>;
}

export function FieldSheet({day:d,children}:{day:Day;children?:React.ReactNode}){
  const reports=currentReports(stationLog(d));
  return <div className="field-sheet">
    <header><div><b>Coach Core AI</b><div>Presented by Digital Blueprint AI</div></div>Harbor Falcons · Staff copy · Fictional practice</header>
    <h1>Tuesday, December 15</h1>
    <p>{locations[d.place]} · {clockText(0)} to {endOf(d)} · Pickup at {pickupPoint(d.place).toLowerCase()}</p>
    <p>{going(d)} expected · {d.roster.filter(p=>p.present).length} checked in · {d.roster.filter(p=>p.status==='Pending').length} pending</p>
    <h2>Practice script</h2>
    {stations.map((name,i)=><div className="field-period" key={i}>
      <strong>{clockText(d.mins.slice(0,i).reduce((a,b)=>a+b,0))}</strong>
      <span>{name}</span><span>{d.mins[i]} min</span><span>{d.done[i]?'Complete':'☐ Done'}</span>
    </div>)}
    <h2>Teaching cue</h2>
    <p>{d.staffCue||'Ask each group to explain the first thing they will look for.'}</p>
    {children}
    <h2>Film groups</h2>
    {groups(d).map(row=><div key={row.rep} className="field-group">
      <b>{row.title}</b><span>{row.group.map(p=>'#'+p.number).join(' · ')}</span>
      <p>{topics[lesson(d,row.group[0].number).rep].next}</p>
    </div>)}
    <h2>Team install</h2>
    {!d.installed.length&&<p>No plays selected for this practice.</p>}
    {d.installed.map(id=>{
      const plan=callPlan(d,id),done=totals(d,id);
      return <div key={id} className="field-group">
        {isDraftCall(id)?<InstalledCall day={d} id={id}/>:<b>{installedName(d,id)} · {plan.mirror?'Mirrored':'Original'}</b>}
        <span>{done.count} of {plan.target} reps logged · {done.met} met goal</span>
        <p>{plan.goal}</p>
      </div>;
    })}
    {!!reports.length&&<><h2>Station follow-up</h2>
      {reports.map(report=>{
        const activity=stations.find((_,i)=>periodKey(i)===report.activity)??installedName(d,report.activity);
        const author=report.author===LEGACY_AUTHOR?'Earlier report, author unknown':report.author;
        return <div key={report.id} className="field-group">
          <b>{report.group} · {activity}</b><span>{report.met} of {report.count} met goal</span>
          <p>{author} · {report.note} · {latestReply(report)?.response??'No reply yet'}</p>
        </div>;
      })}
    </>}
  </div>;
}
