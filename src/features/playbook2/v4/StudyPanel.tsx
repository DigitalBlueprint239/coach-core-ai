import {roleCue} from '../../../football-core/playDocumentV4';
import {allFilmJobs} from '../../../football-core/filmJobs';
import {JobNotes} from './FilmLesson';
import React from 'react';
import type {PlayDocV4} from '../../../football-core';
import type {Rehearsal} from '../../../football-core/zoneRehearsal';
import type {TeachingMotion} from '../../../football-core/teachingMotion';
import {RehearsalField} from './RehearsalField';
import {coverName,ENGINE,possession,rolePhase,scenarios} from './executionStudy';

type Variant=ReturnType<typeof scenarios>[number];
type Props={
  play:PlayDocV4; model:Rehearsal; time:number; motion:TeachingMotion;
  selected:string; focus:(id:string)=>void; defense:string; pickDefense:(id:string)=>void;
  comparing:boolean; variants:Variant[]; variant?:Variant; choose:(id:string)=>void;
  events:Rehearsal['events']; index:number; seek:(t:number)=>void;
  pin? :()=>void; children:React.ReactNode;
};
function explanation(play:PlayDocV4,model:Rehearsal,t:number){
  const f=model.finish;
  if(!f)return 'No modeled finish.';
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
  if(!model.pass)return 'Only the saved alignment is available.';
  if(/^(NT|DT-S|DE-S|DE-W)$/.test(role))return 'Follow the rush track against the called protection.';
  const shell=play.defense?.rotation??play.defense?.coverageId;
  if(shell==='cover-0'||shell==='cover-1')return 'Eligible man keys trail their route with a cushion. Unpaired defenders use help landmarks.';
  return 'Watch the drop relative to the receiver. This shell uses landmarks with limited route adjustment. Full match rules are outside this example.';
}

export function StudyPanel({play,model,time,motion,selected,focus,defense,pickDefense,comparing,variants,variant,choose,events,index,seek,pin,children}:Props){
  const event=events[index];
  const defender=play.defense?.defenders.find(d=>d.id===defense);
  const player=play.players.find(p=>p.id===selected);
  const block=motion.contacts.find(c=>c.weight>.1&&(defender?c.defenseId===defense:c.offenseId===selected));
  const other=block&&(defender?play.players.find(p=>p.id===block.offenseId):play.defense?.defenders.find(p=>p.id===block.defenseId));
  const job=model.jobs[selected];
  const card=React.useMemo(()=>allFilmJobs(play,model).find(r=>r.side===(defense?'defense':'offense')&&r.id===(defense||selected)),[play,model,defense,selected]);
  const wording=roleCue(play,defender?'defense':'offense',defender?.id??selected);
  const ball=possession(model,time);
  const carrier=play.players.find(p=>p.id===ball.holder);
  const t=variant?Math.min(time,variant.model.duration):time;
  const point=defender?(motion.defense[defense]??defender.at):model.sample(time).positions[selected];
  return <aside className="ccr-side study-panel" aria-label={comparing?'Compare coverages':'Assignment inspector'}>
    <section>
      <label>Jump to a moment
        <select value={index} onChange={e=>seek(events[Number(e.target.value)].t)}>
          {events.map((e,i)=><option key={e.t} value={i}>{e.label} · {e.t.toFixed(2)} s</option>)}
        </select>
      </label>
      <p>{event.detail}</p>
      <p className="study-status">Ball · {ball.phase}{carrier&&' · '+carrier.role}</p>
    </section>
    {comparing?<section>
      {variant?<>
        <label>Compare {coverName(play)} with
          <select aria-label="Alternate coverage" value={variant.id} onChange={e=>choose(e.target.value)}>
            {variants.map(v=><option key={v.id} value={v.id}>{coverName(v.play)}</option>)}
          </select>
        </label>
        <div className="study-alternate" data-time={t}>
          <RehearsalField play={variant.play} model={variant.model} motion={variant.model.liveMotion!(t)}
            frame={variant.model.sample(t)} selected={selected} onSelect={focus} hidePaths={false} box={false}/>
        </div>
        <p><b>{coverName(play)}</b> · {explanation(play,model,time)}</p>
        <p><b>{coverName(variant.play)}</b> · {explanation(variant.play,variant.model,t)}</p>
        <p>Only the shell, its alignment and response change. Same offense, 4–3 front and clock from snap. Each side holds at its whistle.</p>
        <p>{model.zone?'The run fits use the same blocking call.': 'The QB checks lane space and separation at the read. A change can leave the throw unchanged.'}</p>
      </>:<p role="status">No comparable look. Use a supported 4–3 install with standard alignment and a confirmed read. Custom pressure and rotation stay on the original.</p>}
    </section>:<section>
      <label>Inspect a player
        <select value={defender?'d/'+defense:'o/'+selected} onChange={e=>{
          const v=e.target.value;
          if(v.startsWith('d/'))pickDefense(v.slice(2));else focus(v.slice(2));
        }}>
          <optgroup label="Offense">{play.players.map(p=><option key={p.id} value={'o/'+p.id}>{p.role}{p.label!==p.role&&p.label?' · '+p.label:''}</option>)}</optgroup>
          <optgroup label="Defense">{play.defense?.defenders.map(d=><option key={d.id} value={'d/'+d.id}>{d.role} · Defense</option>)}</optgroup>
        </select>
      </label>
      <div className="ccr-kicker">{defender?'Defensive example':job?'Play assignment':'Coach review needed'}</div>
      <h3><span>{defender?.role??player?.role}</span>{defender?card?.job??'Alignment and response':job?.title??'No assignment'}</h3>
      <p>{defender?card?.first??defenseCue(defender.role,play,model):job?.detail!==job?.title?job?.detail:job?.target?'First target · '+job.target:!job?'Confirm this role before teaching.':''}</p>
      <p className="study-status">{rolePhase(model,motion,time,defense||selected,!!defender)}{other&&' · '+other.role}</p>
      {point&&<p>From the ball · {Math.abs(point.x).toFixed(1)} yd {point.x<0?'left':'right'}, {Math.abs(point.y).toFixed(1)} yd {point.y<0?'back':'upfield'}</p>}
      {wording&&<p><b>Staff cue</b> {wording.en} <span lang="es">{wording.es}</span></p>}
      {pin&&card&&(job||defender)&&<button type="button" className="ccr-primary" onClick={pin}>Add moment to practice</button>}
      {card&&<details><summary>Assignment through the whistle</summary><JobNotes row={card}/></details>}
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
