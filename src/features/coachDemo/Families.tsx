import React, {useEffect,useRef,useState} from 'react';
import {CalendarPlus,Check,MessageCircle,RefreshCw} from 'lucide-react';
import {attendance,availability,checklist,clockText,endOf,going,locations,toggle,type Availability,type Day} from './practice';
import {
  acknowledge,
  adjustDraftDuration,
  clearManagerDraft,
  clearRide,
  defaultPracticeId,
  draftFromDay,
  loadManagerDraft,
  familyFor,
  hasDraftChanges,
  householdSummary,
  markCalendarRequest,
  MAX_PRACTICE_MINS,
  MIN_PRACTICE_MINS,
  notices,
  pickupPoint,
  practiceCalendar,
  publishManagerDraftChecked,
  saveManagerDraft,
  storedPublishedRevision,
  requestRide,
  reviewRide,
  rideRequests,
  type NoticeDraft,
} from './logistics';
import {discuss,lesson} from './training';
import './families.css';

type Props = {day:Day;change:(next:Day)=>void};
type ManagerProps = Props & {
  practiceId?:string|null;
  saveNotice?:(next:Day)=>boolean;
  reloadNotice?:(minRevision:number)=>Day|undefined;
};
type HouseholdFilter = 'all'|'waiting'|'pending'|'rides'|'out';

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
  const statusChanged = !!previous.cancelled!==!!d.logistics.cancelled;
  return <div className="fc-changes">
    <h3>What changed</h3>
    {statusChanged && <p><strong>{d.logistics.cancelled ? 'Practice is cancelled.' : 'Practice is back on the schedule.'}</strong></p>}
    {moved && <p>{locations[previous.place]} to <strong>{locations[d.place]}</strong></p>}
    {rescheduled && <p>Pickup from {clockText(previous.duration)} to <strong>{endOf(d)}</strong></p>}
    {!moved && !rescheduled && !newMessage && !statusChanged && <p>Back to the earlier plan. Please confirm it again.</p>}
  </div>;
}

function Calendar({day:d,change}:Props) {
  const {calendarState} = familyFor(d,d.selected);
  const calendar = practiceCalendar(d,locations[d.place]);
  const cancelled = !!d.logistics.cancelled;
  return <div className="fc-calendar">
    <a href={'data:text/calendar;charset=utf-8,'+encodeURIComponent(calendar)} download="Harbor-Falcons-2026-12-15.ics"
      onClick={()=>change(markCalendarRequest(d,d.selected))} aria-describedby="fc-calendar-note">
      <CalendarPlus aria-hidden/>{cancelled ? 'Download calendar (cancelled)' : 'Download calendar'}
    </a>
    <small role="status" id="fc-calendar-note" className={calendarState==='stale'||cancelled?'fc-attention':undefined}>
      {cancelled ? 'Practice cancelled. Check your calendar and remove the earlier event if it remains.' :
        calendarState==='stale' ? 'Practice changed. Replace your earlier calendar entry with the new file.' :
        calendarState==='requested' ? 'Download requested. Check your downloads, then open the file and verify the event.' :
        'Calendar files don’t update automatically.'}
    </small>
  </div>;
}

