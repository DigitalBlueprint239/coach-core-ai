import React, {useEffect, useRef, useState} from 'react';
import {Check, CheckCircle2, Circle, Minus, Pause, Play as PlayIcon, Plus, RotateCcw, Undo2} from 'lucide-react';
import type {PlayDocV4} from '../../football-core';
import {clockText,endOf,stations,type Day} from './practice';
import {invalidateNotices,totalDuration} from './logistics';
import {formations,plays,type Play} from './catalog';
import {practicePlay} from './rehearsal';
import {Diagram} from './Study';
import {InstalledCall} from './FieldSheet';
import {InstalledPacket} from './InstalledPacket';
import {installedDraft,installedName} from './installedDrafts';
import {
  callPlan, elapsed, markRep, periodClock, periodKey, prompts, proposals, removeCall,
  POSITION_COACH, replyToStation, reportStation, responses, reviewCall, revisions, stationLog, stationMarks, togglePeriod, totals,
} from './staffState';
import {currentReports,latestReply,LEGACY_AUTHOR,reportHistory,type StationReport} from './stationHistory';
import './staff.css';
import {FieldChecks} from './FieldChecks';

type Session = {day:Day;change:(d:Day)=>void};
type PlanProps = Session & {
  assistant?:boolean;
  focusInstall?:string|true;
  reviewCalls?:boolean;
  rehearse:(p:PlayDocV4)=>void;
  library:()=>void;
};
const leaders=['Staff','Position coach','Coordinator','Head coach','Staff'];
const aims=[
  'Have each group find its starting spot and name the first signal.',
  'Ask a player to show their first two steps. Reset and ask a teammate to name the cue.',
  'Pause before the snap. Each group points out its responsibility, then walks the play.',
  'Call the play once. Let players line up and explain their first read before the rep.',
  'Ask one player from each group to name a change they will make next time.',
];
const getPlay=(key:string)=>plays.find(p=>p.id===key)!;
function activityName(day:Day,key:string) {
  return stations.find((_,i)=>periodKey(i)===key)??installedName(day,key);
}
const repCount=(n:number)=>n+(n===1?' rep':' reps');
const countdown=(value:number)=>Math.floor(value/60)+':'+String(value%60).padStart(2,'0');

function PeriodTimer({day:d,change}:Session) {
  const [now,readClock]=useState(()=>Date.now());
  const clock=d.staff.timer;
  const running=clock?.start!==undefined;
  const next=d.done.findIndex(done=>!done);
  const [choice,choose]=useState(next);
  const index=clock?.index??(d.done[choice]===false?choice:next);
  useEffect(()=>{
    if (!running) return;
    const interval=window.setInterval(()=>readClock(Date.now()),500);
    return ()=>window.clearInterval(interval);
  },[running]);
  if (index<0) return <p className="staff-good" role="status">All five periods complete. Review the station report before pickup.</p>;
  const seconds=d.mins[index]*60-Math.floor(elapsed(d,index,now)/1000);
  const apply=(action:'Start'|'Pause'|'Reset')=>{
    const time=Date.now();
    readClock(time);
    choose(index);
    change(periodClock(d,index,action,time));
  };
  return <div className="staff-clock">
    <div>
      {clock?<><small>{running?'Timing':'Paused'} · {stations[index]}</small>
        <strong role="timer">{countdown(Math.abs(seconds))} {seconds<=0?'over':'left'}</strong></>:
        <label>Period timer<select value={index} onChange={e=>choose(Number(e.target.value))}>
          {stations.map((name,i)=>!d.done[i]&&<option key={name} value={i}>{name}</option>)}
        </select></label>}
    </div>
    <div className="staff-actions">
      <button onClick={()=>apply(running?'Pause':'Start')}>{running?<Pause/>:<PlayIcon/>}{running?'Pause':clock?'Resume':'Start'}</button>
      {clock&&<button aria-label="Reset period timer" onClick={()=>apply('Reset')}><RotateCcw/></button>}
    </div>
  </div>;
}

function Timeline({day:d,change,assistant}:PlanProps) {
  const complete=d.done.filter(Boolean).length;
  const total=totalDuration(d);
  return <section>
    <div className="hub-line"><h2>Practice script</h2><strong>{total} min</strong></div>
    <div className="staff-track" aria-hidden="true">{stations.map((s,i)=>
      <div key={s} className={d.done[i]?'finished':d.staff.timer?.index===i?'timed':''} style={{flex:d.mins[i]}}/>)}</div>
    <div className="hub-line" role="status"><small>{complete} of {stations.length} complete</small><small>Pickup at {endOf(d)}</small></div>
    <PeriodTimer day={d} change={change}/>
    <PeriodLengths key={[assistant,...d.done,...d.mins].join('/')} day={d} change={change} assistant={assistant}/>
  </section>;
}

