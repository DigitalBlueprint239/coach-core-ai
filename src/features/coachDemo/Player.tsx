import React,{useRef} from 'react';
import {ArrowDown,ArrowRight,Check,RotateCcw} from 'lucide-react';
import {focus,type Day} from './practice';
import {acknowledge,answer,ask,lesson,needsReview,openRep,reflect} from './training';
import {checkFor,topics} from './lessonTopics';
import {History} from './Lessons';
import {PlaybackHelp} from './Oversight';
import {GameFilm,FilmCredit,filmAvailable} from './GameFilm';
import {filmReady} from './filmReadiness';
import './player.css';

type Shared={day:Day;change:(d:Day)=>void};
export function Player({day:d,change,moveOn}:Shared&{moveOn?:()=>void}){
  const a=lesson(d),n=a.edition,q=checkFor(a.rep,a.level) as ReturnType<typeof checkFor>|undefined;
  // Practice help is separate from a film answer and cannot unlock the clip or retry.
  const hasQuestion=!!q?.question?.trim()&&!!q.answers?.length;
  const paused=!filmReady(a);
  const correct=a.reply===q?.correct;
  const help=['Can we slow it down?','Can you show me at practice?','Which player should I watch?'];
  const retry=useRef<()=>void>(null);
  const target=useRef<HTMLButtonElement>(null);
  const result=useRef<HTMLDivElement>(null);
  const selectedQuestion=useRef<HTMLButtonElement>(null);
  const prompt=<div className="player-prompt">
    <div className="hub-line">
      <small>Assignment {n} · {a.level}</small>
      {!a.feedback&&!paused&&<button className="hub-link" onClick={()=>{
        target.current?.focus({preventScroll:true});
        target.current?.scrollIntoView({block:'center'});
      }}>Answer question <ArrowDown aria-hidden/></button>}
    </div>
    {a.feedback?<div className="reply">
      <h2>From Coach Rivera</h2>
      <blockquote>{a.feedback}</blockquote>
      <div role="status"><button className={a.read?'hub-link dev-done':'hub-primary'}
        aria-disabled={!!a.read} onClick={()=>{if(!a.read)change(acknowledge(d,n));}}>
        {a.read?<><Check aria-hidden/> Coach knows you’ve read this.</>:'I’ve read this'}</button></div>
    </div>:paused?<div className="player-paused" role="status" aria-label="Film question paused">
      <h2>{hasQuestion?'Film question paused':'No question yet'}</h2>
      <p>{hasQuestion
        ?'This film is unavailable or the question is incomplete. You can still ask for a walkthrough at practice.'
        :'No question is attached to this assignment yet. Nothing to answer here. Ask Coach Rivera at practice.'}</p>
      {a.hint&&<blockquote>Coach Rivera · {a.hint}</blockquote>}
    </div>:<>
      <h2 id="assignment-prompt">{q!.question}</h2>
      {a.hint&&<blockquote>Coach Rivera · {a.hint}</blockquote>}
    </>}
    {paused&&!a.feedback&&<div className="player-paused-record">
      {a.reply!==undefined&&<p>Your earlier answer is still saved.</p>}
      {a.question?<p role="status">Coach Rivera can see your question · {a.question}</p>:
        <button type="button" className="hub-primary" onClick={()=>change(ask(d,n,'Can you show me at practice?'))}>
          Ask coach for a walkthrough at practice
        </button>}
    </div>}
  </div>;
  return <div className="film-grid teaching player-room">
    <GameFilm rep={a.rep} replay={a.moment??a.startAt} learner={{prompt,retry}}
      onWatch={()=>{if(!a.opened)change(openRep(d,n));}}/>
    <section className="player-check">
      {a.feedback?<div className="player-next">
        <h2>Next time on the field</h2>
        <p>{a.feedback.includes(topics[a.rep].next)?'Try the same read without a hint. Ask your coach to watch.':topics[a.rep].next}</p>
        {a.field&&<p>Practice observation · {a.field}</p>}
        {a.shared&&<><h3>At home</h3><p>{topics[a.rep].home}</p>{a.discussed&&<small>Family marked this as discussed.</small>}</>}
        {a.reply!==undefined&&hasQuestion&&q&&<details>
          <summary>Your answer</summary>
          <p>{q.question}</p>
          <strong>{q.answers[a.reply]} · {correct?'Correct':'Review with coach'}</strong>
          <p>{topics[a.rep].why}</p>
        </details>}
      </div>:!paused&&q&&<>
        <div className="hub-line player-label"><h2>Your answer</h2><small>Visible to Coach Rivera</small></div>
        <div className="hub-answers" role="group" aria-labelledby="assignment-prompt">
          {q.answers.map((text,i)=><button key={text} aria-pressed={a.reply===i}
            ref={(a.reply??0)===i?target:undefined}
            onClick={()=>{
              change(answer(d,n,i));
              requestAnimationFrame(()=>result.current?.scrollIntoView({block:'nearest'}));
            }}><b aria-hidden="true">{String.fromCharCode(65+i)}</b><span>{text}</span>
            {a.reply===i&&correct&&<Check aria-hidden/>}</button>)}
        </div>
        <div ref={result} className="player-result">
          <div role="status">{a.reply!==undefined&&<div className="response-note">
            <strong className={correct?'dev-done':'dev-attention'}>{correct?'Correct':'Try again'} · Attempt {a.attempts.length}</strong>
            <p>{correct?topics[a.rep].why:focus[a.rep].cue}</p>
            <small><Check aria-hidden/> Answer saved for Coach Rivera.</small>
          </div>}</div>
          {a.reply!==undefined&&!correct&&<button className="hub-primary" onClick={()=>retry.current?.()}>
            <RotateCcw aria-hidden/>Watch again at half speed</button>}
        </div>
        <div className="player-help" role="group" aria-labelledby="player-help-title">
          <div className="hub-line">
            <h3 id="player-help-title">Ask for help</h3>
            {a.question&&<button className="hub-link" aria-label="Undo question" onClick={()=>{
              selectedQuestion.current?.focus();
              change(ask(d,n));
            }}><RotateCcw aria-hidden/> Undo</button>}
          </div>
          <small role="status">{a.question?'Coach Rivera can see your question.':'Choose one question for Coach Rivera.'}</small>
          {help.map(text=><button key={text} aria-pressed={text===a.question}
            ref={text===a.question?selectedQuestion:undefined}
            onClick={()=>change(ask(d,n,text===a.question?undefined:text))}>
            {text}{text===a.question&&<Check aria-hidden/>}
          </button>)}
        </div>
        {a.reply!==undefined&&<><h3 id="player-confidence">How does it feel? <span>(optional)</span></h3>
        <div className="hub-tabs" role="group" aria-labelledby="player-confidence">
          {['I can explain it','Still learning'].map(text=><button key={text} aria-pressed={text===a.reflection} onClick={()=>change(reflect(d,n,text))}>{text}</button>)}
        </div></>}
      </>}
      <History day={d}/>
      <PlaybackHelp day={d} change={change}/>
      {moveOn&&(needsReview(a)||a.shared)&&<div className="player-demo">
        <small>Continue the demo</small>
        <button className="demo-transition" onClick={moveOn}>
          {needsReview(a)?'See the coach’s review queue':'See the family question'} <ArrowRight aria-hidden/></button>
      </div>}
    </section>
    {filmAvailable(a.rep)&&<FilmCredit rep={a.rep} showTeams/>}
  </div>;
}
