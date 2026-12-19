import React,{useId,useState} from 'react';
import {Minus,Plus} from 'lucide-react';
import {
  addRoutePoint,assignRoute,moveRoutePoint,outsideOf,removeRoutePoint,routeOf,
  setRouteDepth,templatePoints,wrongRouteSide,
} from '../../football-core/playEditsV4';
import {FIELD_PROFILES,LIMITS,type PlayDocV4} from '../../football-core/playDocumentV4';
import {minimumRouteDepth,ROUTES} from '../../football-core/routes';
import type {RouteId,Yards} from '../../football-core/types';
import {nextGridMark} from './yardGrid';
import './customRoute.css';

type YardProps={
  label:string;
  decrease:string;
  increase:string;
  min:number;
  max:number;
  value:number;
  change:(value:number)=>void;
};

// Allow partial numeric input (e.g. the minus sign or first digit of "12").
// Only valid edits reach the V4 reducer. Leaving an incomplete field restores its last valid value.
export function YardField({label,decrease,increase,min,max,value,change}:YardProps){
  const id=useId();
  const [partial,setPartial]=useState<string>();
  const less=nextGridMark(value,-1), more=nextGridMark(value,1);
  const onGrid=Number.isInteger(value*2);
  const describe=(verb:string,target:number)=>verb+(onGrid?' half a yard':' to '+target+' yards');
  return <div className="draft-yard">
    <label htmlFor={id}>{label}</label>
    <div>
      <button type="button" aria-label={describe(decrease,less)} disabled={less<min}
        onClick={()=>change(less)}><Minus aria-hidden size={16}/></button>
      <input id={id} type="number" min={min} max={max} step={onGrid?'0.5':'any'} value={partial??value}
        onKeyDown={e=>{
          if(onGrid || partial!==undefined || !['ArrowUp','ArrowDown'].includes(e.key))return;
          e.preventDefault();
          const next=e.key==='ArrowUp'?more:less;
          if(next>=min&&next<=max)change(next);
        }}
        aria-invalid={partial!==undefined} aria-describedby={partial!==undefined?id+'-hint':undefined}
        onBlur={()=>setPartial(undefined)}
        onChange={e=>{
          const n=e.currentTarget.valueAsNumber;
          if(!Number.isFinite(n)||n<min||n>max||!Number.isInteger(n*2)){
            setPartial(e.currentTarget.value);
            return;
          }
          setPartial(undefined);
          if(n!==value)change(n);
        }}/>
      <button type="button" aria-label={describe(increase,more)} disabled={more>max}
        onClick={()=>change(more)}><Plus aria-hidden size={16}/></button>
    </div>
    {partial!==undefined&&<small id={id+'-hint'}>Use half yards from {min} to {max}. Still at {value} yd.</small>}
  </div>;
}

type Props={
  play:PlayDocV4;
  id:string;
  edit:(change:(play:PlayDocV4)=>PlayDocV4)=>void;
};
const shortcuts:readonly [RouteId,number][]=[['hitch',7],['slant',6],['out',5]];
const moreShapes=(Object.keys(ROUTES) as RouteId[]).filter(id=>!shortcuts.some(([key])=>key===id));
const depthSteps=[5,7,10,12,15];

// Use the same receiver-relative points as assignRoute, with the goal line at
// the top of the thumbnail. Preserve angles even for wide or very deep routes.
function RouteShape({points}:{points:Yards[]}){
  const path=[{x:0,y:0},...points];
  const xs=path.map(p=>p.x),ys=path.map(p=>p.y);
  const low=Math.min(...xs),high=Math.max(...xs),bottom=Math.min(...ys);
  const scale=Math.min(42/(high-low),24/(Math.max(...ys)-bottom));
  const drawn=path.map(p=>({x:28+(p.x-(low+high)/2)*scale,y:30-(p.y-bottom)*scale}));
  const end=drawn[drawn.length-1],prev=drawn[drawn.length-2];
  const angle=Math.atan2(end.y-prev.y,end.x-prev.x)*180/Math.PI;
  return <svg aria-hidden="true" focusable="false" viewBox="0 0 56 36" width="56" height="36"
    fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round">
    <polyline points={drawn.map(p=>p.x+','+p.y).join(' ')}/>
    <circle cx={drawn[0].x} cy={drawn[0].y} r="2.5" stroke="none" fill="currentColor"/>
    <path d="M-4 -3.5 L0 0 L-4 3.5" transform={'translate('+end.x+' '+end.y+') rotate('+angle+')'}/>
  </svg>;
}

