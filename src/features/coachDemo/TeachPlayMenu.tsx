import React,{useId,useRef,useState} from 'react';
import {ChevronRight,Search} from 'lucide-react';
import type {FilmKind} from '../../football-core/filmInstall';
import {
  TEACH_STATUS,labelFor,playbookHint,searchPassRehearsals,searchTeachExamples,teachingRehearsal,type TeachIntent,type TeachViewer,
} from './teachPlayCatalog';
import {PREVIEW_COPY} from './teachCopy';
import './teachPlayMenu.css';

export type TeachPlayMenuProps={
  viewer:TeachViewer;
  // Only the walkthrough uses this callback. Rehearsal opens a Playbook drawing.
  onOpen:(kind:FilmKind,intent:TeachIntent)=>void;
  onOpenPractice?:()=>void;
  onOpenPass?:(id:string)=>void;
};
export function TeachPlayMenu({viewer,onOpen,onOpenPractice,onOpenPass}:TeachPlayMenuProps){
  const [query,setQuery]=useState('');
  const search=useRef<HTMLInputElement>(null);
  const id=useId();
  if(viewer==='Player'||viewer==='Parent')return null;
  const found=searchTeachExamples(query);
  const openPlay=viewer==='Coach'?onOpenPass:undefined;
  const passes=openPlay?searchPassRehearsals(query):[];
  const extra=openPlay?[
    {id:'counter-trey',name:'Counter Trey',cue:'Guard kick and tackle wrap · Staff only'},
    {id:'hank',name:'Hank',cue:'Tight end over the ball · Five receivers'},
    {id:'air-96',name:'Air Raid 96',cue:'Three curls and two shoots'},
  ].filter(p=>query.toLowerCase().trim().split(/\s+/).every(w=>p.name.toLowerCase().split(' ').some(n=>n.startsWith(w)))):[];
  const hint=passes.length||extra.length?undefined:playbookHint(query);
  const passList=passes.length>0&&<ul aria-label="3D pass plays">
    {passes.map(p=><li key={p.id}>
      <button type="button" className="tpm-pass" aria-label={'Open '+p.title+' in Playbook'}
        aria-describedby={id+'-status '+id+'-'+p.id} onClick={()=>openPlay?.(p.id)}>
        <span className="tpm-title"><strong>{p.title}</strong>
          <small id={id+'-'+p.id}>{p.cue}</small>
        </span>
        <span className="tpm-badge tpm-publish">3D</span>
        <ChevronRight aria-hidden/>
      </button>
    </li>)}
  </ul>;
  return <section className="teach-play-menu" aria-labelledby={id+'-title'}>
    <div className="tpm-head">
      <h2 id={id+'-title'}>Teach a play</h2>
      <small id={id+'-status'}>{TEACH_STATUS}</small>
    </div>
    {openPlay&&<button className="creator-open" type="button" aria-haspopup="dialog" onClick={()=>openPlay('create-custom')}>Create a play</button>}
    <label className="tpm-search"><Search aria-hidden/>
      <span className="tpm-visually-hidden">Find a teaching example</span>
      <input ref={search} type="search" aria-label="Find a teaching example" placeholder={openPlay?"Dagger, Power, iso…":"Inside Zone, punt, iso…"}
        value={query} onChange={e=>setQuery(e.target.value)}/>
    </label>
    {found.length?<ul aria-label="Teaching examples">
      {found.map(e=>{
        const play=openPlay&&teachingRehearsal(e.kind);
        return <li key={e.kind} className={play?'tpm-choice':undefined}>
        <button type="button" aria-haspopup="dialog" aria-describedby={id+'-status'} onClick={()=>onOpen(e.kind,'classroom')}>
          <span className="tpm-title"><strong>{labelFor(e,viewer)}</strong>
            <small>{!play&&e.unit+' · '}{e.phase} · {e.focus.join(', ')}</small>
          </span>
          {!play&&<span className="tpm-badges">
            <span className={'tpm-badge'+(e.capabilities.publishable?' tpm-publish':'')}>
              {e.capabilities.publishable?'Lesson via Practice':'Classroom only'}</span>
          </span>}
          <ChevronRight aria-hidden/>
        </button>
        {play&&<button type="button" className="tpm-open-play"
          aria-label={'Open '+play.name+' in Playbook'} aria-describedby={id+'-status'}
          onClick={()=>openPlay?.(play.id)}>
          <strong aria-hidden>3D</strong><span>{e.kind==='slant-flat'?e.title:play.name}</span>
          <ChevronRight aria-hidden/>
        </button>}
      </li>;})}
    </ul>:passes.length||extra.length?null:<div className="tpm-empty">
      <p role="status">{hint?.message??'No teaching example matches.'}</p>
      <button type="button" className="tpm-clear-btn" onClick={()=>{setQuery('');search.current?.focus();}}>Clear search</button>
    </div>}
    {passes.length>0&&(query.trim()?passList:<details className="tpm-passes">
      <summary>{passes.length} more passes in 3D</summary>
      <p>Choose a pass to open it in Playbook. Run it in 3D or edit a copy for Practice.</p>
      {passList}
    </details>)}
    {extra.length>0&&<details key={query.trim()?'matches':'closed'} open={!!query.trim()} className="tpm-passes">
      <summary>Counter Trey, Hank and Air Raid 96</summary>
      <ul>{extra.map(p=><li key={p.id}>
        <button type="button" className="tpm-pass" aria-label={'Open '+p.name+' in Playbook'} onClick={()=>openPlay?.(p.id)}>
          <span className="tpm-title"><strong>{p.name}</strong><small>{p.cue}</small></span><ChevronRight aria-hidden/>
        </button></li>)}</ul>
    </details>}
    <div className="tpm-foot">
      <p className="tpm-rule">{viewer==='Coach'?PREVIEW_COPY.publishRule:'Walkthrough only. The head coach approves individual lessons in Practice.'}</p>
      {viewer==='Coach'&&onOpenPractice&&<button type="button" className="tpm-practice-btn" onClick={onOpenPractice}>Open Practice</button>}
    </div>
  </section>;
}
