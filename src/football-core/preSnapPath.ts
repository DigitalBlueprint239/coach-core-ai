import { FIELD_PROFILES, jurisdictionForPlay, validMotionTiming, type MotionTiming } from './jurisdiction';
import { setMotion } from './playEditsV4';
import { spreadSplits } from './receiverSplits';
import { validMotionOffsets, type AssignmentV4, type PlayDocV4, type PlayerId } from './playDocumentV4';
import type { Yards } from './types';

type Motion = Extract<AssignmentV4, {kind:'motion'}>;
export type MovementKind = Motion['motion'] | 'shift';
export type MovementOptions = {
  kind: MovementKind;
  direction?: 'left'|'right';
  width?: number;    // lateral yards, or the distance to the turn for a return
  depth?: number;    // extra yards behind the snap landmark
  duration?: number; // seconds moving
  settle?: number;   // seconds set before the snap, zero means still moving
  path?: Yards[];    // optional custom offsets, ending at the player's snap landmark
};
export type MotionPath = { playerId: PlayerId; kind: MovementKind; path: Yards[]; timing: MotionTiming };
type Issue = { message: string; playerIds: PlayerId[] };
const distance = (a:Yards,b:Yards) => Math.hypot(a.x-b.x,a.y-b.y);
const lengthOf = (path:Yards[]) => path.reduce((sum,p,i)=>i ? sum+distance(p,path[i-1]) : 0,0);
const time = (v:number) => Math.round(v*1000)/1000 || 0;

export function movementDefaults(play:PlayDocV4,id:PlayerId,kind:MovementKind):Required<Omit<MovementOptions,'path'>> {
  const player=play.players.find(p=>p.id===id);
  const x=player?.at.x??0;
  const around = kind==='orbit';
  const reversal = kind==='return';
  const shift = kind==='shift';
  const back = Math.abs(x)<4;
  // Receivers land at their installed split. Backs start wider to clear the QB.
  const outward = x===0 ? play.formation.strength==='right' : x>0;
  const right=(reversal!==back) ? !outward : outward;
  // A boundary slot refits toward midfield on a hash. Size a new Doubles
  // orbit from the original split so its deep bend also clears the QB/RB
  // after the coach restores the full split. Never refit a saved path.
  const wide = around && play.formation.sourceId==='doubles' && play.ball.hash!=='middle'
    ? spreadSplits(play,FIELD_PROFILES[play.fieldProfileId],'middle')?.find(s=>s.id===id)?.original
    : undefined;
  const width=shift?3:reversal?4:back?5:Math.min(25, Math.abs(wide??x)+(around?5:4.5));
  const depth=around?6:kind==='across'?1:0;
  const active=play.assignments.find(a=>a.kind==='motion'&&a.playerId!==id&&a.timing?.inMotionAtSnap);
  const reset=jurisdictionForPlay(play).motion.setSeconds;
  const settle=shift ? reset-(active?.kind==='motion' ? active.timing?.startsAt??0 : 0) : 0;
  const duration=Math.ceil((width*(reversal?2:1)+depth*(around?1.6:1))*10/(shift?3:kind==='jet'?7:5.5))/10;
  return {kind, direction:right?'right':'left', width, depth, duration, settle:time(settle)};
}

function offsets(o:Required<Omit<MovementOptions,'path'>>):Yards[] {
  const d=(o.direction==='left'?-1:1)*o.width;
  const end={x:0,y:0};
  if(o.kind==='return') return [end,{x:d,y:-o.depth},{x:d*.45,y:0},end];
  if(o.kind==='orbit') return [
    {x:-d,y:0},{x:-d*.91,y:-o.depth},{x:-d*.19,y:-o.depth},
    {x:-d*.1,y:0},end,
  ];
  const start={x:-d,y:o.depth?-o.depth:0};
  return o.kind==='shift'||!o.depth?[start,end]:[start,{x:-d*.24,y:0},end];
}

