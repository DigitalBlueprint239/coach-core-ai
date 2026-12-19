import {exampleGt,gtNames,type GtCall} from '../../football-core/treyGt';
import {useFiveSetup} from './FiveSetup';
import {isGapId} from '../../football-core/gapIdentity';
import {allFilmJobs} from '../../football-core/filmJobs';
import {frontName,supportsFrontCoverage} from '../../football-core/defense';
import {teachingMotion} from '../../football-core/teachingMotion';
import {CallPicker} from '../playbook2/v4/CallPicker';
import {callFocus,setDefensiveCall} from '../../football-core/defensiveCalls';
import {FrontPicker} from '../playbook2/v4/FrontPicker';
import {FrontStrip,TechniquePanel,useTechniqueStyle} from '../playbook2/v4/TechniquePanel';
import {techniqueLabels} from '../playbook2/v4/techniqueLabels';
import {defensiveLook} from '../playbook2/v4/defensiveLook';
import {defenderShort} from '../playbook2/field/geometry';
import {FilmBoard} from '../playbook2/v4/FilmBoard';
import {kindFor} from '../../football-core/filmInstall';
import {demoRead} from './rehearsal';
import { FIELD_PROFILES } from '../../football-core/playDocumentV4';
import { setBall } from '../../football-core/playEditsV4';
import { HashPicker, SplitNote } from '../playbook2/v4/StaffPanel';
import { labelFor } from '../../football-core/terminology';
import React,{useId,useState,useEffect,useMemo,useRef} from 'react';
import {ArrowUpRight, Box, Check, FlipHorizontal2, Search, ZoomIn, ZoomOut} from 'lucide-react';
import {searchCoaching, sourcesFor} from '../../football-core/knowledge';
import type {CoverageId,PlayDocV4} from '../../football-core';
import {resolveLivePlay} from '../../football-core/livePlay';
import {chalkboard,practiceLooks,practicePlay,sideText} from './rehearsal';
import {formations,plays,searchPlays} from './catalog';
import {approaches} from './coaching';
import {ruleCards} from './rules';
import {type Day} from './practice';
import {RuleFollowup} from './Oversight';
import {callPlan,objectives,proposals,removeCall,submitCall} from './staffState';
import './staff.css';
import './playViews.css';
import './studyBrowse.css';

