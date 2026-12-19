import {isCustomRun} from './customRunIdentity';
import {gapKind} from './gapIdentity';
import {inspectPlayV4} from './checksV4';
import {hotAnswer} from './pressure';
// Teaching cues for the current synthetic rehearsal. Roles come from this
// drawing, matchup and finish, never from a clip's presumed play call.
import type { DefenderV4, PlayDocV4, PlayPlayerV4 } from './playDocumentV4';
import type { Rehearsal } from './zoneRehearsal';
import { zoneDrift, zoneLandmark, zoneLock, zoneMovement } from './filmZone';
import { isLiveFront } from './defense';
import { fireGap,gamePairs,trailingBlitz } from './callRules';
import { zonePackageCue } from './zonePackages';
import { frontThreat } from './zoneFronts';

export const FILM_SCRIPT_VERSION = 'film-script@2';

export type FilmJob = {
  id:string;
  side:'offense'|'defense';
  qualifiedId?:string;
  scriptVersion?:string;
  label:string;
  job:string;
  key:string;
  first:string;
  trigger:string;
  next:string;
  finish:string;
  replacement?:string;
};
type Action = Pick<FilmJob,'job'|'key'|'first'|'trigger'|'next'|'replacement'>;
const review:Action={
  job:'Coach Choice Needed',key:'Current drawing',first:'Confirm your assignment with the coach.',
  trigger:'When the assignment is set',next:'Rehearse the call before teaching it.',
};

/** Offense and defense have separate ID spaces. Always retain side and ID
 * together, even if a coach gives two positions the same name. */
