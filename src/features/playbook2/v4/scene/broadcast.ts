import { checks, scanYaw } from './fiveGaze';
import type { Finish } from '../../../../football-core/finishTypes';
import type { Yards } from '../../../../football-core/types';
import type { Rehearsal } from '../../../../football-core/zoneRehearsal';
import type { Frame, Shot } from './space';

const fraction = (t:number, a:number, b:number) => Math.min(1, Math.max(0, (t-a)/Math.max(.001,b-a)));
const ease = (t:number, a:number, b:number) => {
  const k=fraction(t,a,b);
  return k*k*(3-2*k);
};
const mix = (a:number,b:number,k:number) => a+(b-a)*k;
const radians = (value:number) => value*Math.PI/180;

// Keep the wide views still when the play leaves the saved diagram. Cache only
// the four bounds of each immutable rehearsal, never a frame's moving focus.
const bounds = new WeakMap<Rehearsal,Yards[]>();
export function finishBounds(model?:Rehearsal):Yards[] {
  if (!model?.finish) return [];
  const previous=bounds.get(model);
  if (previous) return previous;
  const {release,arrival,contact,whistle,spot}=model.finish;
  let left=spot.x, right=left, low=spot.y, high=low;
  const include=(p:Yards)=>{
    left=Math.min(left,p.x);
    right=Math.max(right,p.x);
    low=Math.min(low,p.y);
    high=Math.max(high,p.y);
  };
  // Include closing defenders, whose deepest drop may predate the throw.
  const count=Math.min(120,Math.ceil(whistle*10));
  for (const t of [release,arrival,contact,whistle,...Array.from({length:count},(_,i)=>i*whistle/count)]) {
    const sample=model.sample(t);
    if (sample.ball) include(sample.ball);
    for (const p of Object.values(sample.positions)) include(p);
    for (const p of Object.values(model.liveMotion?.(t).defense??{})) include(p);
  }
  const limits=[{x:left,y:low},{x:right,y:low},{x:left,y:high},{x:right,y:high}];
  bounds.set(model,limits);
  return limits;
}

// In first person let the eyes stay on the receiver as the throwing shoulder
// comes across the body. Looking straight at the near wrist would whip the
// view sideways on release. Commit only once the passer has made his read.
export function passerGaze(frame:Pick<Frame,'time'|'model'|'positions'|'motion'|'ball'>,eye:Yards,chest:number) {
  const {model,time}=frame;
  const f=model?.finish;
  const steps=checks(model);
  const look=steps ? scanYaw(steps,time,eye,chest,frame.positions,frame.motion?.defense??{}) : chest;
  if (!model || !f || f.kind!=='pass' || time<=f.readAt) return look;
  // Lead crossing receivers to the passing window, then track their run.
  const action=time<f.arrival ? model.sample(f.arrival) : frame;
  const target=f.result==='incomplete' ? action.ball : action.positions[f.targetId];
  if (!target || Math.hypot(target.x-eye.x,target.y-eye.y)<.8) return chest;
  const delta=Math.atan2(target.x-eye.x,target.y-eye.y)-look;
  return look+Math.atan2(Math.sin(delta),Math.cos(delta))*ease(time,f.readAt,f.release+.04);
}

