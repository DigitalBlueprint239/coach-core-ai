import React, {useRef,useState} from 'react';
import {CalendarPlus,Check,MessageCircle,RefreshCw} from 'lucide-react';
import {attendance,availability,checklist,clockText,endOf,going,locations,movePractice,toggle,type Availability,type Day} from './practice';
import {acknowledge,clearRide,familyFor,markCalendarRequest,notices,pickupPoint,practiceCalendar,requestRide,reviewRide,rideRequests} from './logistics';
import {discuss,lesson} from './training';
import './families.css';

type Props = {day:Day;change:(next:Day)=>void};

function Conversation({name,question,out,day,change}:{name:string;question?:string;out:boolean}&Props) {
  const questions = [
    question || (out ? 'What would you like to practice when you’re back?' : 'What was the most fun you had at practice?'),
    'When did a teammate make something easier for you?',
    'What’s one thing that feels easier now than it did last week?',
    'What could I do to help you get ready next time?',
  ];
  const [index,choose] = useState(0);
  return <section>
    <div className="hub-line">
      <h2>Ask {name}</h2>
      <small>{question && !index ? 'From the coach' : 'Family conversation'}</small>
    </div>
    <blockquote aria-live="polite">{questions[index]}</blockquote>
    {question&&index===0&&<>
      <button aria-pressed={!!lesson(day).discussed} onClick={()=>change(discuss(day,lesson(day).edition))}>
        {lesson(day).discussed?<><Check/>Discussed at home</>:'We talked about it'}</button>
      <small>Optional. Coach sees only whether you discussed it.</small>
    </>}
    <p className="hint">Give {name} time to answer. Ask what felt different and let them lead the conversation.</p>
    <div className="hub-line">
      <button className="hub-link" onClick={()=>choose((index+1)%questions.length)}>
        <RefreshCw aria-hidden/>Another question
      </button>
      {question && index>0 && <button className="hub-link" onClick={()=>choose(0)}>Coach’s question</button>}
    </div>
  </section>;
}

function Changes({day:d}:{day:Day}) {
  const {previous} = familyFor(d,d.selected);
  if (!previous) return null;
  const moved = previous.place!==d.place;
  const rescheduled = clockText(previous.duration)!==endOf(d);
  const newMessage = previous.message!==d.message;
  return <div className="fc-changes">
    <h3>What changed</h3>
    {moved && <p>{locations[previous.place]} to <strong>{locations[d.place]}</strong></p>}
    {rescheduled && <p>Pickup from {clockText(previous.duration)} to <strong>{endOf(d)}</strong></p>}
    {!moved && !rescheduled && !newMessage && <p>Back to the earlier plan. Please confirm it again.</p>}
  </div>;
}

function Calendar({day:d,change}:Props) {
  const {calendarState} = familyFor(d,d.selected);
  const calendar = practiceCalendar(d,locations[d.place]);
  return <div className="fc-calendar">
    <a href={'data:text/calendar;charset=utf-8,'+encodeURIComponent(calendar)} download="Harbor-Falcons-2026-12-15.ics"
      onClick={()=>change(markCalendarRequest(d,d.selected))} aria-describedby="fc-calendar-note">
      <CalendarPlus aria-hidden/>Download calendar
    </a>
    <small role="status" id="fc-calendar-note" className={calendarState==='stale'?'fc-attention':undefined}>
      {calendarState==='stale' ? 'Practice changed. Replace your earlier calendar entry with the new file.' :
        calendarState==='requested' ? 'Download requested. Open the file to add or update the event.' :
        'Calendar files don’t update automatically.'}
    </small>
  </div>;
}