function CustomRoute({play,id,edit}:Props){
  const [chosen,choose]=useState<number>();
  const [warning,setWarning]=useState<{play:PlayDocV4;message:string}>();
  const notice=warning?.play===play?warning.message:undefined;
  const warn=(message:string)=>setWarning(message?{play,message}:undefined);
  const route=routeOf(play,id),player=play.players.find(p=>p.id===id);
  if(!route||!player)return null;
  const points=route.points,last=points.length-1;
  const index=Math.min(chosen??last,last),pt=points[index];
  const field=FIELD_PROFILES[play.fieldProfileId];
  const hash=play.ball.hash==='middle'?0:(play.ball.hash==='left'?-1:1)*field.hashFromCenterYd;
  const fromCenter=(p:Yards)=>Math.abs(player.at.x+p.x+hash);
  const outside=(p:Yards)=>fromCenter(p)>field.widthYd/2;
  const prev=(i:number)=>points[i-1]??{x:0,y:0};
  const matches=(a:Yards,b?:Yards)=>a.x===b?.x&&a.y===b?.y;
  function change(next:PlayDocV4,i:number){
    const p=routeOf(next,id)?.points[i];
    if(!p)return;
    if(matches(p,prev(i))||matches(p,points[i+1])){
      warn('Leave space between points. Move in another direction.');
      return;
    }
    // An imported route may already cross the sideline. Let the coach nudge it back in.
    if(outside(p)&&(!points[i]||fromCenter(p)>=fromCenter(points[i]))){
      warn('That point would cross the sideline. Move the route toward the field first.');
      return;
    }
    if(matches(p,points[i])){
      warn('That point has reached the drawing limit.');
      return;
    }
    warn('');choose(i);
    edit(current=>current===play?next:current);
  }
  return <details className="draft-wide draft-custom-route">
    <summary>Custom route · {points.length} {last?'points':'point'}</summary>
    <div>
      <button type="button" disabled={points.length>=LIMITS.routePoints}
        onClick={()=>change(addRoutePoint(play,id),last+1)}>Add route point</button>
      <button type="button" disabled={!last}
        onClick={()=>{warn('');choose(undefined);edit(p=>removeRoutePoint(p,id,last));}}>Remove last point</button>
    </div>
    <label>Route point
      <select value={index} onChange={e=>{warn('');choose(Number(e.target.value));}}>
        {points.map((_,i)=><option key={i} value={i}>Point {i+1}{i===last?' · End':''}</option>)}
      </select>
    </label>
    <small aria-live="polite">{notice||<>
      {player.role} · {pt.x===0?'Straight ahead':Math.abs(pt.x)+' yd '+(pt.x<0?'left':'right')} · {Math.abs(pt.y)} yd {pt.y<0?'back':'upfield'} from start
      {outside(pt)?' · Outside the sideline':''}
    </>}</small>
    <div role="group" aria-label="Move point by half a yard">
      {([['left',-.5,0],['right',.5,0],['upfield',0,.5],['back',0,-.5]] as const).map(([direction,x,y])=>
        <button type="button" key={direction} aria-label={'Move point '+direction+' half a yard'}
          onClick={()=>change(moveRoutePoint(play,id,index,{x:pt.x+x,y:pt.y+y}),index)}>
          {direction[0].toUpperCase()+direction.slice(1)} ½ yd
        </button>)}
    </div>
    <small>Keep 1–{LIMITS.routePoints} points. Recheck the QB read after editing. Use Undo or choose a standard route above.</small>
  </details>;
}

