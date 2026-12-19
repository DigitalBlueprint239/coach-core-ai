import React,{useEffect,useRef,useState} from 'react';
import {clockText,stations,type Day} from './practice';
import {pauseLabel} from '../playbook2/v4/preSnapCue';
import {defensiveLook} from '../playbook2/v4/defensiveLook';
import {cameraNames} from '../playbook2/v4/studio';
import {canReplay,card,eligible,evaluateLesson,familySummary,group,lessonReference,ready,refreshLesson,releaseLesson,releasePlan,responseFor,statusOf,type LessonAction,type Moment} from './studioLesson';
import {LessonStill,ReviewReply,ReviewResult} from './LessonReply';
import {AnswerCheck} from '../playbook2/v4/AnswerCheck';
import {PlayStamp} from '../playbook2/v4/PlayStamp';
import {PracticeCalls} from './PracticeCalls';
import {useInstall} from '../playbook2/v4/useInstall';
import {readDraft} from './coachDraftStore';
import {momentKey,pendingPlayFollowUps,pendingPlayKind} from './playFollowUp';
import './studioPractice.css';

function summary(m:Moment){
  return m.play.name+' · Rev '+m.play.revision+' · '+m.position+' · '+m.event+' '+pauseLabel(m.pause.time);
}
export function StudioPractice({rows,save,day,review,preview,focusMomentKey}:{rows:Moment[];save:(rows:Moment[])=>void;day:Day;review:(m:Moment)=>void;preview:(n:number)=>void;focusMomentKey?:string}){
  const linkedIndex=focusMomentKey?rows.findIndex((r,i)=>momentKey(r,i)===focusMomentKey):-1;
  const [index,choose]=useState(()=>Math.max(0,linkedIndex)),[remove,confirm]=useState(false);
  const [message,notify]=useState('');
  const momentHeading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{
    if(linkedIndex<0)return;
    choose(linkedIndex);
    confirm(false);
    notify('');
    const frame=requestAnimationFrame(()=>{
      momentHeading.current?.focus({preventScroll:true});
      momentHeading.current?.scrollIntoView?.({block:'nearest'});
    });
    return ()=>cancelAnimationFrame(frame);
  },[focusMomentKey,linkedIndex]);
  const m=rows[index]??rows[0];
  if(!m)return null;
  const ref=lessonReference(m);
  const status=statusOf(m);
  const warning=status||(!ref?(m.source?
    'Staff review only · This saved revision has no complete player check. Review its routes and read in My plays. Use a supported assignment before sharing.':
    'Coach Choice Needed · Review the teaching rules for this position. After changing a call, refresh from playbook and check the new draft.'):'');
  const active=card(m,'Player',m.recipient),live=!!active;
  const pendingItems=pendingPlayFollowUps(rows);
  const nextPending=pendingItems.find(item=>item.index>index)??pendingItems.find(item=>item.index<index);
  const locked=m.approved||!!m.archived;
  const {version,replace}=releasePlan(rows,m);
  const refresh=()=>{
    if(rows.length>=12){notify('Practice holds 12 moments. Remove one before adding a new draft.');return;}
    try{
      const draft=refreshLesson(m);
      save([draft,...rows]);
      choose(0);
    }catch(e){notify(e instanceof Error?e.message:'Check the play and choose the moment again.');}
  };
  const roster=eligible(m.position),name=roster.find(p=>p[0]===m.recipient)?.[1];
  const change=(next:Moment)=>{notify('');save(rows.map(r=>r===m?next:r));};
  const label=m.archived?'Archived':live?'Approved for '+name:warning?'Review needed':'Staff draft';
  const release=()=>{
    const next=releaseLesson(rows,m,'Coach',replace.length>0);
    if(next===rows){notify('The calls changed. Review the saved play again.');return;}
    notify('');
    save(next);
  };
  const start=clockText(day.mins.slice(0,m.period).reduce((a,b)=>a+b,0));
  return <section className="moment" aria-label="Practice moments">
    <div className="hub-line">
      <small>{label}{m.lessonVersion?' · Lesson '+m.lessonVersion:''} · Local demo only</small>
      {rows.length>1&&<select aria-label="Saved moments" value={index} onChange={e=>{choose(Number(e.target.value));confirm(false);notify('');}}>
        {rows.map((r,i)=>{
          const rReply=responseFor(r);
          const pending=pendingItems.find(item=>item.index===i);
          const rTag=pending?' · '+pendingPlayKind(pending)+' pending':
            !rReply?'':card(r,'Player',r.recipient)?' · Reviewed':' · Paused · Check lesson';
          return <option key={i} value={i}>{summary(r)} · #{r.recipient} · {r.archived?'Archived':r.approved?'Lesson '+(r.lessonVersion??1):'Draft'}{rTag}</option>;
        })}</select>}
    </div>
    {nextPending&&<button type="button" className="next-pending" onClick={()=>{
      choose(nextPending.index);confirm(false);notify('');
      requestAnimationFrame(()=>momentHeading.current?.focus({preventScroll:true}));
    }}>
      Next unresolved · {pendingPlayKind(nextPending)} · {nextPending.playName} · {nextPending.position} · #{nextPending.recipient} {nextPending.playerName} · Lesson {nextPending.lessonVersion}
    </button>}
    <h2 ref={momentHeading} tabIndex={-1}>{summary(m)}</h2>
    <p>{defensiveLook(m.play)} · {ref?.coachAnswer?'Coach-selected order':m.pause.teaching?'Assignment example':'Rule-based example'} · {m.pause.three?cameraNames[m.pause.camera]:'2D board'}</p>
    {warning&&<p role="status"><strong>{warning}</strong></p>}
    {!m.archived&&status&&(m.source||m.original)&&<p className="moment-refresh-note">
      Refresh creates a new draft. If the assignment changed, review the new question and objective.
      Your original wording stays with this moment.
    </p>}
    {!locked&&!ref&&!m.source&&m.original&&<PracticeCalls key={index} play={m.original} position={m.position}/>}
    {!m.archived&&(status||!ref)&&(m.source||m.original)&&<button type="button" className="hub-primary" onClick={refresh}>
      {m.source?'Refresh from saved play':'Refresh from playbook'}
    </button>}
    <div className="moment-fields">
      <label>Practice period · {start}<select disabled={locked} value={m.period} onChange={e=>change({...m,period:Number(e.target.value)})}>
        {stations.map((s,i)=><option key={s} value={i}>{s}</option>)}
      </select></label>
      <label>{group(m.position)} walkthrough · Player<select disabled={locked} value={m.recipient} onChange={e=>change({...m,recipient:Number(e.target.value)})}>
        {roster.map(([n,s])=><option key={n} value={n}>{s}</option>)}
      </select></label>
    </div>
    <label>Teaching objective<input maxLength={180} readOnly={locked} value={m.objective} onChange={e=>change({...m,objective:e.target.value})}/></label>
    <label>Question for {name}<input maxLength={180} readOnly={locked} value={m.question} onChange={e=>change({...m,question:e.target.value})}/></label>
    <p><b>{live?'Answer shown to player':locked?'Saved answer · Staff only':'Proposed answer'}</b> · {ref?.coachAnswer??m.job}</p>
    {active?.response&&<ReviewReply key={index} name={name!} reply={active.response}
      review={choice=>change(evaluateLesson(m,'Coach',choice))}/>}
    <p><b>Family summary after approval</b> · {familySummary(m)}</p>
    {!locked&&!warning&&replace.length>0&&<p role="status">
      Replacing {replace.map(r=>'lesson '+(r.lessonVersion??1)+' (Rev '+r.play.revision+', '+r.event+' '+pauseLabel(r.pause.time)+')').join(', ')} archives {replace.length===1?'this pause':'these pauses'} for {name}. Other assignments stay in place.
    </p>}
    {message&&<p role="alert">{message}</p>}
    <div className="hub-line">
      {canReplay(m)?<button onClick={()=>review(m)}>Review moment</button>:
        <p>The saved answer is shown above. Current calls cannot replay this exact moment.</p>}
      {m.approved?<><button onClick={()=>change({...m,approved:false,approvalRef:undefined,response:undefined})}>Withdraw lesson</button>
        {live&&<button className="hub-primary" onClick={()=>preview(m.recipient)}>View as {name}</button>}</>:
        !m.archived&&<button className="hub-primary" disabled={!ready(m)||!!warning} onClick={release}>
          {replace.length?'Replace with lesson '+version+' for ':'Approve lesson for '}{name}
        </button>}
    </div>
    <details><summary>Staff observations and removal</summary>
      <label>Coach observation · Staff only<textarea readOnly={!!m.archived} value={m.observation} maxLength={400} onChange={e=>change({...m,observation:e.target.value})}/></label>
      {remove?<div className="hub-line"><button onClick={()=>confirm(false)}>Keep moment</button>
        <button onClick={()=>{choose(0);confirm(false);save(rows.filter(row=>row!==m));}}>Remove moment and lesson</button></div>:
        <button className="hub-link" onClick={()=>confirm(true)}>Remove moment</button>}
    </details>
  </section>;
}
export function PlayerMoment({lesson:m,respond}:{lesson:NonNullable<ReturnType<typeof card>>;respond?:(action:LessonAction)=>boolean}){
  const [failed,fail]=useState(false);
  const submit=(action:LessonAction)=>fail(!respond?.(action));
  const reply=m.response;
  return <section className="moment" aria-label="Approved play lesson">
    <small>Coach approved · {m.example} · Rev {m.revision} · Lesson {m.version} · {m.badge}</small>
    <h2>{m.title} · {m.position}</h2>
    <p>{m.objective}</p>
    <LessonStill lesson={m}/>
    <p className="lesson-private">Check privately as often as you like. Only answers you send and requests for help appear in Coach’s Practice view in this demo.</p>
    <AnswerCheck nodeId={m.nodeId} question={m.question} answer={m.job.trim()&&m.look?m.job+' · '+m.look:m.job}
      send={respond&&!reply?.answer?answer=>submit({kind:'answer',answer}):undefined}/>
    {respond&&!reply?.help&&<button type="button" className="hub-link" onClick={()=>submit({kind:'help'})}>
      Ask coach to walk through this play
    </button>}
    {failed&&<p role="alert">Could not save. Check the lesson and browser storage before trying again.</p>}
    {reply&&<div className="lesson-reply" role="status">
      {reply.answer&&<p><b>Sent to coach</b> · {reply.answer}</p>}
      {reply.help&&<p>{reply.walkthrough?'Coach will walk through this play at practice.':'Your walkthrough request is visible to your coach.'}</p>}
      {reply.review&&<ReviewResult review={reply.review}/>}
    </div>}
  </section>;
}
export function PrintedMoments({rows}:{rows:Moment[]}){
  return <>{rows.map((m,i)=><PrintedMoment key={i} m={m}/>)}</>;
}
function PrintedMoment({m}:{m:Moment}){
  const {badge,paused}=useInstall(m.play);
  if(m.archived)return null;
  const recipient=m.approved&&eligible(m.position).find(p=>p[0]===m.recipient);
  const ref=lessonReference(m);
  if(statusOf(m)||!ref||(m.approved&&(!recipient||!card(m,'Player',m.recipient))))
    return <p>{summary(m)} · Review needed. Print paused until the current assignment is confirmed.</p>;
  if(paused('print'))return <p>{m.play.name} · Print paused. Review the install.</p>;
  const latest=m.source?readDraft(m.source.id)?.revision:undefined;
  return <div>
    <h2>{stations[m.period]} · {group(m.position)} walkthrough</h2>
    <p>{summary(m)} · {defensiveLook(m.play)} · {ref.coachAnswer?'Coach-selected order':m.pause.teaching?'Assignment example':'Rule-based example'} · {recipient?'Approved · Lesson '+(m.lessonVersion??1)+' · #'+recipient[0]+' '+recipient[1]:'Staff draft'}</p>
    <p>{m.objective} {m.question} {ref.coachAnswer??m.job}</p>
    <PlayStamp play={m.play} staffVersion={m.staffVersion} badge={ref.coachAnswer?ref.badge:badge} latestRevision={latest}/>
  </div>;
}