export function allFilmJobs(play:PlayDocV4, model:Rehearsal):FilmJob[] {
  if(play.concept?.id==='counter-gt@1'&&model.gtJobs)return [...model.gtJobs];
  const defenders=play.defense?.defenders??[];
  const defender=(id?:string)=>defenders.find(d=>d.id===id)?.role;
  const receiver=(id?:string)=>play.players.find(p=>p.id===id)?.role;
  const perimeter=model.perimeter?.blockTargets;
  const finish=model.finish;
  const gapRun=(!!gapKind(play)||isCustomRun(play))&&!!model.liveMotion;
  const lines=(role:string)=>play.players.filter(p=>model.jobs[p.id]?.target===role);
  const climb=(role:string)=>play.players.find(p=>model.jobs[p.id]?.secondTarget===role);
  const shell=play.defense?.rotation??play.defense?.coverageId;
  const front=play.defense?.frontId;
  const example=model.zone&&isLiveFront(front)&&front!=='43-over'?front:undefined;
  function offense(p:PlayPlayerV4):Action {
    const special=model.zone&&model.perimeter&&play.defense?.packageId&&zonePackageCue(play,p.role);
    if(special)return special;
    const a=model.jobs[p.id];
    if(!a)return review;
    const start={job:a.title,first:a.detail};
    if(gapRun){
      if(p.role==='QB')return {...start,key:'RB at the mesh',trigger:'When the back closes on the ball',next:'Complete the called give and carry the fake away.'};
      if(p.role==='RB')return {...start,key:a.target!,trigger:'Once the exchange is secure',next:'Stay on the inside hip of '+a.target+' and run through the crease.'};
      return {...start,key:a.target!,trigger:a.secondTarget?'When the double team secures '+a.target:'As the runner presses the gap',
        next:a.secondTarget?'Climb to '+a.secondTarget+'.':'Keep '+a.target+' away from the track.'};
    }
    if(p.role==='QB'){
      if(play.hot&&finish?.keyId===play.hot.defenderId&&finish.targetId===play.hot.playerId&&
        (play.concept?.id==='hank'||play.concept?.id==='air-96')){
        // The pocket cue describes the free-rusher branch. Rebuild the
        // alternate progression from this revision, never from that cue.
        const {qb,protection}=inspectPlayV4(play);
        const threat=defender(finish.keyId),answer=hotAnswer(play,qb);
        if(!threat||!answer||qb.kind!=='coach'||qb.orderedIds.length!==5||
           !protection?.valid||protection.freeIds.length!==1||protection.freeIds[0]!==finish.keyId)return review;
        return {...start,key:threat,first:'Check the hot at the plant. '+answer,
          trigger:'If the line picks up the pressure',next:'Coach order · '+qb.lines.join(' → ')};
      }
      if(model.zone)return {...start,key:'RB at the mesh',trigger:'The back reaches the mesh',
        next:'Complete the called handoff. Carry out the empty-handed finish.'};
      const checks=finish?.readSteps??model.pass?.readSteps;
      const last=checks?.[checks.length-1];
      if(last&&checks)return {...start,key:defender(last.watchId??last.keyId)??'Throwing window',
        trigger:'On read '+checks.length+' · '+receiver(last.playerId),
        next:last.open?last.reason:[last.reason,model.pass?.heldReason].filter(Boolean).join(' ')};
      return {...start,key:defender(finish?.keyId)??'Throwing window',trigger:'At the set point',
        next:finish?.reason??model.pass?.heldReason??'Hold the ball and confirm the progression.'};
    }
    if(model.zone&&p.role==='RB')return {...start,key:zoneLandmark(play),trigger:'Secure the give',
      next:example?frontThreat[example]:zoneLock(play)?'Read WILL before cutting. He is free behind the locked edge.':'Read the leverage of the blocks before the cut.'};
    const route=model.routes.find(track=>track.playerId===p.id);
    if(route)return {...start,key:'Route landmark',trigger:'At the break',
      next:finish?.targetId===p.id?'Track the pass through the catch point.':'Finish the route and hold your spacing.'};
    const wide=defender(perimeter?.get(p.id));
    if(wide)return {...start,key:wide,trigger:'When '+wide+' closes',next:'Stay between '+wide+' and the runner.'};
    if(model.zone&&a.target){
      const partner=lines(a.target).find(other=>other.id!==p.id);
      const release=partner&&model.jobs[partner.id].secondTarget;
      const move=zoneMovement(play);
      const triggerText=move&&partner&&(a.secondTarget||release)
        ? (a.target==='DT-S'?'DT-S widens; ':'NT slants; ')+(a.secondTarget?partner.role+' overtakes with both hands':p.role+' overtakes with both hands')
        : 'Once '+a.target+' is secured';
      return {...start,key:a.target,trigger:triggerText,
        next:a.secondTarget?'Climb to '+a.secondTarget+'.':release?'Stay on '+a.target+' as '+partner!.role+' takes '+release+'.':
          'Keep the defender away from the run track.',
        ...(partner&&{replacement:a.replacementRoleId??partner.role})};
    }
    return {...start,key:a.target??a.title,trigger:'When pressure declares',
      next:a.target?'Stay between '+a.target+' and the QB.':'Scan for the next threat to the pocket.'};
  }

  function passFit(d:DefenderV4):Action {
    const fit=model.pass?.fits[d.id];
    if(!fit)return review;
    const key=fit.key?.role;
    if(key&&fit.reaction)return {...fit.reaction,key};
    const trigger='When the QB releases';
    const next='Break toward the catch point.';
    const id=play.defense?.packageId;
    if(fit.task==='rush')for(const {first,loop,game} of gamePairs(play)){
      const side=game==='tex'?'outside':'inside';
      if(d.role===first)return {
        job:'Penetrate '+side,key:key??'Adjacent blocker',first:'Attack '+side+' first. Clear the path for '+loop+'.',
        trigger:'When the blockers turn',next:'Drive through your lane toward the QB. Keep space for '+loop+'.',
      };
      if(d.role===loop)return {
        job:'Loop '+(game==='tex'?'inside':'outside'),key:first,first:'Set up the rush and wait for '+first+' to cross.',
        trigger:'When '+first+' clears',next:'Wrap behind '+first+' and attack '+(key??'the open lane')+'.',
      };
    }
    if(fit.task==='rush'&&id&&play.defense?.pressureIds?.includes(d.id))return {
      job:'Called pressure',key:key??'QB',first:(d.role===trailingBlitz(play)?'Let the wrap clear, then attack the ':'Attack the ')+
        fireGap(front,d.role==='MIKE'?'mike-fire':'will-fire')+' gap.',
      trigger:'When the blocker sets',next:'Work past '+(key??'the protection')+' and close on the QB.',
    };
    switch(fit.task){
      case 'rush':return {
        job:play.defense?.pressureIds?.includes(d.id)?'Called pressure':'Rush the passer',
        key:key??'QB',first:key?'Attack the set of '+key+'.':'Close on the QB through the free lane.',
        trigger,next:'Redirect from the rush toward the ball.',
      };
      case 'man':return {job:'Match '+key,key:key!,first:'Carry the release of '+key+' with a cushion.',
        trigger:'When '+key+' breaks',next:'Stay in phase through the break.'};
      case 'wall':return {job:'Wall the slant',key:key!,first:'Drive toward the inside break of '+key+'.',
        trigger:'When the route crosses inside',next:'Close the throwing window before breaking to the ball.'};
      case 'middle':return {job:'Deep middle',key:'QB and seams',first:'Gain depth over the middle.',trigger,next};
      case 'deep':return {job:shell==='cover-2'?'Deep half':shell==='cover-4'?'Deep quarter':'Outside third',
        key:key??'Deep release',first:key?'Stay over '+key+' and protect the deep lane.':'Gain depth over the release.',trigger,next};
      case 'low':return shell==='cover-1'&&play.defense?.pressureIds?.length?{job:'Low help',key:'Inside lane',first:'Work inside under the routes.',trigger,next}:{job:'Low help',key:'Weak inside lane',first:'Work inside under the weak routes.',trigger,next};
      case 'flat':return {job:'Flat defender',key:key??'Outside release',first:key?'Read '+key+' and defend the flat with outside leverage.':'Widen under the outside route.',
        trigger:'When the ball leaves the pocket',next:'Drive to the throw without giving up outside leverage.'};
      case 'hook':return {job:'Inside hook',key:key??'Inside release',first:key==='TE'?'Read TE from the middle hook and protect the window over the ball.':
        key?'Read '+key+' and gain depth inside the flat defender.':'Gain depth inside the flat defender.',
        trigger:'When the inside route enters your zone',next:'Squeeze the window and break on the throw.'};
    }
  }

  function gapFit(d:DefenderV4):Action{
    const lead=lines(d.role).map(p=>p.role).join(' and ')||climb(d.role)?.role||'';
    if(!lead && d.role!=='FS' && d.role!=='SS' && d.role!=='SAM')return review;
    const shell2=shell==='cover-2';
    const trigger='When the handoff is clear';
    const next='Pursue the runner to the whistle.';
    switch(d.role){
      case 'DE-S':return {job:'Set the strong edge',key:lead,first:'Take on '+lead+' with outside leverage.',trigger,next:'Squeeze the lane without losing force.'};
      case 'DE-W':return {job:'Backside contain',key:'QB through '+lead,first:'Close down behind the tackle and check boot.',trigger,next:'Close the cutback lane.'};
      case 'NT':case 'DT-S':return {job:'Anchor the interior',key:lead,first:'Stay square to '+lead+' and close the run gap.',trigger,next:'Separate and work back to the runner.'};
      case 'SAM':return {job:'Strong-side leverage',key:'Y',first:'Read Y and resist the seal.',trigger,next:'Close outside-in to the crease.'};
      case 'MIKE':return {job:'Fit the lead blocker',key:lead,first:'Meet '+lead+' square in the hole.',trigger,next:'Close the inside lane and shed toward the ball.'};
      case 'WILL':return {job:'Backside pursuit',key:lead,first:'Track the runner through the climb by '+lead+'.',trigger,next:'Protect the cutback.'};
      case 'CB-S':case 'CB-W':return {job:shell2&&d.role==='CB-S'?'Force outside':'Contain the perimeter',key:lead,first:'Read '+lead+' and defeat the stalk.',trigger,next};
      case 'FS':return {job:shell2?'Weak deep half':'Deep middle',key:'QB to RB',first:'Keep depth until the back commits.',trigger,next:'Cap pursuit from behind the fit.'};
      case 'SS':return {job:shell2?'Strong half to alley':'Alley support',key:'RB',first:'Read the exchange from depth.',trigger,next:'Close the alley under control.'};
      default:return review;
    }
  }

  function runFit(d:DefenderV4):Action {
    const special=model.perimeter&&play.defense?.packageId&&zonePackageCue(play,d.role);
    if(special)return special;
    const line=lines(d.role);
    const incoming=climb(d.role);
    const trigger='When the back declares';
    const next='Close toward the runner.';
    if(incoming)return {job:'Fit against the climb',key:incoming.role,
      first:'Shuffle toward the exchange.',trigger:'When '+incoming.role+' releases',
      next:'Square up to '+incoming.role+' and work back to the ball.'};
    if(example&&line.length===1&&d.role==='MIKE')return {
      job:'Fit the open gap',key:line[0].role,first:'Read the guard climbing directly to you.',
      trigger:'When the guard reaches the second level',next:'Meet him square, stay on the play side and shed toward the runner.',
    };
    if(example==='goal-line-62'&&d.role==='DE-S'&&line.length===1)return {
      job:'Strong force',key:line[0].role,first:'Set the edge against the tackle. Keep the outside arm free.',
      trigger,next:'Turn the run inside to MIKE, then work back toward the ball.',
    };
    if(line.length){
      const hold=line.find(p=>!model.jobs[p.id].secondTarget);
      const moving=line.find(p=>model.jobs[p.id].secondTarget);
      const overtake=hold&&moving&&zoneDrift(play,d)*(hold.at.x-moving.at.x)>0;
      return {job:line.length===2?'Take on the double team':'Fight the block',
        key:line.map(p=>p.role).join(' + '),
        first:overtake?(d.role==='DT-S'?'Widen toward the playside guard.':'Slant toward the ball.'):'Brace against the block.',
        trigger:moving?'When '+moving.role+' releases':trigger,
        next:moving&&hold?'Stay square against '+hold.role+' and find the ball.':next};
    }
    if(example&&model.perimeter){
      const blocker=receiver([...model.perimeter.blockTargets].find(([,id])=>id===d.id)?.[0]);
      const downhill={trigger,next:'Keep outside leverage, then close on the ball.'};
      switch(d.role){
        case 'JACK':
        case 'DE-W':return {
          job:'Unblocked backside edge',key:'QB to RB',first:'Squeeze the tackle’s hip without giving up the bootleg.',
          trigger:'When the handoff is clear',next:'Chase the back from behind and close the cutback lane.',
        };
        case 'NICKEL':
        case 'SAM':return shell==='cover-2'?
          {job:'Strong alley',key:blocker??'Y',first:'Read the strong slot. Keep the corner outside as force.',
            trigger,next:'Fill inside the corner and work back to the ball.'}:
          {job:'Strong force',key:blocker??'Y',first:'Read the slot release. Fit outside the strong end.',...downhill};
        case 'MIKE':
          if(example==='youth-53')return {job:'Free inside fit',key:'RB',first:'Read the back behind the nose and step downhill.',
            trigger,next:'Close the play-side seam. Stay square for a cutback.'};
          return {job:'Play-side scrape',key:'RB and Y',first:'Read the strong guard. Fill inside the end before the slot arrives.',trigger,next};
        case 'WILL':return {job:'Backside support',key:'RB and H',first:'Track the backside cutback lane. Keep the slot in sight.',trigger,next};
        case 'CB-S':
        case 'CB-W':return {job:shell==='cover-2'?'Corner force':'Outside support',key:blocker??'Outside receiver',
          first:'Read the outside release. Keep depth until the run declares.',...downhill};
        case 'SS':
        case 'FS':return {job:d.deep?'Deep pursuit':'Weak alley',key:blocker??'RB',
          first:d.deep?'Stay over the deep release before folding downhill.':'Track the weak slot and keep outside leverage on the cutback.',
          trigger,next:'Take a pursuit angle across the runner’s path.'};
      }
    }
    if(d.role==='WILL'&&zoneLock(play))return {
      job:'Free run fit',key:'RB (unblocked cut key)',
      first:'Shuffle toward the mesh; the backside tackle locks DE-W so you are free.',
      trigger,next:'Hold backside leverage and close on the runner’s cut.',
    };
    if(d.role==='MIKE'||d.role==='WILL')return {job:'Free run fit',key:'RB',first:'Shuffle toward the mesh.',trigger,next};
    if(!model.perimeter)return review;
    const blocker=receiver([...model.perimeter.blockTargets].find(([,id])=>id===d.id)?.[0]);
    switch(d.role){
      case 'DE-W':return {job:'Backside pursuit',key:'Mesh',first:'Close down the backside edge.',trigger,next};
      case 'CB-W':
      case 'CB-S':return {job:'Perimeter support',key:blocker??'Outside receiver',
        first:'Read the release and close the cushion.',trigger,next:'Fold inside toward the run.'};
      case 'SAM':return {job:'Outside fit',key:blocker??'Slot',first:'Step downhill toward the slot block.',trigger,next};
      case 'SS':return {job:'Alley support',key:'RB',first:'Read the give from your starting depth.',trigger,next};
      case 'FS':return {job:'Deep pursuit',key:blocker??'RB',first:'Track the back from depth.',trigger,
        next:'Close across the formation toward the cut.'};
      default:return review;
    }
  }

  function outcome(side:FilmJob['side'],id:string){
    if(!finish){
      if(!model.pass?.heldReason)return 'Stop at the teaching landmark and review the assignment.';
      if(side==='defense')return model.pass.fits[id]?.task==='rush'
        ?'Stay in your rush lane until the whistle.':'Maintain leverage in coverage until the whistle.';
      if(receiver(id)==='QB')return 'Secure the ball until the whistle.';
      return model.routes.some(r=>r.playerId===id)
        ?'Keep your spacing and stay available until the whistle.':'Sustain protection until the whistle.';
    }
    if(side==='defense'){
      if(finish.tacklerId===id)return 'Stop the runner at contact.';
      if(finish.assist?.defenderId===id)return 'Arrive in support of the first defender.';
      return finish.result==='incomplete'?'Close on the throw until the ball falls incomplete.':'Pursue to the whistle.';
    }
    if(finish.targetId===id){
      if(finish.result==='incomplete')return 'The pass falls incomplete.';
      if(finish.result==='out')return 'The run ends at the sideline.';
      if(finish.result==='touchdown')return 'Carry the ball across the goal line.';
      return 'Secure the ball through contact with '+(defender(finish.tacklerId)??'the defender')+'.';
    }
    if(finish.qbId===id)return finish.kind==='run'?'Watch the back finish the run.':'Follow the throw through the finish.';
    return 'Stay with the play through the whistle.';
  }
  return [
    ...play.players.map(p=>({id:p.id,side:'offense' as const,qualifiedId:'offense/'+p.id,scriptVersion:FILM_SCRIPT_VERSION,label:p.role,...offense(p),finish:outcome('offense',p.id)})),
    ...defenders.map(d=>({id:d.id,side:'defense' as const,qualifiedId:'defense/'+d.id,scriptVersion:FILM_SCRIPT_VERSION,label:d.role,
      ...model.pass?passFit(d):model.zone?runFit(d):gapRun?gapFit(d):review,finish:outcome('defense',d.id)})),
  ];
}
