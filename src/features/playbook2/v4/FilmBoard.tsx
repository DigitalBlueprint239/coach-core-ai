import {roleCue} from '../../../football-core/playDocumentV4';
import React,{lazy,Suspense,useEffect,useMemo,useRef,useState} from 'react';
import {activeChoices,families,kindFor,policyHolds,starter,type FilmKind} from '../../../football-core/filmInstall';
import {filmUnit,type UnitRole} from '../../../football-core/filmUnits';
import type {PlayDocV4} from '../../../football-core/playDocumentV4';
import {resolveLivePlay} from '../../../football-core/livePlay';
import {teachingMotion} from '../../../football-core/teachingMotion';
import {allFilmJobs} from '../../../football-core/filmJobs';
import {unitScene} from './filmScene';
import {FilmLesson} from './FilmLesson';
import {applies,FilmRules} from './FilmRules';
import {useInstall} from './useInstall';
import {InstallNotice} from './InstallNotice';
import type {Yards} from '../../../football-core/types';
import {turf} from './scene/space';
import './filmRules.css';

const Field=lazy(()=>import('./scene/FieldScene'));
const keyOf=(r:UnitRole)=>r.side+'/'+r.id;
const choices=Object.keys(families) as FilmKind[];
const isUnit=(k:FilmKind)=>k!=='slant-flat'&&k!=='inside-zone';
type Edit=(fn:(p:PlayDocV4)=>PlayDocV4)=>void;
export function FilmBoard({play,edit,alternate}:{play:PlayDocV4;edit?:Edit;alternate?:PlayDocV4}){
  const [open,show]=useState(false);
  if(!kindFor(play))return null;
  return <>
    <button type="button" className="fi-open" onClick={()=>show(true)} aria-haspopup="dialog">Coach all 22</button>
    {open&&<Board original={play} alternate={alternate} edit={edit} close={()=>show(false)}/>}
  </>;
}

