// A staff example for three under-center runs against the installed 4-3.
// Start from the actual marks, solve in a strong-side coordinate system,
// then project by player id. Only gapPlays may validate and dispatch here.
import type {PlayDocV4} from './playDocumentV4';
import type {Rehearsal} from './zoneRehearsal';
import type {TeachingMotion} from './teachingMotion';
import type {Finish} from './finishTypes';
import type {Yards} from './types';
import {ZONE_CLOCK} from './runGame';
import {rehearsalTimeline,positionsAt} from './timelineV4';
import {sampleMotion} from './preSnapPath';
import {groundContact} from './groundContact';
import {GT_MAX_CONTACT_GAP_YD} from './contactTiming';
import {groundPocket} from './groundPocket';
import {bearing,between,ease,gap,local,mix,turn} from './throwFlight';

import type {GapKind as Kind} from './gapIdentity';
type Mark=[time:number, x:number, y:number];
type Trace=(t:number)=>Yards;
type Ball=NonNullable<TeachingMotion['football']>;
type Pair=[blocker:string,hat:string,from:number,until?:number];
const {receive,mesh,handoff}=ZONE_CLOCK;
const hz=60;
const zero={x:0,y:0};

// Shape-preserving cubic Hermite interpolation. At a plant, velocity
// through the turning axis is zero. A line drive retains its momentum.
function path(origin:Yards,marks:Mark[]):Trace {
  const nodes:Mark[]=[[0,origin.x,origin.y],...marks];
  const slope=(i:number,k:1|2)=>{
    if(i===0||i===nodes.length-1)return 0;
    const a=nodes[i-1],b=nodes[i],c=nodes[i+1];
    const left=(b[k]-a[k])/(b[0]-a[0]);
    const right=(c[k]-b[k])/(c[0]-b[0]);
    return left*right>0?2*left*right/(left+right):0;
  };
  const tangents=nodes.map((_,i)=>[0,slope(i,1),slope(i,2)]);
  return t=>{
    const i=nodes.findIndex(p=>p[0]>t);
    if(i===0)return origin;
    if(i<0)return {x:marks.at(-1)![1],y:marks.at(-1)![2]};
    const a=nodes[i-1],b=nodes[i],span=b[0]-a[0],u=(t-a[0])/span;
    const at=(k:1|2)=>mix(a[k],b[k],u*u*(3-2*u))+
      u*(1-u)*span*((1-u)*tangents[i-1][k]-u*tangents[i][k]);
    return {x:at(1),y:at(2)};
  };
}

