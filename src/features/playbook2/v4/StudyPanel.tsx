import {checks,readPrompt} from './scene/fiveGaze';
import {defensiveLook} from './defensiveLook';
import {callName} from '../../../football-core/callRules';
import {frontName} from '../../../football-core/defense';
import {roleCue} from '../../../football-core/playDocumentV4';
import {allFilmJobs} from '../../../football-core/filmJobs';
import {dlTechniques,type DlTechnique,type TechniqueStyle} from '../../../football-core/dlTechniques';
import {JobNotes} from './FilmLesson';
import React from 'react';
import type {PlayDocV4} from '../../../football-core';
import type {Rehearsal} from '../../../football-core/zoneRehearsal';
import {teachingMotion, type TeachingMotion} from '../../../football-core/teachingMotion';
import {RehearsalField} from './RehearsalField';
import {coverName,ENGINE,isCalledRun,possession,rolePhase,scenarios} from './executionStudy';

type Variant=ReturnType<typeof scenarios>[number];
type Props={
  play:PlayDocV4; model:Rehearsal; time:number; motion:TeachingMotion;
  selected:string; focus:(id:string)=>void; defense:string; pickDefense:(id:string)=>void;
  comparing:boolean; variants:Variant[]; variant?:Variant; choose:(id:string)=>void;
  events:Rehearsal['events']; index:number; seek:(t:number)=>void;
  pin?:()=>void; lessonJump?:number; loading?:boolean; pinError?:string; children:React.ReactNode;
  techniques?:readonly DlTechnique[]; techniqueStyle?:TechniqueStyle;
};
function snapCue(technique?:DlTechnique) {
  return technique && <p className="study-status" data-snap-defender={technique.id}>
    <b>At the snap · {technique.code}</b> · {technique.description}
  </p>;
}
function explanation(play:PlayDocV4,model:Rehearsal,t:number){
  const f=model.finish;
  const scan=readPrompt(play,model,t);
  if(scan)return scan.detail;
  if(checks(model)&&t<.3)return 'Watch the snap and the first route.';
  if(!f)return model.pass?.heldReason??'No modeled finish.';
  const role=(id?:string)=>play.players.find(p=>p.id===id)?.role;
  const key=play.defense?.defenders.find(d=>d.id===f.keyId)?.role;
  if(t>=f.whistle)return model.events.at(-1)?.detail+' Whistle at '+f.whistle.toFixed(2)+' s.';
  if(t>=f.arrival)return f.result==='incomplete'?'No control at the catch point.':
    role(f.targetId)+' has the ball at '+f.arrival.toFixed(2)+' s.';
  if(t>=f.release)return 'Release to '+role(f.targetId)+' at '+f.release.toFixed(2)+' s.';
  if(t>=f.readAt)return f.reason;
  return f.kind==='run'?'Watch the first step and exchange.':'Read at '+f.readAt.toFixed(2)+' s'+(key?' · Watch '+key:'');
}
function defenseCue(role:string,play:PlayDocV4,model:Rehearsal){
  if(model.zone)return 'The front and second level follow the run example. Coverage rules for a pass do not run here.';
  if(isCalledRun(model))return 'Check the run fit against the called blocks, then close to the ball.';
  if(!model.pass)return 'Only the saved alignment is available.';
  if(/^(NT|DT-S|DE-S|DE-W|DT-W|NG-S|NG-W|JACK)$/.test(role))return 'Follow the rush track against the called protection.';
  const shell=play.defense?.rotation??play.defense?.coverageId;
  if(shell==='cover-0'||shell==='cover-1')return 'Eligible man keys trail their route with a cushion. Unpaired defenders use help landmarks.';
  return 'Watch the drop relative to the receiver. This shell uses landmarks with limited route adjustment. Full match rules are outside this example.';
}