function Board({original,alternate,edit,close}:{original:PlayDocV4;alternate?:PlayDocV4;edit?:Edit;close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close();},[]);
  const [kind,change]=useState<FilmKind>(kindFor(original)??'counter');
  const source=alternate&&kind===kindFor(alternate)?alternate:original;
  const root=kindFor(source);
  const controls=useRef<HTMLElement>(null);
  const pitch=useRef<HTMLDivElement>(null);
  const [selected,pick]=useState('');
  const [mirror,flip]=useState(false);
  const [late,delay]=useState(true);
  const [tie,deadHeat]=useState(false);
  const [three,mode]=useState(false);
  const [failed,fail]=useState(false);
  const [time,seek]=useState(0);
  const [running,start]=useState(false);
  const stop=()=>{start(false);seek(0);};
  const install=useInstall(source);
  const policy=useMemo(()=>(root===kind?install.projected.installPolicy:install.staff.filmPolicies?.[kind])??starter(kind,3),
    [root,kind,install]);
  const data=useMemo(()=>{
    if(isUnit(kind)){
      const rep=filmUnit(kind,{...activeChoices(policy),jurisdictionId:source.ruleProfileId,punt_arrival_tie:tie?'yes':'no'},mirror,late);
      const scene=unitScene(rep,source);
      return {...scene,rows:rep.roles,moments:rep.moments,warnings:rep.warnings,blocked:rep.moments.length<2};
    }
    const play=install.projected;
    const model=resolveLivePlay(play);
    return {play,model,rows:allFilmJobs(play,model),moments:model.events.map(e=>({time:e.t,label:e.label})),
      warnings:model.pass?.heldReason?[model.pass.heldReason]:[],blocked:install.paused('3d')};
  },[kind,source,install,policy,tie,mirror,late]);
  const {play,model,rows,moments,warnings,blocked}=data;
  const row=rows.find(r=>keyOf(r)===selected)??rows.find(r=>r.id===(kind==='punt-coverage'?'K-02':'O-LG'))??rows.find(r=>r.label==='QB')??rows[0];
  const end=model.duration;
  const at=blocked?0:Math.min(time,end);
  useEffect(()=>{
    if(!running||blocked)return;
    let last=performance.now(),timer=0;
    function tick(now:number){
      const dt=Math.min(.12,(now-last)/1000);last=now;
      seek(t=>Math.min(t+dt*.65,end));
      timer=requestAnimationFrame(tick);
    }
    timer=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(timer);
  },[running,end,blocked]);
  useEffect(()=>{if(blocked||time>=end)start(false);},[time,end,blocked]);
  const sample=model.sample(at);
  const motion=teachingMotion(play,model,at,true);
  const offense=row.side==='offense';
  const pos=(r:UnitRole)=>(r.side==='offense'?sample.positions:motion.defense)[r.id];
  const posLabel=(pt:Yards|undefined)=>pt?pt.x.toFixed(1)+' / '+pt.y.toFixed(1)+' yd':'Alignment pending';
  const stamp=[source.ruleProfileId,source.revision,install.staff.version,kind,mirror,late,tie,
    source.ball.hash,source.defense?.coverageId,source.defense?.rotation].join('·');
  function select(id:string,def=false){
    pick((def?'defense/':'offense/')+id);start(false);
  }
  const punt=kind.startsWith('punt-');
  const top=punt?40:20, height=punt?58:32;
  const {x:center,hash,width}=turf(play);
  const outstanding=policyHolds(policy);
  const pending=(r:UnitRole)=>outstanding.some(({rule})=>applies(rule,isUnit(kind)?r.id:r.label));
  const showAt=(element:HTMLElement|null)=>element?.scrollIntoView({block:'start'});
  const point=motion.football??sample.ball;
  return <dialog className="fi-board" ref={dialog} aria-label="Coach all 22" onCancel={e=>{e.preventDefault();close();}}>
    <header><div><strong>Coach all 22</strong><small className="fi-meta">Staff Rulebook · Draft — Coach Verify · {source.ruleProfileId}</small></div>
      <button type="button" onClick={close}>Back to play</button></header>
    <div className="fi-grid">
      <div className="fi-main">
        <div className="fi-bar">
          <select aria-label="Teaching example" value={kind} onChange={e=>{stop();pick('');flip(false);change(e.target.value as FilmKind);}}>
            {choices.filter(k=>kindFor(original)===k||(!edit&&(isUnit(k)||(alternate&&kindFor(alternate)===k)))).map(k=><option value={k} key={k}>{families[k]}</option>)}
          </select>
          {isUnit(kind)?<button type="button" aria-pressed={mirror} onClick={()=>{stop();flip(!mirror);}}>Mirror</button>:
            <span>{source.ball.hash} hash · {source.defense?.coverageId}</span>}
          {kind==='punt-coverage'&&<>
            <button type="button" aria-pressed={late} onClick={()=>{stop();delay(!late);}}>Delayed gunner</button>
            <button type="button" aria-pressed={tie} onClick={()=>{stop();deadHeat(!tie);}}>Tied arrival</button>
          </>}
          <button type="button" aria-pressed={three} disabled={blocked} onClick={()=>{start(false);fail(false);mode(!three);}}>{three?'2D board':'3D field'}</button>
        </div>
        <div className="fi-field" ref={pitch} data-time={at.toFixed(3)} data-count={rows.length} data-view={three&&!blocked?'3d':'2d'}>
          {three&&!blocked?<Suspense fallback={<p>Preparing 3D…</p>}>
            <Field key={kind} play={play} model={model} motion={motion} headings={sample.headings} positions={sample.positions}
              paths={model.paths} time={at} ball={sample.ball} camera="coach" hidePaths lift={false}
              pickDefenders selected={offense?row.id:undefined} defenderFocus={offense?undefined:row.id}
              unitLabels={Object.fromEntries(rows.map(r=>[r.id,r.label]))}
              onSelect={select}
              onFailure={()=>{start(false);fail(true);mode(false);}} onReady={()=>{}}/>
          </Suspense>:<svg viewBox={[center-29,-top,58,height].join(' ')} aria-label="All 22 field. Choose a player on the field or in the position list." role="img">
            {Array.from({length:12},(_,i)=>i*5-15).map(y=><path key={y} d={'M'+(center-width/2)+' '+(-y)+'h'+width} stroke={y?'#84b7a8':'#ffe19b'} strokeWidth={y?.065:.18}/>)}
            {[-1,1].map(s=><g key={s}>
              <path d={'M'+(center+s*width/2)+' '+(-top)+'v'+height} stroke="#ecfcf1" strokeWidth=".16"/>
              <path d={'M'+(center+s*hash)+' '+(-top)+'v'+height} stroke="#d4f6db" strokeDasharray=".22 .78" opacity=".6" strokeWidth=".52"/>
            </g>)}
            {rows.map(r=>{
              const p=pos(r);if(!p)return null;
              return <g key={keyOf(r)} data-role={r.id} onClick={()=>select(r.id,r.side==='defense')}
                transform={'translate('+p.x+' '+(-p.y)+')'} style={{cursor:'pointer'}}>
                {row===r&&<circle r="1.35" fill="none" stroke="#ffd065" strokeWidth=".22"/>}
                <circle r=".81" stroke={pending(r)?'#ffc756':'#fff'} strokeWidth={pending(r)?'.18':'.1'} fill={r.side==='offense'?'#03283c':'#ad390b'}/>
                <text y=".23" fontSize={r.label.length>3?'.45':'.69'} fill="#fff" textAnchor="middle" fontWeight="700">{r.label}</text>
              </g>;
            })}
            {point&&<ellipse cx={point.x} cy={-point.y} rx=".38" ry=".22" fill="#b94f20" stroke="#fff" strokeWidth=".1"/>}
          </svg>}
        </div>
        {failed&&<p role="alert">3D could not load. The same rep is available in 2D.</p>}
        <div className="fi-bar">
          <button type="button" disabled={blocked} onClick={()=>{if(at>=end)seek(0);start(!running);}}>{running?'Pause rep':'Play rep'}</button>
          <input type="range" aria-label="Rep time" value={at} min="0" max={end} step=".01" disabled={blocked}
            onChange={e=>{start(false);seek(Number(e.target.value));}}/>
          <span>{at.toFixed(2)} s</span>
        </div>
        <div className="fi-picks">{moments.map((m,i)=><button type="button" key={i} disabled={blocked} onClick={()=>{start(false);seek(Math.max(0,m.time));}}>{m.label}</button>)}</div>
        <div className="fi-active"><div><b>{row.label} · {row.job}</b>
          <small>{row.trigger} · {row.next}</small></div>
          <button type="button" onClick={()=>showAt(controls.current)}>Teaching rules</button></div>
        {!isUnit(kind)&&<InstallNotice play={source}/>}
        {warnings.map(w=><p className="fi-hold" key={w}>{w}</p>)}
        <small>Tap a player to see the job. Synthetic example · Estimated timing.</small>
        <label>Pin an assignment<select aria-label="Pin an assignment" value={keyOf(row)} onChange={e=>{pick(e.target.value);start(false);}}>
          {(['offense','defense'] as const).map(side=><optgroup key={side} label={punt?(side==='offense'?'Kicking':'Receiving'):side}>
            {rows.filter(r=>r.side===side).map(r=><option key={r.id} value={keyOf(r)}>{r.label} · {r.job}</option>)}
          </optgroup>)}
        </select></label>
        <small className="fi-spot">{row.id} · lateral / downfield · {posLabel(pos(row))}</small>
        <FilmLesson key={stamp+keyOf(row)} wording={isUnit(kind)?undefined:roleCue(play,row.side,row.id)} policy={policy} row={row} hold={blocked||!!warnings.length||install.damaged} stamp={stamp}/>
      </div>
      <aside ref={controls}>
        <button className="fi-mobile" type="button" onClick={()=>showAt(pitch.current)}>See the field</button>
        <h3>Teach {families[kind]}</h3>
        {kind==='punt-coverage'&&<p>The delay and downfield exchange come from separate examples. This is one possible response.</p>}
        <FilmRules key={kind+keyOf(row)} play={source} edit={edit} kind={kind} focusRole={isUnit(kind)?row.id:row.label} stop={stop} expanded/>
      </aside>
    </div>
  </dialog>;
}