export function Family({day:d,change}:Props) {
  const choices = useRef<HTMLDivElement>(null);
  const ridePanel = useRef<HTMLDivElement>(null);
  const [cancelled,offerUndo] = useState<{number:number;status:Availability;revision:number}>();
  const player = d.roster.find(p=>p.number===d.selected);
  if (!player) return <section><h2>Practice unavailable</h2><p>Choose a linked player to see their schedule.</p></section>;
  const {number,status} = player;
  const name = player.name.split(' ')[0];
  const {ride,reviewed,ack,previous} = familyFor(d,number);
  const respond = (next:Availability) => {
    if (next===status) return;
    offerUndo(next==='Out' && ride ? {number,status,revision:d.logistics.revision} : undefined);
    change(attendance(d,number,next));
  };
  const conversation = <Conversation day={d} change={change} key={number} name={name} question={d.familyPrompt} out={status==='Out'}/>;
  return <div className="hub-grid fc fc-family">
    <section className="hub-wide">
      <div className="fc-plan">
        <div className="hub-line fc-head">
          <h2>Tuesday, December 15</h2>
          <small>{d.mins.reduce((sum,m)=>sum+m,0)} min</small>
        </div>
        <div className="fc-times">
          <div><small>Start</small><strong>{clockText(0)}</strong><span>{locations[d.place]}</span></div>
          <div><small>Pickup</small><strong>{endOf(d)}</strong><span>{pickupPoint(d.place)}</span></div>
        </div>
        <Changes day={d}/>
        <p className="fc-notice" id="fc-note">
          {previous && previous.message!==d.message && <strong>New note · </strong>}{d.message}
        </p>
        <div className="fc-response">
          <h3 id="fc-attend">Will {name} attend?</h3>
          <div ref={choices} className="fc-answer" role="group" aria-labelledby="fc-attend">
            {availability.slice(1).map(v=>
              <button key={v} aria-pressed={status===v} aria-describedby={v==='Out'&&ride?'fc-cancel':undefined}
                onClick={()=>respond(v)}>
                {status===v&&<Check aria-hidden/>}{v}
              </button>
            )}
          </div>
          <small className={status==='Pending'?'fc-attention':'fc-saved'} role="status">
            {status==='Pending' ? 'Choose one to let the coach know.' :
              status==='Out' ? name+' is out. No active ride request.' :
              status==='Late' ? name+' is expected to arrive late.' :
              'The coach is expecting '+name+'.'}
          </small>
          {status==='Out' && cancelled?.number===number && cancelled.revision===d.logistics.revision &&
            <button className="hub-link" onClick={()=>{
              // Reopen a request for review. Never reinstate a manager's previous receipt.
              change(requestRide(attendance(d,number,cancelled.status),number));
              offerUndo(undefined);
              requestAnimationFrame(()=>choices.current?.querySelector<HTMLButtonElement>(
                cancelled.status==='Pending' ? 'button' : 'button[aria-pressed=true]'
              )?.focus());
            }}>Undo Out and restore ride request</button>}
        </div>
        <div className="fc-confirm" role="status">
          <button className={ack?'fc-confirmed':status==='Pending'&&!previous?'':'hub-primary'} aria-disabled={ack}
            onClick={()=>{if(!ack)change(acknowledge(d,number));}} aria-describedby="fc-note">
            {ack ? <><Check aria-hidden/>Update acknowledged</> : 'Acknowledge update'}
          </button>
        </div>
      </div>
    </section>
    <div className="hub-narrow">
      <section className="fc-tools">
        {status!=='Out' && <div ref={ridePanel} className="fc-ride">
          <label className="hub-check">
            <input type="checkbox" checked={ride} aria-describedby="fc-ride-status" onChange={()=>{
              change(ride ? clearRide(d,number) : requestRide(d,number));
              if (!ride) requestAnimationFrame(()=>ridePanel.current?.scrollIntoView({block:'nearest'}));
            }}/>
            Request transportation
          </label>
          <div id="fc-ride-status" role="status">{ride && <>
            <small>{reviewed ? 'The manager reviewed your request.' : 'Waiting for manager review.'}</small>
            <small className="fc-attention">No ride confirmed yet.</small>
          </>}</div>
          {ride&&<small id="fc-cancel">Choosing Out cancels this request.</small>}
        </div>}
        <Calendar day={d} change={change}/>
      </section>
      {d.familyPrompt ? conversation : <details className="fc-talk">
        <summary>Questions to ask {name} at home</summary>
        {conversation}
      </details>}
    </div>
  </div>;
}

