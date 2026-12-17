import React from 'react';
import {clockText,endOf,focus,going,locations,stations,type Day} from './practice';
import {plays} from './catalog';
import {lesson,needsReview} from './training';
import {callPlan,totals} from './staffState';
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

export function FieldSheet({day:d,children}:{day:Day;children?:React.ReactNode}){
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
      return <div key={id} className="field-group"><b>{plays.find(p=>p.id===id)?.name} · {plan.mirror?'Mirrored':'Original'}</b>
        <span>{done.count} of {plan.target} reps logged · {done.met} met goal</span>
        <p>{plan.goal}</p>
      </div>;
    })}
    {d.attendanceNote&&<><h2>Station follow-up</h2><p>{d.attendanceNote}{d.staff.report?.response?' · '+d.staff.report.response:''}</p></>}
  </div>;
}
