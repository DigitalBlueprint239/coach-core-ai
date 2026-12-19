import React,{useRef,useState} from 'react';
import {Check, ChevronRight, Search} from 'lucide-react';
import {attendance,availability,checkIn,focus,going,type Availability,type Day} from './practice';
import {familyFor} from './logistics';
import {lesson} from './training';
import {canReviewFilm,filmStatus} from './filmReadiness';
import './rollCall.css';

export type TeamProps={day:Day;change:(next:Day)=>void};
export const filters=['Every player','Awaiting RSVP','Needs review','Not checked in','Checked in','RSVP discrepancy','Ride requested','Observed'] as const;
export type Filter=typeof filters[number];

// Check-in is a separate action from a family's RSVP. Keep every row in
// place while taking attendance, even for an unexpected arrival.
function RollCall({day,change,finish}:TeamProps&{finish:()=>void}){
  const [query,search]=useState('');
  const field=useRef<HTMLInputElement>(null);
  const clear=()=>{search('');field.current?.focus();};
  const term=query.trim().toLowerCase().replace(/^#\s*/,'');
  const rows=day.roster.filter(p=>p.name.toLowerCase().includes(term)||String(p.number).startsWith(term));
  const present=day.roster.filter(p=>p.present).length;
  const expected=day.roster.filter(p=>!p.present&&(p.status==='Going'||p.status==='Late')).length;
  return <div className="roll-call">
    <p role="status"><strong>{present} checked in</strong> · {expected} expected arrivals left</p>
    <div className="roll-search">
      <input ref={field} type="search" aria-label="Find a player" placeholder="Name or number"
        value={query} onChange={e=>search(e.target.value)}
        onKeyDown={e=>{if(e.key==='Escape'&&query){e.preventDefault();clear();}}}/>
      <button type="button" aria-label="Clear search" disabled={!query} onClick={clear}>Clear</button>
    </div>
    <div className="roll-list" role="group" aria-label="Check in arrivals">
      {rows.map(p=><button key={p.number} type="button" aria-pressed={p.present}
        aria-label={(p.present?'Here · Undo check-in for ':'Check in ')+p.name+', number '+p.number+', '+p.pos+', RSVP '+p.status}
        onClick={()=>change(checkIn(day,p.number))}>
        <b>{p.number}</b>
        <span>{p.name}<small>{p.pos} · {p.status==='Pending'?'No reply':p.status}</small></span>
        <span className="roll-action">{p.present?'Here · Undo':'Check in'}</span>
      </button>)}
    </div>
    {!rows.length&&<p role="status">No match. Clear the search to see everyone.</p>}
    <button type="button" className="hub-link" onClick={finish}>Back to full roster</button>
  </div>;
}

export function Roster({day:d,change,focusOn,initial}:TeamProps&{focusOn:(num:number)=>void;initial:Filter}){
  const [group,pick]=useState('All'),[q,find]=useState(''),[filter,setFilter]=useState(initial);
  const [quick,takeRoll]=useState(false);
  const mode=useRef<HTMLButtonElement>(null);
  const rows=d.roster.filter(p=>{
    if(group!=='All'&&p.pos!==group)return false;
    const term=q.trim().toLowerCase().replace(/^#/,'');
    if(!(p.name+' '+p.number).toLowerCase().includes(term))return false;
    switch(filter){
      case 'Awaiting RSVP':return p.status==='Pending';
      case 'Needs review':return canReviewFilm(lesson(d,p.number));
      case 'Checked in':return p.present;
      case 'Not checked in':return !p.present;
      case 'RSVP discrepancy':return p.present&&p.status==='Out';
      case 'Ride requested':return familyFor(d,p.number).ride;
      case 'Observed':return !!lesson(d,p.number).field;
      default:return true;
    }
  });
  return <section className="team-roster">
    <div className="hub-line">
      <h2>{quick?'Quick roll call':going(d)+' expected · '+d.roster.filter(p=>p.present).length+' checked in'}</h2>
      <button type="button" ref={mode} onClick={()=>takeRoll(!quick)}>{quick?'Full roster':'Quick roll call'}</button>
      {!quick&&<small role="status">Showing {rows.length} of {d.roster.length} players</small>}
    </div>
    {quick?<RollCall day={d} change={change} finish={()=>{takeRoll(false);mode.current?.focus();}}/>:<>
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
            <small>{focus[a.rep].title} · {filmStatus(a)}</small>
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
    </>}
  </section>;
}