function NoticeEditor({day:d,change}:Props) {
  const [place,move] = useState(d.place);
  const [message,edit] = useState(d.message);
  const [posted,mark] = useState(false);
  const draft = place!==d.place || message!==d.message;
  const unseen = d.roster.filter(p=>!familyFor(d,p.number).ack);
  const post = () => {
    change(movePractice(d,place,message));
    mark(true);
  };
  return <section>
    <div className="hub-line"><h2>Family update</h2><small>{d.roster.length-unseen.length} of {d.roster.length} acknowledged</small></div>
    <div className="fc-fields">
      <label>Location<select value={place} onChange={e=>move(Number(e.target.value))}>
        {locations.map((title,i)=><option key={i} value={i}>{title}</option>)}
      </select></label>
      <label>Notice<select value={message} onChange={e=>edit(e.target.value)}>
        {notices.map(([name,note])=><option key={name} value={note}>{name}</option>)}
      </select></label>
    </div>
    <div className="fc-preview">
      <small><MessageCircle aria-hidden/> {draft ? 'Preview for all families' : 'Current family notice'}</small>
      <strong>{locations[place]} · {clockText(0)} – {endOf(d)}</strong>
      <p>Pickup at the {pickupPoint(place).toLowerCase()}. {message}</p>
    </div>
    <div className="hub-line">
      <button className="hub-primary" disabled={!draft} onClick={post}>Post demo update</button>
      {draft && <button onClick={()=>{move(d.place);edit(d.message);mark(false);}}>Discard draft</button>}
    </div>
    <small role="status">{draft ?
      'Posting asks every family to acknowledge this update. Leaving discards the draft.' :
      posted ? 'Posted in this demo. Families can review the changes now.' : 'Change the location or notice to preview an update.'}</small>
    {unseen.length>0 && <details className="fc-receipts">
      <summary>Waiting for acknowledgment ({unseen.length})</summary>
      <ul>{unseen.map(p=><li key={p.number}>{p.name}</li>)}</ul>
    </details>}
  </section>;
}

function Requests({day:d,change}:Props) {
  const requests = rideRequests(d);
  return <section>
    <div className="hub-line"><h2>Transportation</h2><small>{requests.length} ride {requests.length===1 ? 'request' : 'requests'}</small></div>
    {requests.length ? <>
      <p className="hint">Mark each request once you’ve read it. Confirm any arrangements with the family separately.</p>
      {requests.map(p=>{
        const {reviewed} = familyFor(d,p.number);
        return <div className="hub-line" key={p.number}>
          <div><strong>{p.name}</strong><small>RSVP · {p.status}</small></div>
          <button aria-label={(reviewed ? 'Reviewed' : 'Mark reviewed')+' for '+p.name}
            aria-pressed={reviewed} onClick={()=>change(reviewRide(d,p.number))}>
            {reviewed ? <><Check aria-hidden/>Reviewed</> : 'Mark reviewed'}
          </button>
        </div>;
      })}
    </> : <p>New ride requests from families will appear here.</p>}
  </section>;
}

export function Manager({day:d,change}:Props) {
  const waiting = d.roster.filter(p=>p.status==='Pending');
  const late = d.roster.filter(p=>p.status==='Late');
  const checked = d.tasks.filter(Boolean).length;
  return <div className="hub-grid fc">
    <div className="hub-wide fc-column">
      <NoticeEditor day={d} change={change}/>
      <Requests day={d} change={change}/>
    </div>
    <div className="hub-narrow">
      <section>
        <div className="hub-line"><h2>{going(d)} expected</h2><small>{d.roster.length} players</small></div>
        <p>{late.length ? 'Includes '+late.length+' arriving late.' : 'No late arrivals expected.'} {d.roster.length-going(d)-waiting.length} out.</p>
        {!!late.length && <small>Arriving late · {late.map(p=>p.name).join(', ')}</small>}
        <div className="fc-wait">
          <strong>{waiting.length ? waiting.length+' awaiting RSVP' : 'All families responded'}</strong>
          {!!waiting.length && <p>{waiting.map(p=>p.name).join(', ')}</p>}
        </div>
      </section>
      <section>
        <div className="hub-line"><h2>Field checklist</h2><small role="status">{checked} of {checklist.length} done</small></div>
        <div className="fc-list">
          {checklist.map((task,i)=>
            <label key={task} className="hub-check">
              <input type="checkbox" checked={d.tasks[i]} onChange={()=>change({...d,tasks:toggle(d.tasks,i,v=>!v)})}/>
              {task}
            </label>
          )}
        </div>
      </section>
    </div>
  </div>;
}