// Changing role, completing a period or receiving a new schedule discards the
// private draft. Timers and other updates remain live and survive Apply.
function PeriodLengths({day:d,change,assistant}:Session & {assistant?:boolean}) {
  const [draft,edit]=useState<number[]|null>(null);
  const mins=draft??d.mins;
  const total=mins.reduce((sum,value)=>sum+value,0);
  const changed=mins.some((value,i)=>value!==d.mins[i]);
  const adjust=(i:number,delta:number)=>{
    const value=mins[i]+delta;
    if (!draft||d.done[i]||value<5||value>45) return;
    edit(mins.map((minutes,index)=>index===i?value:minutes));
  };
  const apply=()=>{
    if (assistant||!draft||!changed) return;
    change(invalidateNotices(d,{...d,mins:draft}));
    edit(null);
  };
  return <>
    {!assistant&&(draft?<div>
      <p role="status">Private draft · {total} min · Pickup at {clockText(total)}. {total===totalDuration(d)
        ?'Family pickup stays the same.':'Applying this change asks families to confirm pickup again.'}</p>
      <div className="staff-actions">
        <button className="hub-primary" disabled={!changed} onClick={apply}>Apply times</button>
        <button onClick={()=>edit(null)}>Cancel</button>
      </div>
    </div>:<button disabled={d.done.every(Boolean)} onClick={()=>edit(d.mins)}>Edit times</button>)}
    <div className="staff-script">
      {stations.map((name,i)=>{
        const start=clockText(mins.slice(0,i).reduce((a,b)=>a+b,0));
        const active=d.staff.timer?.index===i;
        return <div key={name} className={'staff-period'+(active?' timed':'')}>
          <button disabled={!!draft} aria-pressed={d.done[i]} aria-label={'Complete '+name} onClick={()=>change(togglePeriod(d,i))}>
            {d.done[i]?<CheckCircle2/>:<Circle/>}
          </button>
          <div><strong>{name}</strong><small>{start} · {leaders[i]}</small></div>
          <div className="staff-dial">
            {draft&&<button aria-label={'Shorten '+name} disabled={d.done[i]||mins[i]<=5} onClick={()=>adjust(i,-5)}><Minus/></button>}
            <span>{mins[i]} min</span>
            {draft&&<button aria-label={'Extend '+name} disabled={d.done[i]||mins[i]>=45} onClick={()=>adjust(i,5)}><Plus/></button>}
          </div>
        </div>;
      })}
    </div>
  </>;
}

function PlayView({day,play,rehearse,reviewCalls}:{day:Day;play:Play}&Pick<PlanProps,'rehearse'|'reviewCalls'>) {
  const formation=formations.find(f=>f.id===play.formationId)!;
  const plan=callPlan(day,play.id);
  return <div className="staff-play">
    <small>{formation.name} · {plan.mirror?'Mirrored':'Original'} · {practicePlay(play)?'Live 3D':'Diagram only'}</small>
    <Diagram reviewCalls={reviewCalls} key={play.id} formation={formation} call={play} rehearse={rehearse} fixed={plan.mirror}/>
    <p>{play.summary}</p>
    {plan.mirror&&<small>Direction words in the reference describe the original call.</small>}
  </div>;
}

function Proposal({day:d,change,rehearse}:PlanProps) {
  const list=proposals(d);
  const play=list[0];
  const plan=callPlan(d,play.id);
  const [reason,setReason]=useState(revisions[0]);
  return <section>
    <div className="hub-line"><h2 id="staff-proposal" tabIndex={-1}>{play.name}</h2><small className="staff-wait">{list.length} awaiting review</small></div>
    <p>Coordinator proposal · {repCount(plan.target)}</p>
    <blockquote>{plan.goal}</blockquote>
    <PlayView day={d} play={play} rehearse={rehearse}/>
    <button className="hub-primary" onClick={()=>change(reviewCall(d,play.id))}><Check/>Approve play</button>
    <details><summary>Send back to coordinator</summary>
      <label>Reason for return<select value={reason} onChange={e=>setReason(e.target.value)}>
        {revisions.map(r=><option key={r}>{r}</option>)}
      </select></label>
      <button onClick={()=>change(reviewCall(d,play.id,reason))}>Return for revision</button>
    </details>
    {list.length>1&&<small>Next in review · {list[1].name}</small>}
  </section>;
}

function InstalledView({day,id,rehearse,reviewCalls}:{day:Day;id:string}&Pick<PlanProps,'rehearse'|'reviewCalls'>){
  const catalog=plays.find(p=>p.id===id);
  return catalog?<PlayView reviewCalls={reviewCalls} day={day} play={catalog} rehearse={rehearse}/>:
    <InstalledCall day={day} id={id} rehearse={rehearse}/>;
}

