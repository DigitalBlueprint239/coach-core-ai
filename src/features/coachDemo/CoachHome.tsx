import React from 'react';
import {ArrowRight,CalendarDays,Check,ChevronRight,MapPin,MessageSquare,UserRoundCheck,UsersRound,CarFront} from 'lucide-react';
import {clockText,endOf,going,locations,stations,type Day} from './practice';
import {familyFor} from './logistics';
import type {Filter} from './Team';
import photo from './brand/field.svg';
import type {FilmKind} from '../../football-core/filmInstall';
import {TeachPlayMenu} from './TeachPlayMenu';
import {pausedFilmHelp,pendingPlayKind,pendingPlaySummary,type PendingPlayItem} from './playFollowUp';
import './coachHome.css';

// teach is optional: the Teach a play entry appears only once a destination is wired,
// below the management sections, so Home stays management-first.
type Props={
  day:Day;
  replies:number;
  playReplies?:number;
  pendingPlays?:PendingPlayItem[];
  openPendingPlay?:(key:string)=>void;
  openSavedHelp?:(player:number)=>void;
  practice:()=>void;
  teamInstall?:()=>void;
  roster:(filter:Filter)=>void;
  review:()=>void;
  teach?:(kind:FilmKind)=>void;
  openPass?:(id:string)=>void;
};
export function CoachHome({day,replies,playReplies=0,pendingPlays=[],openPendingPlay,openSavedHelp,practice,teamInstall,roster,review,teach,openPass}:Props){
  const {roster:team}=day;
  const here=team.filter(p=>p.present).length;
  const waiting=team.filter(p=>p.status==='Pending').length;
  const rides=team.filter(p=>familyFor(day,p.number).ride).length;
  const conflict=team.filter(p=>p.status==='Out'&&p.present).length;
  const summary=pendingPlaySummary(pendingPlays);
  const pausedHelp=pausedFilmHelp(day);
  return <div className="coach-home">
    <small className="home-demo-note">Fictional team · Use sample names only. Keep real player details out of this demo.</small>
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
      {pendingPlays.length>0&&<div className="home-play-queue" aria-label="Pending play responses">
        <p className="home-queue-note" role="status">
          Play lessons waiting ({summary.total}): {summary.answers} {summary.answers===1?'play answer':'play answers'} · {summary.help} {summary.help===1?'help request':'help requests'} · Local demo only
        </p>
        {pendingPlays.map((item,i)=><button key={item.key} className={i===0?'home-play-next':undefined} onClick={()=>openPendingPlay?openPendingPlay(item.key):practice()}>
          <MessageSquare aria-hidden/>
          <span className="home-play-label">
            <span>Review {pendingPlayKind(item)} · {item.playName} · {item.position}</span>
            <small>#{item.recipient} {item.playerName} · Lesson {item.lessonVersion} · Rev {item.playRevision}</small>
          </span>
          <b>L{item.lessonVersion}</b>
          <ChevronRight aria-hidden/>
        </button>)}
      </div>}
      {pendingPlays.length===0&&playReplies>0&&<button onClick={practice}><MessageSquare aria-hidden/>Review {playReplies} play {playReplies===1?'response':'responses'}<ChevronRight aria-hidden/></button>}
      {conflict>0&&<button onClick={()=>roster('RSVP discrepancy')}><UserRoundCheck aria-hidden/>Here but marked out <b>{conflict}</b><ChevronRight aria-hidden/></button>}
      <button onClick={review}><MessageSquare aria-hidden/>Player replies · Film queue <b>{replies}</b><ChevronRight aria-hidden/></button>
      {pausedHelp.length>0&&<div className="home-play-queue">
        <p className="home-queue-note">Saved film help (film paused) {pausedHelp.length}</p>
        {pausedHelp.map(({number,name})=><button key={number} type="button"
          aria-label={'Saved film help (film paused) · #'+number+' '+name}
          onClick={()=>openSavedHelp?openSavedHelp(number):review()}>
          <MessageSquare aria-hidden/>#{number} {name}<ChevronRight aria-hidden/>
        </button>)}
      </div>}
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
    {teach&&<TeachPlayMenu viewer="Coach" onOpenPass={openPass} onOpen={kind=>teach(kind)} onOpenPractice={teamInstall??practice}/>}
  </div>;
}
