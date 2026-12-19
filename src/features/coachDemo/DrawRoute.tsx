import React, {useEffect, useId, useRef, useState} from 'react';
import {Undo2, X} from 'lucide-react';
import {LIMITS, type PlayDocV4} from '../../football-core/playDocumentV4';
import {snapYd} from '../../football-core/playEditsV4';
import type {Yards} from '../../football-core/types';
import {FieldSheetV4} from '../playbook2/v4/FieldSheetV4';
import {fromSvg,pathD,sx,sy} from '../playbook2/field/geometry';
import {drawingBounds,origin,samePoint,strokePoints} from './drawingPoints';
import './drawRoute.css';

type Props = {play:PlayDocV4; id:string; cancel:()=>void; apply:(points:Yards[])=>void};
const directions:Record<string,Yards> = {
  ArrowLeft:{x:-.5,y:0},ArrowRight:{x:.5,y:0},ArrowUp:{x:0,y:.5},ArrowDown:{x:0,y:-.5},
};
const distance = (p:Yards) => (p.x?Math.abs(p.x)+' yd '+(p.x<0?'left':'right')+' · ':'')+
  Math.abs(p.y)+' yd '+(p.y<0?'back':'upfield');

export function DrawRoute({play,id,apply,cancel}:Props) {
  const dialog=useRef<HTMLDialogElement>(null);
  const pad=useRef<SVGRectElement>(null);
  const stroke=useRef<{pointer:number; points:Yards[]}|undefined>(undefined);
  const [points,setPoints]=useState<Yards[]>([]);
  const [trace,preview]=useState<Yards[]>([]);
  const [cursor,aim]=useState<Yards>();
  const [message,warn]=useState('');
  const title=useId(), arrow=title.replace(/:/g,'')+'-tip';
  const receiver=play.players.find(p=>p.id===id)!;
  const start=receiver.at, last=points.at(-1)??origin;
  const {left,right}=drawingBounds(play,start);
  const at=(p:Yards)=>({x:p.x+start.x,y:p.y+start.y});
  const path=[origin,...points,...trace].map(at);
  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    pad.current?.focus({preventScroll:true});
    return ()=>el.close();
  },[]);

  function bound(p:Yards) {
    const box=pad.current!.ownerSVGElement!.viewBox.baseVal;
    const low=Math.ceil((fromSvg(0,box.y+box.height-10).y-start.y)*2)/2;
    const high=Math.floor((fromSvg(0,box.y+12).y-start.y)*2)/2;
    const max=LIMITS.coordinateYd;
    return {x:Math.max(left,-max,Math.min(right,max,snapYd(p.x))),
      y:Math.max(low,-max,Math.min(high,max,snapYd(p.y)))};
  }
  function offset(e:React.PointerEvent<SVGRectElement>) {
    const m=e.currentTarget.getScreenCTM();
    if (!m) return;
    const xy=new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse());
    const location=fromSvg(xy.x,xy.y);
    return bound({x:location.x-start.x,y:location.y-start.y});
  }
  function add(next:Yards[]) {
    if (!next.length || samePoint(next[0],last)) {warn('Choose a different spot for the next point.');return;}
    if (points.length+next.length>LIMITS.routePoints) {warn('Keep up to '+LIMITS.routePoints+' points. Undo a point or draw a simpler line.');return;}
    setPoints([...points,...next]);warn('');aim(undefined);
  }
  function undo() {setPoints(points.slice(0,-1));warn('');aim(undefined);}
  function close() {dialog.current?.close();cancel();}
  const hint=message || (cursor?'Cursor · '+distance(cursor)+' · Enter to add':
    points.length?'Point '+points.length+' · '+distance(last):'Start at '+receiver.role+' or tap the first break.');
  return <dialog className="draw-route" ref={dialog} aria-labelledby={title}
    onKeyDown={e=>{e.stopPropagation();if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s')e.preventDefault();}} onCancel={e=>{e.preventDefault();e.stopPropagation();close();}}>
    <div className="draw-title"><h3 id={title}>Draw {receiver.role} route</h3>
      <button type="button" aria-label="Close drawing" onClick={close}><X size={20} aria-hidden/></button>
    </div>
    <p id={title+'-tip'}>Draw a line or tap each turn. Arrow keys move ½ yd. Enter adds a point.</p>
    <FieldSheetV4 play={play} selected={id} sketch={<>
      <defs><marker id={arrow} viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto">
        <path d="M0 0 L10 5 L0 10 z" fill="#ffac55"/></marker></defs>
      <g pointerEvents="none">
        {path.length>1&&<path d={pathD(path)} fill="none" stroke="#ffac55" strokeWidth={4}
          strokeLinejoin="round" strokeLinecap="round" markerEnd={'url(#'+arrow+')'}/>}
        {points.map((p,i)=><circle key={i} cx={sx(at(p).x)} cy={sy(at(p).y)} r="4" fill="#fff" stroke="#eb720d" strokeWidth="2"/>)}
        {cursor&&<><path d={pathD([at(last),at(cursor)])} fill="none" stroke="white" strokeDasharray="5 3" strokeWidth="2"/>
          <circle cx={sx(at(cursor).x)} cy={sy(at(cursor).y)} r="7" fill="none" stroke="white" strokeWidth="3"/></>}
      </g>
      <rect x="-1600" y="-1600" width="3200" height="3200" fill="transparent" ref={pad} className="draw-pad"
        role="button" tabIndex={0} aria-label={'Draw route for '+receiver.role} aria-describedby={title+'-tip'}
        onPointerDown={e=>{
          if(!e.isPrimary||e.button!==0||stroke.current)return;
          const first=offset(e);
          if(!first)return;
          e.currentTarget.setPointerCapture(e.pointerId);
          stroke.current={pointer:e.pointerId,points:[first]};
          aim(undefined);warn('');
        }}
        onPointerMove={e=>{
          const mark=stroke.current;
          if(!mark||mark.pointer!==e.pointerId)return;
          const p=offset(e);
          if(!p||samePoint(p,mark.points.at(-1)!))return;
          mark.points.push(p);
          preview([...mark.points]);
        }}
        onPointerUp={e=>{
          const mark=stroke.current;
          if(!mark||mark.pointer!==e.pointerId)return;
          const p=offset(e);
          stroke.current=undefined;preview([]);
          if(!p)return;
          const samples=mark.points;
          if(Math.hypot(samples[0].x-last.x,samples[0].y-last.y)<2)samples.shift();
          add(strokePoints(last,[...samples,p]));
        }}
        onLostPointerCapture={e=>{
          if(stroke.current?.pointer===e.pointerId){stroke.current=undefined;preview([]);}
        }}
        onKeyDown={e=>{
          if(stroke.current)return;
          const step=directions[e.key];
          if(step){
            e.preventDefault();warn('');
            const base=cursor??last;
            aim(bound({x:base.x+step.x,y:base.y+step.y}));
          }else if(e.key==='Enter'||e.key===' '){
            e.preventDefault();if(!e.repeat)add([cursor??bound({x:last.x,y:last.y+5})]);
          }else if(e.key==='Backspace'){e.preventDefault();undo();}
        }}/>
    </>}/>
    <div className="draw-hint" role="status">{hint}</div>
    <div className="draw-buttons">
      <button type="button" onClick={undo} disabled={!points.length}><Undo2 size={16} aria-hidden/>Undo point</button>
      <button type="button" onClick={close}>Cancel</button>
      <button type="button" className="draft-cta" disabled={!points.length||!!trace.length}
        onClick={()=>{dialog.current?.close();apply(points);}}>Use route</button>
    </div>
  </dialog>;
}