type RunChoice={hip:boolean;switchClimb:boolean};
function design(play:PlayDocV4,kind:Kind,choice?:RunChoice) {
  const side=play.formation.strength==='right'?1:-1;
  const reflect=(p:Yards)=>({x:p.x*side+0,y:p.y});
  const lead=kind==='iso',counter=kind==='counter';
  const crew=[...play.players,...play.defense!.defenders];
  const lineup=Object.fromEntries(crew.map(p=>[p.role,{id:p.id,at:reflect(p.at)}]));
  const tackle=side===1?'RT':'LT',backside=side===1?'LT':'RT';
  const guard=side===1?'RG':'LG',pull=side===1?'LG':'RG';
  const kick=counter?pull:'FB',wrap=counter?'FB':pull;
  const paths:Record<string,Trace>={};
  function set(role:string,...marks:Mark[]){
    paths[role]=path(lineup[role].at,marks);
  }
  const pairs:Pair[]=[
    [backside,'DE-W',.27],['C','NT',.24,lead&&choice?.switchClimb ? .74:undefined],
    [guard,'DT-S',.23,!lead&&choice?.switchClimb ? .74:undefined],
    ['Y','SAM',.96],['X','CB-W',1.11],['Z','CB-S',1.11],
  ];

  // Backside hinge and center cutoff protect the empty pull track.
  set(backside,[.36,-4.75,.02],[1.1,-4.98,.44],[2.3,-4.52,.81],[3.48,-4.28,1.14]);
  set('DE-W',[.36,-5.51,.68],[1.1,-5.67,1.02],[2.3,-5.25,1.42],[3.48,-5,1.86]);
  set('C',[.32,-.4,.02],[1,-.4,.42],[2.14,-.51,.73],[3.52,-.81,.91]);
  set('NT',[.32,-.67,.94],[1,-.73,1.33],[2.14,-.82,1.62],[3.52,-1.06,1.82]);

  if(lead){
    // Widen the B gap with the tackle and turn the three-tech inside.
    pairs.push([tackle,'DE-S',.34],[pull,'NT',.3,choice?.switchClimb?undefined:.79],
      choice?.switchClimb?['C','WILL',1.65]:[pull,'WILL',1.24],['FB','MIKE',1.39]);
    set(guard,[.31,2,.06],[1.08,1.57,.72],[2.25,1.31,1.04],[3.49,1.16,1.36]);
    set('DT-S',[.31,2.49,1.07],[1.08,1.41,1.79],[2.25,1.1,1.98],[3.49,.95,2.32]);
    set(tackle,[.37,4.69,.17],[1.05,4.51,.91],[2.29,4.71,1.37],[3.48,4.82,1.7]);
    set('DE-S',[.37,5.38,.86],[1.05,5.26,1.46],[2.29,5.45,1.98],[3.48,5.57,2.35]);
    set(pull,[.48,-1.5,.42],[.75,-1.81,1.12],[1.2,-2.48,2.38],[2.5,-2.22,3.28],[3.55,-2.01,3.52]);
    set('WILL',[.58,-3.06,3.79],[1.2,-3.02,3.46],[2.5,-2.78,4.21],[3.55,-2.39,4.42]);
    set('FB',[.47,2.47,-1.76],[.98,2.67,.73],[1.39,2.39,2.34],[2.5,1.99,3.37],[3.53,1.86,3.64]);
    set('MIKE',[.59,1.91,3.98],[1.39,1.94,3.5],[2.5,1.53,4.42],[3.53,1.46,4.53]);
  }else{
    // The playside tackle posts the double until his guard controls it,
    // then takes the backer scraping over the top. The wrap owns MIKE.
    pairs.push([tackle,'DT-S',.31,choice?.switchClimb?undefined:.79],
      [choice?.switchClimb?guard:tackle,'WILL',1.78],[kick,'DE-S',counter?1.53:1.11],[wrap,'MIKE',1.91]);
    set(guard,[.33,2.18,.01],[1,1.8,.58],[2.06,1.38,.97],[3.5,1.12,1.26]);
    set('DT-S',[.33,2.6,.96],[1,1.92,1.53],[2.06,1.37,1.91],[3.5,1.11,2.24]);
    set(tackle,[.35,3.39,.22],[.68,3.21,1.1],[1.15,1.87,2.84],[1.78,.01,3.47],[3.53,-.54,4.06]);
    set('WILL',[.51,-3.06,4.4],[1.16,-1.71,4.11],[1.78,-.8,4.2],[3.53,-1.44,4.8]);
    set('MIKE',[.61,2.65,4.18],[1.27,3.51,3.47],[1.91,3.1,2.92],[3.53,2.41,3.77]);
    const fit=counter?1.53:1.11;
    set('DE-S',[.38,5.48,.96],[fit,6.35,.27],[2.54,6.87,.54],[3.55,7.13,.98]);
    if(counter){
      // The guard clears the center before the FB cuts under his hip.
      set(pull,[.21,-1.8,-1.12],[.56,.11,-1.32],[1.12,3.67,-1.1],[fit,5.64,-.36],[2.54,6.1,-.05],[3.55,6.37,.31]);
      set('FB',[.34,-1.04,-2.44],[.65,.43,-2.18],[1.16,2.78,-1.81],[1.59,3.72,.28],[1.91,3.57,1.89],[3.53,2.91,2.8]);
    }else{
      // The fullback beats the puller to the edge on Power.
      set('FB',[.43,2.13,-2.69],[.73,3.82,-1.68],[fit,5.64,-.36],[2.54,6.1,-.05],[3.55,6.37,.31]);
      set(pull,[.22,-1.81,-1.1],[.62,-.02,-1.28],[1.14,2.74,-.96],[1.52,3.72,.51],[1.91,3.57,1.89],[3.53,2.91,2.8]);
    }
  }

  if(choice?.switchClimb){
    // The outside blocker takes over. Keep the new climber on the
    // uncovered shoulder so they never have to exchange bodies.
    if(lead){
      set(pull,[.36,-1.48,.12],[.82,-1.22,.45],[2.1,-1.01,.81],[3.53,-1.08,1.1]);
      set('NT',[.36,-.96,1.08],[.82,-1.17,1.42],[2.1,-1.18,1.82],[3.53,-1.31,2.04]);
      set('C',[.31,-.32,.12],[.68,-.01,.98],[1.04,-.14,2.1],[1.65,-1.89,3.63],[3.53,-2.6,4.31]);
      set('WILL',[.55,-3.11,4.29],[1.51,-2.31,4.54],[3.53,-3.28,5.18]);
    }else{
      set(guard,[.32,1.98,.16],[.68,1.23,.98],[1.12,.68,2.51],[1.78,.01,3.47],[3.53,-.54,4.06]);
      set(tackle,[.33,3.28,.11],[.87,2.33,.43],[1.61,1.64,.74],[3.53,1.13,1.26]);
    }
  }

  // Y works outside the end to seal the strong overhang at the second level.
  set('Y',[.37,6.74,.51],[.96,6.29,2.21],[2.15,6.64,2.81],[3.47,7.3,3.11]);
  set('SAM',[.45,6.19,3.91],[.96,6.82,3.03],[2.15,7.31,3.49],[3.47,8.01,3.76]);
  for(const [wide,corner,dir] of [['X','CB-W',-1],['Z','CB-S',1]] as const){
    // A compressed split changes the pair's approach and contact spot.
    const x=lineup[wide].at.x,cb=lineup[corner].at;
    const depth=cb.y===5?2.37:3.51;
    const slide=(yd:number)=>x-dir*Math.min(yd,Math.max(0,Math.abs(x)-9.2));
    set(wide,[.47,slide(.19),mix(lineup[wide].at.y,depth,.37)],[1.11,slide(.38),depth],
      [2.43,slide(.74),depth+.83],[3.57,slide(1.11),depth+1.04]);
    set(corner,[.51,cb.x-.51*dir,depth+1.76],[1.11,slide(.38)+dir*.34,depth+1.04],
      [2.43,slide(.74)+dir*.35,depth+1.85],[3.57,slide(1.11)+dir*.36,depth+1.93]);
  }

  // Reverse out behind the pull track. Counter shows a weak jab with
  // the mesh on the opposite hip. The runner takes the ball, never the QB.
  const y=-3.58+(lineup.RB.at.y+6.5)*.2;
  if(counter){
    set('QB',[.25,.14,-1.83],[.49,.93,-2.85],[handoff,1.42,y],[1.19,.53,-4.48],[2.36,-4.62,-4.05],[3.56,-6.84,-3.33]);
    set('RB',[.24,-.61,lineup.RB.at.y+.31],[handoff,.37,y-.18],[1.11,1.32,-2.37],[1.57,3.81,-1.29],[1.97,4.79,.81],[2.6,4.8,4.55],[3,4.69,6.71]);
  }else{
    set('QB',[.25,-.09,-1.83],[.48,-.21,-2.89],[handoff,.11,y],[1.32,-1.63,-3.92],[2.29,-4.94,-3.37],[3.56,-6.78,-2.95]);
    if(lead){
      set('RB',[.33,.34,lineup.RB.at.y+.91],[handoff,1.16,y-.11],[1.43,2.81,-.81],[1.95,3.38,2.05],[2.6,3.43,5.98],[3,3.41,8.32]);
    }else{
      set('RB',[.33,.21,lineup.RB.at.y+.89],[handoff,1.16,y-.11],[1.49,3.92,-.87],[1.95,4.77,1.04],[2.6,4.8,4.69],[3,4.69,6.91]);
    }
  }
  // A tighter landmark changes both the entry line and the alley
  // defender's pursuit angle. Never change the QB/RB exchange point.
  if(choice?.hip){
    const original=paths.RB;
    paths.RB=t=>{
      const p=original(t);
      return {x:p.x-(lead ? .44 : .37)*ease(t,handoff+.24,1.93),y:p.y};
    };
  }
  const contact=2.6;
  const runner=paths.RB(contact);
  const high=play.defense?.coverageId==='cover-2';
  const alley=lineup.SS.at, middle=lineup.FS.at;
  const close={x:runner.x+.65,y:runner.y+.68};
  // From the split-safety shell the alley player's first step and angle
  // depend on the hash. The free safety keeps the far shoulder capped.
  set('SS',[.42,mix(alley.x,close.x,.09),alley.y+(high?-.42:.61)],
    [1.63,mix(alley.x,close.x,.63),high?9.34:7.98],
    [contact,close.x,close.y],[3,close.x-.63,close.y-1.87]);
  set('FS',[.42,middle.x*.95,middle.y-.37],[1.88,mix(middle.x,0,.53),10.11],
    [2.78,mix(middle.x,.81,.88),8.97],[3.52,1.56,8.31]);

  const impact=groundContact({
    runner,defender:close,beforeRunner:paths.RB(contact-1/hz),beforeDefender:paths.SS(contact-1/hz),
    time:contact,dt:1/hz,side:1,runnerRole:'RB',defenderRole:'SS',
  });
  // The drawing supplies approach lanes. Once a named block starts, the
  // moving pair works at pad reach, never across an empty yard of turf.
  // Keep the defender as the pivot for a double so both blockers touch
  // the same hat until the climber releases. Singles follow the blocker.
  for(const [o,d,from,until] of pairs){
    const combo=pairs.some(([other,hat])=>d===hat&&o!==other);
    const anchor=paths[combo?d:o],moving=paths[combo?o:d];
    paths[combo?o:d]=t=>{
      const p=moving(t);
      const fit=ease(t,Math.max(0,from-.46),from)**2*(until?1-ease(t,until,until+.24):1);
      if(!fit)return p;
      const base=anchor(t);
      return between(p,local(base,bearing(base,p),0,.915),fit);
    };
  }

  // Brake into the wrap. Match the solver's shared translational velocity
  // at contact while preserving the approach lane and the contact spot.
  for(const role of ['SS','RB']){
    const incoming=paths[role],end=incoming(contact),prev=incoming(contact-.001);
    const v=impact.ground.sharedVelocity;
    paths[role]=t=>{
      const p=incoming(t),left=contact-t;
      const span=role==='SS'?1.23:1.04;
      if(left<=0||left>=span)return p;
      const u=left/span;
      const k=left*(1-u)**3*(1+1.9*u);
      return {x:p.x+k*((end.x-prev.x)*1000-v.x),y:p.y+k*((end.y-prev.y)*1000-v.y)};
    };
  }
  pairs.push(['RB','SS',contact]);
  const whistle=contact+impact.frames/hz;
  const ground=impact.ground;
  const finish:Finish={
    qbId:lineup.QB.id,targetId:lineup.RB.id,primaryId:lineup.RB.id,tacklerId:lineup.SS.id,
    kind:'run',result:'tackle',side,readAt:handoff,release:handoff,arrival:handoff,contact,whistle,
    ground:{...ground,heading:ground.heading*side,side:ground.side*side,sharedVelocity:reflect(ground.sharedVelocity)},
    spot:reflect(impact.at(impact.frames).runner),
    reason:'Called handoff. RB follows '+(lead?'FB into the B gap':wrap+' inside the kick-out')+'. SS closes the alley.',
  };
  const at=(role:string,t:number)=>{
    if(t>contact&&(role==='RB'||role==='SS')){
      const fall=impact.at((t-contact)*hz);
      return role==='RB'?fall.runner:fall.defender;
    }
    return paths[role](t);
  };
  return {at,crew,lineup,side,reflect,pairs,finish,kick,wrap,tackle,pull};
}

