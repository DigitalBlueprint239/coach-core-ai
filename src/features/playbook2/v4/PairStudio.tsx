import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, ChevronLeft, FlipHorizontal2, Pause, Play, Repeat2, RotateCcw, StepBack, StepForward, Scan } from 'lucide-react';
import { flipPlay } from '../../../football-core/playEditsV4';
import { newZoneRehearsal, resolveRehearsal } from '../../../football-core/zoneRehearsal';
import { teachingMotion } from '../../../football-core/teachingMotion';
import { pairData } from './scene/pairData';
import { sampleIndex, timing, type Rep, type Source } from './scene/pairSignals';
import { duel } from './scene/duel';
import FieldScene from './scene/FieldScene';
import './rehearsal.css';
import './pairs.css';

const games = 'https://www.dvidshub.net/video/';
const army = games+'947000/125th-army-navy-football-game-b-roll';
const film = {
  handoff:['Army–Navy','Quarterback','Runner',army],
  block:['Army–Navy','Guard','Defender',army],
  drive:['Kansas City practice','Blocker','Defender',games+'854987/kansas-city-chiefs-host-military-appreciation-day-during-training-camp'],
  catch:['West Point','Interceptor','Opponent',games+'629067/army-football-b-roll-1'],
  tackle:['Army–Navy','Runner','Defender',army],
  wrap:['Atlanta practice','Runner','Defender','https://commons.wikimedia.org/wiki/File:Minicamp_day_1_highlights_of_TE_Eric_Saubert.webm'],
};
type Study = {name:string; labels:string; note:string; stops:[number,string][]; alt?:Source};
const reps:Record<Rep,Study>={
  catch:{name:'Contested catch',labels:'Receiver  /  Cornerback',
    note:'Watch the ball clear the defender’s hand and come down to the chest. This rep adapts a college interception for a receiver working against a cornerback.',
    stops:[[.76,'Load'],[1,'High point'],[1.24,'Landing'],[1.49,'Tuck']]},
  tackle:{name:'Tackle',labels:'Runner  /  Linebacker',alt:'wrap',
    note:'Follow the runner’s change of direction through the wrap. The studio models a controlled finish on one knee and leaves out the second defender.',
    stops:[[.72,'Close'],[1,'Contact'],[1.18,'Wrap'],[1.88,'One knee']]},
  block:{name:'Blocking',labels:'Tackle  /  Defensive end',alt:'drive',
    note:'Compare the pad levels at contact, then follow both sets of feet. This isolates the edge matchup from Inside Zone.',
    stops:[[.12,'First step'],[.3,'Fit'],[.55,'Load'],[1.18,'Drive']]},
  handoff:{name:'Handoff',labels:'Quarterback  /  Runner',
    note:'Watch the runner’s elbows close around the pocket as the quarterback lets go. The play sets the transfer at 0.80 seconds.',
    stops:[[.23,'Receive'],[.65,'Mesh'],[.8,'Transfer'],[1.12,'Exit']]},
};
const options=Object.keys(reps) as Rep[];
const links=[[0,1],[1,2],[1,3],[3,4],[1,5],[5,6],[2,7],[7,8],[2,9],[9,10],[8,11]];
function Trace({source,time,jump}:{source:Source;time:number;jump:(n:number)=>void}) {
  const data=pairData[source], [title,first,second,url]=film[source];
  const [start,point,end]=timing[source];
  const i=Math.round(sampleIndex(source,time)), row=data.rows[i];
  const at=(data.start+i)/data.fps;
  const bounds=useMemo(()=>{
    let w=0,h=0;
    for(const frame of data.rows) for(let k=0;k<48;k+=2) {
      w=Math.max(w,frame[k]); h=Math.max(h,frame[k+1]);
    }
    return [-104,-104,w+208,h+208].join(' ');
  },[data]);
  return <section className="ccp-trace">
    <div><strong>{title}</strong><a href={url} target="_blank" rel="noreferrer" aria-label={'Open '+title+' film at publisher'}>{at.toFixed(2)} s <ArrowUpRight size={14}/></a></div>
    <svg viewBox={bounds} role="img" aria-label={'Paired source poses at '+at.toFixed(2)+' seconds. Dashes show estimated positions.'}>
      {['#7ddcff','#ff976e'].map((stroke,index)=>{
        const p=(j:number)=>row[24*index+j];
        const seen=(j:number)=>!!(row[48+index] & (1<<j));
        return <g key={stroke} stroke={stroke} strokeLinecap="round" strokeWidth={18}>
          {links.map(([a,b])=><line key={b} x1={p(a*2)} y1={p(a*2+1)} x2={p(b*2)} y2={p(b*2+1)}
            strokeDasharray={seen(a)&&seen(b)?undefined:'17 32'} opacity={seen(a)&&seen(b)?1:.65}/>)}
          {Array.from({length:12},(_,j)=><circle key={j} cx={p(j*2)} cy={p(j*2+1)} r={j===0?57:15}
            strokeWidth={9} fill={seen(j)?stroke:'#102338'}/>)}
        </g>;
      })}
    </svg>
    <div className="ccp-key"><span>{first}</span><span>{second}</span></div>
    <small>{time<start?'First source frame':time>end?'Last source frame':'Source frame '+(data.start+i)} · Dashed limbs are estimates</small>
    <button type="button" onClick={()=>jump(point)}><Scan size={16}/>Jump to film cue</button>
  </section>;
}

