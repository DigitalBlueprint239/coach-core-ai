// Deterministic rehearsal, in yards and nominal seconds. Keep protection decisions in
// protectionReview and all route geometry in the stored tracks. Nothing is written back.
import { slantJobs, slantPlan } from './slantPolicy';
import { installedRead } from './passInstall';
import { fieldCenterX } from './receiverSplits';
import { FIELD_PROFILES, type PlayDocV4, type PlayPlayerV4, type DefenderV4 } from './playDocumentV4';
import type { ProtectionReview } from './protection';
import { positionsAt, type PlayTimeline } from './timelineV4';
import type { TeachingMotion } from './teachingMotion';
import type { Yards } from './types';

const blend=(a:number,b:number,k:number)=>a+(b-a)*k;
const tween=(a:Yards,b:Yards,k:number)=>({x:blend(a.x,b.x,k),y:blend(a.y,b.y,k)});
const limit=(n:number,max:number)=>Math.max(-max,Math.min(max,n));
const angle=(a:Yards,b:Yards)=>Math.atan2(b.x-a.x,b.y-a.y);
const distance=(a:Yards,b:Yards)=>Math.hypot(b.x-a.x,b.y-a.y);
const phase=(t:number,start:number,end:number)=>{
  const u=Math.max(0,Math.min(1,(t-start)/(end-start)));
  return u*u*(3-2*u);
};
type Points=Record<string,Yards>;
type Match={player:PlayPlayerV4; rusher?:DefenderV4};
type PassFit = {
  task:'rush'|'man'|'wall'|'deep'|'middle'|'flat'|'hook'|'low';
  key?:PlayPlayerV4;
};
const catchAt=.25;
export type PassPocket=NonNullable<ReturnType<typeof passPocket>>;

