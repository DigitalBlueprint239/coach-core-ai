import {allFilmJobs} from '../../football-core/filmJobs';
import {FilmBoard} from '../playbook2/v4/FilmBoard';
import {kindFor} from '../../football-core/filmInstall';
import {demoRead} from './rehearsal';
import { FIELD_PROFILES } from '../../football-core/playDocumentV4';
import { setBall } from '../../football-core/playEditsV4';
import { HashPicker, SplitNote } from '../playbook2/v4/StaffPanel';
import { labelFor } from '../../football-core/terminology';
import React,{useId,useState,useEffect,useMemo,useRef} from 'react';
import {ArrowUpRight, Box, Check, FlipHorizontal2, List, Search, ZoomIn, ZoomOut} from 'lucide-react';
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
import {InstallNotice} from '../playbook2/v4/InstallNotice';
import {DemoPrintCards} from '../playbook2/v4/OutputCards';
import {CoachDrafts} from './CoachDrafts';
type StudyHeading=React.Ref<HTMLHeadingElement>;
export function Diagram({formation,call,rehearse,canEdit,fixed,orientation,onMirror,heading}:{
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
  const looks=useMemo(()=>call?practiceLooks(call,flip):[],[call,flip]);
  const look=looks.find(option=>option.id===coverage);
  const [spot,place]=useState<PlayDocV4['ball']['hash']>('middle');
  const mirrorSpot=(h:PlayDocV4['ball']['hash'])=>!flip||h==='middle'?h:h==='left'?'right':'left';
  const hash=mirrorSpot(spot);
  const live=useMemo(()=>look&&setBall(look.play,hash),[look,hash]);
  const alternate=useMemo(()=>{
    if(!live||!kindFor(live))return;
    const partner=plays.find(p=>p.id===(kindFor(live)==='slant-flat'?'inside-zone@1':'slant-flat'));
    const play=partner&&practicePlay(partner,flip);
    return play&&setBall(play,hash);
  },[live,flip,hash]);
  const install=useInstall(live);
  const projected=install?.projected;
  const held=install?.paused('3d');
  const model=useMemo(()=>projected&&!held?resolveLivePlay(projected):undefined,[projected,held]);
  const question=install?.paused('player-check')||model?.pass?.heldReason?undefined:
    projected?.installPolicy?demoRead(projected)?.question:look?.read.question;
  const cursor=phase*(model?.duration??0);
  const sample=useMemo(()=>model?.sample(cursor),[cursor,model]);
  const moving=sample?.positions;
  const finish=model?.finish;
  const actor=(role:string)=>live?.players.find(p=>p.role===role);
  const traced=(r:Call['routes'][number])=>{
    const route=model?.routes.find(t=>t.playerId===actor(r.role)?.id);
    return progress(r.points,route?.endsAt?Math.min(1,cursor/route.endsAt):phase);
  };
  const {name,field,routes}=useMemo(()=>{
    const drawing=chalkboard(formation,call,flip);
    if(!live||(hash==='middle'&&!projected?.installPolicy))return drawing;
    const offsets=new Map<string,number>();
    const positions=drawing.field.map(p=>{
      const at=live.players.find(a=>a.role===p.role)?.at;
      if(!at)return p;
      offsets.set(p.role,at.x-p.x);
      return {...p,x:at.x,y:at.y};
    });
    if(projected?.installPolicy?.kind==='slant-flat'&&model?.routes.length){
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
  },[formation,call,flip,live,hash,model,projected]);
  const [zoomed,enlarge]=useState(false);
  const board=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const el=board.current;
    if (el&&zoomed) el.scrollLeft=(el.scrollWidth-el.clientWidth)/2;
  },[zoomed]);
  const pts=[...field,...routes.flatMap(r=>r.points)];
  const marker=live?FIELD_PROFILES[live.fieldProfileId].hashFromCenterYd:0;
  const center=hash==='middle'?0:hash==='left'?marker:-marker;
  const span=Math.max(13,finish?Math.abs(finish.spot.x)+1:0,...pts.map(p=>Math.abs(p.x)))+1.7;
  const top=Math.max(8,finish?finish.spot.y+1:0,...pts.map(p=>p.y))+1.9;
  const bottom=Math.min(model?.pass?-7.1:-4,...pts.map(p=>p.y))-1.8;
  const radius=Math.min(.98,span/18,...field.flatMap((p,i)=>field.slice(i+1).map(q=>.47*Math.hypot(p.x-q.x,p.y-q.y))));
  const launch=live&&rehearse&&<div className="pb-launch">
    <small>{install?.badge}</small>
    <button disabled={held} className="hub-primary" onClick={()=>{run(false);rehearse(live,cursor);}}><Box aria-hidden="true"/>Run in 3D</button>
  </div>;
  const alignment=<div className="pb-alignment">
    <p>From the ball, positive values go right and upfield.</p>
    {field.map((p,i)=><p key={i}><b>{p.role}</b> ({fmt(p.x)}, {fmt(p.y)})
      {routes.filter(r=>r.role===p.role).flatMap(r=>r.points.slice(1)).map(q=>' → ('+fmt(q.x)+', '+fmt(q.y)+')').join('')}</p>)}
  </div>;
  return <>
    {fixed===undefined&&<div className="hub-line pb-title">
      <div>
        <h2 ref={heading} tabIndex={-1}>{call?.name??name}</h2>
        <small>2D chalkboard · {call?name:formation.family}{call&&!live?' · 2D only':''}</small>
        {!launch&&<small>{install?.badge??'Draft — Coach Verify'}</small>}
      </div>
      {launch}
    </div>}
    {fixed===undefined&&live&&canEdit&&<div className="pb-hash">
      <label htmlFor={id+'-spot'}>Ball spot <HashPicker id={id+'-spot'} play={live} edit={fn=>{run(false);seek(0);place(mirrorSpot(fn(live).ball.hash));}}/></label>
      {kindFor(live)&&<FilmBoard play={live} alternate={alternate}/>}
      <SplitNote play={live}/>
      {(hash!=='middle'||coverage!=='cover-3')&&<small>Team installs use the base call. Choose Edit a copy to save this spot and defense.</small>}
    </div>}
    {fixed===undefined&&live&&<InstallNotice play={live} readOnly={!canEdit}/>}
    <div ref={board} className={zoomed?'pb-field enlarged':'pb-field'} tabIndex={zoomed?0:undefined}
      role={zoomed?'region':undefined} aria-label={zoomed?'Enlarged drawing. Scroll sideways to see all players.':undefined}>
    <svg className="hub-board pb-board" viewBox={[-span,-top,2*span,top-bottom].join(' ')} role="img"
      aria-label={name+(call?' · '+call.name:'')+(flip?' · mirrored':'')+'. See alignment and paths in yards below.'}>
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
      {finish&&phase>0&&sample?.ball&&<ellipse cx={sample.ball.x} cy={-sample.ball.y} rx=".47" ry=".29" fill="#a34418" stroke="#fff" strokeWidth=".1"/>}
    </svg>
    </div>
    <div className="hub-sweep pb-tools">
      {call&&<>
        <button onClick={()=>{if(phase===1)seek(0);run(!playing);}}>{playing?'Pause':phase===1?'Replay':'Trace paths'}</button>
        <input type="range" aria-label="Diagram progress" min="0" max="1" step=".01" value={phase}
          aria-valuetext={Math.round(100*phase)+'%'} onChange={e=>{run(false);seek(Number(e.target.value));}}/>
      </>}
      {fixed===undefined
        ?<button aria-pressed={flip} onClick={()=>onMirror?onMirror(!flip):mirror(!flip)}>
          <FlipHorizontal2 aria-hidden="true"/>Mirror drawing
        </button>:launch}
      {fixed===undefined&&<button className="pb-zoom" aria-label={zoomed?'Fit drawing':'Enlarge drawing'}
        title={zoomed?'Fit drawing':'Enlarge drawing'} onClick={()=>enlarge(!zoomed)}>
        {zoomed?<ZoomOut aria-hidden="true"/>:<ZoomIn aria-hidden="true"/>}
      </button>}
    </div>
    {zoomed&&<small>Scroll sideways to see all players.</small>}
    {fixed===undefined&&call&&<p className="pb-key">{question?<><strong>Ask the QB</strong> “{question}”</>:sideText(call.summary,flip)}</p>}
    {fixed===undefined&&canEdit&&live&&rehearse&&<>
      <CoachDrafts play={live} rehearse={rehearse}/>
      <DemoPrintCards play={live}/>
    </>}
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
      <summary>{fixed===undefined&&look?'Defense and play details · '+look.name:'Alignment and paths in yards'}</summary>
      {fixed===undefined&&look&&call&&<>
        <div className="pb-defense">
          <label htmlFor={id+'coverage'}>Defense in 3D</label>
          <select id={id+'coverage'} value={look.id} onChange={e=>showCoverage(e.target.value as CoverageId)}>
            {looks.map(option=><option key={option.id} value={option.id}>{option.name}</option>)}
          </select>
        </div>
        <small role="status">Preview only. {look.play.concept?.family==='pass'?'Half slide '+look.play.formation.strength+'. The back scans away from the slide.':'The line shows an example fit against this front.'}
        </small>
        <p>{sideText(call.summary,flip)}</p>
      </>}
      {call&&<p>{model?'All 11 follow the rehearsal clock. Yellow lines show the stored paths. Timing is illustrative.':'Diagram only. Lines trace the main paths at equal progress. Check assignments and timing with your staff.'}</p>}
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
const liveIds=new Set(plays.filter(p=>practicePlay(p)).map(p=>p.id));
type StudyProps={day:Day;change:(d:Day)=>void;coordinator:boolean;canEdit?:boolean;rehearse:(play:PlayDocV4,time?:number,selected?:string)=>void};

function CallStudy({play,coordinator,canEdit,rehearse,day,change,heading}:StudyProps&{play:Call;heading:StudyHeading}) {
  const {id}=play;
  const [plan,edit]=useState(()=>callPlan(day,id));
  const formation=formations.find(f=>f.id===play.formationId)!;
  const saved=callPlan(day,id);
  const added=day.installed.includes(id), pending=proposals(day).some(p=>p.id===id);
  const direction=saved.mirror?'Mirrored':'Original';
  return <>
    <Diagram canEdit={canEdit} heading={heading} rehearse={rehearse} formation={formation} call={play}
      orientation={plan.mirror} onMirror={mirror=>edit({...plan,mirror})}/>
    {added||pending?<div className="staff-report" role="status">
      <strong>{added?'In the install':'Waiting for coach'} · {direction} · {saved.target} reps</strong>
      <p>{saved.goal}</p>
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
        <button onClick={()=>change(submitCall(day,id,plan,coordinator))}>
          {coordinator?saved.revision?'Resubmit proposal':'Propose to head coach':'Add to team install'}
        </button>
        {plan.mirror&&<small>Mirrored</small>}
      </div>
    </div>}
  </>;
}

function ReviewQueue({day,open}:{day:Day;open:(id:string)=>void}){
  const queue=proposals(day);
  const returned=plays.filter(p=>day.staff.calls[p.id]?.revision);
  const installed=day.installed.map(id=>plays.find(p=>p.id===id)!);
  const rows=[...returned,...queue,...installed];
  if(!rows.length)return null;
  return <details className="staff-queue">
    <summary>Team install · {queue.length} proposed · {returned.length} returned · {installed.length} approved</summary>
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
export function Study({day,change,coordinator,initial,initialChoice,canEdit,rehearse}:{canEdit?:boolean;initialChoice?:string;rehearse:(play:PlayDocV4,time?:number,selected?:string)=>void;day:Day;change:(d:Day)=>void;coordinator:boolean;initial:string}){
  const [tab,switchTab]=useState(initial), [query,search]=useState(''),[choice,pick]=useState(initialChoice??''),[facet,filter]=useState('');
  const tabs=['Plays','Formations','Coaching','Methods','Rules'];
  const [liveOnly,limit]=useState(false), [browsing,browse]=useState(false);
  const picker=useId();
  const mobileToggle=useRef<HTMLButtonElement>(null);
  const heading=useRef<HTMLHeadingElement>(null);
  const indexed=tab==='Plays'?searchPlays(query).filter(p=>!liveOnly||liveIds.has(p.id))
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
      body:<Diagram heading={heading} key={f.id} formation={f}/>})):
    indexed.map(c=>({id:c.id,title:c.name,tag:c.family,body:
      <CallStudy canEdit={canEdit} heading={heading} day={day} change={change} coordinator={coordinator} play={c} rehearse={rehearse}/>}));
  const items=rows.filter(r=>!facet||r.tag===facet);
  const current=items.find(r=>r.id===choice)??items[0];
  const open=(t:string)=>{switchTab(t);pick('');filter('');search('');limit(false);};
  const choose=(id:string,focus=false)=>{
    pick(id);
    browse(false);
    if(focus||mobileToggle.current?.offsetWidth) window.requestAnimationFrame(()=>heading.current?.focus());
  };
  const isDiagram=tab==='Plays'||tab==='Formations';
  return <div className="pb-library">
    {coordinator&&<ReviewQueue day={day} open={id=>{open('Plays');choose(id,true);}}/>}
    <details className="pb-more">
      <summary>Browse formations, coaching and rules</summary>
      <div className="hub-tabs">{tabs.map((item,i)=><button key={item} aria-pressed={item===tab}
        onClick={()=>{open(item);browse(true);}}>{item}
        <span>{[plays.length,formations.length,searchCoaching().length,approaches.length,ruleCards.length][i]}</span></button>)}</div>
    </details>
    <button className="pb-choose" ref={mobileToggle} aria-controls={picker} aria-expanded={browsing}
      onClick={()=>browse(!browsing)}>
      <List aria-hidden="true"/>{browsing?'Hide list':tab==='Plays'?'Choose a play':'Browse '+tab.toLowerCase()}
    </button>
    <div className="hub-library">
      <div className={browsing?'pb-browser is-open':'pb-browser'} id={picker}>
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
            <p role="status">{items.length} {items.length===1?'result':'results'}
              {tab==='Plays'&&!query&&!facet&&!liveOnly&&' · '+liveIds.size+' with 3D'}</p>
            {items.map(r=><button key={r.id} aria-pressed={r.id===current.id} onClick={()=>choose(r.id)}>{r.title}
              <small>{r.tag}{tab==='Plays'&&liveIds.has(r.id)?' · 3D':''}
                {tab==='Plays'&&day.installed.includes(r.id)&&<> <Check aria-hidden="true"/>Installed</>}</small></button>)}
          </section>
        </>}
      </div>
      {!current?<section><h2 role="status">No matches</h2><button onClick={()=>{open(tab);browse(true);}}>Clear filters</button></section>:
        <section className="hub-study" key={current.id}>
          {!isDiagram&&<><small>{current.tag}</small><h2 ref={heading} tabIndex={-1}>{current.title}</h2></>}
          {current.body}
        </section>}
    </div>
  </div>;
}
