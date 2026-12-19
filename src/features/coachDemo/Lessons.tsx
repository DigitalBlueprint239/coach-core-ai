import React,{useState} from 'react';
import {ArrowRight,Check,ChevronRight,RotateCcw,UsersRound} from 'lucide-react';
import {current,focus,type Day} from './practice';
import type {Rep} from '../playbook2/v4/scene/pairSignals';
import {chooseAthlete,coach,issue,lesson,levels,needsReview,observations,
  observe,observePlayer,status,targets,undoIssue,type Assignment,type Audience} from './training';
import {checkFor,suggested,topics} from './lessonTopics';
import {groups} from './FieldSheet';
import {GameFilm} from './GameFilm';
import {canReviewFilm,filmReady,filmStatus} from './filmReadiness';
import {draftFor,changedAnswer,type Drafts,type ReplyDraft,type AssignmentDraft} from './coachDesk';

type Shared={day:Day;change:(d:Day)=>void};
export function History({day,staff=false}:{day:Day;staff?:boolean}){
  const past=day.journal[day.selected].slice(1);
  if(!past.length)return null;
  return <details className="dev-history">
    <summary>Earlier assignments ({past.length})</summary>
    {past.map(a=><div key={a.edition}>
      <div className="hub-line"><strong>{focus[a.rep].title}</strong><small>Assignment {a.edition} · {a.level}</small></div>
      <p>{a.reply===undefined?'No answer':(checkFor(a.rep,a.level)?.answers?.[a.reply]||'Answer saved')+' · '+a.attempts.length+' attempt'+(a.attempts.length===1?'':'s')}</p>
      {a.question&&<p>{a.question}</p>}{a.hint&&<p>Coach hint · {a.hint}</p>}{a.feedback&&<blockquote>{a.feedback}</blockquote>}
      {a.moment!==undefined&&<p>Replay · {topics[a.rep].moments[a.moment][1]}</p>}
      {staff&&a.field&&<p>Practice observation · {a.fieldHistory?.join(' → ')||a.field}</p>}
    </div>)}
  </details>;
}
type Mark={cue?:number;removeCue:()=>void};
type Writing={
  draft?:ReplyDraft;editDraft:(draft?:ReplyDraft)=>void;saved:boolean;
};
function Review({day:d,change,a,cue,removeCue,draft,editDraft,saved}:{a:Assignment}&Mark&Shared&Writing){
  const ready=filmReady(a);
  const note=draft?.note??(ready?suggested(a):''),share=draft?.share??!!a.shared;
  const changed=draft&&changedAnswer(d,draft);
  const [discarded,remember]=useState<ReplyDraft>();
  const write=(text:string,home:boolean)=>{
    // A new answer should not silently become the target of an older reply.
    remember(undefined);
    editDraft(draft?{...draft,note:text,share:home}:draftFor(d,text,home,cue));
  };
  const q=checkFor(a.rep,a.level);
  const n=a.edition;
  const name=current(d).name.split(' ')[0];
  return <div className="coach-review">
    <div className="hub-line"><h2>{name}’s answer</h2>
      <small className={canReviewFilm(a)?'dev-attention':'dev-done'}>{filmStatus(a)}</small></div>
    {a.question&&<blockquote>{a.question}</blockquote>}
    {a.reply!==undefined&&ready&&<>
      <p>{q.question}</p>
      <strong>{q.answers[a.reply]} · {a.reply===q.correct?'Correct':'Review together'}</strong>
      <small>{a.attempts.length===1?'First attempt':a.attempts.length+' attempts'}{a.reflection?' · '+a.reflection:''}</small>
    </>}
    {!ready&&a.reply!==undefined&&<p>Earlier answer · {q?.answers?.[a.reply]||'Saved'}</p>}
    {a.feedback?<><blockquote>{a.feedback}</blockquote>
      <small role="status">{a.read?'Read by '+name:'Waiting for '+name+' to read'}{a.shared?(a.discussed?' · Discussed at home':' · Home question shared'):''}</small>
      {a.moment!==undefined&&<small>Saved to Practice · {topics[a.rep].moments[a.moment][1]}</small>}
      <h3>At practice</h3>
      <p>{topics[a.rep].next}</p>
      {!current(d).present&&current(d).status==='Out'?<small>Marked out. Check the player in to record a rep.</small>:
      <div className="hub-tabs">{observations.map(v=><button key={v} aria-pressed={a.field===v}
        onClick={()=>change(observe(d,n,v))}>{v}</button>)}</div>}
      <small role="status">{a.field?'Observation saved · '+a.field:'Record what you saw on the field.'}</small>
      {!!a.fieldHistory?.length&&<button className="hub-link" onClick={()=>change(observePlayer(d,d.selected,n,'Undo'))}><RotateCcw/>Undo last observation</button>}
    </>:!ready?<div>
      {a.hint&&<blockquote>Coach hint · {a.hint}</blockquote>}
      {draft&&<p>Unsent note · {draft.note}</p>}
    </div>:<>
      {cue!==undefined?<div className="saved-moment">
        <div className="hub-line"><strong>Include replay · {topics[a.rep].moments[cue][1]}</strong>
          <button className="hub-link" onClick={removeCue}>Remove</button></div>
        <small role="status">{name} can replay this moment at half speed.{a.reply!==undefined?' Sending feedback adds a check to Practice.':''}</small>
      </div>:<><small className="wide-help">Choose a pause point on the clip to include a replay.</small><a className="clip-jump" href="#desk-film">Choose a replay on the clip <ArrowRight/></a></>}
      <label>Feedback for {name}
        <textarea value={note} rows={3} maxLength={220} onChange={e=>write(e.target.value,share)}/></label>
      {a.reply===undefined&&<small>Your hint will leave the question open so {name} can answer.</small>}
      <label className="hub-check"><input type="checkbox" checked={share} onChange={e=>write(note,e.target.checked)}/>Include a separate question for home</label>
      {share&&<div className="coach-home"><small>Only this question goes to the family</small><p>{topics[a.rep].home}</p></div>}
      {changed&&<div className="selection-notice" role="alert"><p>{name} updated this reply. Check your note before sharing it.</p>
        <button onClick={()=>editDraft(draftFor(d,note,share,cue))}>I checked the new reply</button></div>}
      {draft&&<div className="hub-line draft-state"><small role="status">{saved?'Draft saved in this tab':'Draft in memory'} · Unsent</small>
        <button className="hub-link" onClick={()=>{remember(draft);editDraft();}}>Discard draft</button></div>}
      {!draft&&discarded&&<button className="hub-link" onClick={()=>{editDraft(discarded);remember(undefined);}}><RotateCcw/>Restore draft</button>}
      <button className="hub-primary" disabled={!note.trim()||changed} onClick={()=>change(coach(d,n,note,share,cue))}>
        {a.reply===undefined?'Send hint to':'Send feedback to'} {name}
      </button>
    </>}
  </div>;
}
export function AthletePicker({day,change}:Shared){
  return <select id="desk-player" aria-label="Focus player" value={day.selected}
    onChange={e=>{
      change(chooseAthlete(day,Number(e.target.value)));
      // A new student resets the form. Retain keyboard focus on the replacement picker.
      requestAnimationFrame(()=>document.getElementById('desk-player')?.focus({preventScroll:true}));
    }}>
    {day.roster.map(p=><option key={p.number} value={p.number}>#{p.number} {p.name} · {p.pos}</option>)}
  </select>;
}
type LessonProps={
  rep:Rep;asPlayer?:()=>void;review:boolean;reassign:()=>void;
  drafts:Drafts;editDraft:(draft?:ReplyDraft)=>void;saved:boolean;
  plan?:AssignmentDraft;editPlan:(plan?:AssignmentDraft)=>void;
  next?:{name:string;open:()=>void};
}&Shared;
export function CoachLesson(props:LessonProps){
  const {day,review,rep,drafts,editDraft,plan,editPlan}=props;
  const a=lesson(day),draft=drafts[day.selected];
  const cue=review?(draft?draft.cue:a.moment):plan?.cue;
  const canMark=review?canReviewFilm(a):filmReady({rep,level:plan?.level??a.level});
  const mark=(index?:number)=>{
    if(!canMark)return;
    if(review){
      editDraft(draft?{...draft,cue:index}:draftFor(day,suggested(a),!!a.shared,index));
    }else{
      editPlan({number:day.selected,edition:a.edition,level:a.level,audience:'individual',rep,...plan,cue:index});
    }
  };
  const form=<Composer key={day.selected} {...props} cue={cue} removeCue={()=>mark()}/>;
  return <div className={'film-grid teaching coach-teach'+(review?'':' assigning')}>
    {form}
    <div key="study" className="desk-film" id="desk-film" tabIndex={-1}>
      <GameFilm rep={review?a.rep:rep} onCue={canMark?mark:undefined}
        replay={review?a.moment??a.startAt:plan?.cue}/>
      <a className="clip-jump" href="#desk-form">{review?'Back to feedback':'Back to assignment'} <ArrowRight/></a>
    </div>
  </div>;
}
function Composer({day:d,change,rep,asPlayer,review,reassign,cue,removeCue,drafts,editDraft,saved,editPlan,plan,next}:LessonProps&Mark){
  const a=lesson(d),student=current(d),first=student.name.split(' ')[0];
  const level=plan?.level??a.level,audience=plan?.audience??'individual';
  const ready=filmReady(review?a:{rep,level});
  const [confirm,show]=useState(false);
  const [last,save]=useState<{issued:Day;numbers:number[];before?:AssignmentDraft}>();
  const list=targets(d,audience);
  const editing=rep!==a.rep||level!==a.level||audience!=='individual';
  const old=list.filter(p=>canReviewFilm(lesson(d,p.number))).length;
  const unsent=list.filter(p=>drafts[p.number]).length;
  const prepare=(values:Partial<AssignmentDraft>)=>{
    show(false);
    editPlan({number:d.selected,edition:a.edition,rep,level,audience,cue,...values});
  };
  const send=()=>{
    if(review||!filmReady({rep,level}))return;
    if(!confirm&&(old||list.length>1)){show(true);return;}
    const issued=issue(d,rep,level,audience,cue);
    change(issued);
    save({issued,before:plan,numbers:list.map(p=>p.number)});
    show(false);editPlan();
    requestAnimationFrame(()=>document.getElementById('assigned-receipt')?.focus());
  };
  const picker=<AthletePicker day={d} change={day=>{
    change(day);
    if(!review&&day.selected!==d.selected){
      const active=lesson(day);
      editPlan({rep,number:day.selected,edition:active.edition,level:active.level,audience:'individual',cue});
    }
  }}/>;
  if(!review&&last&&lesson(last.issued)===a){
    const count=last.numbers.length;
    const recipients=count===1?student.name+' only':count===d.roster.length?'all '+count+' players':count+' players in the '+student.pos+' group';
    const undo=()=>{
      change(undoIssue(d,last.issued,last.numbers));editPlan(last.before);save(undefined);
      requestAnimationFrame(()=>document.getElementById('desk-player')?.focus());
    };
    return <section className="compose" tabIndex={-1} id="desk-form">
      <div className="assigned-done">
        <div role="status" tabIndex={-1} id="assigned-receipt">
          <h2><Check aria-hidden="true"/>Clip assigned</h2>
          <strong>{focus[a.rep].title}</strong>
          <p>Assignment {a.edition} ready for {recipients}.</p>
          {a.startAt!==undefined&&<small>Half-speed replay · {topics[a.rep].moments[a.startAt][1]}</small>}
        </div>
        <div className="compose-question"><small>Question for the player</small><p>{checkFor(a.rep,a.level)?.question}</p></div>
        {asPlayer&&<button className="hub-primary" onClick={asPlayer}>View as {first} <ArrowRight/></button>}
        <div className="hub-line">
          <button className="hub-link" onClick={undo}><RotateCcw/>Undo</button>
          {next&&<button className="hub-link" onClick={next.open}>Next reply · {next.name} <ArrowRight/></button>}
        </div>
      </div>
      <details className="assign-more"><summary>Choose another player</summary>{picker}</details>
    </section>;
  }
  return <section className={review?'compose reviewing':'compose'} tabIndex={-1} id="desk-form">
    {!review&&<h2>Who’s watching?</h2>}
    {!review&&<strong className="assign-title">{focus[rep].title}</strong>}
    {picker}
    {!ready&&<p role="status">{review?'Film review paused.':'Assignment paused.'} A clip and a complete question are required.</p>}
    {review?<><div className="hub-line coach-task"><strong>{focus[a.rep].title}</strong>
      <small>RSVP · {student.status}</small></div>
      {ready&&a.hint&&!needsReview(a)&&!a.feedback&&<p role="status">Hint saved. Waiting for {first} to try the question.</p>}
      {a.feedback||needsReview(a)||(!ready&&(a.hint||drafts[d.selected]))?
        <Review day={d} change={change} a={a} cue={cue} removeCue={removeCue} draft={drafts[d.selected]} editDraft={editDraft} saved={saved}/>:
        ready&&<p>{status(a)} · Waiting for {first} to respond.</p>}
      {ready&&!needsReview(a)&&<a className="clip-jump" href="#desk-film">Watch the clip <ArrowRight/></a>}
      {next&&<button className="hub-primary next-reply" onClick={next.open}>Next reply · {next.name}<ArrowRight/></button>}
      {ready&&<button className="hub-link" onClick={reassign}>Set a new assignment <ArrowRight/></button>}
    </>:ready&&<>
      {cue!==undefined&&<div className="selection-notice">
        <div className="hub-line"><strong>Replay · {topics[rep].moments[cue][1]}</strong>
          <button className="hub-link" onClick={removeCue}>Remove</button></div>
        <small>The player can replay this moment at half speed.</small>
      </div>}
      <div className="assignment-picker">
        <label>Teaching level<select value={level} onChange={e=>{prepare({level:e.target.value as typeof level});}}>
          {levels.map(l=><option key={l}>{l}</option>)}</select></label>
        <label>Assign to<select value={audience} onChange={e=>{prepare({audience:e.target.value as Audience});}}>
          <option value="individual">{student.name.split(' ')[0]} only</option>
          <option value="position">{student.pos} group ({targets(d,'position').length})</option>
          <option value="team">All {d.roster.length} players</option>
        </select></label>
      </div>
      <div className="compose-question"><small>Question for the player</small>
        <p>{checkFor(rep,level).question}</p></div>
      {!editing&&!confirm&&<small>{first} already has this clip. Reassign it to start a new attempt.</small>}
      {confirm?<div className="compose-confirm"><p>Start a new assignment for {list.length} player{list.length===1?'':'s'}?
        {old>0?' '+old+' pending review'+(old>1?'s':'')+' will leave your queue.':''} Earlier work stays in each player’s history.</p>
        {unsent>0&&<p role="alert">This replaces {unsent} unsent {unsent===1?'draft':'drafts'}. Cancel to finish the feedback first.</p>}
        <details className="confirm-people"><summary>Check recipients ({list.length})</summary>
          <ul>{list.map(p=><li key={p.number}>#{p.number} {p.name} · {p.pos}</li>)}</ul>
        </details>
        <div className="hub-line"><button onClick={()=>show(false)}>Cancel</button><button className="hub-primary" onClick={send}>Confirm assignment</button></div></div>:
        <button className="hub-primary compose-send" onClick={send}>{editing?'Assign':'Reassign'} to {list.length===1?first:list.length+' players'} <ArrowRight/></button>}
    </>}
    {review&&<>{asPlayer&&<button className="hub-link player-jump" onClick={asPlayer}>View as {first} <ArrowRight/></button>}
      <History day={d} staff/></>}
  </section>;
}

export function ReviewQueue({day:d,focusOn,drafts}:{day:Day;drafts:Drafts;focusOn:(n:number)=>void}){
  const pending=d.roster.filter(p=>canReviewFilm(lesson(d,p.number)));
  const read=d.roster.filter(p=>lesson(d,p.number).feedback);
  const observed=read.filter(p=>lesson(d,p.number).field);
  const [queue,filter]=useState<'review'|'field'|'waiting'|'paused'>('review');
  const open=d.roster.filter(p=>!lesson(d,p.number).feedback);
  const paused=open.filter(p=>!filmReady(lesson(d,p.number)));
  const waiting=open.filter(p=>filmReady(lesson(d,p.number))&&!needsReview(lesson(d,p.number)));
  const field=read.filter(p=>!lesson(d,p.number).field);
  const list=queue==='review'?pending:queue==='field'?field:queue==='paused'?paused:waiting;
  return <div className="hub-wide follow-up"><section className="dev-queue">
    <div className="hub-line"><h2>Player follow-up</h2><small><UsersRound/> {observed.length} of {d.roster.length} observed</small></div>
    <div className="hub-tabs">
      <button aria-pressed={queue==='review'} onClick={()=>filter('review')}>Review {pending.length}</button>
      <button aria-pressed={queue==='field'} onClick={()=>filter('field')}>On field {field.length}</button>
      <button aria-pressed={queue==='waiting'} onClick={()=>filter('waiting')}>Awaiting reply {waiting.length}</button>
      {!!paused.length&&<button aria-pressed={queue==='paused'} onClick={()=>filter('paused')}>Paused {paused.length}</button>}
    </div>
    <div className="dev-rows">
      {queue==='paused'&&<p>These assignments need a clip and a complete question. Earlier answers and requests for help are saved.</p>}
      {!list.length&&<p>{queue==='review'?'No film replies ready for review.':queue==='field'?'No outstanding field observations.':'No active assignments awaiting a reply.'}</p>}
      {list.map(p=>{
        const a=lesson(d,p.number);
        return <button key={p.number} onClick={()=>focusOn(p.number)}>
          <b>{p.number}</b><span>{p.name}<small>{p.pos} · {focus[a.rep].title}</small></span>
          <span className={a.question&&!a.feedback?'dev-attention':''}>{queue!=='paused'&&drafts[p.number]?'Unfinished reply':filmStatus(a)}</span><ChevronRight/>
        </button>;
      })}
    </div>
  </section>
    <section className="dev-groups">
      <details><summary>Film groups</summary>
      <p className="hint">Open a group to see who’s working on the same skill.</p>
      {groups(d).map(row=><details key={row.rep}>
        <summary>{row.title} · {row.group.length} {row.group.length===1?'player':'players'}</summary>
        <p>{row.group.filter(p=>canReviewFilm(lesson(d,p.number))).length} to review · {row.observed} observed · {row.repeat} to revisit</p>
        <div className="hub-tabs">{row.group.map(p=>
          <button key={p.number} onClick={()=>focusOn(p.number)}>#{p.number} {p.name.split(' ')[0]}</button>)}</div>
      </details>)}
    </details></section></div>;
}