export function passPocket(play:PlayDocV4,timeline:PlayTimeline,review?:ProtectionReview){
  const d=play.defense, protection=play.protection;
  const qb=play.players.find(p=>p.role==='QB');
  const shell=d?.rotation??d?.coverageId;
  if(!qb||!review?.valid||!protection||!d||!shell||!timeline.duration||
    qb.at.y> -2||qb.at.y< -9||play.assignments.some(a=>a.playerId===qb.id&&a.kind!=='read'))return;
  const field=FIELD_PROFILES[play.fieldProfileId];
  if(!field||!Object.hasOwn(FIELD_PROFILES,play.fieldProfileId))return;
  const mid=fieldCenterX(field,play.ball.hash);
  const inside=(x:number,margin:number)=>Math.max(mid-field.widthYd/2+margin,Math.min(mid+field.widthYd/2-margin,x));
  const routes=new Set(timeline.tracks.map(r=>r.playerId));
  if(play.players.some(p=>p!==qb&&!routes.has(p.id)&&!review.jobs[p.id]))return;
  const strong=play.formation.strength==='right'?1:-1;
  const slide=protection.side==='right'?1:-1;
  const rushers=d.defenders.filter(p=>['DE-S','DE-W','NT','DT-S'].includes(p.role)||d.pressureIds?.includes(p.id));
  const pairs:Match[]=play.players.filter(p=>review.jobs[p.id]&&!routes.has(p.id)).map(player=>({
    player,rusher:rushers.find(r=>r.id===review.jobs[player.id].targetId),
  }));
  const read=installedRead(play);
  // A route edit can invalidate the installed read. In that case use a neutral
  // set relative to actual route length, never the obsolete progression.
  const quick=read?['slant-flat','stick'].includes(play.install!.id):timeline.duration<=2;
  const plan=read&&slantPlan(play);
  const three=plan?.timing==='three_step_no_hitch'||plan?.timing==='three_and_sit_vs_press';
  const sit=plan?.timing==='three_and_sit_vs_press'&&plan.press;
  const plant=three?.98:quick?.57:.98;
  const decision=three?(sit?1.51:1.23):quick?1.06:play.install?.id==='mesh'&&read?2.45:1.68;
  const timing=three?(sit?'Three steps and sit':'Three steps, no hitch'):quick?'Catch and set':'Three-step drop';
  const jobs:Record<string,{title:string;detail:string;target?:string}>={
    ...(plan?slantJobs(play,routes):{}),
    [qb.id]:{title:timing,detail:(three?(sit?'Stay on the back foot while the receiver clears the jam. ':'Plant and throw in rhythm without a hitch. '):quick?'Set the back foot and get ready to throw. ':'Gain depth, plant and hitch up in the pocket. ')+(read?.lines[2]??'Confirm the read for the current routes.')},
  };
  for(const {player,rusher} of pairs){
    const job=review.jobs[player.id];
    jobs[player.id]={title:job.title,detail:job.detail,...(rusher?{target:rusher.role}:{})};
  }
  const backScan=(p:PlayPlayerV4,r?:DefenderV4)=>{
    const side=r?Math.sign(r.at.x)||-slide:-slide;
    const width=r?Math.min(5.4,Math.max(1.05,Math.abs(r.at.x)*.91)):2.92;
    const cross=p.at.x*side<0;
    const aim={x:side*width,y:r?-2.98:-3.44};
    return {aim,side,cross};
  };
  function positions(t:number){
    const a:Points={};
    const set=quick&&!three?.73*phase(t,.17,plant):
      .68*phase(t,.16,.49)+.57*phase(t,.4,.74)+.55*phase(t,.64,plant);
    const hitch=three||plan?.timing==='gun_catch_and_throw'?0:(quick?.16:.4)*phase(t,plant+.12,plant+.49);
    a[qb!.id]={x:qb!.at.x+strong*.1*phase(t,plant,plant+.42),y:qb!.at.y-set+hitch};
    for(const {player:p,rusher:r} of pairs){
      const {at,role}=p;
      if(role==='RB'){
        const {aim,side,cross}=backScan(p,r);
        // First clear the QB's track on a cross-face assignment. Read inside
        // before widening. A back without a rusher never chases a dropping LB.
        const inside={x:cross?at.x*.65:at.x*.82,y:at.y+.67};
        const step=tween(at,inside,phase(t,.05,.41));
        a[p.id]=tween(step,aim,phase(t,.32,cross?1.91:r?1.19:1.06));
        if(!r)a[p.id].x+=side*.36*phase(t,1.05,1.63);
        continue;
      }
      const tackle=role.endsWith('T'), center=role==='C';
      const spread=tackle?.76:center?.41:.37;
      const width=r?limit((r.at.x-at.x)*.71,spread):slide*spread;
      const depth=tackle?1.58:center?.47:.78;
      const first=phase(t,center?.095:.025,tackle?.44:.33);
      const second=phase(t,tackle?.32:.24,tackle?.76:.57);
      const settle=phase(t,.68,1.45);
      const mirror=phase(t,1.26,2.27);
      const give=phase(t,.78,3.45);
      a[p.id]={
        x:at.x+width*(.63*first+.37*second)+(r?Math.sign(at.x)*(.13*settle-.2*mirror):-slide*.28*settle),
        y:at.y-depth*(.61*first+.39*second)-(r?.38:.13)*give,
      };
    }
    return a;
  }
  const receivers=(side:number)=>play.players.filter(p=>routes.has(p.id)&&p.role!=='RB'&&side*p.at.x>0)
    .sort((a,b)=>Math.abs(b.at.x)-Math.abs(a.at.x));
  const wide=receivers(strong),weak=receivers(-strong);
  const man=shell==='cover-0'||shell==='cover-1';
  const manKey:Record<string,PlayPlayerV4|undefined>={
    'CB-S':wide[0],'CB-W':weak[0],SS:wide[1],SAM:wide[2],WILL:weak[1],
    MIKE:play.players.find(p=>p.role==='RB'&&routes.has(p.id)),
  };
  const two=shell==='cover-2',quarters=shell==='cover-4';
  // Keep the job table and motion on the same branch, including explicit
  // pressure, changes in route availability and post-snap rotation.
  function assignment(p:DefenderV4):PassFit {
    const {role}=p;
    if(rushers.includes(p))return {task:'rush',key:pairs.find(m=>m.rusher===p)?.player};
    if(man&&manKey[role])return {task:'man',key:manKey[role]};
    if((plan?.answer||plan?.needsOutlet)&&plan.twoHigh&&role===(two?'SAM':'SS')&&wide[0])return {task:'wall',key:wide[0]};
    const corner=role.startsWith('CB');
    const deep=corner?!two:role==='FS'?shell!=='cover-0':role==='SS'&&(two||quarters);
    if(deep) {
      if(role==='FS'&&!two&&!quarters)return {task:'middle'};
      const threats=role==='CB-W'||role==='FS'?weak:wide;
      return {task:'deep',key:threats[corner?0:1]};
    }
    if(role==='FS')return {task:'low'};
    const flat=corner||role==='SS'||role==='WILL'&&!two||role==='SAM'&&quarters;
    return {task:flat?'flat':'hook'};
  }
  const fits:Record<string,PassFit>=Object.fromEntries(d.defenders.map(p=>[p.id,assignment(p)]));
  function drop(p:DefenderV4,now:Points,t:number){
    const {at,role}=p;
    const fit=fits[p.id];
    const key=fit.task==='man'&&fit.key;
    if(key){
      // Leverage with a cushion, then carry the live route. Bound the first
      // shuffle for linebackers who start well inside a slot receiver.
      const target=now[key.id], side=Math.sign(key.at.x);
      const trail={x:target.x+side*(role.startsWith('CB')?.91:-.9),y:target.y+1.28};
      // Track a releasing back over the rush, rather than running through
      // engaged linemen while the back is still scanning in the pocket.
      if(plan&&key.role==='RB')trail.y=Math.max(trail.y,1.25);
      const budget=Math.max(0,t-.04)*5.9;
      return tween(at,trail,Math.min(phase(t,.04,.83),budget/Math.max(.1,distance(at,trail))));
    }
    const side=['CB-W','WILL','FS'].includes(role)?-strong:strong;
    const corner=role.startsWith('CB');
    // Illustrate two different inside-help fits. In this Cover 2 example the
    // hook linebacker walls the slant. In quarters the safety drives the
    // inside break over #2. Both start at the installed landmark and have
    // a finite closing budget. Never infer an open window from the shell.
    if(fit.task==='wall'){
      const path=timeline.tracks.find(r=>r.playerId===wide[0].id)!.path;
      const end=path[path.length-1];
      const wall={x:end.x-strong*.8,y:end.y-.45};
      const pace=two?5.6:6.45;
      return tween(at,wall,Math.min(1,Math.max(0,t-.04)*pace/Math.max(.1,distance(at,wall))));
    }
    if(fit.task==='middle'||fit.task==='deep'){
      const center=fit.task==='middle';
      // Carry a boundary receiver inside the sideline, and let deep halves
      // work from the marked hashes instead of drifting to fixed ball offsets.
      const lane=corner?inside(side*17.6,2):center?0:side*(two?10.5:8.8)+(two?mid:0);
      const carry=(side===strong?wide:weak)[corner?0:1];
      const threat=carry&&now[carry.id];
      const x=inside(lane+(threat&&!center?limit((threat.x-lane)*.24,1.55):0),1);
      const depth=Math.max(at.y+3,corner?11:14,(threat?.y??0)+2.4);
      return {x:blend(at.x,x,phase(t,.05,1.74)),y:at.y+Math.min(depth-at.y,Math.max(0,t-.04)*4.85)*phase(t,0,.45)};
    }
    // Spot-drop examples. The flat player expands with the release, the
    // hooks gain depth inside. Never manufacture blitzers from a shell.
    if(fit.task==='low')return tween(at,{x:-strong*4.9,y:3.75},phase(t,.1,1.16));
    const flat=fit.task==='flat';
    const hook=role==='MIKE'?(shell==='cover-3'?-2.4:.25):role==='WILL'?-7.7:6.7;
    const flatWidth=corner?16.7:role==='WILL'?12.2:14.7;
    const x=flat?inside(side*flatWidth,1):strong*hook;
    const y=flat?(corner?5.8:3.62):role==='MIKE'&&two?10.8:7.9;
    return tween(at,{x,y},phase(t,.065,Math.max(1.12,distance(at,{x,y})/5.2)));
  }
  // Give crossers a lane without changing a single route vertex. Project
  // small corrections over neighboring frames so a safety can lean away
  // *before* the crossing rather than jumping sideways on contact. Keep
  // work bounded for arbitrarily long routes in imported coach documents.
  const support=d.defenders.filter(p=>!rushers.includes(p));
  const hz=30;
  const frames=Math.ceil(Math.min(9,Math.max(timeline.duration,decision))*hz);
  const coverage=Array.from({length:frames+1},(_,i)=>{
    const t=i/hz;
    const targets=positionsAt(timeline,t);
    return {receivers:Object.values(targets),backs:support.map(p=>drop(p,targets,t))};
  });
  function makeSpace(j:number,frame:number,dx:number,dy:number){
    for(let k=Math.max(1,frame-15);k<=Math.min(frames,frame+15);k++){
      const weight=phase(k,0,10)*(1-phase(Math.abs(k-frame),0,15));
      const point=coverage[k].backs[j];
      point.x+=dx*weight;point.y+=dy*weight;
    }
  }
  for(let round=0;round<6;round++){
    let changed=false;
    for(let j=0;j<support.length;j++){
      let worst=.99,frame=-1,dx=0,dy=0,partner=-1;
      for(let i=1;i<=frames;i++){
        const {receivers,backs}=coverage[i],at=backs[j];
        for(let h=-receivers.length;h<j;h++){
          const other=h<0?receivers[-1-h]:backs[h];
          const gap=distance(at,other);
          if(gap>=worst)continue;
          worst=gap;frame=i;partner=h;
          dx=gap<.001?strong:(at.x-other.x)/gap;
          dy=gap<.001?0:(at.y-other.y)/gap;
        }
      }
      if(frame<0)continue;
      const push=(1.06-worst)*(partner<0?1:.5);
      makeSpace(j,frame,dx*push,dy*push);
      if(partner>=0)makeSpace(partner,frame,-dx*push,-dy*push);
      changed=true;
    }
    if(!changed)break;
  }
  function landmark(p:DefenderV4,t:number){
    if(t<=0)return {...p.at};
    const tick=Math.min(frames,t*hz),i=Math.floor(tick),j=support.indexOf(p);
    const pos=tween(coverage[i].backs[j],coverage[Math.min(i+1,frames)].backs[j],tick-i);
    return {...pos,x:inside(pos.x,.2)};
  }
  function motion(t:number,now:Points,facing:Record<string,number>):TeachingMotion{
    const defense:Points={},facingDefense:Record<string,number>={},contacts:TeachingMotion['contacts']=[];
    const passer=now[qb!.id];
    facing[qb!.id]=strong*(.37*phase(t,catchAt,plant+.14)-.19*phase(t,decision,decision+.58));
    for(const p of d!.defenders){
      if(!rushers.includes(p)){
        const at=defense[p.id]=landmark(p,t);
        const key=fits[p.id].task==='man'&&fits[p.id].key;
        const look=key?now[key.id]:passer;
        facingDefense[p.id]=Math.PI+limit(Math.atan2(at.x-look.x,at.y-look.y),1.1)*phase(t,.06,.58);
        continue;
      }
      const blocker=fits[p.id].key;
      const back=blocker?.role==='RB',edge=p.role.startsWith('DE');
      const angleIn=edge?.25:.12;
      const root=blocker?now[blocker.id]:passer;
      const aim={x:root.x+Math.sign(p.at.x)*angleIn,y:root.y+(blocker?.95:1.42)};
      const arrive=back&&blocker?(backScan(blocker,p).cross?2:1.39):
        ['MIKE','WILL','SAM'].includes(p.role)?(blocker?1.03:1.98):edge?.65:.47;
      const at=defense[p.id]=tween(p.at,aim,phase(t,.016,arrive));
      facingDefense[p.id]=Math.PI+Math.atan2(at.x-root.x,at.y-root.y)*phase(t,.04,.42);
      if(blocker){
        const weight=phase(t,.15,.43)*(1-phase(distance(at,root),1.01,1.33));
        if(weight>0)contacts.push({offenseId:blocker.id,defenseId:p.id,weight});
      }
    }
    for(const {player:p,rusher:r} of pairs){
      const scan=p.role==='RB'?-slide*(.16+.56*phase(t,.43,1.18)):-slide*.25*phase(t,.36,.96);
      facing[p.id]=(r?limit(angle(now[p.id],defense[r.id]),.82):scan)*phase(t,.04,.39);
    }
    const yaw=facing[qb!.id];
    const hands={x:passer.x+.4*Math.sin(yaw)+.07*Math.cos(yaw),y:passer.y+.4*Math.cos(yaw)-.07*Math.sin(yaw)};
    const k=phase(t,0,catchAt);
    const football={...tween({x:0,y:0},hands,k),height:.16+1.09*k*(2-k),yaw,pitch:.09*k,exchangeSide:1,
      phase:t<0?'set' as const:t<catchAt?'snap' as const:'catch' as const};
    return {pass:true,enabled:false,available:false,defense,facingDefense,facing,contacts,football};
  }
  function possession(t:number,now:Points){
    if(t<0)return {ball:{x:0,y:0},carrier:play.players.find(p=>p.role==='C')?.id};
    if(t<catchAt)return {ball:tween({x:0,y:0},now[qb!.id],phase(t,0,catchAt))};
    return {ball:now[qb!.id],carrier:qb!.id};
  }
  return {jobs,positions,motion,possession,decision,timing,plant,fits,heldReason:undefined as string|undefined};
}
