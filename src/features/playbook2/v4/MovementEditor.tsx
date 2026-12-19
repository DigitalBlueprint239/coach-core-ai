import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeftRight, ChevronsRight, Pause, Play, RotateCcw, Undo2, X } from 'lucide-react';
import { ReactionPicker } from './ReactionPicker';
import { planReaction, type ReactionPlan } from '../../../football-core/reactionPlan';
import type { PlayDocV4, DefensiveReaction } from '../../../football-core/playDocumentV4';
import type { Yards } from '../../../football-core/types';
import { FIELD_PROFILES, jurisdictionForPlay } from '../../../football-core/jurisdiction';
import { motionOf } from '../../../football-core/playEditsV4';
import {
  motionIssues, motionPaths, motionStart, movementDefaults, sampleMotion, setPreSnapMove,
  type MotionPath, type MovementKind, type MovementOptions,
} from '../../../football-core/preSnapPath';
import { isLineman } from '../field/geometry';
import './movementEditor.css';

type Props = {
  play: PlayDocV4;
  selected: string;
  edit: (update: (current: PlayDocV4) => PlayDocV4) => void;
  select?: (id:string) => void;
  disabled?: boolean;
  onOpenChange?: (open:boolean) => void;
};
const shapes: Record<MovementKind, [string,string,string]> = {
  jet: ['Jet','M3 11 H33','Fast lateral motion through the snap.'],
  orbit: ['Orbit','M3 5 C9 5 7 18 17 18 S25 5 33 5','Loop deep behind the backfield, then flatten out.'],
  across: ['Across','M3 17 L23 6 H33','Cross the formation and finish flat.'],
  return: ['Return','M3 6 H28 Q37 6 30 14 L13 14','Start one way, then come back.'],
  shift: ['Shift','M3 15 L23 6 H33','Move into position and get set before the next action.'],
};
const round = (n:number) => Math.round(n*1000)/1000 || 0;
const role = (play:PlayDocV4,id:string) => play.players.find(p=>p.id===id)?.role ?? id;
const duration = (m:MotionPath)=>round(m.timing.endsAt-m.timing.startsAt);
const pathOffsets = (m:MotionPath) => {
  const end = m.path[m.path.length-1];
  return m.path.map(p=>({x:round(p.x-end.x),y:round(p.y-end.y)}));
};
function updatePath(play:PlayDocV4,m:MotionPath,change:Partial<MovementOptions>){
  return setPreSnapMove(play,m.playerId,{
    kind:m.kind,path:pathOffsets(m),duration:duration(m),settle:-m.timing.endsAt,...change,
  });
}

function Amount({value,change,warn,...rest}:Omit<React.InputHTMLAttributes<HTMLInputElement>,'value'|'onChange'> & {value:number;change:(value:number)=>void;warn:(message:string)=>void}){
  // Keep unfinished decimal/negative input local while the coach is typing.
  const [draft,type]=useState<string>();
  return <input type="number" inputMode="decimal" {...rest} value={draft??value}
    onBlur={()=>{type(undefined);warn('');}}
    onChange={e=>{
      const n=e.currentTarget.valueAsNumber;
      type(e.currentTarget.value);
      if(!Number.isFinite(n))warn('Enter a number or leave this field to keep the last valid value.');
      else if(n===value)warn('');
      else change(n);
    }}/>;
}

export function MovementButton({play,selected,edit,select,disabled,onOpenChange}:Props){
  const [open,setOpen]=useState(false);
  const trigger=useRef<HTMLButtonElement>(null);
  const count=play.assignments.filter(a=>a.kind==='motion').length;
  const close=()=>{
    setOpen(false);
    onOpenChange?.(false);
    trigger.current?.focus({preventScroll:true});
  };
  return <>
    <button type="button" ref={trigger} className="move-launch" aria-haspopup="dialog"
      disabled={disabled} onClick={()=>{setOpen(true);onOpenChange?.(true);}}>
      <ArrowLeftRight aria-hidden size={17}/>Motion &amp; shifts{count>0&&<span>{count}</span>}
    </button>
    {open && createPortal(<MovementEditor original={play} selected={selected} close={close}
      apply={(next,id)=>{
        edit(current=>current===play?next:current);
        select?.(id);
        close();
      }}/>,document.body)}
  </>;
}