/**
 * The authored marker stays at the snap spot. One independent move per player
 * leaves post-snap jobs alone. Author motion first to time shifts automatically.
 *
 * const jet = setPreSnapMove(play, hId, { kind:'jet', width:16, duration:2.5 });
 * const draft = setPreSnapMove(jet, yId, { kind:'shift' });
 *
 * To draw a custom path, pass offsets in yards, ending at {x:0,y:0}.
 * Invalid input is a no-op. Call motionIssues(draft) before committing a
 * preview. A changed drawing needs a fresh coach progression on passes.
 */
export function setPreSnapMove(play:PlayDocV4,id:PlayerId,options:MovementOptions|null):PlayDocV4 {
  if(options===null) return setMotion(play,id,null);
  if(!options || !['return','jet','orbit','across','shift'].includes(options.kind) ||
    (options.direction!==undefined && !['left','right'].includes(options.direction)) ||
    (options.path!==undefined && !validMotionOffsets(options.path))) return play;
  if(!play.players.some(p=>p.id===id)) return play;
  const o={...movementDefaults(play,id,options.kind),...options};
  if(![o.width,o.depth,o.duration,o.settle].every(Number.isFinite)||o.width<=0||o.depth<0||
    o.duration<=0||o.settle<0||o.settle+o.duration>30||o.kind==='shift'&&!o.settle) return play;
  const path=o.path??offsets(o);
  if(!validMotionOffsets(path))return play;
  const active=o.settle===0;
  const timing:MotionTiming={startsAt:time(-o.duration-o.settle),endsAt:time(-o.settle),inMotionAtSnap:active,
    ...(active&&{forwardAtSnap:path[path.length-2].y<0})};
  if(!validMotionTiming(timing))return play;
  return setMotion(play,id,o.kind==='shift'?'across':o.kind,{timing,path});
}

// A single snap-relative clock is shared by the editor, print and rehearsal.
// A legacy label or timing-only annotation never generates a path.
export function motionPaths(play:PlayDocV4):MotionPath[] {
  const paths:MotionPath[]=[];
  for(const a of play.assignments){
    if(a.kind!=='motion'||!validMotionOffsets(a.path)||!validMotionTiming(a.timing)||a.timing.startsAt < -30)continue;
    const p=play.players.find(p=>p.id===a.playerId);
    if(p)paths.push({playerId:p.id,kind:a.timing.inMotionAtSnap?a.motion:'shift',
      path:a.path.map(q=>({x:p.at.x+q.x,y:p.at.y+q.y})),timing:{...a.timing}});
  }
  return paths;
}
export const motionStart=(play:PlayDocV4)=>Math.min(-1,...motionPaths(play).map(m=>m.timing.startsAt));

// Piecewise Hermite interpolation with monotone tangents keeps each coordinate
// between its authored waypoints. Slow down through reversals, stop on shifts.
function interpolate(a:number,b:number,lead:number,trail:number,k:number){
  const slope=b-a;
  const tangent=(v:number)=>v*slope>0 ? 2*v*slope/(v+slope) : 0;
  const u=1-k;
  return a+slope*k*k*(3-2*k)+k*u*(u*tangent(lead)-k*tangent(trail));
}
export function sampleMotion(move:MotionPath,t:number):Yards{
  const {path,timing:{startsAt,endsAt,inMotionAtSnap}}=move;
  if(t<=startsAt)return {...path[0]};
  if(t>=endsAt)return {...path[path.length-1]};
  const fraction=(t-startsAt)/(endsAt-startsAt);
  // Acceleration from a stance, steady through-snap speed or smooth settling.
  const progress=inMotionAtSnap ? fraction*fraction*(2-fraction) : fraction*fraction*(3-2*fraction);
  let remaining=progress*lengthOf(path);
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],span=distance(a,b);
    if(remaining>span){remaining-=span;continue;}
    const before=path[i-2],after=path[i+1];
    const axis=(key:keyof Yards)=>interpolate(a[key],b[key],
      before?(a[key]-before[key])*span/distance(a,before):b[key]-a[key],
      after?(after[key]-b[key])*span/distance(b,after):b[key]-a[key],remaining/span);
    return {x:axis('x'),y:axis('y')};
  }
  return {...path[path.length-1]};
}
export function motionPosition(play:PlayDocV4,id:PlayerId,t:number):Yards|undefined{
  if(t>0)return;
  const move=motionPaths(play).find(m=>m.playerId===id);
  return move&&sampleMotion(move,t);
}

