import React,{useState} from 'react';
import {clockText,stations,type Day} from './practice';
import {ENGINE,coverName} from '../playbook2/v4/executionStudy';
import {cameraNames} from '../playbook2/v4/studio';
import {approve,card,eligible,familySummary,group,lessonReference,ready,statusOf,type Moment} from './studioLesson';
import {AnswerCheck} from '../playbook2/v4/AnswerCheck';
import {PlayStamp} from '../playbook2/v4/PlayStamp';
import {useInstall} from '../playbook2/v4/useInstall';
import {readDraft} from './coachDraftStore';
import './studioPractice.css';

function summary(m:Moment){
  return m.play.name+' · Rev '+m.play.revision+' · '+m.position+' · '+m.event+' '+m.pause.time.toFixed(2)+' s';
}
export function StudioPractice({rows,save,day,review,preview}:{rows:Moment[];save:(rows:Moment[])=>void;day:Day;review:(m:Moment)=>void;preview:(n:number)=>void}){
  const [index,choose]=useState(0),[remove,confirm]=useState(false);
  const m=rows[index]??rows[0];
  if(!m)return null;
  const ref=lessonReference(m);
  const warning=statusOf(m)||(!ref?'Coach Choice Needed · Review the assignment and complete the rep before sharing.':'');
  const roster=eligible(m.position),name=roster.find(p=>p[0]===m.recipient)?.[1];
  const change=(next:Moment)=>save(rows.map(r=>r===m?next:r));
  const start=clockText(day.mins.slice(0,m.period).reduce((a,b)=>a+b,0));
  return <section className="moment" aria-label="Practice moments">
    <div className="hub-line">
      <small>{m.approved?'Approved for '+name:'Staff draft'} · Local demo only</small>
      {rows.length>1&&<select aria-label="Saved moments" value={index} onChange={e=>{choose(Number(e.target.value));confirm(false);}}>
        {rows.map((r,i)=><option key={i} value={i}>{summary(r)}</option>)}</select>}
    </div>
    <h2>{summary(m)}</h2>
    <p>{coverName(m.play)} · {m.pause.teaching?'Assignment example':'Rule-based example'} · {m.pause.three?cameraNames[m.pause.camera]:'2D board'}</p>
    {warning&&<p role="status"><strong>{warning}</strong></p>}
    <div className="moment-fields">
      <label>Practice period · {start}<select disabled={m.approved} value={m.period} onChange={e=>change({...m,period:Number(e.target.value)})}>
        {stations.map((s,i)=><option key={s} value={i}>{s}</option>)}
      </select></label>
      <label>{group(m.position)} walkthrough · Player<select disabled={m.approved} value={m.recipient} onChange={e=>change({...m,recipient:Number(e.target.value)})}>
        {roster.map(([n,s])=><option key={n} value={n}>{s}</option>)}
      </select></label>
    </div>
    <label>Teaching objective<input maxLength={180} readOnly={m.approved} value={m.objective} onChange={e=>change({...m,objective:e.target.value})}/></label>
    <label>Question for {name}<input maxLength={180} readOnly={m.approved} value={m.question} onChange={e=>change({...m,question:e.target.value})}/></label>
    <p><b>Answer shown to player</b> · {m.job}</p>
    <p><b>Family summary after approval</b> · {familySummary(m)}</p>
    <div className="hub-line">
      <button disabled={m.engine!==ENGINE} onClick={()=>review(m)}>Review moment</button>
      {m.approved?<><button onClick={()=>change({...m,approved:false})}>Withdraw lesson</button>
        <button className="hub-primary" disabled={!ref} onClick={()=>preview(m.recipient)}>View as {name}</button></>:
        <button className="hub-primary" disabled={!ready(m)||!!warning} onClick={()=>change(approve(m,'Coach'))}>Approve lesson for {name}</button>}
    </div>
    <details><summary>Staff observations and removal</summary>
      <label>Coach observation · Staff only<textarea value={m.observation} maxLength={400} onChange={e=>change({...m,observation:e.target.value})}/></label>
      {remove?<div className="hub-line"><button onClick={()=>confirm(false)}>Keep moment</button>
        <button onClick={()=>{choose(0);confirm(false);save(rows.filter(row=>row!==m));}}>Remove moment and lesson</button></div>:
        <button className="hub-link" onClick={()=>confirm(true)}>Remove moment</button>}
    </details>
  </section>;
}
export function PlayerMoment({lesson:m}:{lesson:NonNullable<ReturnType<typeof card>>}){
  return <section className="moment" aria-label="Approved play lesson">
    <small>Coach approved · {m.example} · Rev {m.revision} · {m.badge}</small>
    <h2>{m.title} · {m.position}</h2>
    <p>{m.objective}</p>
    <p><b>{m.event} · {m.time.toFixed(2)} s</b></p>
    <AnswerCheck key={JSON.stringify(m)} nodeId={m.nodeId} question={m.question} answer={m.job}/>
  </section>;
}
export function PrintedMoments({rows}:{rows:Moment[]}){
  return <>{rows.map((m,i)=><PrintedMoment key={i} m={m}/>)}</>;
}
function PrintedMoment({m}:{m:Moment}){
  const {badge,paused}=useInstall(m.play);
  if(paused('print'))return <p>{m.play.name} · Print paused. Review the install.</p>;
  const latest=m.source?readDraft(m.source.id)?.revision:undefined;
  return <div>
    <h2>{stations[m.period]} · {group(m.position)} walkthrough</h2>
    <p>{summary(m)} · {coverName(m.play)} · {m.pause.teaching?'Assignment example':'Rule-based example'} · {m.approved?'Approved':'Staff draft'}</p>
    <p>{m.objective} {m.question} {m.job}</p>
    <PlayStamp play={m.play} staffVersion={m.staffVersion} badge={badge} latestRevision={latest}/>
  </div>;
}