type BoardProps = {
  play:PlayDocV4; id:string; moves:MotionPath[]; time:number; response:ReactionPlan;
  point:number; place:(p:Yards)=>void;
};
function MovementBoard({play,id,moves,time,response,point,place}:BoardProps){
  const field=FIELD_PROFILES[play.fieldProfileId];
  const center=(field.hashFromCenterYd??0)*(play.ball.hash==='right'?-1:play.ball.hash==='left'?1:0);
  const edge=center-field.widthYd/2;
  const scale=16;
  const floor=Math.max(12,...moves.flatMap(m=>m.path.map(p=>-p.y+2)),...play.players.map(p=>-p.at.y+2));
  const x=(n:number)=>(n-edge+1)*scale;
  const showing=response.status==='ready';
  const top=showing?Math.max(12,...(play.defense?.defenders??[]).map(d=>d.at.y+3)):5;
  const y=(n:number)=>(top-n)*scale;
  const alignment=showing?response.sample(time):{};
  const width=(field.widthYd+2)*scale, height=(floor+top)*scale;
  const move=moves.find(m=>m.playerId===id);
  const selected=play.players.find(p=>p.id===id)!;
  const steps=useMemo(()=>moves.map(m=>{
    const {startsAt,endsAt}=m.timing;
    return Array.from({length:100},(_,i)=>sampleMotion(m,startsAt+(endsAt-startsAt)*i/99));
  }),[moves]);
  const hash=field.hashFromCenterYd??0;
  const onField = (e:React.PointerEvent<SVGSVGElement>)=>{
    if(!move||!e.isPrimary||e.button!==0)return;
    const matrix=e.currentTarget.getScreenCTM();
    if(!matrix)return;
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
    const half=(n:number)=>Math.round(n*2)/2;
    const spot={x:half(p.x/scale+edge-1),y:half(top-p.y/scale)};
    if(spot.x<=edge||spot.x>=edge+field.widthYd||spot.y>0||spot.y< -floor)return;
    place({x:round(spot.x-selected.at.x),y:round(spot.y-selected.at.y)});
  };
  return <svg viewBox={'0 0 '+width+' '+height} className="move-turf" data-drawing={!!move}
    role="img" aria-label={'Pre-snap alignment. '+(move?'Adjust '+selected.role+' with the path controls below.':'Choose a movement below.')}
    onPointerUp={onField}>
    <rect width={width} height={height} fill="#104541"/>
    {Array.from({length:Math.ceil(floor/5)+1},(_,i)=><g key={i}>
      {i%2===0&&<rect x={scale} width={width-2*scale} y={y(-5*i)} height={5*scale} fill="#17544b"/>}
      <path d={'M16 '+y(-5*i)+' H'+(width-16)} stroke={i?'#488176':'#ffd58e'} strokeWidth={i?1.8:3}/>
    </g>)}
    {[edge,edge+field.widthYd,center-hash,center+hash].map((n,i)=>
      <path key={i} d={'M'+x(n)+' 0 V'+height} stroke="#cfe9e2" strokeWidth={i<2?4:12} strokeOpacity=".54" strokeDasharray={i<2?undefined:'1.6 14.4'}/>)}
    <text x={showing?width-116:x(0)} y="34" textAnchor="middle" fill="#ddf9ee" fontSize="21" fontWeight="700" letterSpacing="3">↑ UPFIELD</text>
    {showing&&<>
      {[5,10,15].filter(n=>n<top).map(n=><path key={n} d={'M16 '+y(n)+' H'+(width-16)} stroke="#488176" strokeWidth="1.7"/>)}
      {Object.entries(response.trails).map(([key,trail])=>
        <polyline key={key} points={trail.map(p=>x(p.x)+','+y(p.y)).join(' ')} stroke="#ffb8bc" strokeDasharray="6 5" strokeWidth="6" fill="none"/>)}
      {(play.defense?.defenders??[]).map(p=>{
        const pos=alignment[p.id]??p.at;
        const active=response.ids.includes(p.id);
        const peer=alignment[response.ids.find(key=>key!==p.id)??''];
        const shift=peer&&Math.abs(pos.y-peer.y)<2?
          Math.sign(pos.x-peer.x)*Math.max(0,(82-Math.abs(pos.x-peer.x)*scale)/2):0;
        const badge=Math.max(38,Math.min(width-38,x(pos.x)+shift));
        return <g key={p.id} data-response-role={p.role} data-spot={pos.x.toFixed(2)+','+pos.y.toFixed(2)}>
          {active&&<circle cx={x(p.at.x)} cy={y(p.at.y)} r="15" strokeDasharray="5 5" stroke="#ffdadd" strokeWidth="3" fill="none"/>}
          <path transform={'translate('+x(pos.x)+' '+y(pos.y)+')'} d="M-9 -9L9 9M9 -9L-9 9"
            stroke={active?'#ffbac0':'#aecbc7'} strokeWidth={active?7:4} strokeLinecap="round"/>
          {active&&<g transform={'translate('+badge+' '+(y(pos.y)-31)+')'}>
            <rect x="-36" y="-13" width="72" height="25" rx="5" fill="#7c293b"/>
            <text fontSize={p.role.length>4?15:18} fill="white" fontWeight="800" textAnchor="middle" y="6">{p.role}</text>
          </g>}
        </g>;
      })}
    </>}
    {moves.map((m,i)=>{
      const path=steps[i], start=path[0], active=m.playerId===id;
      const color=active?'#ffb267':'#79eadd';
      return <g key={m.playerId}>
        <polyline points={path.map(p=>x(p.x)+','+y(p.y)).join(' ')} stroke={color} strokeWidth="5" fill="none" strokeDasharray="10 6"/>
        <circle cx={x(start.x)} cy={y(start.y)} r="11" fill="#0d3631" stroke={color} strokeWidth="4"/>
        {active&&m.path.slice(0,-1).map((p,j)=><circle key={j} cx={x(p.x)} cy={y(p.y)}
          r={j===point?14:7} fill="none" stroke="#ffdcad" strokeWidth="3"/>)}
      </g>;
    })}
    {[...play.players].sort((a,b)=>Number(a.id===id)-Number(b.id===id)).map(p=>{
      const m=moves.find(item=>item.playerId===p.id);
      const pos=m?sampleMotion(m,time):p.at;
      const active=p.id===id;
      return <g key={p.id} data-role={p.role} data-spot={pos.x.toFixed(2)+','+pos.y.toFixed(2)}>
        {m&&<circle cx={x(p.at.x)} cy={y(p.at.y)} r="16" fill="none" stroke="#ecfffa" strokeDasharray="4 3" strokeWidth="3"/>}
        <g transform={'translate('+x(pos.x)+' '+y(pos.y)+')'}>
          <circle r={active?18:15} fill={active?'#ffb265':m?'#82ebd3':'#0c2640'} stroke={active?'#fff1c9':'#a2c7cf'} strokeWidth="2"/>
          <text y="6" fontSize={p.role.length>1?16:19} textAnchor="middle" fill={m||active?'#102338':'white'} fontWeight="800">{p.role}</text>
        </g>
      </g>;
    })}
  </svg>;
}