export function motionIssues(play:PlayDocV4):Issue[] {
  const jobs=play.assignments.filter(a=>a.kind==='motion');
  if(!jobs.length)return [];
  const moves=motionPaths(play),issues:Issue[]=[];
  const add=(message:string,...playerIds:string[])=>issues.push({message,playerIds});
  if(moves.length!==jobs.length||new Set(moves.map(m=>m.playerId)).size!==jobs.length){
    add('Motion is checked at the snap. A full movement path is not installed.', ...jobs.map(a=>a.playerId));
    return issues;
  }
  const profile=jurisdictionForPlay(play),policy=profile.motion;
  const active=moves.filter(m=>m.timing.inMotionAtSnap);
  const field=profile.playersPerSide===11?FIELD_PROFILES[play.fieldProfileId]:profile.field;
  const center=(field?.hashFromCenterYd??0)*(play.ball.hash==='left'?1:play.ball.hash==='right'?-1:0);
  if(active.length>(policy.motionAllowed?policy.maxInMotion:0))
    add('Choose one moving back at the snap. Have the others shift and get set.',...active.map(m=>m.playerId));
  const until=Math.min(0,...active.map(m=>m.timing.startsAt));
  for(const m of moves){
    const p=play.players.find(q=>q.id===m.playerId)!;
    const {path,timing}=m;
    if(['QB','LT','LG','C','RG','RT'].includes(p.role))
      add('This demo keeps '+p.role+' set for the snap. Choose a receiver or running back.',p.id);
    else if(timing.inMotionAtSnap&&(p.onLine||p.at.y>=-1))
      add(p.role+' is on the line. Use a shift or choose a back for motion.',p.id);
    else if(timing.inMotionAtSnap&&path.some(q=>q.y>-1))
      add('For this demo, keep '+p.role+' at least a yard behind the line throughout motion. Start in the backfield or shift and reset.',p.id);
    if(timing.inMotionAtSnap&&policy.forwardProhibited&&(timing.forwardAtSnap!==false||path[path.length-2].y<p.at.y))
      add(p.role+' must finish moving laterally or away from the line at the snap.',p.id);
    if(!timing.inMotionAtSnap&&policy.shiftResetRequired&&time(until-timing.endsAt)<policy.setSeconds)
      add('Set for '+policy.setSeconds+' second after the shift before '+(active.length?'starting motion.':'the snap.'),p.id);
    if(!field||path.some(q=>Math.abs(q.x-center)>=field.widthYd/2))
      add(p.role+' crosses a sideline. Shorten the path or change direction.',p.id);
    if(path.some(q=>q.y>0))add(p.role+' crosses the line of scrimmage before the snap.',p.id);
    // A rehearsal guard, not an officiating rule.
    if(lengthOf(path)/(timing.endsAt-timing.startsAt)>10)
      add(p.role+' needs more time to cover that distance. Increase duration or shorten the path.',p.id);
  }
  if(issues.length)return issues;
  // Reject overlapping landmarks or obvious crossings at the same time.
  // A player may cross another mover's path at a different time.
  const byId=new Map(moves.map(m=>[m.playerId,m]));
  for(const m of moves){
    const player=play.players.find(p=>p.id===m.playerId)!;
    const steps=Math.ceil((m.timing.endsAt-m.timing.startsAt)*24);
    for(let i=0;i<=steps;i++){
      const t=m.timing.startsAt+(m.timing.endsAt-m.timing.startsAt)*i/steps;
      const at=sampleMotion(m,t);
      for(const other of play.players){
        if(other.id===m.playerId)continue;
        const move=byId.get(other.id);
        if(distance(at,move?sampleMotion(move,t):other.at)<.65){
          add(player.role+' and '+other.role+' overlap before the snap. Adjust the path or timing.',m.playerId,other.id);
          return issues;
        }
      }
    }
  }
  return issues;
}
