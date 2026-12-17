import React,{useState} from 'react';
import {Check, ChevronRight, Search} from 'lucide-react';
import {attendance,availability,checkIn,focus,going,type Availability,type Day} from './practice';
import {familyFor} from './logistics';
import {lesson,needsReview,status} from './training';

export type TeamProps={day:Day;change:(next:Day)=>void};
export const filters=['Every player','Awaiting RSVP','Needs review','Not checked in','Checked in','RSVP discrepancy','Ride requested','Observed'] as const;
export type Filter=typeof filters[number];

export function Roster({day:d,change,focusOn,initial}:TeamProps&{focusOn:(num:number)=>void;initial:Filter}){
  const [group,pick]=useState('All'),[q,find]=useState(''),[filter,setFilter]=useState(initial);
  const rows=d.roster.filter(p=>{
    if(group!=='All'&&p.pos!==group)return false;
    const term=q.trim().toLowerCase().replace(/^#/,'');
    if(!(p.name+' '+p.number).toLowerCase().includes(term))return false;
    switch(filter){
      case 'Awaiting RSVP':return p.status==='Pending';
      case 'Needs review':return needsReview(lesson(d,p.number));
      case 'Checked in':return p.present;
      case 'Not checked in':return !p.present;
      case 'RSVP discrepancy':return p.present&&p.status==='Out';
      case 'Ride requested':return familyFor(d,p.number).ride;
      case 'Observed':return !!lesson(d,p.number).field;
      default:return true;
    }
  });
  return <section className="team-roster">
    <div className="hub-line"><h2>{going(d)} expected · {d.roster.filter(p=>p.present).length} checked in</h2>
      <small role="status">Showing {rows.length} of {d.roster.length} players</small></div>
    <div className="hub-filter"><label><Search/><input type="search" aria-label="Find a player" value={q}
      onChange={e=>find(e.target.value)} placeholder="Player or number"/></label>
      <select aria-label="Position group" value={group} onChange={e=>pick(e.target.value)}>
        <option value="All">Every position</option>{[...new Set(d.roster.map(p=>p.pos))].map(pos=><option key={pos}>{pos}</option>)}
      </select>
      <select aria-label="Roster filter" value={filter} onChange={e=>setFilter(e.target.value as Filter)}>
        {filters.map(value=><option key={value}>{value}</option>)}
      </select>
    </div>
    <p className="hint">Select a name to review film or a unit to switch groups. Check in players when they arrive, even if they already sent an RSVP.</p>
    <div className="team-columns" aria-hidden="true"><span>Player and lesson</span><span>Practice unit</span><span>RSVP</span><span>Attendance</span></div>
    {rows.map(p=>{
      const a=lesson(d,p.number);
      const family=familyFor(d,p.number);
      const unit=p.starter?'First unit':'Rotation';
      return <div className="team-row" key={p.number}>
        <button className="team-profile" title="Review film and progress" onClick={()=>focusOn(p.number)}>
          <b>{p.number}</b>
          <span>{p.name} · {p.pos}
            <small>{focus[a.rep].title} · {status(a)}</small>
            {p.status==='Out'&&p.present&&<small className="dev-attention">Check RSVP discrepancy</small>}
            {family.ride&&<small className="dev-attention">{family.reviewed?'Ride request reviewed':'Ride requested'}</small>}
          </span><ChevronRight aria-hidden="true"/>
        </button>
        <button aria-label={unit+' · '+p.name+' practice unit'} title={p.starter?'Move to rotation':'Move to first unit'}
          onClick={()=>change({...d,roster:d.roster.map(x=>x===p?{...p,starter:!p.starter}:x)})}>{unit}</button>
        <select aria-label={p.name+' RSVP'} value={p.status} onChange={e=>change(attendance(d,p.number,e.target.value as Availability))}>
          {availability.map(s=><option key={s}>{s}</option>)}</select>
        <button aria-label={(p.present?'Here · ':'Check in ')+p.name} title={p.present?'Undo check-in':'Record attendance'}
          aria-pressed={p.present} onClick={()=>change(checkIn(d,p.number))}>{p.present?<><Check aria-hidden="true"/>Here</>:'Check in'}</button>
      </div>;
    })}
    {!rows.length&&<button onClick={()=>{find('');pick('All');setFilter('Every player');}}>No players found · Clear filters</button>}
  </section>;
}