export function Family({day:d,change}:Props) {
  const choices = useRef<HTMLDivElement>(null);
  const ridePanel = useRef<HTMLDivElement>(null);
  const [cancelledOut,offerUndo] = useState<{number:number;status:Availability;hadRide:boolean;revision:number}>();
  const player = d.roster.find(p=>p.number===d.selected);
  if (!player) return <section><h2>Practice unavailable</h2><p>Choose a linked player to see their schedule.</p></section>;
  const {number,status} = player;
  const name = player.name.split(' ')[0];
  const {ride,reviewed,ack,previous} = familyFor(d,number);
  const practiceCancelled = !!d.logistics.cancelled;
  const respond = (next:Availability) => {
    if (practiceCancelled || next===status) return;
    offerUndo(next==='Out' ? {number,status,hadRide:ride,revision:d.logistics.revision} : undefined);
    change(attendance(d,number,next));
  };
  const conversation = <Conversation day={d} change={change} key={number} name={name} question={d.familyPrompt} out={status==='Out'}/>;
  return <div className="hub-grid fc fc-family">
    <section className="hub-wide">
      <div className="fc-plan">
        <div className="hub-line fc-head">
          <h2>Tuesday, December 15</h2>
          <small>{practiceCancelled ? 'Cancelled' : d.mins.reduce((sum,m)=>sum+m,0)+' min'}</small>
        </div>
        {practiceCancelled ? <div className="fc-cancelled-banner" role="alert" id="fc-note">
          <strong>Practice cancelled</strong>
          <p>{name} does not need to attend. No pickup is needed. Please acknowledge the cancellation.</p>
        </div> : <>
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
            {status==='Out' && cancelledOut?.number===number && cancelledOut.revision===d.logistics.revision &&
              <button className="hub-link" onClick={()=>{
                // Reopen a request for review. Never reinstate a manager's previous receipt.
                const restored = attendance(d,number,cancelledOut.status);
                change(cancelledOut.hadRide ? requestRide(restored,number) : restored);
                offerUndo(undefined);
                requestAnimationFrame(()=>choices.current?.querySelector<HTMLButtonElement>(
                  cancelledOut.status==='Pending' ? 'button' : 'button[aria-pressed=true]'
                )?.focus());
              }}>{cancelledOut.hadRide ? 'Undo Out and restore ride request' : 'Undo Out'}</button>}
          </div>
        </>}
        <div className="fc-confirm" role="status">
          <button className={ack?'fc-confirmed':status==='Pending'&&!previous?'':'hub-primary'} aria-disabled={ack}
            onClick={()=>{if(!ack)change(acknowledge(d,number));}} aria-describedby="fc-note">
            {ack ? <><Check aria-hidden/>Update acknowledged</> : practiceCancelled ? 'Acknowledge cancellation' : 'Acknowledge update'}
          </button>
        </div>
      </div>
    </section>
    <div className="hub-narrow">
      <section className="fc-tools">
        {status!=='Out' && !practiceCancelled && <div ref={ridePanel} className="fc-ride">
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
        {practiceCancelled && <p className="hint">Ride requests are paused while practice is cancelled.</p>}
        <Calendar day={d} change={change}/>
        <small className="fc-limits">Offline synthetic demo · Only your household’s schedule is shown here. No SMS or email is sent.</small>
      </section>
      {d.familyPrompt ? conversation : <details className="fc-talk">
        <summary>Questions to ask {name} at home</summary>
        {conversation}
      </details>}
    </div>
  </div>;
}

function NoticeEditor({day:d,change,practiceId:scope=defaultPracticeId(),saveNotice,reloadNotice}:ManagerProps) {
  // A null scope is the isolated usability study. Never read or write the pilot there.
  const [initial] = useState(()=>scope===null?undefined:loadManagerDraft(scope));
  const [draft,setDraftState] = useState<NoticeDraft>(initial?.draft??draftFromDay(d));
  const [baseRevision,setBaseRevision] = useState(initial?.baseRevision??d.logistics.revision);
  const [staleRev,setStaleRev] = useState<number|null>(null);
  const [warning,warn] = useState('');
  const [posted,mark] = useState(false);

  const dirty = hasDraftChanges(d,draft);
  const clearWarning = 'Could not clear the saved draft. Check browser storage before leaving this view.';

  const updateDraft = (updater:(prev:NoticeDraft)=>NoticeDraft) => {
    const next = updater(draft);
    setDraftState(next);
    if (scope!==null) {
      const changed = hasDraftChanges(d,next);
      const ok = changed ? saveManagerDraft(next,baseRevision,scope) : clearManagerDraft(scope);
      warn(ok?'':changed?'Draft changes are in memory only. Switching roles or reloading may lose them.':clearWarning);
    }
    mark(false);
  };

  useEffect(()=>{
    if (d.logistics.revision < baseRevision) {
      if (scope!==null && !clearManagerDraft(scope)) warn(clearWarning);
      setBaseRevision(d.logistics.revision);
      setDraftState(draftFromDay(d));
      setStaleRev(null);
      mark(false);
    } else if (d.logistics.revision > baseRevision) {
      if (dirty) {
        setStaleRev(d.logistics.revision);
      } else {
        if (scope!==null && !clearManagerDraft(scope)) warn(clearWarning);
        setBaseRevision(d.logistics.revision);
        setDraftState(draftFromDay(d));
        setStaleRev(null);
      }
    }
  },[d,baseRevision,dirty,scope]);

  const unseen = d.roster.filter(p=>!familyFor(d,p.number).ack);
  const publish = () => {
    if (!dirty) return;
    const disk = saveNotice ? storedPublishedRevision() : undefined;
    const result = publishManagerDraftChecked(d,draft,baseRevision,Math.max(d.logistics.revision,disk??0));
    if (!result.ok) {
      if (result.reason==='stale') setStaleRev(result.currentRevision);
      return;
    }
    if (saveNotice && !saveNotice(result.day)) {
      warn('Could not publish. The family notice is unchanged. Keep this view open and check browser storage before retrying.');
      return;
    }
    warn(scope!==null && !clearManagerDraft(scope)?clearWarning:'');
    setBaseRevision(result.day.logistics.revision);
    setStaleRev(null);
    change(result.day);
    mark(true);
  };
  const discard = () => {
    // The stale check can see storage ahead of the mounted practice. Never
    // dismiss that warning or clear the draft using an older in-memory notice.
    const latest = staleRev!==null && reloadNotice ? reloadNotice(staleRev) : d;
    if (!latest || (staleRev!==null && latest.logistics.revision<staleRev)) {
      warn('Could not load the latest notice. Your draft is still here. Check browser storage and try again.');
      return;
    }
    warn(scope!==null && !clearManagerDraft(scope)?clearWarning:'');
    setBaseRevision(latest.logistics.revision);
    setDraftState(draftFromDay(latest));
    setStaleRev(null);
    mark(false);
  };
  return <section>
    <div className="hub-line"><h2>Family update</h2><small>{d.roster.length-unseen.length} of {d.roster.length} acknowledged</small></div>
    {warning&&<p role="alert">{warning}</p>}
    {staleRev!==null && <div className="fc-cancelled-banner" role="alert">
      <strong>Publish blocked — a newer update (Rev {staleRev}) was published</strong>
      <p>Your draft started from Rev {baseRevision}. Reloading discards this draft and opens the latest notice.</p>
      <button type="button" onClick={discard}>Reload latest notice</button>
    </div>}
    {dirty && staleRev===null && <div className="fc-draft-banner" role="status">
      <strong>Draft — not sent to families yet</strong>
      <small>Timing, location, notice, and cancellation edits stay private until you publish.</small>
    </div>}
    {d.logistics.cancelled && !draft.cancelled && <div className="fc-draft-banner" role="status">
      <strong>Restoring practice in draft</strong>
      <small>Publish to notify families that practice is back on the schedule.</small>
    </div>}
    {d.logistics.cancelled && draft.cancelled && <div className="fc-cancelled-banner" role="status">
      <strong>Practice is currently cancelled for families</strong>
      <p>Use “Undo cancellation” below to restore the active practice schedule.</p>
    </div>}
    <div className="fc-fields">
      <label>Location<select value={draft.place} onChange={e=>updateDraft(prev=>({...prev,place:Number(e.target.value)}))}>
        {locations.map((title,i)=><option key={i} value={i}>{title}</option>)}
      </select></label>
      <label>Notice<select value={draft.message} onChange={e=>updateDraft(prev=>({...prev,message:e.target.value}))}>
        {notices.map(([name,note])=><option key={name} value={note}>{name}</option>)}
      </select></label>
    </div>
    <div className="fc-timing" aria-label="Pickup timing draft">
      <div>
        <small>Draft pickup time</small>
        <strong>{clockText(draft.duration)} ({draft.duration} min)</strong>
      </div>
      <div className="fc-timing-actions">
        <button type="button" disabled={draft.duration<=MIN_PRACTICE_MINS}
          onClick={()=>updateDraft(prev=>adjustDraftDuration(prev,-5))}>−5 min</button>
        <button type="button" disabled={draft.duration>=MAX_PRACTICE_MINS}
          onClick={()=>updateDraft(prev=>adjustDraftDuration(prev,5))}>+5 min</button>
        {draft.cancelled ?
          <button type="button" onClick={()=>updateDraft(prev=>({...prev,cancelled:false}))}>Undo cancellation</button> :
          <button type="button" onClick={()=>updateDraft(prev=>({...prev,cancelled:true}))}>Cancel practice</button>}
      </div>
    </div>
    <div className="fc-preview">
      <small><MessageCircle aria-hidden/> {dirty ? 'Preview for all families (unsent draft)' : 'Current family notice (Rev '+d.logistics.revision+')'}</small>
      <strong>{draft.cancelled ? 'CANCELLED · ' : ''}{locations[draft.place]} · {clockText(0)} – {clockText(draft.duration)}</strong>
      <p>{draft.cancelled ? 'Practice cancelled. No attendance or pickup is needed.' : 'Pickup at the '+pickupPoint(draft.place).toLowerCase()+'. '+draft.message}</p>
    </div>
    <div className="hub-line fc-actions">
      <button className="hub-primary" disabled={!dirty || staleRev!==null} onClick={publish}>Publish update to families</button>
      {dirty && staleRev===null && <button type="button" onClick={discard}>Discard draft</button>}
    </div>
    <small role="status">{dirty ?
      'Publishing sends one combined update (calendar SEQUENCE +1) and asks every family to acknowledge.' :
      posted ? 'Published in this demo. Families can review the updated schedule and calendar file now.' :
      'Edit location, notice, pickup time (+5/−5 min), or cancellation to stage a private draft.'}</small>
    {unseen.length>0 && <details className="fc-receipts">
      <summary>Waiting for acknowledgment ({unseen.length})</summary>
      <ul>{unseen.map(p=><li key={p.number}>{p.name}</li>)}</ul>
    </details>}
  </section>;
}

function HouseholdControls({day:d,change}:Props) {
  const [filter,setFilter] = useState<HouseholdFilter>('all');
  const summary = householdSummary(d);
  const cancelled = !!d.logistics.cancelled;
  const rows = d.roster.filter(p=>{
    const f = familyFor(d,p.number);
    if (filter==='waiting') return !f.ack;
    if (cancelled) return true;
    if (filter==='pending') return p.status==='Pending';
    if (filter==='rides') return f.ride;
    if (filter==='out') return p.status==='Out';
    return true;
  });
  return <section aria-label="24-household controls" className="fc-households">
    <div className="hub-line">
      <h2>24-household controls</h2>
      <small>{summary.total} households</small>
    </div>
    <div className="fc-stats">
      <span><strong>{summary.acknowledged}/{summary.total}</strong> ack</span>
      {!cancelled && <>
        <span><strong>{summary.going+summary.late}</strong> going/late</span>
        <span><strong>{summary.pending}</strong> pending</span>
        <span><strong>{summary.out}</strong> out</span>
        <span><strong>{summary.rideRequests}</strong> rides ({summary.ridesReviewed} rev)</span>
      </>}
      <span><strong>{summary.calendarRequested}</strong> {summary.calendarRequested===1?'calendar request':'calendar requests'}</span>
    </div>
    <div className="fc-filters" role="group" aria-label="Filter synthetic households">
      {([
        ['all','All 24 ('+summary.total+')'],
        ['waiting','Waiting ack ('+summary.waitingAck+')'],
        ['pending','Pending RSVP ('+summary.pending+')'],
        ['rides','Ride requests ('+summary.rideRequests+')'],
        ['out','Out ('+summary.out+')'],
      ] as [HouseholdFilter,string][]).filter(([key])=>!cancelled||key==='all'||key==='waiting').map(([key,label])=>
        <button key={key} type="button" aria-pressed={filter===key} onClick={()=>setFilter(key)}>{label}</button>
      )}
    </div>
    <ul className="fc-household-list">
      {rows.map(p=>{
        const f = familyFor(d,p.number);
        return <li key={p.number} className="fc-household-row">
          <div>
            <strong>#{p.number} {p.name}</strong>
            <small>{!cancelled && <>RSVP {p.status} · </>}{f.ack ? 'Ack’d' : 'Unack’d'}
              {!cancelled && f.ride && (f.reviewed ? ' · Ride reviewed' : ' · Ride waiting')}
              {f.calendarState==='requested' ? ' · Calendar requested' : f.calendarState==='stale' ? ' · Calendar out of date' : ''}</small>
          </div>
          {!cancelled && f.ride && <button type="button" aria-pressed={f.reviewed} onClick={()=>change(reviewRide(d,p.number))}>
            {f.reviewed ? 'Reviewed' : 'Review ride'}
          </button>}
        </li>;
      })}
      {!rows.length && <li className="fc-household-empty">No households match this filter.</li>}
    </ul>
    <small className="fc-limits">Offline synthetic demo · 24 sample households · Local browser session only — no SMS, email, or automatic calendar sync.</small>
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

export function Manager({day:d,change,practiceId,saveNotice,reloadNotice}:ManagerProps) {
  const waiting = d.roster.filter(p=>p.status==='Pending');
  const late = d.roster.filter(p=>p.status==='Late');
  const checked = d.tasks.filter(Boolean).length;
  return <div className="hub-grid fc">
    <div className="hub-wide fc-column">
      <NoticeEditor key={practiceId ?? 'default'} day={d} change={change} practiceId={practiceId}
        saveNotice={saveNotice} reloadNotice={reloadNotice}/>
      {!d.logistics.cancelled && <Requests day={d} change={change}/>}
      <HouseholdControls key={d.logistics.cancelled?"cancelled":"scheduled"} day={d} change={change}/>
    </div>
    <div className="hub-narrow">
      {d.logistics.cancelled ? <section>
        <h2>Attendance paused</h2>
        <p>Previous responses and ride requests are kept. If you restore practice, review rides again.</p>
      </section> : (
        <section>
          <div className="hub-line"><h2>{going(d)} expected</h2><small>{d.roster.length} players</small></div>
          <p>{late.length ? 'Includes '+late.length+' arriving late.' : 'No late arrivals expected.'} {d.roster.length-going(d)-waiting.length} out.</p>
          {!!late.length && <small>Arriving late · {late.map(p=>p.name).join(', ')}</small>}
          <div className="fc-wait">
            <strong>{waiting.length ? waiting.length+' awaiting RSVP' : 'All families responded'}</strong>
            {!!waiting.length && <p>{waiting.map(p=>p.name).join(', ')}</p>}
          </div>
        </section>
      )}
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