type Formation=typeof formations[number];
type Call=typeof plays[number];
const fmt=(v:number)=>Math.round(v*10)/10;
// Travel is normalized along each path. It illustrates shape, not game timing.
function progress(points:Call['routes'][number]['points'],phase:number) {
  const lengths=points.slice(1).map((b,i)=>Math.hypot(b.x-points[i].x,b.y-points[i].y));
  let left=phase*lengths.reduce((a,b)=>a+b,0);
  const active=[points[0]];
  for(const [i,d] of lengths.entries()) {
    const a=points[i], b=points[i+1];
    if(left<d) {active.push({x:a.x+(b.x-a.x)*left/d,y:a.y+(b.y-a.y)*left/d});break;}
    active.push(b);
    left-=d;
  }
  return active;
}
import {useInstall} from '../playbook2/v4/useInstall';
import {PracticeCalls} from './PracticeCalls';
import {InstallNotice} from '../playbook2/v4/InstallNotice';
import {DemoPrintCards} from '../playbook2/v4/OutputCards';
import {CreatePlay} from './CreatePlay';
import {SavedPlays} from './SavedPlays';
import {CoachDrafts} from './CoachDrafts';
import {draftCallId, installedName, isDraftCall, resolveInstalledDraft} from './installedDrafts';
import type {DraftRef} from './coachDraftStore';
type InstallPlay=(ref:DraftRef,plan?:{goal:string;target:number})=>void;
type DraftActions=Pick<React.ComponentProps<typeof CoachDrafts>,'onInstall'|'isInstalled'|'onSavedRef'>;
type StudyHeading=React.Ref<HTMLHeadingElement>;
export function Diagram({formation,call,rehearse,canEdit,reviewCalls,fixed,orientation,onMirror,heading,draftActions,front,formationAction}:{
  reviewCalls?:boolean;
  formationAction?:React.ReactNode;
  front?:{id:string;change:(id:string)=>void;callId?:string;setCall?:(id:string)=>void};
  draftActions?:DraftActions;
  formation:Formation;call?:Call;canEdit?:boolean;rehearse?:(play:PlayDocV4,time?:number,selected?:string)=>void;
  heading?:StudyHeading;fixed?:boolean;orientation?:boolean;onMirror?:(flip:boolean)=>void;
}) {
  const [phase,seek]=useState(0), [playing,run]=useState(false);
  useEffect(()=>{
    if(!playing) return;
    const timer=window.setInterval(()=>seek(t=>Math.min(1,t+.01)),35);
    return ()=>window.clearInterval(timer);
  },[playing]);
  useEffect(()=>{if(phase===1)run(false);},[phase]);
  const [local,mirror]=useState(false);
  const flip=fixed??orientation??local;
  const id=useId().replace(/[^a-zA-Z0-9]/g,'');
  const [coverage,showCoverage]=useState<CoverageId>('cover-3');
  const frontId=front?.id??'43-over';
  const callId=front?.callId??'base';
  const alternateFront=frontId!=='43-over'||callId!=='base';
  const gt=call?.id==='counter-trey';
  const [variation,chooseGt]=useState<GtCall>('box');
  const five=useFiveSetup(call?.id==='hank'||call?.id==='air-96'?call.id:undefined,flip,()=>{run(false);seek(0);});
  const gapRun=gt||isGapId(call?.id);
  const fixedFront=!!five||gapRun||call?.id==='dragon-over';
  const looks=useMemo(()=>call?practiceLooks(call,flip,frontId):[],[call,flip,frontId]);
  const look=looks.find(option=>option.id===coverage);
  const [spot,place]=useState<PlayDocV4['ball']['hash']>('middle');
  const mirrorSpot=(h:PlayDocV4['ball']['hash'])=>!flip||h==='middle'?h:h==='left'?'right':'left';
  const hash=five?.hash??mirrorSpot(spot);
  const live=useMemo(()=>five?.play??(gt&&look&&(look.id==='cover-2'||look.id==='cover-3')
    ?exampleGt(look.id,hash,flip,variation):look&&setDefensiveCall(setBall(look.play,hash,'fit-library'),callId)),[five?.play,gt,look,hash,callId,flip,variation]);
  const alternate=useMemo(()=>{
    if(!live||live.concept?.id==='counter-gt@1'||live.defense?.frontId!=='43-over'||!kindFor(live))return;
    const partner=plays.find(p=>p.id===(kindFor(live)==='slant-flat'?'inside-zone@1':'slant-flat'));
    const play=partner&&practicePlay(partner,flip);
    return play&&setBall(play,hash);
  },[live,flip,hash]);
  const install=useInstall(live);
  const projected=install?.projected;
  const [showDefense,setShowDefense]=useState(true);
  const [showTech,setShowTech]=useState(false);
  const style=useTechniqueStyle(projected);
  const allowTech=canEdit&&front&&fixed===undefined&&projected?.defense;
  const activeTech=!!allowTech&&showTech;
  // Labels describe the initial alignment. A stunt or trace moves the same
  // defender without changing his pre-snap landmark.
  const techniques=useMemo(()=>activeTech&&projected&&install
    ?techniqueLabels(projected,style,install.staff,install.jurisdiction.season)
    :undefined,[activeTech,projected,style,install]);
  const techniqueSummary=techniques?.size
    ?' Pre-snap alignment. '+Array.from(techniques.values(),t=>t.name).join('. ')+'.':'';
  const held=install?.paused('3d');
  const model=useMemo(()=>projected&&!held?resolveLivePlay(projected):undefined,[projected,held]);
  const question=gt&&live?demoRead(live)?.question:install?.paused('player-check')||model?.pass?.heldReason?undefined:
    projected&&(projected.installPolicy||projected.defense?.packageId)?demoRead(projected)?.question:look?.read.question;
  const cursor=phase*(model?.duration??0);
  const sample=useMemo(()=>model?.sample(cursor),[cursor,model]);
  const canToggleDefense=!!(fixed===undefined&&live&&projected?.defense&&!alternateFront&&!activeTech&&!gapRun);
  const defenders=alternateFront||activeTech||gapRun||(canToggleDefense&&showDefense)?projected?.defense?.defenders:undefined;
  // Sample the same paths the coach can step through in rehearsal. The solid
  // track identifies the first mover and the dashed one shows his partner.
  const tracks=useMemo(()=>{
    if(!model?.liveMotion||!projected?.defense?.packageId)return [];
    return callFocus(projected).flatMap((role,index)=>{
      const target=projected.defense?.defenders.find(d=>d.role===role);
      if(!target)return [];
      const marks=Array.from({length:15},(_,n)=>model.liveMotion!(n*.09).defense[target.id]);
      return marks.every(Boolean)?[{role,index,points:marks.map(at=>at.x+','+-at.y).join(' ')}]:[];
    });
  },[model,projected]);
  const defenseFrame=defenders&&model&&projected?teachingMotion(projected,model,cursor,true).defense:undefined;
  const moving=sample?.positions;
  const finish=model?.finish;
  const actor=(role:string)=>live?.players.find(p=>p.role===role);
  const back=actor('RB');
  const backJob=back&&model?.jobs[back.id];
  const traced=(r:Call['routes'][number])=>{
    const playerId=actor(r.role)?.id;
    // Run tracks are sampled at equal clock intervals. Draw only the
    // elapsed samples, ending on the same player position shown in 3D.
    if(gapRun&&playerId&&moving?.[playerId]){
      const index=Math.floor(phase*(r.points.length-1));
      return [...r.points.slice(0,index+1),moving[playerId]];
    }
    const route=model?.routes.find(t=>t.playerId===playerId);
    return progress(r.points,route?.endsAt?Math.min(1,cursor/route.endsAt):phase);
  };
  const {name,field,routes}=useMemo(()=>{
    const drawing=chalkboard(formation,call,flip);
    if(!live||(hash==='middle'&&!projected?.installPolicy&&!gapRun&&!five))return drawing;
    const offsets=new Map<string,number>();
    const positions=drawing.field.map(p=>{
      const at=live.players.find(a=>a.role===p.role)?.at;
      if(!at)return p;
      offsets.set(p.role,at.x-p.x);
      return {...p,x:at.x,y:at.y};
    });
    // Retain only the landmarks highlighted by this study, but trace the
    // live puller/lead and run fit rather than a generic classroom arrow.
    if(gt&&model){
      const routes=live.players.flatMap(p=>{
        if(p.role!=='RB'&&!live.assignments.some(a=>a.playerId===p.id&&a.kind==='block'&&(a.rule==='pull-kick'||a.rule==='pull-lead')))return [];
        const points=model.paths[p.id];
        return points?.length?[{role:p.role,points}]:[];
      });
      return {...drawing,name:live.formation.name,field:positions,routes};
    }
    if(gapRun&&model){
      return {...drawing,name:live.formation.name,field:positions,routes:drawing.routes.flatMap(({role})=>{
        const player=live.players.find(p=>p.role===role);
        const points=player&&model.paths[player.id];
        return points?.length?[{role,points}]:[];
      })};
    }
    if((five||projected?.installPolicy?.kind==='slant-flat')&&model?.routes.length){
      const routes=model.routes.flatMap(track=>{
        const role=live.players.find(p=>p.id===track.playerId)?.role;
        const template=drawing.routes.find(r=>r.role===role)??drawing.routes[0];
        return role&&template?[{...template,role,points:track.path}]:[];
      });
      return {...drawing,field:positions,routes};
    }
    return {...drawing,field:positions,routes:drawing.routes.map(r=>({...r,points:r.points.map(pt=>({
      ...pt,x:pt.x+(offsets.get(r.role)??0),
    }))}))};
  },[formation,call,flip,live,hash,model,projected,gapRun,gt,five]);
  const [zoomed,enlarge]=useState(false);
  const board=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const el=board.current;
    if (el&&zoomed) el.scrollLeft=(el.scrollWidth-el.clientWidth)/2;
  },[zoomed]);
  const markers=defenders?[...field,...defenders.map(d=>d.at)]:field;
  const pts=[...markers,...routes.flatMap(r=>r.points)];
  const marker=live?FIELD_PROFILES[live.fieldProfileId].hashFromCenterYd:0;
  const center=hash==='middle'?0:hash==='left'?marker:-marker;
  const span=Math.max(13,finish?Math.abs(finish.spot.x)+1:0,...pts.map(p=>Math.abs(p.x)))+1.7;
  const top=Math.max(8,finish?finish.spot.y+1:0,...pts.map(p=>p.y))+1.9;
  const bottom=Math.min(model?.pass?-7.1:-4,...pts.map(p=>p.y))-1.8;
  const radius=Math.min(.98,span/18,...markers.flatMap((p,i)=>markers.slice(i+1).map(q=>.47*Math.hypot(p.x-q.x,p.y-q.y))));
  const runButton=useRef<HTMLButtonElement>(null);
  const decisions=useRef<HTMLDivElement>(null);
  const needs=install?.check.findings.filter(f=>f.pauses.includes('3d'))??[];
  const canResolve=(fixed===undefined?canEdit:reviewCalls)&&!install?.damaged&&install?.check.weakest!=='rejected';
  // Only move focus in response to a coach action, never to a storage update.
  function focusNextCall(){
    const target=runButton.current&&!runButton.current.disabled?runButton.current:
      decisions.current?.querySelector<HTMLElement>('[data-before-run]')??decisions.current;
    target?.focus({preventScroll:true});
    target?.scrollIntoView?.({block:'center'});
  }
  const afterDecision=held&&canResolve&&rehearse?()=>requestAnimationFrame(focusNextCall):undefined;
  // On a short HS boundary the full 10-yard slot flat will not fit. Keep
  // its original job and require an explicit spot change from the coach.
  const tightStick=live?.install?.id==='stick'&&live.fieldProfileId==='hs-11@1'&&
    hash===live.formation.strength&&canEdit&&fixed===undefined&&!install?.damaged;
  const openSide=hash==='right'?'left':'right';
  function moveSpot(next:PlayDocV4['ball']['hash']){
    run(false);
    seek(0);
    place(mirrorSpot(next));
    requestAnimationFrame(focusNextCall);
  }
  const setup=held&&rehearse&&<div className="pb-setup">
    <span id={id+'-setup'}>{tightStick?
      <><strong>Stick needs more room.</strong> The 10-yard flat would cross the sideline. Move the ball to keep the route.</>:
      canResolve?
      <><strong>Before 3D</strong> {needs[0]?.question??'Review the team calls.'}</>:
      install?.damaged?'Restore your Staff Rulebook before running this play.':
      install?.check.weakest==='rejected'?'This look is unavailable.':'The head coach needs to review this play.'}</span>
    {tightStick?<><button type="button" onClick={()=>moveSpot(openSide)}>Use {openSide} hash</button>
      <button type="button" onClick={()=>moveSpot('middle')}>Use middle</button></>:canResolve&&<button type="button" onClick={focusNextCall}>
      {needs.length===1?'Review call':'Review calls'}{needs.length>1?' ('+needs.length+')':''}
    </button>}
  </div>;
  const coveragePicker=fixed===undefined&&look&&<div className="pb-defense">
    <label htmlFor={id+'coverage'}>Defense in 3D</label>
    <select id={id+'coverage'} disabled={!!live?.defense?.packageId} value={look.id} onChange={e=>{run(false);seek(0);showCoverage(e.target.value as CoverageId);}}>
      {looks.map(option=><option key={option.id} value={option.id}>{option.name}</option>)}
    </select>
    {fixedFront&&<small>{frontName(frontId)} · Base front</small>}
  </div>;
  const launch=live&&rehearse&&<div className="pb-launch">
    {fixed!==undefined&&<small>{install?.badge}</small>}
    <button ref={runButton} disabled={held} aria-describedby={held?id+'-setup':undefined} className="hub-primary pb-run" onClick={()=>{run(false);rehearse(live,cursor);}}><Box aria-hidden="true"/>Run in 3D</button>
  </div>;
  const alignment=<div className="pb-alignment">
    <p>From the ball, positive values go right and upfield.</p>
    {field.map((p,i)=><p key={i}><b>{p.role}</b> ({fmt(p.x)}, {fmt(p.y)})
      {routes.filter(r=>r.role===p.role).flatMap(r=>r.points.slice(1)).map(q=>' → ('+fmt(q.x)+', '+fmt(q.y)+')').join('')}</p>)}
    {defenders?.map(d=><p key={d.id}><b>{techniques?.get(d.id)?.name??d.role}</b> ({fmt(d.at.x)}, {fmt(d.at.y)})</p>)}
  </div>;
  return <>
    {fixed===undefined&&<div className="hub-line pb-title">
      <div className="pb-heading">
        <h2 ref={heading} tabIndex={-1}>{call?.name??name}</h2>
        <small>2D chalkboard · {call?name:formation.family}{call&&!live?five?' · Confirm the read for 3D':' · 2D only':''}</small>
        <small>{install?.badge??'Draft — Coach Verify'}</small>
      </div>
      {launch&&<div className="pb-actions">
        {canEdit&&live&&rehearse&&<CoachDrafts play={live} rehearse={rehearse} initialTechniques={activeTech} {...draftActions}/>}
        {launch}
      </div>}
      {setup}
      {formationAction}
    </div>}
    {fixed!==undefined&&<>{launch}{setup}</>}
    {fixed===undefined&&five?.controls}
    {fixed===undefined&&gt&&live&&<section className="study-options">
      <label>Counter Trey call<select value={variation} onChange={e=>{run(false);seek(0);chooseGt(e.target.value as GtCall);}}>
        {Object.entries(gtNames).map(([id,name])=><option key={id} value={id}>{name}</option>)}
      </select></label>
      <small>{demoRead(live)?.answer} Staff rehearsal only. Player lessons are paused for review.</small>
    </section>}
    <div ref={board} className={zoomed?'pb-field enlarged':'pb-field'} tabIndex={zoomed?0:undefined}
      role={zoomed?'region':undefined} aria-label={zoomed?'Enlarged drawing. Scroll sideways to see all players.':undefined}>
    <svg className="hub-board pb-board" viewBox={[-span,-top,2*span,top-bottom].join(' ')} role="img"
      aria-label={name+(call?' · '+call.name:'')+(flip?' · mirrored':'')+(defenders&&live?' · '+defensiveLook(live):'')+'. See alignment and paths in yards below.'+techniqueSummary}>
      <defs><marker id={id} viewBox="0 0 7 7" refX="6" refY="3.5" markerWidth="5" markerHeight="5" orient="auto">
        <path d="M0 0 L7 3.5 L0 7 Z" fill="#ffe17d"/></marker></defs>
      {Array.from({length:Math.ceil(top-bottom)},(_,i)=>Math.ceil(bottom)+i).map(y=>
        y%5===0
          ?<line key={y} x1={-span} x2={span} y1={-y} y2={-y} stroke="#edfff5"
            strokeWidth={y===0?.09:.055} opacity={y===0?.8:.26}/>
          :<path key={y} d={live?'M'+(center-marker-.3)+' '+(-y)+'h.6 M'+(center+marker-.3)+' '+(-y)+'h.6':'M-6.3 '+(-y)+'h.6 M5.7 '+(-y)+'h.6'} stroke="#edfff5" strokeWidth=".08" opacity=".34"/>)}
      {routes.filter(r=>r.points.length>1).map((r,i)=><polyline key={i} points={r.points.map(p=>[p.x,-p.y].join(',')).join(' ')}
        fill="none" stroke="#ffe17d" strokeWidth=".16" strokeLinejoin="round" opacity={phase>0?.46:1} markerEnd={'url(#'+id+')'}/>)}
      {phase>0&&routes.map((r,i)=><polyline key={i} fill="none" stroke="#ffe17d" strokeWidth=".19"
        points={traced(r).map(p=>[p.x,-p.y].join(',')).join(' ')}/>)}
      {phase===0&&tracks.map(t=><polyline key={t.role} points={t.points} fill="none" stroke="#ff856c"
        strokeWidth=".32" strokeDasharray={t.index?'.42 .25':undefined} strokeLinecap="round" strokeLinejoin="round"/>)}
      {defenders?.map(d=>{
        const at=defenseFrame?.[d.id]??d.at;
        const technique=techniques?.get(d.id);
        const tag=technique?.short??defenderShort(d.role);
        return <g key={d.id} data-front-role={d.role} data-technique={technique?.code} data-defender-id={d.id}
          transform={'translate('+at.x+','+-at.y+')'}>
          <title>{technique?.name??d.role}</title>
          {tracks.some(t=>t.role===d.role)&&<circle data-call-role={d.role} r={radius*1.48} stroke="#ff806c" strokeWidth=".23" fill="none"/>}
          <rect x={-radius} y={-radius} width={radius*2} height={radius*2} rx=".19" fill="#ffcb96" stroke="#102f34" strokeWidth=".08"/>
          <text textAnchor="middle" y={radius*.32} fontSize={radius*(technique?Math.min(1.2,2.9/tag.length):.9)} fontWeight="700" fill="#102f34">{tag}</text>
        </g>;
      })}
      {field.map((p,i)=>{
        const path=routes.find(r=>r.role===p.role);
        const player=actor(p.role);
        const label=install?labelFor(p.role,install.staff,install.jurisdiction.season,'offense'):p.role;
        const at=(player&&moving?.[player.id])??(path?traced(path).at(-1)??p:p);
        return <g key={i} transform={'translate('+at.x+','+-at.y+')'}>
          <circle r={radius} fill={(sample?.carrier?player?.id===sample.carrier:p.role==='QB'&&!finish)?'#ffae65':'white'}/>
          <text textAnchor="middle" y={radius*.32} fontSize={Math.min(radius,radius*2.66/Math.min(5,label.length))}
            fill="#102f34" fontWeight="700">{label.length>5?label.slice(0,4)+'…':label}</text>
        </g>;})}
      {(finish||model?.pass?.staffNoThrow)&&phase>0&&sample?.ball&&<ellipse cx={sample.ball.x} cy={-sample.ball.y} rx=".47" ry=".29" fill="#a34418" stroke="#fff" strokeWidth=".1"/>}
    </svg>
    </div>
    {activeTech&&projected&&<FrontStrip play={projected} style={style}/>}
    <div className="hub-sweep pb-tools">
      {call&&<>
        <button onClick={()=>{if(phase===1)seek(0);run(!playing);}}>{playing?'Pause':phase===1?'Replay':'Trace paths'}</button>
        <input type="range" aria-label="Diagram progress" min="0" max="1" step=".01" value={phase}
          aria-valuetext={Math.round(100*phase)+'%'} onChange={e=>{run(false);seek(Number(e.target.value));}}/>
      </>}
      {fixed===undefined&&<button aria-pressed={flip} onClick={()=>{five?.reset();run(false);seek(0);if(onMirror)onMirror(!flip);else mirror(!flip);}}>
          <FlipHorizontal2 aria-hidden="true"/>Mirror drawing
        </button>}
      {fixed===undefined&&<button className="pb-zoom" aria-label={zoomed?'Fit drawing':'Enlarge drawing'}
        title={zoomed?'Fit drawing':'Enlarge drawing'} onClick={()=>enlarge(!zoomed)}>
        {zoomed?<ZoomOut aria-hidden="true"/>:<ZoomIn aria-hidden="true"/>}
      </button>}
      {canToggleDefense&&<button className="pb-defenders" aria-pressed={showDefense} onClick={()=>setShowDefense(!showDefense)}>
        {showDefense?'Hide defense':'Show defense'}
      </button>}
    </div>
    {zoomed&&<small>Scroll sideways to see all players.</small>}
    {fixed===undefined&&call&&<p className="pb-key">{question?<><strong>{gapRun?'Ask the backs':'Ask the QB'}</strong> “{question}”</>:sideText(call.summary,flip)}</p>}
    {fixed===undefined&&live&&canEdit&&!five&&<div className="pb-hash">
      <label htmlFor={id+'-spot'}>Ball spot <HashPicker id={id+'-spot'} play={live} edit={fn=>{run(false);seek(0);place(mirrorSpot(fn(live).ball.hash));}}/></label>
      {!gt&&!alternateFront&&kindFor(live)&&<FilmBoard play={live} alternate={alternate}/>}
      <SplitNote play={live}/>
      {(hash!=='middle'||coverage!=='cover-3'||alternateFront)&&<small>Team installs use the base call. Choose Edit a copy to save this spot and defense.</small>}
    </div>}
    {coveragePicker}
    {!fixedFront&&front&&canEdit&&live&&<FrontPicker play={live} preview change={id=>{
      run(false);seek(0);
      if(!supportsFrontCoverage(id,coverage))showCoverage('cover-3');
      front.setCall?.('base');
      front.change(id);
    }}/>}
    {allowTech&&projected&&<TechniquePanel play={projected} active={activeTech} onToggle={setShowTech}/>}
    {!fixedFront&&front?.setCall&&canEdit&&live&&<CallPicker play={live} change={id=>{
      run(false);seek(0);
      const next=setDefensiveCall(live,id);
      if(next.defense?.coverageId)showCoverage(next.defense.coverageId);
      front.setCall?.(id);
    }}/>}
    {front&&!five&&!live&&(alternateFront||fixedFront)&&<div role="status">
      This call has no checked read for {frontName(frontId)}. The drawing shows offensive paths only.
      <button onClick={()=>{front.setCall?.('base');front.change('43-over');showCoverage('cover-3');}}>Restore base look</button>
    </div>}
    {live&&<div ref={decisions} tabIndex={afterDecision?-1:undefined}>
      {fixed===undefined?<InstallNotice play={live} readOnly={!canEdit} onDecision={afterDecision}/>:
        reviewCalls?<PracticeCalls play={live} onDecision={afterDecision}/>:held&&<InstallNotice play={live} readOnly/>}
    </div>}
    {fixed===undefined&&canEdit&&live&&rehearse&&<DemoPrintCards play={live} catalogPreview/>}
    {live&&model&&<details className="pb-notes pb-jobs">
      <summary>All 11 assignments</summary>
      <dl>{live.players.map(player=>{
        const job=model.jobs[player.id];
        return <div key={player.id}><dt>{player.role}</dt><dd><strong>{job?.title??'Review job'}</strong>
          {job?.detail&&job.detail!==job.title&&<span>{job.detail}</span>}</dd></div>;
      })}</dl>
    </details>}
    {projected&&model&&projected.defense&&<details className="pb-notes pb-jobs">
      <summary>All 11 defensive assignments</summary>
      <dl>{allFilmJobs(projected,model).filter(row=>row.side==='defense').map(r=>
        <div key={r.id}><dt>{r.label}</dt><dd><strong>{r.job}</strong><span>{r.first} {r.next}</span></dd></div>)}</dl>
    </details>}
    <details className="pb-notes">
      <summary>{fixed===undefined&&look?'Defense and play details · '+defensiveLook(live??look.play):'Alignment and paths in yards'}</summary>
      {fixed===undefined&&look&&call&&<>
        <small role="status">Preview only. {look.play.concept?.family==='pass'?
          'Half slide '+look.play.formation.strength+'. '+(backJob?'RB · '+backJob.title:'Review protection with your staff.'):
          'The line shows an example fit against this front.'}
        </small>
        <p>{sideText(call.summary,flip)}</p>
      </>}
      {call&&<p>{model?(gapRun?'All 22 follow the rehearsal clock. Yellow lines highlight the run and its lead blocks.':
        'All 11 follow the rehearsal clock. Yellow lines show the stored paths. Timing is illustrative.'):
        'Diagram only. Lines trace the main paths at equal progress. Check assignments and timing with your staff.'}</p>}
      {fixed===undefined&&look
        ?<details><summary>Alignment and paths in yards</summary>{alignment}</details>
        :alignment}
      {call?.sources.map((s,i)=><Link key={i} url={s} name={'Reference '+(i+1)}/>)}
    </details>
  </>;
}
function Link({url,name='Source'}:{url:string;name?:string}){
  return /^https?:\/\//i.test(url)?<a href={url} target="_blank" rel="noreferrer">{name}<ArrowUpRight/></a>:null;
}
const liveIds=new Set(plays.filter(p=>p.id==='hank'||p.id==='air-96'||practicePlay(p)).map(p=>p.id));
type StudyProps={openInstall?:(id:string)=>void;onInstall?:InstallPlay;onSavedRef?:(ref:DraftRef)=>void;day:Day;change:(d:Day)=>void;coordinator:boolean;canEdit?:boolean;rehearse:(play:PlayDocV4,time?:number,selected?:string)=>void};