type Plan=ReturnType<typeof design>;

// Face a block partner as the gap closes. Precompute the rotation cap at
// fixed intervals so a scrub, camera switch or slow frame never changes it.
function angles(plan:Plan){
  const {at,crew,pairs,finish,side}=plan;
  return Object.fromEntries(crew.map(({role},index)=>{
    const initial=index<11?0:Math.PI;
    const points=[initial];
    const links=pairs.filter(([o,d])=>role===o||role===d);
    for(let i=1;i<=Math.ceil(finish.whistle*hz);i++){
      const t=i/hz,now=at(role,t),prev=points[i-1];
      const before=at(role,t-.04),after=at(role,t+.07);
      let yaw=gap(before,after)>.008?bearing(before,after):prev;
      if(index>=11)yaw=bearing(now,at('RB',t));
      if(role==='QB'&&t<=handoff+.18){
        yaw=turn(0,bearing(now,at('RB',t)),ease(t,receive,mesh+.16));
      }
      for(const [o,d,from,until=finish.whistle] of links){
        if(t<from-.29||t>until)continue;
        const other=at(role===o?d:o,t);
        yaw=turn(yaw,bearing(now,other),ease(t,from-.29,from));
      }
      if(t>=finish.contact&&(role==='RB'||role==='SS')){
        yaw=turn(yaw,finish.ground!.heading*side+(role==='SS'?Math.PI:0),ease(t,finish.contact,finish.contact+.22));
      }
      const delta=turn(prev,yaw,1)-prev;
      points.push(prev+Math.min(.193,Math.max(-.193,delta)));
    }
    return [role,(t:number)=>{
      const n=t*hz,i=Math.floor(n);
      return side*mix(points[i],points[i+1]??points[i],n-i);
    }];
  })) as Record<string,(time:number)=>number>;
}