export function DraftRouteControls({play,id,edit}:Props){
  const job=routeOf(play,id);
  const template=job?.template;
  const depth=template&&(template.depth??ROUTES[template.routeId].defaultDepth);
  const side=outsideOf(play,id);
  const reapply=job&&wrongRouteSide(play,job);
  const otherRoutes=play.players.flatMap(player=>{
    const other=player.id!==id && routeOf(play,player.id)?.template;
    return other ? [{player,route:other.routeId,depth:other.depth??ROUTES[other.routeId].defaultDepth}] : [];
  });
  // Rebuild relative to this receiver's side. Never copy a teammate's absolute
  // path, player ID, read order, or another player's protection responsibility.
  function apply(route:RouteId,yards?:number){
    if(!reapply&&template?.routeId===route&&depth===(yards??ROUTES[route].defaultDepth))return;
    edit(p=>assignRoute(p,id,route,yards));
  }
  function shortcut(route:RouteId,yards:number){
    return <button type="button" key={route}
      aria-pressed={!reapply&&template?.routeId===route&&depth===yards}
      onClick={()=>apply(route,yards)}>
      <RouteShape points={templatePoints(route,side,yards)}/>
      <span>{ROUTES[route].name} {yards} yd</span>
    </button>;
  }
  return <>
    <label className="draft-route">Route
      <select value={template?.routeId??''} onChange={e=>{
        const key=e.currentTarget.value;
        if(key.startsWith('from/')){
          const source=otherRoutes.find(o=>o.player.id===key.slice(5));
          if(source)apply(source.route,source.depth);
        }else if(Object.hasOwn(ROUTES,key))apply(key as RouteId);
      }}>
        {!template&&<option value="">Custom</option>}
        {otherRoutes.length>0&&<optgroup label="Copy a teammate’s route and depth">
          {otherRoutes.map(({player,route,depth})=><option key={player.id} value={'from/'+player.id}>
            Copy {player.role} · {ROUTES[route].name} {depth} yd
          </option>)}
        </optgroup>}
        {Object.entries(ROUTES).map(([key,r])=><option key={key} value={key}>{r.name}</option>)}
      </select>
    </label>
    {template && depth!==undefined && <YardField key={id+template.routeId}
      label="Depth (yd)" decrease="Shorten route" increase="Deepen route"
      min={minimumRouteDepth(template.routeId)} max={40} value={depth}
      change={n=>edit(p=>setRouteDepth(p,id,n))}/>}
    {template&&reapply&&<div className="draft-wide draft-reapply">
      <p>The player crossed the ball. The route still breaks the old way.</p>
      <button type="button" onClick={()=>apply(template.routeId,template.depth)}>Reapply on this side</button>
    </div>}
    {template&&<div role="group" className="draft-wide draft-depths" aria-label="Quick depth">
      {depthSteps.map(yards=><button type="button" key={yards} aria-label={'Set depth to '+yards+' yd'}
        disabled={yards<minimumRouteDepth(template.routeId)} aria-pressed={!reapply&&depth===yards}
        onClick={()=>apply(template.routeId,yards)}>{yards} yd</button>)}
    </div>}
    <div className="draft-wide draft-quick" role="group" aria-label="Quick routes">
      {shortcuts.map(([route,yards])=>shortcut(route,yards))}
    </div>
    <details className="draft-wide draft-route-tree">
      <summary>More route shapes</summary>
      <div className="draft-quick">
        {moreShapes.map(route=>shortcut(route,ROUTES[route].defaultDepth))}
      </div>
    </details>
    <CustomRoute key={id} play={play} id={id} edit={edit}/>
  </>;
}
