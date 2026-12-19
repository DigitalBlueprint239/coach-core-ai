// A labelled, synthetic strong-zone answer to the installed pressure and game.
// All marks are yards relative to the ball. The direction is the run call,
// independent of hash. These paths illustrate a fit, never a won block.
// Tackle/end ordering follows the penetrator and looper convention described at
// https://blogs.usafootball.com/blog/6442/usafootball.com/usafootball.com/nc19podcast
import {defensiveCallIssue,fireGap,fireRoles,gamePairs,trailingBlitz} from './callRules';
import type {LineSlot} from './model';
import type {PlayDocV4} from './playDocumentV4';
import type {BlockAssignment,InsideZoneResolution} from './runGame';
import type {Defender,DefenderRole,Yards} from './types';
import {frontThreat,isZoneExample} from './zoneFronts';

type Cue={job:string;key:string;first:string;trigger:string;next:string};
type Mark={t:number;at:Yards};
export type ZonePackage={
  front:string; dir:1|-1;
  cues:Record<string,Cue>;
  paths:Record<string,Mark[]>;
  pickups:BlockAssignment[];
  threat:string;
  action:string;
  exchange:boolean;
};

export function zonePackage(play:PlayDocV4):ZonePackage|undefined{
  const look=play.defense,id=look?.packageId;
  if(!id||!look?.frontId||play.concept?.id!=='inside-zone@1'||defensiveCallIssue(play))return;
  const odd=look.frontId==='34-base',five=look.frontId==='youth-53';
  const right=play.formation.strength==='right',dir=right?1:-1;
  const guard=right?'RG':'LG',tackle=right?'RT':'LT';
  const backGuard=right?'LG':'RG',backTackle=right?'LT':'RT';
  const paths:ZonePackage['paths']={}, cues:ZonePackage['cues']={}, pickups:BlockAssignment[]=[];
  function track(role:string,...marks:[number,number,number][]){
    paths[role]=marks.map(([t,x,y])=>({t,at:{x:x*dir,y}}));
  }
  function pickup(blocker:LineSlot,target:DefenderRole,job:string,first:string,trigger:string,next:string){
    pickups.push({blocker,target,rule:'zone-playside',rationale:first});
    cues[blocker]={job,first,key:target,trigger,next};
  }
  const front=look.frontId;
  let threat=isZoneExample(front)?frontThreat[front]:frontThreat['nickel-425'];
  const [game,opposite]=gamePairs(play);
  const fires=fireRoles(id),trail=trailingBlitz(play);
  const mikeFire=fires.includes('MIKE'),willFire=fires.includes('WILL');
  if(!fires.length&&!game)return;
  const actions:string[]=[];
  for(const backer of fires){
    const mike=backer==='MIKE';
    const blocker=mike?(odd?guard:'C'):(odd?backGuard:backTackle);
    const gap=fireGap(front,mike?'mike-fire':'will-fire');
    // The nose crosses MIKE's gap on Odd and WILL's on four-down fronts.
    const delayed=trail===backer;
    const x=mike?(odd?1.52:1.13):(odd?-1.56:-3.31);
    if(five){
      // No sixth lineman. The nose and strong tackle stay occupied, so
      // MIKE enters the open strong A gap without a promised pickup.
      track(backer,[.43,1,2.68],[.96,1.48,.65],[1.52,1.43,-.18],[1.7,1.48,-.31]);
      actions.push('MIKE fires through the strong A gap. All five linemen have a down defender.');
      threat='MIKE is free in the strong A gap. Press the guard and cut away from his fit. WILL can fold from the backside.';
      pickup('C','NT','Stay on NT','Secure NT. Do not chase MIKE through the strong A gap.',
        'When MIKE fires','Protect the backside of the run track.');
      if(!game)pickup(guard,'DT-S','Stay on DT-S','Hold DT-S outside. MIKE is free inside you.',
        'When MIKE fires','Keep your defender outside the press.');
    }else{
      // Cut off the scheduled double before it forms. The incoming
      // linebacker now meets a square lineman close to the line of scrimmage.
      if(delayed)track(backer,[.43,x,3.68],[.94,x,3.54],[1.46,x,1.13],[1.7,x,1]);
      else track(backer,[.42,x,2.94],[.87,x,1.22],[1.7,x,.98]);
      const startX=play.players.find(p=>p.role===blocker)?.at.x;
      if(startX===undefined)return;
      track(blocker,[.21,x*.35+startX*dir*.65,-.34],
        [.87,x,.27],[1.7,x,.03]);
      actions.push(backer+' fires through the '+gap+' gap'+(delayed?' behind the twist. ':'. ')+blocker+' fits him directly.');
      pickup(blocker,backer,'Intercept '+backer,'Step into the '+gap+' gap. Meet '+backer+' square at the line.',
        'When '+backer+' comes downhill','Anchor on '+backer+'. Do not chase the double team.');
      // A strong game owns the guard and tackle together. With MIKE in
      // the A gap neither blocker follows the initial DT-S alignment.
      if((!mike&&!opposite)||(mike&&!odd&&!game)){
        const holder=odd?'C':mike?guard:backGuard;
        const down=mike?'DT-S':'NT';
        pickup(holder,down,'Solo '+down,'Secure '+down+' alone. '+blocker+' has '+backer+' immediately.',
          'When the pressure declares','Protect the runner’s track without expecting help.');
      }
    }
    cues[backer]={job:backer+' fire · '+gap+' gap',key:five?'RB':blocker,
      first:delayed?'Follow the twist into the '+gap+' gap. Stay behind the loop.':'Attack the '+gap+' gap at the snap.',
      trigger:'When the back commits',
      next:five?'Close the inside cut without overrunning the back.':'Shed '+blocker+' toward the ball.'};
  }
  if(game){
    const {first,loop}=game;
    const inside:DefenderRole=odd?'JACK':'DE-S',outside:DefenderRole=odd?'DE-W':'DT-S';
    const innerBlocker=odd?backTackle:guard;
    const inX=odd?-4.43:3.04,outX=odd?-6.46:5.36;
    const tex=game.game==='tex';
    // One lane at the line, a second lane behind it, then square to the
    // inherited gap. The looper waits for daylight before crossing behind.
    if(odd){
      if(tex){
        track('DE-W',[.62,outX,1.02],[1.2,outX,.16],[1.7,-6.2,-.61]);
        track('JACK',[.42,-6.17,2.86],[.88,inX,2.53],[1.24,inX,1.2],[1.7,inX,1.06]);
      }else{
        track('JACK',[.67,inX,1.2],[1.7,inX,1.06]);
        track('DE-W',[.41,-4.14,3.21],[.65,-4.72,3.27],[1.12,outX,2.25],[1.7,-6.26,-.42]);
      }
      threat='The backside tackle picks up JACK. DE-W is now free outside. The QB carries a boot fake. Check the cutback.';
    }else{
      if(tex){
        track('DT-S',[.64,outX,1.18],[1.7,outX,1.01]);
        track('DE-S',[.33,5.45,2.38],[.94,inX,2.42],[1.31,inX,1.21],[1.7,inX,1.07]);
      }else{
        track('DE-S',[.77,inX,1.21],[1.7,inX,1.07]);
        track('DT-S',[.34,3.26,2.69],[.94,outX,2.49],[1.33,outX,1.18],[1.7,outX,1.01]);
      }
      const arrive=tex?.64:1.33;
      track(tackle,[.29,4.86,-.25],[arrive,outX,.23],[1.7,outX,.06]);
      pickup(tackle,outside,'Take '+outside+' outside','Pass DE-S inside to '+guard+'. Square up to DT-S outside.',
        'When the two defenders cross','Stay on DT-S. Do not follow DE-S inside.');
      if(!five&&look.frontId!=='goal-line-62'&&!mikeFire){
        // The tackle has left the double. The center works to MIKE
        // through the vacated A gap instead of chasing the tackle.
        pickups.push({blocker:'C',target:null,climbTo:'MIKE',rule:'zone-playside',
          rationale:'DT-S leaves the double team. Take the open A gap directly to MIKE.'});
        cues.C={job:'Climb to MIKE',key:'MIKE',first:'Snap and work up through the open A gap.',
          trigger:'When DT-S crosses outside',next:'Fit MIKE. Do not chase DT-S.'};
        cues.MIKE={job:'Fit the open gap',key:'C',first:'Step toward the center’s release.',
          trigger:'When the center climbs',next:'Square up and work back to the ball.'};
      }
    }
    const arrive=odd?(tex?1.24:.67):(tex?1.31:.77);
    track(innerBlocker,[.27,odd?-4.53:2.52,-.24],[arrive,inX,.25],[1.7,inX,.12]);
    pickup(innerBlocker,inside,'Take '+inside+' inside',
      'Stay square. Receive '+inside+' inside as '+outside+' crosses outside.',
      'When the two defenders cross','Secure '+inside+' without following '+outside+'.');
    actions.push(first+' goes first. '+loop+' wraps '+(tex?'inside':'outside')+'. '+innerBlocker+' takes '+inside+'.');
    const side=odd?'backside':'play-side';
    for(const role of [inside,outside]){
      const firstIn=role===first,edge=role===outside;
      const lane=edge?'outside':'inside';
      cues[role]={job:firstIn?'Penetrate '+lane:'Loop '+lane,key:firstIn?(odd?backTackle:edge?tackle:guard):first,
        first:firstIn?'Cross '+lane+' on the '+side+' at the snap.':'Wait for '+first+' to clear and wrap '+lane+'.',
        trigger:firstIn?'As '+loop+' wraps':'After crossing behind '+first,
        next:edge&&odd?'Stay outside the boot and close the cutback.':
          'Meet '+(edge?tackle:innerBlocker)+' and work toward the ball.'};
    }
  }
  if(opposite){
    // The second game crosses the nose all the way to the outside lane.
    // An LB entering between those paths must wait for the looper to clear.
    const {first,loop}=opposite;
    const tex=opposite.game==='tex',end=odd?'DE-S':'DE-W';
    const innerBlocker=odd?'C':backGuard,edgeBlocker=odd?tackle:backTackle;
    const inX=odd?0:-1.44,outX=odd?4.81:-5.43;
    const freeNose=!odd&&willFire;
    const into=tex?outX:inX,around=tex?inX:outX;
    const freeExit:[number,number,number]=[1.7,-5.72,-.18];
    track(first,[.89,into,1.1],freeNose&&tex?freeExit:[1.7,into,1.03]);
    track(loop,[.33,tex?outX:inX,2.51],[1.10,around,2.44],[1.46,around,1.1],
      freeNose&&!tex?freeExit:[1.7,around,1.04]);
    const fit=(blocker:LineSlot,target:DefenderRole,x:number,when:number)=>{
      track(blocker,[.39,x,-.25],[when,x,.16],[1.7,x,.10]);
      pickup(blocker,target,'Take '+target+(target===end?' inside':' outside'),
        'Stay square and take '+target+' as he crosses the formation.',
        'When the exchange clears','Fit '+target+' without following the other rusher.');
    };
    fit(innerBlocker,end,inX,tex?1.46:.89);
    if(!freeNose)fit(edgeBlocker,'NT',outX,tex?.89:1.46);
    if(odd){
      // The nose and strong end have exchanged. Neither guard has a double
      // to leave. Retain direct blitz pickups, or climb after the stunt.
      const climb=(blocker:LineSlot,target:'MIKE'|'WILL',x:number)=>{
        pickups.push({blocker,target:null,climbTo:target,rule:'zone-playside',
          rationale:'The nose works outside. Climb through the open gap to '+target+'.'});
        cues[blocker]={job:'Climb to '+target,key:target,first:'Stay square until NT clears.',
          trigger:'When the lane opens',next:'Climb directly to '+target+' and match his fit.'};
        track(blocker,[.38,x,-.23],[.92,x,.08],[1.7,x,3.55]);
      };
      if(!mikeFire)climb(guard,'MIKE',2);
      if(!willFire)climb(backGuard,'WILL',-2);
    }else if(freeNose){
      // The weak tackle cannot take both WILL and the widening nose.
      // Let the outermost player run free and carry the existing boot fake.
      threat='NT is free outside the weak tackle. The QB carries the boot fake. Check backside chase.';
    }else{
      // The weak tackle stays on the widening nose. No automatic climb to
      // WILL while the weak guard takes the end inside.
      track('WILL',[.63,-3.31,3.75],[1.1,-3.14,3.6],[1.7,-2.48,2.48]);
      threat='WILL is free to scrape. Press the guard, then check WILL before cutting back. The QB carries the boot fake.';
      cues.WILL={job:'Scrape free',key:'RB',first:'Stay behind the crossing end and nose.',
        trigger:'When the back commits',next:'Close the cutback from inside out.'};
    }
    actions.push(first+' goes first. '+loop+' wraps '+(tex?'inside':'outside')+'. '+innerBlocker+' takes '+end+'. '+
      (freeNose?'NT is free outside.':edgeBlocker+' takes NT.'));
    for(const role of [end,'NT'] as const){
      const lane=role==='NT'?'outside':'inside';
      const blocker=role==='NT'?edgeBlocker:innerBlocker;
      cues[role]={job:(role===first?'Penetrate ':'Loop ')+lane,key:role===loop?first:freeNose&&role==='NT'?'QB':blocker,
        first:role===first?'Cross '+lane+' on the '+(odd?'play side':'backside')+'.':'Wrap behind '+first+' after he clears.',
        trigger:'When the exchange clears',next:freeNose&&role==='NT'?'Contain the boot fake and close the cutback.':
          'Meet '+blocker+' and work toward the runner.'};
    }
  }
  return {front,dir,paths,cues,pickups,action:actions.join(' '),threat,exchange:!!game};
}