function CallStudy({openInstall,onInstall,onSavedRef,play,coordinator,canEdit,rehearse,day,change,heading}:StudyProps&{play:Call;heading:StudyHeading}) {
  const {id}=play;
  const [front,changeFront]=useState('43-over');
  const [callId,setCall]=useState('base');
  const [plan,edit]=useState(()=>callPlan(day,id));
  const formation=formations.find(f=>f.id===play.formationId)!;
  const saved=callPlan(day,id);
  const added=day.installed.includes(id), pending=proposals(day).some(p=>p.id===id);
  const direction=saved.mirror?'Mirrored':'Original';
  const installHint=useId();
  const hasEditor=canEdit&&liveIds.has(id);
  return <>
    <Diagram canEdit={canEdit} heading={heading} rehearse={rehearse} formation={formation} call={play}
      front={{id:front,change:changeFront,callId,setCall}}
      draftActions={{
        onInstall:onInstall?ref=>onInstall(ref,{goal:plan.goal,target:plan.target}):undefined,
        isInstalled:ref=>day.installed.includes(draftCallId(ref)),onSavedRef,
      }} orientation={plan.mirror} onMirror={mirror=>edit({...plan,mirror})}/>
    {['counter-trey','hank','air-96'].includes(id)?<p className="staff-wait">Keep your exact call with Edit a copy → Save play → Add to Practice.</p>:
    front!=='43-over'||callId!=='base'?<p className="staff-wait">To install {frontName(front)}, choose Edit a copy, then Save play and Add to Practice.</p>:
    added||pending?<div className="staff-report" role="status">
      <strong>{added?'In the install':'Waiting for coach'} · {direction} · {saved.target} reps</strong>
      <p>{saved.goal}</p>
      {added&&!coordinator&&openInstall&&<button type="button" onClick={()=>openInstall(id)}>Open in Practice</button>}
      {saved.mirror!==plan.mirror&&<button onClick={()=>edit(saved)}>Return to saved direction</button>}
      {coordinator&&pending&&<button onClick={()=>change(removeCall(day,id))}>Withdraw proposal</button>}
      {!coordinator&&pending&&<small>Open Practice to approve or send back this call.</small>}
    </div>:<div className="staff-request">
      {saved.revision&&<p className="staff-wait">Head coach · {saved.revision}</p>}
      <details>
        <summary>Practice goal · {plan.goal} · {plan.target} reps</summary>
        <div className="staff-fields">
          <label>Goal for the group<select value={plan.goal} onChange={e=>edit({...plan,goal:e.target.value})}>
            {objectives.map(item=><option key={item}>{item}</option>)}
          </select></label>
          <label>Reps<select value={plan.target} onChange={e=>edit({...plan,target:Number(e.target.value)})}>
            {[2,3,4,5,6].map(n=><option key={n}>{n}</option>)}
          </select></label>
        </div>
      </details>
      <div className="hub-line">
          <button aria-describedby={hasEditor?installHint:undefined} onClick={()=>change(submitCall(day,id,plan,coordinator))}>
          {coordinator?saved.revision?'Resubmit proposal':'Propose to head coach':'Add to team install'}
        </button>
          {hasEditor?<small id={installHint}>Team install uses the {plan.mirror?'mirrored ':''}base call for {play.name}. Open My plays to install a saved version.</small>:
            plan.mirror&&<small>Mirrored</small>}
      </div>
    </div>}
  </>;
}