function football(plan:Plan,t:number,face:number):Ball {
  const {finish,side,at,reflect}=plan;
  const qb=reflect(at('QB',t)),rb=reflect(at('RB',t));
  const exchangeSide=(plan.kick===plan.pull?-1:1)*side;
  const received=local(reflect(at('QB',receive)),0,0,.43);
  if(t<receive){
    const travel=ease(t,0,receive);
    return {...between(zero,received,travel),exchangeSide,height:mix(.16,1.12,travel),
      yaw:0,pitch:-.32*Math.sin(Math.PI*travel),phase:t<0?'set':'snap'};
  }
  const pocket=(time:number)=>between(reflect(at('QB',time)),reflect(at('RB',time)),.58);
  if(t<handoff){
    const wind=ease(t,receive,mesh+.17);
    const open=local(qb,bearing(qb,rb),0,.45);
    const reach=ease(t,mesh+.09,handoff);
    return {...between(between(received,open,wind),pocket(t),reach),
      height:mix(1.12,1.04,wind),phase:t<mesh?'catch':'mesh',exchangeSide,
      pitch:.09*wind,yaw:turn(0,bearing(qb,rb),wind)};
  }
  const give=pocket(handoff),from=reflect(at('RB',handoff)),secure=ease(t,handoff,handoff+.39);
  const grip=local(rb,turn(bearing(from,give),face+.77*side,secure),0,mix(gap(give,from),.39,secure));
  const landing=groundPocket(finish,t);
  const held=local(rb,face,landing.right,landing.front);
  return {...between(grip,held,landing.blend),exchangeSide,phase:'carry',
    pitch:mix(mix(.09,.47,secure),landing.pitch,landing.blend),
    yaw:turn(turn(bearing(reflect(at('QB',handoff)),from),face-.25*side,secure),face+landing.yaw,landing.blend),
    height:mix(mix(1.04,1.165,secure),landing.height,landing.blend)};
}

