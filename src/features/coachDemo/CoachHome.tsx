import React from 'react';
import {ArrowRight,CalendarDays,Check,ChevronRight,MapPin,MessageSquare,UserRoundCheck,UsersRound,CarFront} from 'lucide-react';
import {clockText,endOf,going,locations,stations,type Day} from './practice';
import {familyFor} from './logistics';
import type {Filter} from './Team';
import photo from './brand/field.svg';
import './coachHome.css';

type Props={day:Day;replies:number;practice:()=>void;roster:(filter:Filter)=>void;review:()=>void};
export function CoachHome({day,replies,practice,roster,review}:Props){
  const {roster:team}=day;
  const here=team.filter(p=>p.present).length;
  const waiting=team.filter(p=>p.status==='Pending').length;
  const rides=team.filter(p=>familyFor(day,p.number).ride).length;
  const conflict=team.filter(p=>p.status==='Out'&&p.present).length;
  return <div className="coach-home">
    <section className="home-practice" aria-labelledby="home-next">
      <img src={photo} alt=""/>
      <div>
        <p><CalendarDays aria-hidden/>Tuesday, Dec 15</p>
        <h2 id="home-next">Team practice</h2>
        <p className="home-when">{clockText(0)} – {endOf(day)}</p>
        <p><MapPin aria-hidden/>{locations[day.place]}</p>
        <button className="hub-primary" onClick={practice}>Open practice plan <ArrowRight aria-hidden/></button>
      </div>
    </section>
    <section className="home-team" aria-labelledby="home-roster">
      <h2 id="home-roster">Attendance</h2>
      <p><strong>{here} of {team.length}</strong> checked in</p>
      <progress value={here} max={team.length} aria-label="Players checked in"/>
      <p>{going(day)} expected · {team.filter(p=>p.status==='Out').length} out · {waiting} no reply</p>
      <button onClick={()=>roster('Every player')}><UserRoundCheck aria-hidden/>Check in players</button>
    </section>
    <section className="home-list" aria-label="Team follow-up">
      <h2>Team follow-up</h2>
      {conflict>0&&<button onClick={()=>roster('RSVP discrepancy')}><UserRoundCheck aria-hidden/>Here but marked out <b>{conflict}</b><ChevronRight aria-hidden/></button>}
      <button onClick={review}><MessageSquare aria-hidden/>Player replies <b>{replies}</b><ChevronRight aria-hidden/></button>
      <button onClick={()=>roster('Awaiting RSVP')}><UsersRound aria-hidden/>No response yet <b>{waiting}</b><ChevronRight aria-hidden/></button>
      <button onClick={()=>roster('Ride requested')}><CarFront aria-hidden/>Ride requests <b>{rides}</b><ChevronRight aria-hidden/></button>
    </section>
    <section className="home-plan" aria-label="Practice schedule">
      <h2>Practice schedule</h2>
      <ol>{stations.map((name,i)=><li key={name}>
        <span>{clockText(day.mins.slice(0,i).reduce((a,b)=>a+b,0))}</span>
        {name}{day.done[i]&&<Check aria-label="Complete"/>}
        <small>{day.mins[i]} min</small>
      </li>)}</ol>
    </section>
  </div>;
}