type EditorProps={original:PlayDocV4;selected:string;close:()=>void;apply:(p:PlayDocV4,id:string)=>void};
function MovementEditor({original,selected,close,apply}:EditorProps){
  const title=useId(), dialog=useRef<HTMLDialogElement>(null);
  const candidates=original.players.filter(p=>!isLineman(p.role)&&p.role!=='QB' || !!motionOf(original,p.id));
  const [id,pick]=useState(()=>candidates.find(p=>p.id===selected&&(!p.onLine||motionOf(original,p.id)))?.id ??
    candidates.find(p=>motionOf(original,p.id))?.id ?? candidates.find(p=>!p.onLine&&p.role==='H')?.id ?? candidates.find(p=>!p.onLine)?.id ?? candidates[0]?.id ?? selected);
  const [changes,save]=useState<PlayDocV4[]>([]);
  const play=changes.at(-1)??original;
  const player=play.players.find(p=>p.id===id)!;
  const [point,aim]=useState(0);
  const [notice,warn]=useState('');
  const blockedPress=useRef(false);
  const [t,seek]=useState(0);
  const [running,run]=useState(false);
  const first=motionStart(play);
  const moves=useMemo(()=>motionPaths(play).sort((a,b)=>a.timing.startsAt-b.timing.startsAt),[play]);
  const response=useMemo(()=>planReaction(play),[play]);
  const issues=useMemo(()=>{
    const problems=motionIssues(play);
    if(!problems.length&&response.status==='blocked')problems.push({message:response.message,playerIds:response.ids});
    return problems;
  },[play,response]);
  const selectedMove=moves.find(m=>m.playerId===id);
  const offsets=selectedMove?pathOffsets(selectedMove):[];
  const index=Math.max(0,Math.min(point,offsets.length-2));
  const active=moves.find(m=>m.timing.inMotionAtSnap);
  const still=moves.filter(m=>!m.timing.inMotionAtSnap);
  const reset=jurisdictionForPlay(play).motion.setSeconds;
  const setBy=round(reset-(active?.timing.startsAt??0));
  const canReset=still.some(m=>-m.timing.endsAt<setBy);
  const originalJob=play.assignments.find(a=>a.playerId===id&&a.kind!=='motion');
  const onLine=player.onLine||player.at.y>=-1;
  const dirty=changes.length>0 && JSON.stringify(original)!==JSON.stringify(play);
  useEffect(()=>{
    const node=dialog.current!;
    node.showModal();
    node.querySelector<HTMLSelectElement>('select')?.focus({preventScroll:true});
    return ()=>node.close();
  },[]);
  useEffect(()=>{
    if(!running)return;
    let handle=0;
    const start=performance.now();
    const tick=(now:number)=>{
      const next=Math.min(0,first+(now-start)/1000);
      seek(next);
      if(next<0)handle=requestAnimationFrame(tick);
      else run(false);
    };
    handle=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(handle);
  },[running,first]);
  function stop(){run(false);seek(0);}
  function choose(target:string){pick(target);aim(0);warn('');stop();}
  function change(next:PlayDocV4){
    stop();
    if(next===play){warn('Check the point or timing. Keep moves within 30 seconds. Leave the field to restore the last valid value.');return;}
    warn('');
    save(history=>[...history.slice(-49),next]);
  }
  function setResponse(call?:DefensiveReaction){
    const next={...play};
    if(call)next.reaction=call;
    else delete next.reaction;
    if(next.read.some(step=>step.focus.startsWith('Target ')))next.read=[];
    delete next.hot;
    change(next);
    if(call){
      const move=moves.find(m=>m.playerId===call.moverId)!;
      const {startsAt,endsAt}=move.timing;
      choose(call.moverId);
      seek(move.kind==='return'?startsAt+(endsAt-startsAt)*.6:startsAt);
    }
  }
  function shape(kind:MovementKind){
    aim(0);
    const next=setPreSnapMove(play,id,movementDefaults(play,id,kind));
    if(next===play){warn('');stop();}else change(next);
  }
  function adjust(changes:Partial<MovementOptions>){
    if(selectedMove)change(updatePath(play,selectedMove,changes));
  }
  function place(next:Yards){
    if(offsets[index].x===next.x&&offsets[index].y===next.y){warn('');return;}
    const path=offsets.map((p,i)=>i===index?next:p);
    adjust({path});
  }
  function addPoint(){
    const a=offsets[index],b=offsets[index+1];
    const path=[...offsets];
    path.splice(index+1,0,{x:round((a.x+b.x)/2),y:round((a.y+b.y)/2)});
    adjust({path});aim(index+1);
  }
  function alignShifts(){
    let next=play;
    for(const m of still){
      if(-m.timing.endsAt>=setBy)continue;
      const revised=updatePath(next,m,{settle:setBy});
      if(revised===next){warn('Shorten the moves so all shifts can finish in time.');return;}
      next=revised;
    }
    change(next);
  }
  const exit=()=>{
    if(dirty&&!window.confirm('Discard your motion and shift changes?'))return;
    dialog.current?.close();
    close();
  };
  function commit(){
    if(!dirty||issues.length||notice)return;
    dialog.current?.close();
    apply(play,id);
  }
  const jump=(n:number)=>{run(false);seek(n);};
  const current=selectedMove?.timing;
  const label=player.role;
  return <dialog className="movement-editor" aria-labelledby={title} ref={dialog}
    onPointerDownCapture={()=>{
      // A pointer-down blurs the invalid field. The same click must not apply
      // the restored number when the button becomes enabled before pointer-up.
      blockedPress.current=!!notice;
    }}
    onKeyDown={e=>{
      blockedPress.current=false;
      e.stopPropagation();
      if(e.key==='Escape'){e.preventDefault();if(!e.repeat)exit();return;}
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();commit();}
    }}
    onCancel={e=>{e.preventDefault();e.stopPropagation();exit();}}>
    <header><h2 id={title}>Motion &amp; shifts</h2><button type="button" aria-label="Close movement editor" onClick={exit}><X size={21}/></button></header>
    <div className="move-body">
      <div className="move-demo">
        <div className="move-turf-head"><strong>Before the snap</strong><span>{t<0?(-t).toFixed(1)+' s to snap':'At the snap'}</span></div>
        <MovementBoard {...{play,id,moves,point:index,time:t,place,response}}/>
        <div className="move-legend"><span>○ Start</span><span>◌ Snap spot</span><span>● {label}</span>{response.status==='ready'&&<span className="move-check-key">× Defense</span>}</div>
        <div className="move-controls">
          <button type="button" disabled={!moves.length} onClick={()=>{if(running)run(false);else{seek(first);run(true);}}}>
            {running?<Pause size={16}/>:<Play size={16}/>}{running?'Pause':'Preview'}</button>
          <input type="range" min={first} max={0} step="any" aria-label="Time before snap" disabled={!moves.length}
            value={t} onChange={e=>jump(Number(e.target.value))}/>
          <button type="button" disabled={!moves.length} onClick={()=>jump(0)}>Snap</button>
        </div>
        {moves.length>0&&<div className="move-sequence" role="group" aria-label="Movement order">
          {moves.map(m=><button key={m.playerId} type="button" aria-pressed={m.playerId===id} onClick={()=>choose(m.playerId)}>
            <strong>{role(play,m.playerId)} · {shapes[m.kind][0]}</strong>
            <span>{-m.timing.startsAt} s → {m.timing.inMotionAtSnap?'snap':(-m.timing.endsAt)+' s set'}</span>
          </button>)}
        </div>}
      </div>
      <div className="move-options">
        <label>Move a player
          <select value={id} onChange={e=>choose(e.target.value)}>
            {candidates.map(p=><option key={p.id} value={p.id}>{p.role}{p.label?' · '+p.label:''}{p.onLine?' · On line':''}</option>)}
          </select>
        </label>
        <p>The marker is {label}’s spot at the snap. {originalJob?'The assignment after the snap stays in place.':'Keep the job after the snap separate.'}</p>
        {onLine&&<p className="move-note">{label} is on the line. Choose a shift to get set, or pick a back for motion.</p>}
        <div role="group" aria-label="Movement type" className="move-kinds">
          {(Object.keys(shapes) as MovementKind[]).map(k=>{
            const [name,d]=shapes[k];
            const dx=k==='return'?'M18 10l-5 4 5 4':k==='orbit'?'M29 1l4 4-4 4':k==='shift'||k==='across'?'M29 2l4 4-4 4':'M29 7l4 4-4 4';
            return <button type="button" key={k} disabled={onLine&&k!=='shift'} aria-pressed={selectedMove?.kind===k} onClick={()=>shape(k)}>
              <svg aria-hidden="true" viewBox="0 0 36 22"><path d={d+' '+dx}/></svg>{name}
            </button>;
          })}
        </div>
        {moves.length>0&&play.defense&&<ReactionPicker play={play} moves={moves} response={response} change={setResponse}/>}
        {!selectedMove?<p>{moves.length?'Pick a move to add this player to the sequence.':'Choose a move. You can add several players before applying.'}</p>:<>
          <p>{shapes[selectedMove.kind][2]} Tap the field to place {index===0?'the start':'turn '+index}.</p>
          <div className="move-settings">
            <label htmlFor={title+'-time'}>Travel time · s
              <Amount warn={warn} id={title+'-time'} min=".1" max="30" step=".1" value={duration(selectedMove)}
                change={value=>adjust({duration:value})}/>
            </label>
            {selectedMove.kind==='shift'?<label htmlFor={title+'-set'}>Set before snap · s
              <Amount warn={warn} id={title+'-set'} min=".1" max="29" step=".1" value={-selectedMove.timing.endsAt}
                change={value=>adjust({settle:value})}/>
            </label>:<button type="button" onClick={()=>adjust({path:offsets.map(p=>({...p,x:-p.x}))})}><ArrowLeftRight size={16}/>Reverse side</button>}
          </div>
          <details className="move-points" key={id}>
            <summary>Fine-tune the path</summary>
            <label>Point to move<select value={index} onChange={e=>aim(Number(e.target.value))}>
              {offsets.slice(0,-1).map((_,i)=><option key={i} value={i}>{i===0?'Start':'Turn '+i}</option>)}
            </select></label>
            <div className="move-settings">
              {(['x','y'] as const).map(axis=><label key={axis} htmlFor={title+'-'+axis}>{axis==='x'?'Across · yd':'Depth · yd'}
                <Amount warn={warn} id={title+'-'+axis} step=".5" value={round((offsets[index][axis]+player.at[axis])*(axis==='x'?1:-1))}
                  change={value=>place({...offsets[index],[axis]:round(value*(axis==='x'?1:-1)-player.at[axis])})}/>
              </label>)}
              <button type="button" disabled={offsets.length>=12} onClick={addPoint}>Add turn</button>
              <button type="button" disabled={index===0} onClick={()=>{adjust({path:offsets.filter((_,i)=>i!==index)});aim(0);}}>Remove turn</button>
            </div>
            <p>Across is measured from the ball. Use negative for left. Depth is yards behind the line.</p>
          </details>
          <div className="move-bottom">
            <button type="button" onClick={()=>shape(selectedMove.kind)}><RotateCcw size={15}/>Reset path</button>
            <button type="button" onClick={()=>{change(setPreSnapMove(play,id,null));aim(0);}}>Remove {label} move</button>
          </div>
        </>}
        {!selectedMove&&motionOf(play,id)&&<button type="button" onClick={()=>change(setPreSnapMove(play,id,null))}>Clear incomplete {label} movement</button>}
      </div>
    </div>
    <footer>
      <div className="move-message" role="status">
        {notice||issues[0]?.message||(active&&still.length?'Shift, get set, then start motion.':current?'Choose another player to add a move.':'No changes until you apply.')}
        {canReset&&<button type="button" onClick={alignShifts}>Set shifts {setBy} s before snap</button>}
      </div>
      <div className="move-actions">
        <button type="button" disabled={!changes.length} onClick={()=>{stop();warn('');aim(0);save(changes.slice(0,-1));}}><Undo2 size={16}/> Undo</button>
        <button type="button" onClick={exit}>Cancel</button>
        <button type="button" className="move-apply" disabled={!dirty||!!issues.length||!!notice} onClick={e=>{if(!blockedPress.current||e.detail===0)commit();}}>
          Apply{moves.length>1?' sequence':' move'} <ChevronsRight size={16}/>
        </button>
      </div>
    </footer>
  </dialog>;
}
