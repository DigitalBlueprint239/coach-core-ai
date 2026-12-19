import {customPassCoverage} from './customPassCoverage';
import {customPassReview,customPassBreak} from './customPass';
import { fiveCoverage, type FiveReaction } from './fiveCoverage';
import { hotAnswer } from './pressure';
import { fiveStudyNames } from './fiveStudy';
// Deterministic rehearsal, in yards and nominal seconds. Keep protection decisions in
// protectionReview and all route geometry in the stored tracks. Nothing is written back.
import { DEEP_CARRY_YD_PER_S, deepBreak, isDeepPair } from './deepPair';
import { digWindow, flightSeconds } from './passTarget';
import { coverageMatchers } from './coverageMatchers';
import {exchangePath,releaseLanes,twistPairs} from './rushExchange';
import { slantJobs, slantPlan } from './slantPolicy';
import { inspectPlayV4 } from './checksV4';
import { installedRead, slantFlatKeys } from './passInstall';
import { isPassRusher, passCountCue } from './passFront';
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
  reaction?:FiveReaction;
};
const catchAt=.25;
export type PassPocket=NonNullable<ReturnType<typeof passPocket>>;

export function passPocket(play:PlayDocV4,timeline:PlayTimeline,review?:ProtectionReview){
  const reviewCustom=customPassReview(play);
  if(reviewCustom.status==='hold')return;
  const drawn=reviewCustom.status==='ready';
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
  const additional=d.frontId!=='43-over';
  const named=!!d.packageId;
  const unit=additional||named;
  const games=twistPairs(play);
  const gameFor=(r?:DefenderV4)=>games.find(g=>g.first===r||g.loop===r);
  // Blockers set to the initial threat in their lane. A declared game
  // changes the final fit and gaze, never the direction of the kick step.
  const initial=(r?:DefenderV4)=>{
    const game=gameFor(r);
    return game?(r===game.first?game.loop:game.first):r;
  };
  const rushers=d.defenders.filter(p=>isPassRusher(d,p));
  const pairs:Match[]=play.players.filter(p=>review.jobs[p.id]&&!routes.has(p.id)).map(player=>({
    player,rusher:rushers.find(r=>r.id===review.jobs[player.id].targetId),
  }));
  const read=installedRead(play);
  const custom=!read&&play.read.length?inspectPlayV4(play).qb:undefined;
  // A confirmed, current hot supersedes the base order on this rep.
  // The same one-free-rusher check drives the actual release in passDecision.
  const hot=custom?.kind==='coach' && custom.orderedIds.length===5 && review.freeIds.length===1 &&
    play.hot?.defenderId===review.freeIds[0] && fiveStudyNames(play) ? hotAnswer(play,custom) : undefined;
  const instruction=custom?.kind==='coach'?'Coach order · '+custom.lines.join(' → '):read?.lines[2];
  const cue=instruction&&unit&&d.frontId?passCountCue(d.frontId,d.pressureIds?.length)+' '+instruction:instruction;
  // A route edit can invalidate the installed read. In that case use a neutral
  // set relative to actual route length, never the obsolete progression.
  const firstRoute=custom?.kind==='coach'&&play.assignments.find(a=>a.kind==='route'&&a.playerId===custom.orderedIds[0]);
  const firstTemplate=firstRoute&&firstRoute.kind==='route'?firstRoute.template?.routeId:undefined;
  const quick=read?['slant-flat','stick','dragon-over'].includes(play.install!.id):
    play.concept?.id==='dragon-over'&&firstTemplate?['sit-over','slant','arrow','hitch'].includes(firstTemplate):timeline.duration<=2;
  const plan=read&&slantPlan(play);
  const three=plan?.timing==='three_step_no_hitch'||plan?.timing==='three_and_sit_vs_press';
  const sit=plan?.timing==='three_and_sit_vs_press'&&plan.press;
  const plant=three?.98:quick?.57:.98;
  const pair=isDeepPair(play.concept?.id);
  const rhythm=pair&&(read||firstTemplate==='deep-post'||firstTemplate==='switch-corner')?2.04:three?(sit?1.51:1.23):quick?1.06:play.install?.id==='mesh'&&read?2.45:1.68;
  const primary=custom?.kind==='coach'?custom.orderedIds[0]:
    read&&play.install?.id==='concept-dagger'?play.assignments.find(a=>a.kind==='route'&&a.template?.routeId==='dig')?.playerId:undefined;
  const track=primary&&timeline.tracks.find(t=>t.playerId===primary);
  const dig=track&&digWindow(play,track);
  const timing=three?(sit?'Three steps and sit':'Three steps, no hitch'):quick?'Catch and set':'Three-step drop';
  const jobs:Record<string,{title:string;detail:string;target?:string}>={
    ...(plan?slantJobs(play,routes):{}),
    [qb.id]:{title:timing,detail:hot ? 'Check the hot at the plant. '+hot :
      (three?(sit?'Stay on the back foot while the receiver clears the jam. ':'Plant and throw in rhythm without a hitch. '):quick?'Set the back foot and get ready to throw. ':'Gain depth, plant and hitch up in the pocket. ')+(cue??'Confirm the read for the current routes.')},
  };
  for(const {player,rusher} of pairs){
    const job=review.jobs[player.id];
    jobs[player.id]={title:job.title,detail:job.detail,...(rusher?{target:rusher.role}:{})};
  }
  const backScan=(p:PlayPlayerV4,r?:DefenderV4)=>{
    const side=r?Math.sign(r.at.x)||(named?strong:-slide):-slide;
    const minWidth=unit&&r?.role.startsWith('DE')?5.35:1.05;
    const width=named&&r?.role==='MIKE'?1.15:named&&r?.role==='WILL'?(d.frontId==='34-base'?1.32:3.35):
      r?Math.min(unit?6.15:5.4,Math.max(minWidth,Math.abs(r.at.x)*.91)):2.92;
    const cross=p.at.x*side<0;
    const aim={x:side*width,y:r?-2.98:-3.44};
    const meet=unit&&r?Math.max(cross?1.91:1.19,.32+Math.hypot(aim.x-p.at.x*(cross?.65:.82),aim.y-p.at.y-.67)/4.28):cross?1.91:r?1.19:1.06;
    return {aim,side,cross,meet};
  };
  // Check the first kick against the actual release of a tightened slot.
  // Set the near tackle slightly inside until the receiver passes his hip.
  // Never drag a saved route, change the pickup or move a blocker at snap.
  const firstStep=new Map<string,number>();
  if(named||drawn){
    const releases=Object.values(positionsAt(timeline,.16));
    for(const {player:p} of pairs){
      if(!p.role.endsWith('T'))continue;
      const side=Math.sign(p.at.x);
      for(const point of releases){
        const outside=side*(point.x-p.at.x);
        if(outside<=0||outside>=1.14||Math.abs(point.y-p.at.y)>.75)continue;
        firstStep.set(p.id,Math.max(firstStep.get(p.id)??0,Math.min(.38,1.14-outside)));
      }
    }
  }
  function positions(t:number){
    const a:Points={};
    const set=quick&&!three?.73*phase(t,.17,plant):
      .68*phase(t,.16,.49)+.57*phase(t,.4,.74)+.55*phase(t,.64,plant);
    const hitch=three||plan?.timing==='gun_catch_and_throw'?0:(quick?.16:.4)*phase(t,plant+.12,plant+.49);
    a[qb!.id]={x:qb!.at.x+strong*.1*phase(t,plant,plant+.42),y:qb!.at.y-set+hitch};
    for(const {player:p,rusher:r} of pairs){
      const {at,role}=p;
      if(role==='RB'){
        const {aim,side,cross,meet}=backScan(p,initial(r));
        // First clear the QB's track on a cross-face assignment. Read inside
        // before widening. A back without a rusher never chases a dropping LB.
        const inside={x:cross?at.x*.65:at.x*.82,y:at.y+.67};
        const step=tween(at,inside,phase(t,.05,.41));
        a[p.id]=tween(step,aim,phase(t,.32,meet));
        if(!r)a[p.id].x+=side*.36*phase(t,1.05,1.63);
        continue;
      }
      const tackle=role.endsWith('T'), center=role==='C';
      const spread=tackle?.76:center?.41:.37;
      const lane=initial(r);
      // The five-down front stacks MIKE over the zero nose. When C
      // takes the add-on he sets to the strong A shoulder, never head-up.
      const width=center&&lane?.role==='MIKE'&&lane.at.x===0&&named?strong*spread:
        lane?limit((lane.at.x-at.x)*.71,spread):slide*spread;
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
      const tuck=firstStep.get(p.id);
      if(tuck)a[p.id].x-=Math.sign(at.x)*tuck*phase(t,0,.14)*(1-phase(t,.20,.52));
    }
    return a;
  }
  // Hold the plant for deeper digs only as long as needed to lead the
  // break. An excessive stem stays subject to the no-throw check.
  const window=dig||(track&&(drawn?customPassBreak(track):deepBreak(play,track)));
  const decision=window?Math.max(rhythm,Math.min(2.65,
    window.time-flightSeconds(distance(positions(rhythm)[qb.id],window.landmark))-.18+.02)):rhythm;
  const {wide,weak,manKey,call}=coverageMatchers(play,d,routes);
  const dragon=play.concept?.id==='dragon-over';
  const man=shell==='cover-0'||shell==='cover-1';
  const two=shell==='cover-2',quarters=shell==='cover-4';
  const flatKey=slantFlatKeys(shell,d.frontId).key;
  const weakSafety=additional&&shell==='cover-3'&&d.defenders.some(p=>p.role==='SS');
  const lowHelper=call?.one?d.defenders.filter(p=>!rushers.includes(p)&&!manKey[p.role]&&p.role!==call.post)
    .sort((a,b)=>strong*(a.at.x-b.at.x))[0]:undefined;
  const weakSide=(role:string)=>role==='CB-W'||(call?
    role===call.weakFlat||role===call.weakHigh&&(two||quarters)||role==='WILL'&&two:
    role==='WILL'||role==='FS'||weakSafety&&role==='SS');
  // Keep the job table and motion on the same branch, including explicit
  // pressure, changes in route availability and post-snap rotation.
  function assignment(p:DefenderV4):PassFit {
    const {role}=p;
    if(rushers.includes(p))return {task:'rush',key:pairs.find(m=>m.rusher===p)?.player};
    if(man&&manKey[role])return {task:'man',key:manKey[role]};
    if(call?.one)return {task:role===call.post?'middle':p===lowHelper?'low':'hook'};
    if(call&&shell==='cover-3'){
      if(role===call.post)return {task:'middle'};
      if(role.startsWith('CB'))return {task:'deep',key:(role==='CB-W'?weak:wide)[0]};
      return {task:role===call.strongFlat||role===call.weakFlat?'flat':'hook'};
    }
    if((plan?.answer||plan?.needsOutlet)&&plan.twoHigh&&role===(two?'SAM':'SS')&&wide[0])return {task:'wall',key:wide[0]};
    const corner=role.startsWith('CB');
    const deep=corner?!two:role==='FS'?shell!=='cover-0':role==='SS'&&(two||quarters);
    if(deep) {
      if(role==='FS'&&!two&&!quarters)return {task:'middle'};
      const threats=weakSide(role)?weak:wide;
      return {task:'deep',key:threats[corner||dragon?0:1]};
    }
    if(role==='FS')return {task:'low'};
    if(additional){
      const flat=two?corner:role===flatKey||role===(weakSafety?'SS':'WILL');
      return {task:flat?'flat':'hook'};
    }
    const flat=corner||role==='SS'||role==='WILL'&&!two||role==='SAM'&&quarters;
    if(dragon){
      // Trey has only one weak receiver. Read the attached end from the
      // middle hook and the #1/#2 split from the strong hook and flat.
      const key=weakSide(role)?weak[0]:flat?wide[1]:role==='MIKE'?wide[2]:wide[0];
      return {task:flat?'flat':'hook',key};
    }
    return {task:flat?'flat':'hook'};
  }
  const five=drawn?customPassCoverage(play,routes,inside):review.freeIds.length===0&&custom?.kind==='coach'&&custom.orderedIds.length>0?
    fiveCoverage(play,rushers.some(p=>p.role==='MIKE'),inside):undefined;
  const fits:Record<string,PassFit>=Object.fromEntries(d.defenders.map(p=>{
    const fit=assignment(p),task=fit.task;
    return [p.id,five&&(task==='deep'||task==='middle'||task==='hook'||task==='flat')?
      {...fit,...five.fit(p,task)}:fit];
  }));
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
      // An inside backer delays his entry behind the long second twist.
      // Carry a crossing slot over that traffic until the blitzer clears.
      if(call?.double&&games.length===2){
        const overRush=(1-phase(Math.abs(trail.x),4.9,6.8))*(1-phase(t,.8,1.45));
        trail.y+=Math.max(0,4.9-trail.y)*overRush;
      }
      const budget=Math.max(0,t-.04)*5.9;
      return tween(at,trail,Math.min(phase(t,.04,.83),budget/Math.max(.1,distance(at,trail))));
    }
    const side=weakSide(role)?-strong:strong;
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
      const carry=dragon?fit.key:(side===strong?wide:weak)[corner?0:1];
      const threat=carry&&now[carry.id];
      const x=inside(lane+(threat&&!center?limit((threat.x-lane)*.24,1.55):0),1);
      const depth=Math.max(at.y+3,corner?11:14,(threat?.y??0)+2.4);
      return {x:blend(at.x,x,phase(t,.05,1.74)),y:at.y+Math.min(depth-at.y,Math.max(0,t-.04)*DEEP_CARRY_YD_PER_S)*phase(t,0,.45)};
    }
    // Spot-drop examples. The flat player expands with the release, the
    // hooks gain depth inside. Never manufacture blitzers from a shell.
    if(fit.task==='low'){
      // A fifth rusher leaves a single low helper. Let him work from
      // his leverage instead of chasing across the whole formation.
      const lane=call?.fire?(Math.sign(at.x)||-strong):-strong;
      return tween(at,{x:lane*4.9,y:3.75},phase(t,.1,1.16));
    }
    const flat=fit.task==='flat';
    if(dragon&&role==='MIKE'&&!two){
      // In this three-deep install the middle hook sits above the TE.
      // Two-high keeps the deeper Mike drop below, exposing a shorter sit.
      return tween(at,{x:strong*.35,y:6.35},phase(t,.065,1.12));
    }
    // SS rolls weak in our alternate four-rush Cover 3. MIKE and WILL
    // split the hooks. Base 5–3 leaves MIKE alone in the middle.
    const mike=additional?(weakSafety?4.2:0):shell==='cover-3'?-2.4:.25;
    const hook=role==='MIKE'?mike:role==='WILL'?(weakSafety?-4.2:-7.7):6.7;
    const flatWidth=corner?16.7:role==='WILL'||(weakSafety&&role==='SS')?12.2:14.7;
    // Three deep with five rushing leaves one hook. Two deep leaves two
    // hooks inside the corners. The backer who stays replaces the weak
    // hook even when WILL blitzes. Never send both to the same spot.
    // Six rushing and two deep leave a single hook between the corners.
    // Against stacked posts the spare hook sits inside the #3 match.
    // Carrying him all the way across to #2 crowds the man trailing #3.
    const helpWidth=pair&&wide[2]?2.35:4.7;
    const hookWidth=call?.double?0:call?.fire?(two?(role===call.inside?6.7:-5.2):0):call?.one?helpWidth:hook;
    const width=call?.fire&&!two&&side!==strong?12.2:flatWidth;
    const x=flat?inside(side*width,1):strong*hookWidth;
    const y=flat?(corner?5.8:3.62):role==='MIKE'&&two&&!call?.fire?10.8:7.9;
    return tween(at,{x,y},phase(t,.065,Math.max(1.12,distance(at,{x,y})/5.2)));
  }
  // Give crossers a lane without changing a single route vertex. Project
  // small corrections over neighboring frames so a safety can lean away
  // *before* the crossing rather than jumping sideways on contact. Keep
  // work bounded for arbitrarily long routes in imported coach documents.
  const support=d.defenders.filter(p=>!rushers.includes(p));
  const hz=five?60:30;
  const frames=Math.ceil(Math.min(9,Math.max(timeline.duration,decision,five?3.3:0))*hz);
  const coverage:Array<{receivers:Yards[];backs:Yards[]}>=[];
  // Enforce the RB matcher's acceleration and speed on the final path,
  // including any displacement needed to avoid a crossing receiver.
  const matchers=support.map(p=>!!call||additional||fits[p.id].task==='man'&&fits[p.id].key?.role==='RB');
  function manStep(prev:Yards,raw:Yards,t:number){
    const maxStep=(6.6/hz)*phase(t,.05,.38);
    const step=distance(prev,raw);
    return step>maxStep?tween(prev,raw,maxStep/step):raw;
  }
  for(let i=0;i<=frames;i++){
    const t=i/hz;
    const targets=positionsAt(timeline,t);
    const prevBacks=i>0?coverage[i-1].backs:undefined;
    const backs=support.map((p,j)=>{
      const task=fits[p.id].task;
      if(five&&(task==='deep'||task==='middle'||task==='hook'||task==='flat')){
        return prevBacks?five.step(p,task,targets,prevBacks[j],hz):{...p.at};
      }
      const raw=drop(p,targets,t);
      return prevBacks&&matchers[j]?manStep(prevBacks[j],raw,t):raw;
    });
    coverage.push({receivers:Object.values(targets),backs});
  }
  function makeSpace(j:number,frame:number,dx:number,dy:number){
    const span=five?40:hz/2;
    for(let k=Math.max(1,frame-span);k<=Math.min(frames,frame+span);k++){
      const weight=phase(k,0,hz/3)*(1-phase(Math.abs(k-frame),0,span));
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
    // Re-check spacing on the resulting speed-bounded path in the next round.
    for(let j=0;j<support.length;j++)if(matchers[j]){
      for(let i=1;i<=frames;i++){
        coverage[i].backs[j]=manStep(coverage[i-1].backs[j],coverage[i].backs[j],i/hz);
      }
    }
  }
  function landmark(p:DefenderV4,t:number){
    if(t<=0)return {...p.at};
    const tick=Math.min(frames,t*hz),i=Math.floor(tick),j=support.indexOf(p);
    const pos=tween(coverage[i].backs[j],coverage[Math.min(i+1,frames)].backs[j],tick-i);
    return {...pos,x:inside(pos.x,.2)};
  }
  // With all five receivers out, an uncounted outside linebacker must
  // clear the two engaged linemen before closing on the QB. Take the
  // open B lane on his own side. Do not change pickups or infer a hot.
  const fiveOut=play.concept?.id==='hank'||play.concept?.id==='air-96';
  const free=(fiveOut&&!unit&&!d.rotation&&(shell==='cover-2'||shell==='cover-3')&&
    routes.size===5&&protection.kind==='big-on-big'&&
    d.pressureIds?.length===1&&review.freeIds.length===1&&review.freeIds[0]===d.pressureIds[0])?
    rushers.find(p=>p.id===review.freeIds[0]&&(p.role==='SAM'||p.role==='WILL')):undefined;
  const side=free?.role==='SAM'?strong:-strong;
  const guard=play.players.find(p=>p.role===(side===1?'RG':'LG'));
  const tackle=play.players.find(p=>p.role===(side===1?'RT':'LT'));
  function rushTrack(p:DefenderV4,t:number,now:Points){
    const blocker=fits[p.id].key;
    const lane=initial(p)!;
    const back=blocker?.role==='RB',edge=lane.role.startsWith('DE')||lane.role==='JACK';
    const angleIn=edge?.25:.12;
    const root=blocker?now[blocker.id]:now[qb!.id];
    // A back crossing the formation meets the rush in the called gap.
    // Chasing his starting position would drag the end through the tackle.
    const scan=back&&blocker?backScan(blocker,lane):undefined;
    const fit=unit&&scan?scan.aim:root;
    const aim={x:fit.x+Math.sign(lane.at.x)*angleIn,y:fit.y+(blocker?.95:1.42)};
    const arrive=scan?(unit?scan.meet+.12:scan.cross?2:1.39):
      unit?(lane.role==='JACK'?.99:edge?.82:.65):['MIKE','WILL','SAM'].includes(p.role)?(blocker?1.03:1.98):edge?.65:.47;
    if(p===free&&!blocker&&guard&&tackle){
      const laneX=(now[guard.id].x+now[tackle.id].x)/2;
      const stem=blend(p.at.x,laneX,phase(t,.03,1.37));
      return {x:blend(stem,aim.x,phase(t,1.37,2.21)),y:blend(p.at.y,aim.y,phase(t,.03,2.14))};
    }
    const follow=games.length===2&&p.role===(d!.frontId==='34-base'?'MIKE':'WILL');
    return exchangePath(p,gameFor(p),t,aim,arrive,named&&!!d!.pressureIds?.includes(p.id),follow)
      ??tween(p.at,aim,phase(t,.016,arrive));
  }
  // On the weak boundary a 5-yard drag from the short split can cross
  // the edge rush. Separate the release from the rush lane on ordinary
  // fronts too, retaining the coach's saved receiver and tackle splits.
  const drag=play.assignments.some(a=>a.kind==='route'&&a.template?.routeId==='drag');
  const tight=games.length===2||(named||drag||pair||drawn)&&play.players.some(p=>routes.has(p.id)&&Math.abs(p.at.x)<9);
  const clearance=tight?releaseLanes(rushers,t=>{
    const line=positions(t);
    const fixed=[...Object.values(line),...Object.values(positionsAt(timeline,t)),...support.map(p=>landmark(p,t))];
    return {rush:rushers.map(p=>rushTrack(p,t,line)),fixed};
  }):undefined;
  function motion(t:number,now:Points,facing:Record<string,number>):TeachingMotion{
    const defense:Points={},facingDefense:Record<string,number>={},contacts:TeachingMotion['contacts']=[];
    const passer=now[qb!.id];
    facing[qb!.id]=strong*(.37*phase(t,catchAt,plant+.14)-.19*phase(t,decision,decision+.58));
    for(const p of d!.defenders){
      if(!rushers.includes(p)){
        const at=defense[p.id]=landmark(p,t);
        const key=fits[p.id].task==='man'&&fits[p.id].key;
        const zone=five&&fits[p.id].key;
        const look=key?now[key.id]:zone?tween(now[zone.id],passer,.4):passer;
        facingDefense[p.id]=Math.PI+limit(Math.atan2(at.x-look.x,at.y-look.y),1.1)*phase(t,.06,.58);
        continue;
      }
      const blocker=fits[p.id].key;
      const root=blocker?now[blocker.id]:passer;
      const at=defense[p.id]=clearance?.(p,t)??rushTrack(p,t,now);
      facingDefense[p.id]=Math.PI+Math.atan2(at.x-root.x,at.y-root.y)*phase(t,.04,.42);
      if(blocker){
        const weight=phase(t,.15,.43)*(1-phase(distance(at,root),1.01,1.33));
        if(weight>0)contacts.push({offenseId:blocker.id,defenseId:p.id,weight});
      }
    }
    for(const {player:p,rusher:r} of pairs){
      const scan=p.role==='RB'?-slide*(.16+.56*phase(t,.43,1.18)):-slide*.25*phase(t,.36,.96);
      const threat=initial(r);
      const key=threat&&r&&threat!==r?tween(defense[threat.id],defense[r.id],phase(t,.22,.62)):r&&defense[r.id];
      facing[p.id]=(key?limit(angle(now[p.id],key),.82):scan)*phase(t,.04,.39);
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
  return {jobs,positions,motion,possession,decision,timing,plant,fits,...(free&&guard&&tackle?{freeLaneId:free.id}:{}),heldReason:undefined as string|undefined,staffNoThrow:false};
}