export function StudyPanel({play,model,time,motion,selected,focus,defense,pickDefense,comparing,variants,variant,choose,events,index,seek,pin,lessonJump,loading,pinError,children,techniques,techniqueStyle}:Props){
  const selector=React.useRef<HTMLSelectElement>(null);
  React.useLayoutEffect(()=>{
    if(!lessonJump)return;
    selector.current?.focus({preventScroll:true});
    selector.current?.closest('section')?.scrollIntoView?.({block:'center'});
  },[lessonJump]);
  const event=events[index];
  const defender=play.defense?.defenders.find(d=>d.id===defense);
  const technique=techniques?.find(t=>t.id===defender?.id);
  const player=play.players.find(p=>p.id===selected);
  const block=motion.contacts.find(c=>c.weight>.1&&(defender?c.defenseId===defense:c.offenseId===selected));
  const other=block&&(defender?play.players.find(p=>p.id===block.offenseId):play.defense?.defenders.find(p=>p.id===block.defenseId));
  const job=model.jobs[selected];
  const card=React.useMemo(()=>allFilmJobs(play,model).find(r=>r.side===(defense?'defense':'offense')&&r.id===(defense||selected)),[play,model,defense,selected]);
  const wording=roleCue(play,defender?'defense':'offense',defender?.id??selected);
  const ball=possession(model,time);
  const carrier=play.players.find(p=>p.id===ball.holder);
  const scan=readPrompt(play,model,time);
  const readKey=!checks(model)&&model.finish?.kind==='pass'&&model.finish.keyId?play.defense?.defenders.find(d=>d.id===model.finish!.keyId)?.role:undefined;
  const changesFront=variant&&variant.play.defense?.frontId!==play.defense?.frontId;
  const changesCall=variant&&variant.play.defense?.packageId!==play.defense?.packageId;
  const lookLabel=defensiveLook;
  const caption=(p:PlayDocV4)=>changesCall?callName(p.defense?.packageId):changesFront?frontName(p.defense?.frontId):coverName(p);
  // Compare like roles on the two sheets. A new front can reuse an id for
  // different personnel, or omit this role entirely.
  const alternateTechniques=React.useMemo(()=>techniques&&variant?
    dlTechniques(variant.play,techniqueStyle):undefined,[techniques,variant,techniqueStyle]);
  const alternateJob=React.useMemo(()=>variant&&defender?
    allFilmJobs(variant.play,variant.model).find(row=>row.side==='defense'&&row.label===defender.role):undefined,
    [variant,defender]);
  const assignment=(m:Rehearsal)=>{
    const job=m.jobs[selected];
    return job?.title===job?.detail?job.title:[job?.title,job?.detail].filter(Boolean).join(' · ');
  };
  const t=variant?Math.min(time,variant.model.duration):time;
  const variantMotion=variant?(variant.model.liveMotion?variant.model.liveMotion(t):teachingMotion(variant.play,variant.model,t,true)):undefined;
  const point=defender?(motion.defense[defense]??defender.at):model.sample(time).positions[selected];
  const moment=<label>Jump to a moment
    <select value={index} onChange={e=>seek(events[Number(e.target.value)].t)}>
      {events.map((e,i)=><option key={e.t} value={i}>{e.label} · {e.t.toFixed(2)} s</option>)}
    </select>
  </label>;
  const playerChoice=<label>Inspect a player
    <select ref={selector} value={defender?'d/'+defense:'o/'+selected} onChange={e=>{
      const v=e.target.value;
      if(v.startsWith('d/'))pickDefense(v.slice(2));else focus(v.slice(2));
    }}>
      <optgroup label="Offense">{play.players.map(p=><option key={p.id} value={'o/'+p.id}>{p.role}{p.label!==p.role&&p.label?' · '+p.label:''}</option>)}</optgroup>
      <optgroup label="Defense">{play.defense?.defenders.map(d=><option key={d.id} value={'d/'+d.id}>{d.role} · Defense</option>)}</optgroup>
    </select>
  </label>;
  const add=pin&&card&&(job||defender)&&card.job!=='Coach Choice Needed'?<>
    <p className="ccr-draft-note">Draft only. Approve for a named player in Practice.</p>
    <button type="button" className="ccr-primary" disabled={loading} onClick={pin}>Add moment to practice</button>
  </>:null;
  return <aside className="ccr-side study-panel" aria-label={comparing?'Compare defensive looks':'Assignment inspector'}>
    {lessonJump!==undefined&&<section className="ccr-lesson-controls">
      {playerChoice}
      {moment}
      <p className="study-status">{defender?.role??player?.role} · {time.toFixed(2)} s · {card?.job??'Check assignment'}</p>
      {add??<p role="status">Review this assignment or choose another player.</p>}
      {pinError&&<p role="alert">{pinError}</p>}
    </section>}
    <section>
      {lessonJump===undefined&&moment}
      <p>{event?.detail??model.pass?.heldReason??''}</p>
      <p className="study-status" data-clock={time.toFixed(2)}>Clock · {time.toFixed(2)} s · Ball · {ball.phase}{carrier&&' · '+carrier.role}{readKey&&' · Read key · '+readKey}{scan&&' · '+scan.label}</p>
    </section>
    {comparing?<section>
      {variant?<>
        {play.concept?.id==='custom-pass@1'&&<p>Same QB order against the other coverage. This preview leaves your saved call unchanged.</p>}
        <label>Compare {lookLabel(play)} with
          <select aria-label="Alternate coverage" value={variant.id} onChange={e=>choose(e.target.value)}>
            {variants.map(v=><option key={v.id} value={v.id}>{v.id.startsWith('call/')?callName(v.play.defense?.packageId):v.play.defense?.frontId===play.defense?.frontId?coverName(v.play):lookLabel(v.play)}</option>)}
          </select>
        </label>
        <div className="study-alternate" data-time={t}>
          <RehearsalField play={variant.play} model={variant.model} motion={variantMotion!} time={t}
            techniques={t<=0?alternateTechniques:undefined}
            frame={variant.model.sample(t)} target={alternateJob?.label} selected={selected} onSelect={focus} hidePaths={false} box={false}/>
        </div>
        <p><b>{lookLabel(play)}</b> · {explanation(play,model,time)}</p>
        <p><b>{lookLabel(variant.play)}</b> · {explanation(variant.play,variant.model,t)}</p>
        {defender&&card?<div data-compare-role={defender.role}>
          <p><b>{card.label} · {caption(play)}</b> {card.job} · {card.first}</p>
          {snapCue(technique)}
          <p><b>{card.label} · {caption(variant.play)}</b> {alternateJob?alternateJob.job+' · '+alternateJob.first:'This front uses different personnel.'}</p>
          {snapCue(alternateTechniques?.find(t=>t.role===defender.role))}
        </div>:(changesFront||changesCall)&&player&&<div data-compare-role={player.role}>
          <p><b>{player.role} · {caption(play)}</b> {assignment(model)}</p>
          <p><b>{player.role} · {caption(variant.play)}</b> {assignment(variant.model)}</p>
        </div>}
        {t<0 && model.preSnap?.reaction?.status==='ready' && <p>Alternate defense · {variant.model.preSnap?.reaction?.status==='ready'
          ? variant.model.preSnap.reaction.message : 'Hold the alignment. No response is called for this look.'}</p>}
        <p>{changesCall?(play.defense?.coverageId===variant.play.defense?.coverageId?'Same pre-snap shell, different call.':'The call and pre-snap shell both change.'):changesFront?'Same coverage, different front.':'Same front, different coverage.'} {model.preSnap?'Both examples share the snap and stop at their own whistle.':'Both examples start on the snap and stop at their own whistle.'}</p>
        <p>{isCalledRun(model)?((changesFront||changesCall)?'Same called give. Compare the blocks and free defenders.':'The run fits use the same blocking call.'): 'The QB checks lane space and separation at the read. A change can leave the throw unchanged.'}</p>
      </>:<p role="status">{isCalledRun(model)?'No comparable run fit. Keep the saved blocks and choose a supported defensive look.':'No comparable look. Choose a supported front with standard alignment and a confirmed read. Custom pressure and rotation stay on the original.'}</p>}
    </section>:<section>
      {lessonJump===undefined&&playerChoice}
      <div className="ccr-kicker">{defender?'Defensive example':job?'Play assignment':'Coach review needed'}</div>
      <h3><span>{defender?.role??player?.role}</span>{defender?card?.job??'Alignment and response':job?.title??'No assignment'}</h3>
      {snapCue(technique)}
      <p>{defender?card?.first??defenseCue(defender.role,play,model):job?.detail!==job?.title?job?.detail:job?.target?'First target · '+job.target:!job?'Confirm this role before teaching.':''}</p>
      {defender&&card&&<p className="study-def-summary"><b>Key</b> {card.key} · <b>Trigger</b> {card.trigger} · <b>Next</b> {card.next}</p>}
      <p className="study-status">{rolePhase(model,motion,time,defense||selected,!!defender)}{other&&' · '+other.role}</p>
      {point&&<p>From the ball · {Math.abs(point.x).toFixed(1)} yd {point.x<0?'left':'right'}, {Math.abs(point.y).toFixed(1)} yd {point.y<0?'back':'upfield'}</p>}
      {wording&&<p><b>Staff cue</b> {wording.en} <span lang="es">{wording.es}</span></p>}
      {lessonJump===undefined&&add}
      {card&&<details open={!!defender}><summary>Assignment through the whistle</summary><JobNotes row={card}/></details>}
      {defender&&!pin&&<p>Use Coach all 22 to pin a defensive assignment for a lesson preview.</p>}
    </section>}
    <section className="study-display">
      {children}
      <details><summary>How this works</summary>
        <p>{model.finish?'Explore uses illustrative rules for spacing, timing, pursuit and contact. Outcomes are examples, never predictions.':'Teach follows the saved jobs with estimated timing. No throw or tackle is added.'}</p>
        <p>Lines show intended paths. Moving positions are estimates. The QB camera is instructional. Timing and contact need staff review.</p>
        <p>{play.fieldProfileId} · {play.ruleProfileId} · {ENGINE} · Fixed inputs, no randomness</p>
      </details>
    </section>
  </aside>;
}