export function zonePackageCue(play:PlayDocV4,role:string){
  const call=zonePackage(play);
  if(!call)return;
  if(role==='RB')return {job:'Press the guard',key:'Play-side guard’s outside hip',
    first:'Secure the called handoff and press the guard. '+call.action,
    trigger:'When the front declares',next:call.threat};
  return call.cues[role];
}

// Derive the unblocked list again. In particular an odd-front twist
// trades the weak end and JACK, changing the runner's backside threat.
export function fitZonePackage(run:InsideZoneResolution,plan:ZonePackage,defenders:Defender[]):InsideZoneResolution {
  const blocks=run.blocks.map(b=>plan.pickups.find(p=>p.blocker===b.blocker)??b);
  const accounted=new Set(blocks.flatMap(b=>[b.target,b.climbTo]));
  const unblocked=defenders.filter(d=>!accounted.has(d.role)).map(d=>({
    defender:d.role,reason:plan.threat.includes(d.role)?plan.threat:'Check the perimeter and pursuit support.',
  }));
  const convention='Staff example · Draft — Coach Verify. '+plan.action+' '+plan.threat;
  const timeline=run.timeline.map(event=>{
    if(event.event==='line-first-step'||event.event==='combo-climb')return {...event,detail:plan.action};
    if(event.event==='runner-press')return {...event,detail:'Press the play-side guard. '+plan.threat};
    return event;
  });
  return {...run,blocks,unblocked,convention,timeline};
}