function preferredCall(d:Day){
  const latest=d.installed.at(-1);
  return latest&&installedDraft(d,latest)?latest:d.installed[0];
}

function Install({day:d,change,rehearse,library,focusInstall,reviewCalls}:PlanProps) {
  const heading=useRef<HTMLHeadingElement>(null);
  const start=typeof focusInstall==='string'&&d.installed.includes(focusInstall)?focusInstall:undefined;
  const [choice,select]=useState(start??'');
  const id=d.installed.includes(choice)?choice:preferredCall(d);
  useEffect(()=>{
    if (focusInstall!==true&&!start) return;
    heading.current?.focus({preventScroll:true});
    heading.current?.scrollIntoView?.({block:'start'});
  },[focusInstall,start]);
  const call=callPlan(d,id);
  const {count,met}=totals(d,id);
  return <section>
    <div className="hub-line"><h2 className="staff-install-heading" tabIndex={-1} ref={heading}>Team install</h2><button className="hub-link" onClick={library}><Plus/>Add a play</button></div>
    <InstalledPacket day={d}/>
    {id?<><label>Approved calls<select value={id} onChange={e=>select(e.target.value)}>
      {d.installed.map((key,i)=><option value={key} key={key}>{i+1}. {installedName(d,key)}</option>)}
    </select></label>
    <blockquote>{call.goal}</blockquote>
    <p>{count} of {call.target} planned reps logged · {met} met the goal</p>
    <InstalledView reviewCalls={reviewCalls} day={d} id={id} rehearse={rehearse}/>
    {count?<small>This call stays in the script while it has recorded reps.</small>:
      <button onClick={()=>change(removeCall(d,id))}>Remove {installedName(d,id)}</button>}
    </>:<p>{d.proposed?'Review the coordinator’s suggestion to start the install.':'Choose Add a play. In Playbook, pick Slant Flat or Inside Zone and tap Add to team install. You can also ask your coordinator for a call.'}</p>}
  </section>;
}

function FiledReport({day,change,record,assistant}:Session&{record:StationReport;assistant?:boolean}) {
  const response=latestReply(record)?.response;
  const [selected,select]=useState(response??responses[0]);
  const previous=reportHistory(stationLog(day),record).slice(0,-1).reverse();
  const earlierReplies=record.replies.slice(0,-1);
  const retired=record.author===LEGACY_AUTHOR;
  const title=record.group+' · '+activityName(day,record.activity);
  return <article aria-label={title+' · '+(retired?'Earlier report':record.author)} className="staff-report">
    <small>{title}</small>
    {retired?<small>Earlier report · Author unknown</small>:record.author!==POSITION_COACH&&<small>{record.author}</small>}
    <strong>{record.note}</strong>
    <p>{record.count?record.met+' of '+record.count+' met the goal at report time.':'No reps logged at report time.'}</p>
    <div role="status">{response?<p className="staff-good">Head coach · {response}</p>:
      <small className="staff-wait">{retired?'No reply recorded':'Waiting for head coach'}</small>}</div>
    {!assistant&&!retired&&<>
      <label>Next step<select value={selected} onChange={e=>select(e.target.value)}>
        {responses.map(r=><option key={r}>{r}</option>)}
      </select></label>
      {selected!==response&&<small className="staff-next-preview" aria-hidden="true">{selected}</small>}
      <button onClick={()=>change(replyToStation(day,selected,record.id))} disabled={selected===response}>
        {response?'Update response':'Confirm next step'}
      </button>
    </>}
    {!!(previous.length+earlierReplies.length)&&<details>
      <summary>Earlier reports and replies · {record.group}</summary>
      {earlierReplies.map(reply=><p key={reply.id}>Earlier reply to {record.met} of {record.count} · {reply.response}</p>)}
      {previous.map(r=><div key={r.id}>
        <strong>{r.met} of {r.count} met the goal · {r.note}</strong>
        {r.replies.map(reply=><p key={reply.id}>Head coach reply to {r.met} of {r.count} · {reply.response}</p>)}
      </div>)}
    </details>}
  </article>;
}

function StationReports({day,change}:Session){
  const reports=currentReports(stationLog(day));
  const waiting=reports.filter(r=>r.author!==LEGACY_AUTHOR&&!r.replies.length).length;
  return <section aria-label="Station reports">
    <div className="hub-line"><h2>Station reports</h2><small role="status">{waiting} awaiting reply</small></div>
    {reports.map(record=><FiledReport key={record.id} day={day} change={change} record={record}/>)}
  </section>;
}