function setup(flip:boolean) {
  const base=newZoneRehearsal('pairs');
  const play=flip?flipPlay(base):base;
  const model=resolveRehearsal(play);
  const id=(role:string)=>base.players.find(p=>p.role===role)!.id;
  const rt=id('RT'), qb=id('QB'), rb=id('RB');
  const de=teachingMotion(play,model,.55,true).contacts.find(c=>c.offenseId===rt)!.defenseId;
  return {play,model,rt,qb,rb,de};
}

export default function PairStudio({onClose,initial='catch',label='Back to play',initialTime}:{onClose:()=>void;initial?:Rep;label?:string;initialTime?:number}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [kind,choose]=useState(initial), [source,compare]=useState<Source>(initial);
  const [time,setTime]=useState(initialTime ?? timing[initial][1]);
  const clock=useRef(time);
  useLayoutEffect(()=>{clock.current=time;},[time]);
  const [speed,rate]=useState(.25), [loop,repeat]=useState(true), [playing,run]=useState(false);
  const [flip,mirror]=useState(false), [cut,reset]=useState(1);
  const [angle,view]=useState<'player'|'side'|'end'>('player');
  const [failed,fail]=useState(false), [ready,loaded]=useState(false);
  const study=reps[kind];
  const {play,model,rt,qb,rb,de}=useMemo(()=>setup(flip),[flip]);
  const frame=model.sample(time), motion=teachingMotion(play,model,time,true);
  const actors=kind==='tackle'||kind==='catch'?duel(kind,time,flip):undefined;
  const block=kind==='block';
  const a=actors?.a.at??frame.positions[block?rt:qb];
  const b=actors?.b.at??(block?motion.defense[de]:frame.positions[rb]);
  const isolate={offense:new Set(block?[rt]:[qb,rb]),defense:new Set(block?[de]:[]),showBall:!block};
  const jump=(n:number)=>{run(false);setTime(Math.max(0,Math.min(n,2)));};
  const toggle=()=>{ if(!playing && time>=2) setTime(0); run(v=>!v); };
  const select=(k:Rep)=>{choose(k);compare(k);jump(timing[k][1]);reset(c=>c+1);};
  useLayoutEffect(()=>{
    const el=dialog.current!, prior=document.body.style.overflow;
    document.body.style.overflow='hidden';
    el.showModal?.();
    if(!el.open) el.setAttribute('open','');
    return ()=>{el.close?.();document.body.style.overflow=prior;};
  },[]);
  useLayoutEffect(()=>{
    if (!playing || failed || !ready) return;
    let id=0, last=performance.now(), current=clock.current;
    const tick=(now:number)=>{
      const dt=Math.min(.15,(now-last)/1000)*speed;
      last=now;
      current+=dt;
      if(current>=2 && !loop){ run(false);setTime(2);return; }
      current%=2;
      setTime(current);
      id=requestAnimationFrame(tick);
    };
    id=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(id);
  },[playing,failed,ready,speed,loop]);
  const stop=study.stops.filter(([n])=>n<=time+.00001).at(-1);
  return <dialog className="ccr ccp" ref={dialog} aria-label="Paired motion" onCancel={e=>{e.preventDefault();e.stopPropagation();onClose();}}
    onKeyDown={e=>{
      e.stopPropagation();
      if(e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLSelectElement) return;
      if(e.key===','||e.key==='.'){e.preventDefault();jump(time+(e.key===','?-1:1)/60);}
      if(e.key===' ' && !(e.target instanceof HTMLButtonElement)){e.preventDefault();toggle();}
    }}>
    <header><button type="button" className="ccp-exit" onClick={onClose}><ChevronLeft size={17}/>{label}</button>
      <div><b>COACH CORE</b><span>Paired motion</span></div>
      <button type="button" aria-pressed={flip} onClick={()=>{mirror(!flip);reset(c=>c+1);}}><FlipHorizontal2 size={16}/>Mirror</button>
    </header>
    <nav aria-label="Interaction">{options.map((k,i)=><button type="button" key={k} data-rep={k} aria-pressed={k===kind} onClick={()=>select(k)}>
      <span>0{i+1}</span>{reps[k].name}</button>)}</nav>
    <div className="ccp-layout">
      <main>
        <div className="ccp-stage">
          {!failed?<FieldScene play={play} model={model} motion={motion} camera={angle} cut={cut} time={time}
            positions={frame.positions} paths={model.paths} headings={frame.headings} hidePaths clean isolate={isolate}
            pair={{kind,flip,actors,a,b}} onSelect={()=>{}} onReady={()=>loaded(true)} onFailure={()=>{fail(true);run(false);}}/>:
            <div role="alert">The 3D player rig could not load. <button type="button" onClick={()=>{loaded(false);fail(false);}}>Retry 3D</button></div>}
          {!failed&&!ready&&<div role="status">Loading player rigs…</div>}
        </div>
        <div className="ccp-deck">
          <div className="ccp-scrub"><span>{time.toFixed(2)}</span>
            <input aria-label="Rep clock" type="range" min="0" max="2" step=".001" value={time} onChange={e=>jump(Number(e.target.value))}/><span>2.00 s</span></div>
          <div className="ccp-controls">
            <button type="button" aria-label="Restart rep" onClick={()=>{setTime(0);run(true);}}><RotateCcw size={17}/></button>
            <button type="button" aria-label="Previous frame" disabled={time<=0} onClick={()=>jump(time-1/60)}><StepBack size={17}/></button>
            <button type="button" className="ccr-play" disabled={failed||!ready} onClick={toggle} aria-label={playing?'Pause':'Play'}>{playing?<Pause size={20}/>:<Play size={20} fill="currentColor"/>}</button>
            <button type="button" aria-label="Next frame" disabled={time>=2} onClick={()=>jump(time+1/60)}><StepForward size={17}/></button>
            <button type="button" aria-label="Loop rep" aria-pressed={loop} onClick={()=>repeat(!loop)}><Repeat2 size={17}/></button>
            <select aria-label="Playback speed" value={speed} onChange={e=>rate(Number(e.target.value))}>{[.125,.25,.5,1].map(v=><option key={v} value={v}>{v}×</option>)}</select>
            <select aria-label="Camera angle" value={angle} onChange={e=>{view(e.target.value as typeof angle);reset(c=>c+1);}}>
              <option value="player">Field level</option><option value="end">High angle</option><option value="side">Reverse angle</option>
            </select>
          </div>
          <div className="ccp-stops">{study.stops.map(([n,name])=><button type="button" key={name} onClick={()=>jump(n)} aria-pressed={stop?.[0]===n}>
            <span>{n.toFixed(2)}</span>{name}</button>)}</div>
        </div>
      </main>
      <aside>
        <div className="ccp-roles">{study.labels}</div><h2>{study.name}</h2><p>{study.note}</p>
        <div className="ccp-rule">Film reference</div>
        {study.alt&&<div className="ccp-sources">{[kind,study.alt].map((k,i)=><button key={k} type="button" aria-pressed={source===k}
          onClick={()=>{compare(k);jump(timing[k][1]);}}>{i?'NFL practice':'College game'}</button>)}</div>}
        <Trace source={source} time={time} jump={jump}/>
        <p className="ccp-note">Single-camera film guides the movement. Depth and contact are modeled. Drag to orbit or scroll to zoom.</p>
      </aside>
    </div>
  </dialog>;
}
