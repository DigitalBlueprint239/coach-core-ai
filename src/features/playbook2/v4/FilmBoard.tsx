import {roleCue} from '../../../football-core/playDocumentV4';
import React,{lazy,Suspense,useContext,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {activeChoices,families,kindFor,rulesByKind,type FilmKind} from '../../../football-core/filmInstall';
import {filmUnit,type UnitRole} from '../../../football-core/filmUnits';
import {teachingCheckHeld,teachingHoldsRole,teachingPolicyFor} from '../../../football-core/teachingPolicy';
import type {PlayDocV4} from '../../../football-core/playDocumentV4';
import {resolveLivePlay} from '../../../football-core/livePlay';
import {installedRead} from '../../../football-core/passInstall';
import {teachingMotion} from '../../../football-core/teachingMotion';
import {allFilmJobs} from '../../../football-core/filmJobs';
import {unitScene} from './filmScene';
import {FilmLesson} from './FilmLesson';
import {lessonText} from './filmLessonLanguage';
import {jurisdictionOptions,setJurisdiction} from '../../../football-core/profileEdits';
import {FilmRules} from './FilmRules';
import {filmCompetition} from './filmCompetition';
import {StaffAccount,useTeamProfile} from './staffStorage';
import {useLessonLanguage,type LessonLanguageChoice} from './useLessonLanguage';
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

// The Home shortcut opens a classroom example only. No pin, editor or
// publication callback is available in this dialog.
export function ClassroomBoard({kind,slant,zone,close,readOnly=false,cues}:{
  readOnly?:boolean;cues?:LessonLanguageChoice;
  kind:FilmKind;slant:PlayDocV4;zone:PlayDocV4;close:()=>void;
}){
  return <Board original={slant} alternate={zone} initial={kind} close={close} readOnly={readOnly} cues={cues}/>;
}

function Board({original,alternate,edit,close,initial,readOnly=false,cues}:{
  readOnly?:boolean;cues?:LessonLanguageChoice;
  original:PlayDocV4;alternate?:PlayDocV4;edit?:Edit;close:()=>void;initial?:FilmKind;
}){
  const dialog=useRef<HTMLDialogElement>(null);
  // Close before React removes the dialog so the browser can restore its opener.
  useLayoutEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close();},[]);
  const [kind,change]=useState<FilmKind>(initial??kindFor(original)??'counter');
  const account=useContext(StaffAccount);
  const shared=cues?.readOnly===readOnly?cues:undefined;
  const own=useLessonLanguage(original.teamId,readOnly,!shared);
  const {es,language,failed:languageFailed}=shared??own;
  const drawing=alternate&&kind===kindFor(alternate)?alternate:original;
  const punt=kind.startsWith('punt-');
  const [competitionId,bind]=useState('');
  const canBind=!readOnly&&punt&&!edit&&drawing.ruleProfileId==='eleven-player@1';
  const source=useMemo(()=>canBind&&competitionId?setJurisdiction(drawing,competitionId):drawing,
    [drawing,competitionId,canBind]);
  const team=useTeamProfile(source.teamId);
  const competition=filmCompetition(source,team);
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
  const policy=useMemo(()=>teachingPolicyFor(source,install.staff,kind),[source,kind,install.staff]);
  const puntHold=punt?competition.puntHold(policy.install_options.punt_unit_safety_mode?.selected??undefined):undefined;
  const data=useMemo(()=>{
    if(isUnit(kind)){
      const calls=activeChoices(policy);
      // A held call must never reach the motion model as a live rush, even
      // when it was saved in a previous session or loaded from a backup.
      if(puntHold)calls.punt_unit_safety_mode='special_teams_disabled';
      const rep=filmUnit(kind,{...calls,jurisdictionId:source.ruleProfileId,...(team.id&&{teamJurisdictionId:team.id}),punt_arrival_tie:tie?'yes':'no'},mirror,late);
      const scene=unitScene(rep,source);
      return {...scene,rows:rep.roles,moments:rep.moments,warnings:puntHold?[]:rep.warnings,blocked:!!puntHold||rep.moments.length<2};
    }
    const play=install.projected;
    const model=resolveLivePlay(play);
    const readHeld=kind==='slant-flat'&&(!installedRead(play)||play.defense?.pressureIds?.length||play.hot);
    // A deliberate no-throw has a whistle and an assignment for each role.
    // Only the local coach preview may use it. Approval still requires a supported finish.
    const deliberate=!!model.pass?.staffNoThrow&&!readHeld&&
      policy.install_options.sf_mfo_and_inside_help_rule?.selected==='throwaway_protect_ball';
    const reason=deliberate?undefined:model.pass?.heldReason??(readHeld?'Confirm the installed read without a pressure or hot call before previewing.':
      !model.finish?'Confirm the finish before previewing this assignment.':undefined);
    return {play,model,rows:allFilmJobs(play,model),moments:model.events.map(e=>({time:e.t,label:e.label})),
      warnings:reason?[reason]:[],blocked:install.paused('3d')};
  },[kind,source,install,policy,tie,mirror,late,puntHold,team.id]);
  const {play,model,rows,moments,warnings,blocked}=data;
  const row:UnitRole=rows.find(r=>keyOf(r)===selected)??rows.find(r=>r.id===(kind==='punt-coverage'?'K-02':'O-LG'))??rows.find(r=>r.label==='QB')??rows[0];
  const translated=useMemo(()=>lessonText(row,kind,es),[row,kind,es]);
  const labels=useMemo(()=>rows.map(r=>lessonText(r,kind,es)),[rows,kind,es]);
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
  useEffect(()=>{
    if(blocked){start(false);seek(0);mode(false);}
    else if(time>=end)start(false);
  },[time,end,blocked]);
  const sample=model.sample(at);
  const motion=teachingMotion(play,model,at,true);
  const offense=row.side==='offense';
  const pos=(r:UnitRole)=>(r.side==='offense'?sample.positions:motion.defense)[r.id];
  const posLabel=(pt:Yards|undefined)=>pt?pt.x.toFixed(1)+' / '+pt.y.toFixed(1)+' yd':'Alignment pending';
  const stamp=JSON.stringify([account,source.teamId,source.ruleProfileId,team.id,team.unavailable,source.revision,install.staff.version,
    kind,mirror,late,tie,source.ball.hash,source.defense?.coverageId,source.defense?.rotation]);
  function select(id:string,def=false){
    pick((def?'defense/':'offense/')+id);start(false);
  }
  const top=punt?40:20, height=punt?58:32;
  const {x:center,hash,width}=turf(play);
  const pending=useMemo(()=>new Set(rows.filter(r=>puntHold||teachingHoldsRole(policy,isUnit(kind)?r.id:r.label))),
    [rows,puntHold,policy,kind]);
  const hold=blocked||!!warnings.length||install.damaged||(!isUnit(kind)&&teachingCheckHeld(policy,install.check));
  const showAt=(element:HTMLElement|null)=>{
    if(!element)return;
    element.focus({preventScroll:true});
    element.scrollIntoView({block:'start'});
  };
  const point=motion.football??sample.ball;
  return <dialog className="fi-board" ref={dialog}
    onKeyDown={e=>{
      if(e.key!=='Tab'||e.altKey||e.ctrlKey||e.metaKey||e.defaultPrevented)return;
      const controls=Array.from(e.currentTarget.querySelectorAll<HTMLElement>(
        'a[href],button,input,select,textarea,summary,[tabindex]'
      )).filter(el=>{
        // Chrome can report rectangles for links inside collapsed film notes.
        const closed=el.closest('details:not([open])');
        if(closed&&closed.querySelector(':scope > summary')!==el)return false;
        return el.tabIndex>=0&&!el.matches(':disabled')&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden';
      });
      if(!controls.length)return;
      const first=controls[0],last=controls[controls.length-1];
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
      else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
    }} aria-label="Coach all 22" onCancel={e=>{e.preventDefault();close();}}>
    <header><div><strong>Coach all 22</strong><small className="fi-meta">Staff Rulebook · Draft — Coach Verify</small></div>
      <button type="button" onClick={close}>{readOnly?'Back to workspace':initial?'Back to home':'Back to play'}</button></header>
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
        <label>Pin an assignment<select aria-label="Pin an assignment" value={keyOf(row)} onChange={e=>{pick(e.target.value);start(false);}}>
          {(['offense','defense'] as const).map(side=><optgroup key={side} label={punt?(side==='offense'?'Kicking':'Receiving'):side}>
            {labels.filter(r=>r.side===side).map(r=><option key={r.id} value={r.qualifiedId}>{r.label} · {r.job}</option>)}
          </optgroup>)}
        </select></label>
        <button type="button" className="fi-jump" onClick={()=>{
          const panel=dialog.current?.querySelector<HTMLElement>('.fi-lesson');
          panel?.focus();panel?.scrollIntoView({block:'center'});
        }}>Read assignment</button>
        {canBind&&<label>Punt example competition
          <select value={source.ruleProfileId} onChange={e=>{stop();mode(false);bind(e.target.value);}}>
            {jurisdictionOptions(drawing).map(o=><option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </label>}
        <small>This play uses {competition.playName}{competition.teamName&&<> · New plays use {competition.teamName}</>}</small>
        {puntHold&&<p className="fi-hold" role="status">{puntHold}</p>}
        {punt&&competition.synthetic&&<small>Synthetic example only. Basic alignment does not confirm league rules.</small>}
        <div className="fi-field" ref={pitch} tabIndex={-1} data-time={at.toFixed(3)} data-count={rows.length} data-view={three&&!blocked?'3d':'2d'}>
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
                <circle r=".81" stroke={pending.has(r)?'#ffc756':'#fff'} strokeWidth={pending.has(r)?'.18':'.1'} fill={r.side==='offense'?'#03283c':'#ad390b'}/>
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
        <div className="fi-active"><div lang={es?'es':'en'}><b>{row.label} · {translated.job}</b>
          <small>{translated.trigger} · {translated.next}</small></div>
          <button type="button" onClick={()=>showAt(controls.current)}>Teaching rules</button></div>
        {!readOnly&&!isUnit(kind)&&<InstallNotice play={source}/>}
        {warnings.map(w=><p className="fi-hold" key={w}>{w}</p>)}
        <small>Tap a player to see the job. Synthetic example · Estimated timing.</small>
        {row.alignmentSide&&<small className="fi-alignment" lang={es?'es':'en'}>{es?
          'Alineación inicial · '+({left:'izquierda',right:'derecha',middle:'centro'}[row.alignmentSide]):
          'At the snap · '+row.alignmentSide}
          {row.relativeSide&&row.relativeSide!=='center'&&!punt&&<> · {es?
            (row.relativeSide==='playside'?'lado de la jugada':'lado opuesto'):
            (row.relativeSide==='playside'?'play side':'back side')}</>}</small>}
        {model.pass?.staffNoThrow&&!hold&&<small lang={es?'es':'en'}>{es?
          'Sin pase por decisión del entrenador. Vista previa local.':
          'No throw by staff rule. Local preview only.'}</small>}
        <small className="fi-spot">{row.id} · lateral / downfield · {posLabel(pos(row))}</small>
        {languageFailed&&<small role="status">{es?'El idioma solo se guardó para esta vista.':'Language changed for this view only.'}</small>}
        <FilmLesson key={stamp+keyOf(row)} wording={isUnit(kind)?undefined:roleCue(play,row.side,row.id)}
          policy={policy} row={row} text={translated} es={es} language={language} mirror={mirror} hold={hold} alignmentOnly={punt&&blocked} stamp={stamp}/>
      </div>
      <aside ref={controls} tabIndex={-1}>
        <button className="fi-mobile" type="button" onClick={()=>showAt(pitch.current)}>See the field</button>
        <h3>{readOnly?'Walk through':'Teach'} {families[kind]}</h3>
        {kind==='punt-coverage'&&<p>The delay and downfield exchange come from separate examples. This is one possible response.</p>}
        {readOnly?<section aria-label="Current teaching rules">
          <p>Walkthrough only. Only the head coach can change the Staff Rulebook or approve a lesson.</p>
          {rulesByKind[kind].map(rule=>{
            const item=policy.install_options[rule.key];
            const option=rule.options.find(o=>o.id===item?.selected);
            return <p key={rule.key}><strong>{rule.label}</strong><br/>{option?.label??'Coach choice needed'}</p>;
          })}
          {install.check.findings.map((finding,i)=><p className="fi-hold" key={i}>{finding.message}</p>)}
        </section>:<FilmRules key={kind+keyOf(row)} play={source} edit={edit} kind={kind} livePuntHold={punt?competition.liveHold:undefined}
          focusRole={isUnit(kind)?row.id:row.label} stop={stop} expanded/>}
      </aside>
    </div>
  </dialog>;
}