// Lock a lens position around the field for the whole rep. Choose it once
// per rehearsal and view. A narrow lens needs to see both bodies on the
// turf, while the wide lens also has to show the pocket and the catch.
type Lens = { yaw:number; pitch:number };
const views = new WeakMap<Rehearsal,{wide?:Lens; tight?:Lens}>();
function clearAngle(model:Rehearsal,f:Finish,preferred:number,tight:boolean) {
  const lenses=views.get(model)??{};
  const key=tight?'tight':'wide';
  if (lenses[key]) return lenses[key];
  const ground=f.ground;
  const times=[f.arrival,(f.arrival+f.contact)/2,f.contact];
  if (ground) times.push((f.contact+ground.down)/2,ground.down);
  times.push(f.whistle);
  const poses=times.map(t=>{
    const snap=model.sample(t), motion=model.liveMotion?.(t);
    const others=Object.entries(snap.positions).filter(([id])=>id!==f.targetId).map(([,p])=>p);
    for (const [id,p] of Object.entries(motion?.defense??{})) if (id!==f.tacklerId) others.push(p);
    return {
      carrier:snap.positions[f.targetId], ball:motion?.football, others,
      defender:f.tacklerId && motion ? motion.defense[f.tacklerId] : undefined,
      fall:ground ? ease(t,f.contact,f.whistle) : 0,
      closing:t>=f.contact,
    };
  });
  let best=Infinity, lens={yaw:preferred,pitch:21};
  // A raised lens can see over a late safety or a cluster of linemen.
  // In the close-up we can use either sideline.
  const candidates=[preferred];
  for (let a=4;a<=(tight?180:132);a+=12) {
    candidates.push(Math.sign(preferred)*radians(a));
    if (tight) candidates.push(-Math.sign(preferred)*radians(a));
  }
  for (const yaw of candidates) for (const pitch of [18,26,tight?42:35]) {
    const s=Math.sin(yaw), c=Math.cos(yaw), rise=Math.tan(radians(pitch));
    let cost=(1-Math.cos(yaw-preferred))*(tight?.28:2.1)+(pitch-18)*.048;
    if (ground) {
      // A three-quarter view preserves the length of the falling bodies
      // and the space across the pads. Prefer the helmet end to the feet.
      // The carrier rotates away from the closing shoulder. See across
      // the near glove so the defender's pads do not hide possession.
      const viewedSide=Math.sin(yaw+ground.heading)*ground.side;
      cost+=(tight?4.3:1.9)*Math.max(0,viewedSide+.85);
      const profile=Math.cos(yaw+ground.heading);
      cost+=(tight?2.4:1.5)*Math.abs(Math.abs(profile)-.67)+Math.max(0,profile)*.7;
    }
    for (const {carrier,defender,ball,others,closing,fall} of poses) {
      // Estimate how much of the view ray from the hands and near pads
      // passes through another player. Ignore a defender below the ray.
      const obstruction=(point:Yards,height:number,p:Yards)=>{
        const dx=p.x-point.x,dy=p.y-point.y;
        const depth=dx*s-dy*c;
        if(depth<=0 || height+depth*rise>2.1)return 0;
        const across=Math.abs(dx*c+dy*s);
        return (1-ease(across,.18,.72))*(1-ease(height+depth*rise,1.46,2.1));
      };
      const high=1.17-.73*fall;
      const weight=closing&&tight?1.45:1;
      if(defender){
        // Profile the wrap. Looking straight through one torso into the
        // other hides the grip, especially after the knees touch down.
        const span=Math.abs((carrier.x-defender.x)*c+(carrier.y-defender.y)*s);
        cost+=weight*(1-ease(span,.18,.69))*(closing?2:.65);
        if(ball)cost+=weight*obstruction(ball,ball.height,defender);
      }
      for(const p of others){
        cost+=weight*obstruction(carrier,high,p);
        if(ball)cost+=weight*obstruction(ball,ball.height,p);
        if(defender&&closing)cost+=weight*obstruction(defender,high,p);
      }
    }
    if(cost<best){lens={yaw,pitch};best=cost;}
  }
  lenses[key]=lens;
  views.set(model,lenses);
  return lens;
}

// Hold a single picture from snap through the read. Use the primary's
// alignment, never the eventual catch, to identify the passing surface.
// Pocket, same-side options, crossers and help share that frame.
const openings=new WeakMap<Rehearsal,{aspect:number; center:Yards; radius:number}>();
function readFrame(model:Rehearsal,f:Finish,aspect:number,yaw:number) {
  const saved=openings.get(model);
  if(saved?.aspect===aspect)return saved;
  const start=model.sample(0).positions;
  const side=Math.sign(start[f.primaryId]?.x)||f.side;
  const routes=new Set(model.routes.map(r=>r.playerId));
  const cos=Math.cos(yaw),sin=Math.sin(yaw);
  const pitch=radians(26),rise=Math.sin(pitch),run=Math.cos(pitch);
  // Project the feet and helmet onto the camera's four frustum planes.
  // Leave a border for labels and shoulder width. Each opposing pair of
  // planes determines the tightest center along that screen direction.
  const vertical=.84*Math.tan(radians(18)),horizontal=vertical*aspect;
  let left=-Infinity,right=-Infinity,top=-Infinity,bottom=-Infinity;
  const include=(p:Yards)=>{
    const across=p.x*cos+p.y*sin;
    const near=p.x*sin-p.y*cos;
    for(const h of [-1,1.15]){
      const front=near*run+h*rise,up=h*run-near*rise;
      left=Math.max(left,front-across/horizontal);
      right=Math.max(right,front+across/horizontal);
      top=Math.max(top,front+up/vertical);
      bottom=Math.max(bottom,front-up/vertical);
    }
  };
  // A confirmed progression can cross the formation. Keep both sides
  // on screen through release, including each intermediate timed check.
  const steps=checks(model);
  for(const t of [0,f.readAt/2,f.readAt,f.release,...(steps?.map(step=>step.at)??[])]){
    for(const [id,p] of Object.entries(model.sample(t).positions)){
      if(steps||!routes.has(id)||start[id].x*side>=0||p.x*side>=-4)include(p);
    }
    for(const [id,p] of Object.entries(model.liveMotion?.(t).defense??{})){
      if(steps||id===f.keyId||p.x*side>=-2||model.pass?.fits[id]?.task==='middle')include(p);
    }
  }
  const across=(right-left)*horizontal/2,near=(bottom-top)*vertical/(2*rise);
  const center={x:across*cos+near*sin,y:across*sin-near*cos};
  const radius=Math.max(21,Math.max(right+left,top+bottom)/2-near*run);
  const result={aspect,center,radius};
  openings.set(model,result);
  return result;
}