function Station(props:PlanProps) {
  const {day:d,change,rehearse}=props;
  const last=d.staff.report;
  const [activity,select]=useState(last&&(d.installed.includes(last.activity)||last.activity.startsWith('period-'))
    ?last.activity:preferredCall(d)??periodKey(1));
  const [group,setGroup]=useState(last?.group??'Team');
  const call=d.installed.includes(activity);
  const goal=callPlan(d,activity);
  const {count,met,repeat}=totals(d,activity,group);
  const marks=stationMarks(d,activity,group);
  const reports=currentReports(stationLog(d)).filter(r=>r.activity===activity&&r.group===group);
  const record=reports.find(r=>r.author===POSITION_COACH);
  const updated=record&&(record.count!==count||record.met!==met);
  const file=(note:string)=>change(reportStation(d,activity,group,note,POSITION_COACH));
  const aim=call?goal.goal:aims[stations.indexOf(activityName(d,activity))];
  return <>
    <section>
      <h2>Run a rep</h2>
      <label>What are you working on?<select value={activity} onChange={e=>select(e.target.value)}>
        {d.installed.length>0&&<optgroup label="Team install">{d.installed.map(id=><option key={id} value={id}>{installedName(d,id)}</option>)}</optgroup>}
        <optgroup label="Practice periods">{stations.map((s,i)=><option key={s} value={periodKey(i)}>{s}</option>)}</optgroup>
      </select></label>
      <label>Follow up with<select value={group} onChange={e=>setGroup(e.target.value)}>
        <option value="Team">Whole team</option>
        {[...new Set(d.roster.map(p=>p.pos))].map(pos=><option key={pos}>{pos}</option>)}
      </select></label>
      <blockquote>{aim}</blockquote>
      <div role="status" className="staff-count">
        <strong>{count} logged{call?' · '+goal.target+' planned':''}</strong>
        <span>{met} met the goal · {repeat} to revisit</span>
      </div>
      <div className="staff-actions">
        <button className="hub-primary" onClick={()=>change(markRep(d,activity,'Met',group))}><Check/>Met goal</button>
        <button onClick={()=>change(markRep(d,activity,'Repeat',group))}><RotateCcw/>Repeat</button>
        <button aria-label="Undo last rep" title="Undo last rep" disabled={!count} onClick={()=>change(markRep(d,activity,'Undo',group))}><Undo2/></button>
      </div>
      {count>0&&<small>{count===1?'Last rep':'Last '+repCount(Math.min(5,count))} · {marks.slice(-5).join(' / ')}</small>}
      {call&&count>=goal.target&&<small className="staff-good">Planned reps complete. Share a next step with the head coach.</small>}
      {call&&<InstalledView day={d} id={activity} rehearse={rehearse}/>}
    </section>
    <section>
      <h2>Report to head coach</h2>
      <label>Station report<select value={record?.note??''} onChange={e=>file(e.target.value)}>
        <option value="" disabled>Choose a follow-up</option>
        {prompts.map(n=><option key={n}>{n}</option>)}
      </select></label>
      {updated&&<button onClick={()=>file(record.note)}>Refresh rep counts</button>}
      {!record&&<small>Choose a follow-up to send these counts for {group==='Team'?'the whole team':group}.</small>}
      {reports.map(entry=><FiledReport key={entry.id} day={d} change={change} record={entry} assistant/>)}
    </section>
  </>;
}

export function Plan(props:PlanProps) {
  const {day,assistant,change}=props;
  const index=day.staff.timer?.index??day.done.findIndex(done=>!done);
  const cue=day.staffCue || aims[index<0?aims.length-1:index];
  const teaching=<section>
    <h2>Staff teaching cue</h2>
    <blockquote>{cue}</blockquote>
    <small>{day.staffCue?'From the staff library':index<0?'After practice':stations[index]}</small>
    {day.staffCue&&!assistant&&<button className="hub-link" onClick={()=>change({...day,staffCue:''})}>Use period cue</button>}
  </section>;
  return <div className="staff-plan">
    <div className="staff-column">
      {assistant?<Station {...props}/>:<>
        {day.proposed&&<button className="staff-jump" onClick={()=>document.getElementById('staff-proposal')?.focus()}>
          Review proposal · {getPlay(day.proposed).name}
        </button>}
        <FieldChecks day={day} change={change}/>
        <Timeline {...props}/>
        {day.staff.report&&<StationReports day={day} change={change}/>}
      </>}
    </div>
    <div className="staff-column">
      {assistant?<>{teaching}<Timeline {...props}/></>:<>
        {day.proposed&&<Proposal key={day.proposed} {...props}/>}
        <Install key={props.focusInstall===true?'team':props.focusInstall??day.installed.at(-1)} {...props}/>{teaching}
      </>}
    </div>
  </div>;
}