function ReviewQueue({day,open,rehearse}:{day:Day;open:(id:string)=>void;rehearse:StudyProps['rehearse']}){
  const queue=proposals(day);
  const returned=plays.filter(p=>day.staff.calls[p.id]?.revision);
  const installed=day.installed.flatMap(id=>plays.filter(p=>p.id===id));
  const copies=day.installed.filter(isDraftCall);
  const rows=[...returned,...queue,...installed];
  if(!rows.length&&!copies.length)return null;
  return <details className="staff-queue">
    <summary>Team install · {queue.length} proposed · {returned.length} returned · {installed.length+copies.length} approved</summary>
    {copies.map(id=>{
      const {play,reason}=resolveInstalledDraft(day,id);
      return <div key={id}>
        {play?<button className="hub-link" onClick={()=>rehearse(play)}>{installedName(day,id)} <ArrowUpRight/></button>:<strong>{installedName(day,id)}</strong>}
        <small>{reason??(play?defensiveLook(play)+' · ':'')+callPlan(day,id).target+' reps · Approved for practice'}</small>
      </div>;
    })}
    {rows.map(p=>{
      const plan=callPlan(day,p.id);
      return <div key={p.id}>
        <button className="hub-link" onClick={()=>open(p.id)}>{p.name} <ArrowUpRight/></button>
        <small>{plan.mirror?'Mirrored':'Original'} · {plan.target} reps</small>
        <strong>{plan.revision?'Returned · '+plan.revision:day.installed.includes(p.id)?'Approved':'In review'}</strong>
      </div>;
    })}
  </details>;
}
export function Study({day,change,coordinator,initial,initialChoice,canEdit,rehearse,onInstall,openInstall}:StudyProps&{initialChoice?:string;initial:string}){
  const [tab,switchTab]=useState(initial), [query,search]=useState(''),[choice,pick]=useState(initialChoice??''),[facet,filter]=useState('');
  const tabs=['Plays','Formations','Coaching','Methods','Rules'];
  const [compact,resize]=useState(()=>!!window.matchMedia?.('(max-width:730px)').matches);
  useEffect(()=>{
    const phone=window.matchMedia?.('(max-width:730px)');
    if(!phone)return;
    const update=()=>resize(phone.matches);
    phone.addEventListener?.('change',update);
    return ()=>phone.removeEventListener?.('change',update);
  },[]);
  const [more,expand]=useState(false);
  const [from,setFrom]=useState<Formation>();
  const [liveOnly,limit]=useState(false), [browsing,browse]=useState(false);
  const picker=useId();
  const [recent,remember]=useState<DraftRef>();
  const resultsHeading=useRef<HTMLParagraphElement>(null);
  const heading=useRef<HTMLHeadingElement>(null);
  const indexed=tab==='Plays'?searchPlays(query).filter(p=>(!from||from.id===p.formationId)&&(!liveOnly||liveIds.has(p.id)))
    .sort((a,b)=>Number(b.id==='mesh')-Number(a.id==='mesh')):[];
  const many=tab==='Rules'?ruleCards.map(r=>r.level):tab==='Formations'?formations.map(f=>f.family):
    tab==='Plays'?plays.map(p=>p.family):tab==='Coaching'?searchCoaching().map(c=>c.topic):[];
  const includes=(...fields:string[])=>fields.join(' ').toLowerCase().includes(query.toLowerCase().trim());
  const rows:{id:string;title:string;tag:string;body:React.ReactNode}[]=tab==='Methods'?
    approaches.filter(v=>includes(v.name,v.focus,v.example)).map(a=>({id:a.id,title:a.name,tag:'Coaching method',body:<>
      <p>{a.focus}</p><h3>Try at practice</h3><blockquote>{a.example}</blockquote><h3>Watch for</h3><p>{a.pitfall}</p><Link url={a.source}/>
      <button disabled={day.staffCue===a.example} onClick={()=>change({...day,staffCue:a.example})}>
        {day.staffCue===a.example?'In the staff plan':'Use in staff plan'}</button></>})):
    tab==='Rules'?ruleCards.filter(r=>includes(r.level,r.topic,r.summary,r.edition,r.section)).map(r=>({id:r.id,title:r.topic,tag:r.level,body:<>
      <p>{r.summary}</p><h3>{r.edition}</h3><p>{r.section}</p><Link url={r.source} name="Check the rule source"/>
      <p className="hint">Study guide · Confirm the league, season and local adoption before applying this rule.</p>
      <RuleFollowup day={day} change={change} id={r.id}/></>})):
    tab==='Coaching'?searchCoaching(query).map(c=>({id:c.id,title:c.title,tag:c.topic,body:<>
      <p>{c.context}</p><h3>Before the snap</h3><p>{c.pre}</p><h3>After the snap</h3><p>{c.post}</p>
      <blockquote>{c.cue}</blockquote><p>{c.question}</p><p className="hint">{c.caution}</p>
      {sourcesFor(c).map(s=><Link key={s.id} url={s.url} name={s.title}/>)}
      <button disabled={day.staffCue===c.cue} onClick={()=>change({...day,staffCue:c.cue})}>{day.staffCue===c.cue?'In the staff plan':'Use in staff plan'}</button>
    </>})):
    tab==='Formations'?formations.filter(f=>includes(f.name,f.family,f.id,...f.aliases)).map(f=>({id:f.id,title:f.name,tag:f.family,
      body:null})):
    indexed.map(c=>({id:c.id,title:c.name,tag:c.family,body:
      <CallStudy openInstall={openInstall} onSavedRef={remember} onInstall={onInstall} canEdit={canEdit} heading={heading} day={day} change={change} coordinator={coordinator} play={c} rehearse={rehearse}/>}));
  const items=rows.filter(r=>!facet||r.tag===facet);
  const current=items.find(r=>r.id===choice)??items[0];
  const open=(t:string,origin?:Formation)=>{
    switchTab(t);pick('');filter('');search('');limit(false);setFrom(origin);expand(false);
  };
  const list=(t:string,origin?:Formation)=>{
    open(t,origin);browse(true);
    window.requestAnimationFrame(()=>{
      const target=resultsHeading.current;
      target?.focus({preventScroll:true});
      target?.closest('.pb-browser')?.scrollIntoView?.({block:'nearest'});
    });
  };
  const choose=(id:string,focus=false)=>{
    pick(id);
    browse(false);
    if(focus||compact)window.requestAnimationFrame(()=>{
      heading.current?.focus({preventScroll:true});
      heading.current?.closest('.pb-title')?.scrollIntoView?.({block:'nearest'});
      if(!isDiagram)heading.current?.scrollIntoView?.({block:'nearest'});
    });
  };
  const isDiagram=tab==='Plays'||tab==='Formations';
  const viewed=tab==='Formations'&&current?formations.find(f=>f.id===current.id):undefined;
  const related=viewed?plays.filter(p=>p.formationId===viewed.id).length:0;
  const tabButton=(item:string)=>{
    const active=item===tab, toggle=active&&compact;
    return <button type="button" key={item} aria-controls={picker} aria-pressed={active}
      aria-expanded={toggle?browsing:undefined} onClick={()=>{
        if(toggle){browse(!browsing);expand(false);}
        else if(active&&!compact&&!from)browse(true);
        else list(item);
      }}>{toggle&&browsing?'Hide list':compact&&item==='Plays'?'Choose a play':item}</button>;
  };
  return <div className="pb-library">
    {coordinator&&<ReviewQueue rehearse={rehearse} day={day} open={id=>{open('Plays');choose(id,true);}}/>}
    {canEdit&&onInstall&&tab==='Plays'&&<CreatePlay autoOpen={initialChoice==='create-custom'&&choice==='create-custom'} day={day}
      onSavedRef={remember} onInstall={onInstall} rehearse={rehearse}/>}
    {canEdit&&onInstall&&tab==='Plays'&&<SavedPlays key={recent?draftCallId(recent):'initial'} day={day}
      recent={recent} onSavedRef={remember} onInstall={onInstall} rehearse={rehearse}/>}
    <nav aria-label="Playbook sections" className="pb-sections">
      {tabs.slice(0,2).map(tabButton)}
      {compact&&<button type="button" aria-expanded={more} aria-controls={picker+'-more'}
        onClick={()=>expand(!more)}>More</button>}
      <div id={picker+'-more'} hidden={compact&&!more}>{tabs.slice(2).map(tabButton)}</div>
    </nav>
    <div className="hub-library">
      <div className={browsing?'pb-browser is-open':'pb-browser'} id={picker}>
        {from&&<div className="pb-origin">
          <strong>{from.name}</strong><button type="button" onClick={()=>list('Plays')}>All plays</button>
        </div>}
        <div className="hub-filter">
          <label><Search aria-hidden="true"/><input type="search" value={query} aria-label="Search library"
            placeholder={'Search '+tab.toLowerCase()} onChange={e=>search(e.target.value)}/></label>
          {many.length>0&&<select aria-label="Filter library" value={facet} onChange={e=>filter(e.target.value)}>
            <option value="">All {tab==='Rules'?'levels':'categories'}</option>
            {[...new Set(many)].sort().map(g=><option key={g}>{g}</option>)}
          </select>}
          {tab==='Plays'&&<label className="hub-check staff-live">
            <input type="checkbox" checked={liveOnly} onChange={e=>limit(e.target.checked)}/>3D only
          </label>}
        </div>
        {current&&<>
          <button className="pb-skip" onClick={()=>choose(current.id,true)}>Skip to {current.title}</button>
          <section className="hub-shelf" aria-label={tab}>
            <p role="status" tabIndex={-1} ref={resultsHeading}>{items.length} {items.length===1?'result':'results'}
              {tab==='Plays'&&!from&&!query&&!facet&&!liveOnly&&' · '+liveIds.size+' with 3D'}</p>
            {items.map(r=><button key={r.id} aria-pressed={r.id===current.id} onClick={e=>choose(r.id,e.detail===0)}>{r.title}
              <small>{r.tag}{tab==='Plays'&&liveIds.has(r.id)?' · 3D':''}
                {tab==='Plays'&&day.installed.includes(r.id)&&<> <Check aria-hidden="true"/>Installed</>}</small></button>)}
          </section>
        </>}
      </div>
      {!current?<section><h2 role="status">No matches</h2><button onClick={()=>{open(tab);browse(true);}}>Clear filters</button></section>:
        <section className="hub-study" key={current.id}>
          {!isDiagram&&<><small>{current.tag}</small><h2 ref={heading} tabIndex={-1}>{current.title}</h2></>}
          {viewed?<Diagram heading={heading} key={viewed.id} formation={viewed} formationAction={related
            ? <button type="button" className="pb-show-plays" onClick={()=>list('Plays',viewed)}>
                See {related} {viewed.name} {related===1?'play':'plays'}<ArrowUpRight aria-hidden/>
              </button>
            : <small>Alignment only · No play is attached to this formation.</small>}/>:current.body}
        </section>}
    </div>
  </div>;
}