// One continuous shot from the same side through the whistle. Pan on a
// short, symmetric window of the play clock. This is deterministic on a
// reverse seek or a dropped frame, and softens the changes in velocity at
// launch, the catch, and a cut without damping the players or the football.
export function broadcast(model:Rehearsal,f:Finish,cursor:number,aspect:number,closeUp=false):Shot {
  const t=Math.min(f.whistle,Math.max(0,cursor));
  const run=f.kind==='run', tight=!!(closeUp && f.tacklerId);
  const snap=model.sample(0).positions[f.qbId];
  const catchFrame=model.sample(f.arrival);
  const miss=f.result==='incomplete';
  const landing=(miss ? catchFrame.ball : catchFrame.positions[f.targetId]) ?? f.spot;
  const across=landing.x-snap.x;
  const bearing=Math.atan2(Math.abs(across),Math.max(.1,landing.y-snap.y));
  const side=run || Math.abs(across)<1 ? f.side : Math.sign(across);
  const lens=clearAngle(model,f,side*(run ? radians(24) : radians(72)-bearing*.59),tight);
  const opening=!run&&!closeUp?readFrame(model,f,aspect,lens.yaw):undefined;
  const pocket=opening?.center??{x:snap.x,y:snap.y*(run ? .38 : .48)};
  const ground=f.ground;
  const fall=ground ? ease(t,f.contact+.04,mix(ground.down,f.whistle,.63)) : 0;
  const read=run ? 1 : ease(t,f.readAt,f.release+.13);
  let x=0,y=0;
  for (let i=-4;i<=4;i++) {
    const u=Math.min(f.whistle,Math.max(0,t+.05+i*.085));
    const k=run ? ease(u,.16,f.arrival+.36) : fraction(u,f.release,f.arrival)*read;
    const sample=u>f.arrival || run ? model.sample(u) : undefined;
    const target=miss ? sample?.ball : sample?.positions[f.targetId];
    const focus=target??landing;
    // Only start sharing the frame with the tackler as the gap closes.
    // Center the hips between both athletes without following a flailing arm.
    const pair=ease(u,f.contact-.28,f.contact+.16)*(tight?.46:.31);
    const opponent=pair && f.tacklerId ? model.liveMotion?.(u).defense[f.tacklerId] : undefined;
    const weight=(5-Math.abs(i))/25;
    x+=weight*mix(pocket.x,opponent ? mix(focus.x,opponent.x,pair) : focus.x,k);
    y+=weight*mix(pocket.y,opponent ? mix(focus.y,opponent.y,pair) : focus.y,k);
  }
  const flight=run ? 0 : fraction(t,f.release-.16,f.arrival+.16);
  const high=Math.sin(Math.PI*flight)**2;
  const follow=ease(t,run ? .42 : f.readAt,f.arrival+(run ? 1.08 : .42));
  const close=ease(t,Math.max(f.arrival-.12,f.contact-.8),Math.max(f.contact+.36,f.arrival+.66));
  const wide=opening?.radius??Math.max(21,26/aspect);
  const chase=Math.max(13,11.5/aspect);
  const finish=tight ? Math.max(5.1,6.5/aspect) : Math.max(8.35,7.8/aspect);
  // Interpolate distance in log space for similar apparent zoom rates
  // on landscape and portrait screens. Finish before the knee settles.
  const push=ease(t,run?.42:f.readAt,Math.max(f.contact+.51,f.arrival+.79));
  return {
    x, y:1+high*.9-.11*close-.36*fall, z:-y, yaw:lens.yaw, fov:36,
    elevation:radians(mix(26,lens.pitch,follow)+3*fall),
    radius:ground ? wide*Math.pow(finish/wide,push) : mix(mix(wide,chase,follow),finish,close),
  };
}