export function gapMotion(play:PlayDocV4,kind:Kind,jobs:Rehearsal['jobs'],choice?:RunChoice):Rehearsal {
  const plan=design(play,kind,choice);
  const {finish,at,pairs,reflect,lineup,kick,wrap,pull,tackle}=plan;
  const {timeline,reaction}=rehearsalTimeline(play),{preSnap}=timeline;
  const {contact,whistle}=finish;
  const lead=kind==='iso',counter=kind==='counter';
  const events:Rehearsal['events']=[
    {t:0,label:'Snap',detail:'Center snaps to the quarterback under center.'},
    {t:receive,label:'Catch',detail:counter?'RB shows a weak jab while '+pull+' pulls.':lead?'FB attacks the B gap.':'FB heads for the edge. '+pull+' follows inside.'},
    {t:mesh,label:'Mesh',detail:'QB opens to present the ball. RB forms the pocket.'},
    {t:handoff,label:'Handoff',detail:'Called give to RB. QB carries out the fake.'},
    {t:lead?1.39:counter?1.53:1.11,label:lead?'Lead':'Kick-out',
      detail:lead?'FB leads through the B gap to MIKE.':kick+' kicks DE-S out.'},
    {t:1.91,label:lead?'Press':'Wrap',detail:lead?'RB follows FB off the inside hip of '+tackle+'.':wrap+' wraps to MIKE. RB cuts inside the kick-out.'},
    {t:contact,label:'Contact',detail:'SS closes the alley.'},
    {t:finish.ground!.down,label:'Down',detail:'RB reaches the turf with the ball.'},
    {t:whistle,label:'Whistle',detail:'RB down. SS stops forward progress.'},
  ];
  if(choice){
    const climb=play.players.find(q=>jobs[q.id].secondTarget==='WILL')!;
    const job=jobs[climb.id];
    const stay=play.players.find(q=>q!==climb&&jobs[q.id].target===job.target)!;
    const release=pairs.find(([o,d])=>o===climb.role&&d===job.target)![3]!;
    events.splice(3,0,{t:release,label:'Climb',detail:stay.role+' takes over '+job.target+'. '+climb.role+' climbs to WILL.'});
    if(choice.hip)events.find(e=>e.label==='Handoff')!.detail+=' Press the '+(lead?'guard':'tackle')+'’s outside hip.';
  }
  const paths=Object.fromEntries(play.players.map(({id,role})=>[id,Array.from({length:25},(_,i)=>reflect(at(role,whistle*i/24)))]));
  let headings:ReturnType<typeof angles>|undefined;
  let cached:{t:number;frame:ReturnType<Rehearsal['sample']>;motion:TeachingMotion}|undefined;
  function state(time:number){
    const t=Number.isFinite(time)?Math.max(preSnap?.start??-1,Math.min(whistle,time)):0;
    if(cached?.t===t)return cached;
    const before=t<0;
    const positions=before?positionsAt(timeline,t):{};
    const defense=before&&reaction?reaction.sample(t):{};
    const facing:Record<string,number>={},facingDefense:Record<string,number>={};
    headings??=angles(plan);
    for(const {id,role} of play.players){
      positions[id]??=reflect(at(role,Math.max(0,t)));
      facing[id]=before?0:headings[role](t);
    }
    for(const {id,role} of play.defense!.defenders){
      defense[id]??=reflect(at(role,Math.max(0,t)));
      facingDefense[id]=before?Math.PI:headings[role](t);
    }
    if(before&&preSnap){
      for(const move of preSnap.moves){
        const {playerId:id,timing}=move;
        // An in-motion player's next point may be the snap itself. The route
        // timeline has no post-snap track for a blocker, so sample the move.
        const prior=sampleMotion(move,t-.05),ahead=sampleMotion(move,t+.05);
        const {startsAt,endsAt}=timing;
        const wind=ease(t,startsAt,startsAt+.16)*(1-ease(t,endsAt-.19,endsAt));
        if(gap(prior,ahead)>1e-6)facing[id]=bearing(prior,ahead)*wind;
        if(reaction&&play.reaction?.moverId===id){
          for(const hat of reaction.ids)facingDefense[hat]=turn(Math.PI,bearing(defense[hat],positions[id]),.48*wind);
        }
      }
    }
    const contacts:TeachingMotion['contacts']=[];
    for(const [o,d,from,until=whistle+.2] of pairs){
      const offenseId=lineup[o].id,defenseId=lineup[d].id;
      if(t<from||t>=until||gap(positions[offenseId],defense[defenseId])>GT_MAX_CONTACT_GAP_YD)continue;
      const weight=ease(t+1/hz,from,from+.09)*(1-ease(t,until-.12,until));
      if(weight>.001)contacts.push({offenseId,defenseId,weight});
    }
    const ball=football(plan,t,facing[lineup.RB.id]);
    const frame={positions,headings:facing,ball:{x:ball.x,y:ball.y},
      ...(t>=receive&&{carrier:t<handoff?lineup.QB.id:lineup.RB.id})};
    const motion={finish,defense,facing,facingDefense,contacts,football:ball,available:true,enabled:true};
    return cached={t,frame,motion};
  }
  return {finish,zone:false,routes:[],duration:whistle,events,paths,jobs,warnings:[],
    ...(preSnap&&{preSnap}),...(reaction?.status==='ready'&&{defensiveApproach:reaction.sample}),
    sample:t=>state(t).frame,liveMotion:t=>state(t).motion};
}
