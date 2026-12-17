import React, {useEffect, useState} from 'react';
import {Check, CheckCircle2, Circle, Minus, Pause, Play as PlayIcon, Plus, RotateCcw, Undo2} from 'lucide-react';
import type {PlayDocV4} from '../../football-core';
import {adjust,clockText,endOf,stations,type Day} from './practice';
import {formations,plays,type Play} from './catalog';
import {practicePlay} from './rehearsal';
import {Diagram} from './Study';
import {
  callPlan, elapsed, markRep, periodClock, periodKey, prompts, proposals, removeCall,
  replyToStation, reportStation, responses, reviewCall, revisions, togglePeriod, totals,
} from './staffState';
import './staff.css';
import {FieldChecks} from './FieldChecks';

type Session = {day:Day;change:(d:Day)=>void};
type PlanProps = Session & {
  assistant?:boolean;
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
function activityName(key:string) {
  return stations.find((_,i)=>periodKey(i)===key)??getPlay(key).name;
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
  const [editing,edit]=useState(false);
  const complete=d.done.filter(Boolean).length;
  const total=d.mins.reduce((a,b)=>a+b,0);
  return <section>
    <div className="hub-line"><h2>Practice script</h2><strong>{total} min</strong></div>
    <div className="staff-track" aria-hidden="true">{stations.map((s,i)=>
      <div key={s} className={d.done[i]?'finished':d.staff.timer?.index===i?'timed':''} style={{flex:d.mins[i]}}/>)}</div>
    <div className="hub-line" role="status"><small>{complete} of {stations.length} complete</small><small>Pickup at {endOf(d)}</small></div>
    <PeriodTimer day={d} change={change}/>
    {!assistant&&<div className="hub-line">
      <button aria-expanded={editing} onClick={()=>edit(!editing)}>{editing?'Done editing':'Edit times'}</button>
      {editing&&<small>Each five-minute change updates family pickup and asks for confirmation.</small>}
    </div>}
    <div className="staff-script">
      {stations.map((name,i)=>{
        const start=clockText(d.mins.slice(0,i).reduce((a,b)=>a+b,0));
        const active=d.staff.timer?.index===i;
        return <div key={name} className={'staff-period'+(active?' timed':'')}>
          <button aria-pressed={d.done[i]} aria-label={'Complete '+name} onClick={()=>change(togglePeriod(d,i))}>
            {d.done[i]?<CheckCircle2/>:<Circle/>}
          </button>
          <div><strong>{name}</strong><small>{start} · {leaders[i]}</small></div>
          <div className="staff-dial">
            {!assistant&&editing&&<button aria-label={'Shorten '+name} disabled={d.done[i]||d.mins[i]<=5} onClick={()=>change(adjust(d,i,-5))}><Minus/></button>}
            <span>{d.mins[i]} min</span>
            {!assistant&&editing&&<button aria-label={'Extend '+name} disabled={d.done[i]||d.mins[i]>=45} onClick={()=>change(adjust(d,i,5))}><Plus/></button>}
          </div>
        </div>;
      })}
    </div>
  </section>;
}

function PlayView({day,play,rehearse}:{day:Day;play:Play;rehearse:PlanProps['rehearse']}) {
  const formation=formations.find(f=>f.id===play.formationId)!;
  const plan=callPlan(day,play.id);
  return <div className="staff-play">
    <small>{formation.name} · {plan.mirror?'Mirrored':'Original'} · {practicePlay(play)?'Live 3D':'Diagram only'}</small>
    <Diagram key={play.id} formation={formation} call={play} rehearse={rehearse} fixed={plan.mirror}/>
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

function Install({day:d,change,rehearse,library}:PlanProps) {
  const [choice,select]=useState('');
  const id=d.installed.includes(choice)?choice:d.installed[0];
  const call=callPlan(d,id);
  const {count,met}=totals(d,id);
  return <section>
    <div className="hub-line"><h2>Team install</h2><button className="hub-link" onClick={library}><Plus/>Add a play</button></div>
    {id?<><label>Approved calls<select value={id} onChange={e=>select(e.target.value)}>
      {d.installed.map((key,i)=><option value={key} key={key}>{i+1}. {getPlay(key).name}</option>)}
    </select></label>
    <blockquote>{call.goal}</blockquote>
    <p>{count} of {call.target} planned reps logged · {met} met the goal</p>
    <PlayView day={d} play={getPlay(id)} rehearse={rehearse}/>
    {count?<small>This call stays in the script while it has recorded reps.</small>:
      <button onClick={()=>change(removeCall(d,id))}>Remove {getPlay(id).name}</button>}
    </>:<p>{d.proposed?'Review the coordinator’s suggestion to start the install.':'Choose a play or ask the coordinator to propose a call.'}</p>}
  </section>;
}

function Report({day:d,change,assistant,activity}:PlanProps&{activity:string}) {
  const record=d.staff.report;
  const [group,setGroup]=useState(record?.group??'Team');
  const [response,select]=useState(record?.response??responses[0]);
  const same=record?.activity===activity && record.group===group;
  const data=totals(d,activity);
  const updated=same && (data.count!==record.count||data.met!==record.met);
  return <section>
    <h2>{assistant?'Report to head coach':'Station report'}</h2>
    {assistant&&<>
      <label>Follow up with<select value={group} onChange={e=>setGroup(e.target.value)}>
        <option value="Team">Whole team</option>
        {[...new Set(d.roster.map(p=>p.pos))].map(pos=><option key={pos}>{pos}</option>)}
      </select></label>
      <label>Station report<select value={same?d.attendanceNote:''} onChange={e=>change(reportStation(d,activity,group,e.target.value))}>
        <option value="" disabled>Choose a follow-up</option>
        {prompts.map(n=><option key={n}>{n}</option>)}
      </select></label>
      <small>Choosing a follow-up replaces the shared report for this practice.</small>
      {updated&&<button onClick={()=>change(reportStation(d,activity,group,d.attendanceNote))}>Refresh rep counts</button>}
    </>}
    {record?<div className="staff-report" role="status">
      <small>{record.group} · {activityName(record.activity)}</small>
      <strong>{d.attendanceNote}</strong>
      <p>{record.count?record.met+' of '+record.count+' met the goal at report time.':'No reps logged at report time.'}</p>
      {record.response?<p className="staff-good">Head coach · {record.response}</p>:<small className="staff-wait">Waiting for head coach</small>}
    </div>:<p>The position coach can flag a next step after a walkthrough.</p>}
    {!assistant&&record&&<>
      <label>Next step<select value={response} onChange={e=>select(e.target.value)}>
        {responses.map(r=><option key={r}>{r}</option>)}
      </select></label>
      <button onClick={()=>change(replyToStation(d,response))} disabled={response===record.response}>{record.response?'Update response':'Confirm next step'}</button>
    </>}
  </section>;
}

function Station(props:PlanProps) {
  const {day:d,change,rehearse}=props;
  const [activity,select]=useState(d.installed[0]??periodKey(1));
  const call=d.installed.includes(activity)?getPlay(activity):undefined;
  const goal=callPlan(d,activity);
  const {count,met,repeat}=totals(d,activity);
  const marks=d.staff.logs[activity]??[];
  const aim=call?goal.goal:aims[stations.indexOf(activityName(activity))];
  return <>
    <section>
      <h2>Run a rep</h2>
      <label>What are you working on?<select value={activity} onChange={e=>select(e.target.value)}>
        {d.installed.length>0&&<optgroup label="Team install">{d.installed.map(id=><option key={id} value={id}>{getPlay(id).name}</option>)}</optgroup>}
        <optgroup label="Practice periods">{stations.map((s,i)=><option key={s} value={periodKey(i)}>{s}</option>)}</optgroup>
      </select></label>
      <blockquote>{aim}</blockquote>
      <div role="status" className="staff-count">
        <strong>{count} logged{call?' · '+goal.target+' planned':''}</strong>
        <span>{met} met the goal · {repeat} to revisit</span>
      </div>
      <div className="staff-actions">
        <button className="hub-primary" onClick={()=>change(markRep(d,activity,'Met'))}><Check/>Met goal</button>
        <button onClick={()=>change(markRep(d,activity,'Repeat'))}><RotateCcw/>Repeat</button>
        <button aria-label="Undo last rep" title="Undo last rep" disabled={!count} onClick={()=>change(markRep(d,activity,'Undo'))}><Undo2/></button>
      </div>
      {count>0&&<small>{count===1?'Last rep':'Last '+repCount(Math.min(5,count))} · {marks.slice(-5).join(' / ')}</small>}
      {call&&count>=goal.target&&<small className="staff-good">Planned reps complete. Share a next step with the head coach.</small>}
      {call&&<PlayView day={d} play={call} rehearse={rehearse}/>}
    </section>
    <Report key={activity} {...props} activity={activity}/>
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
        {day.staff.report&&<Report {...props} activity={day.staff.report.activity}/>}
      </>}
    </div>
    <div className="staff-column">
      {assistant?<>{teaching}<Timeline {...props}/></>:<>
        {day.proposed&&<Proposal key={day.proposed} {...props}/>}
        <Install {...props}/>{teaching}
      </>}
    </div>
  </div>;
}
