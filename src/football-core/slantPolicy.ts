// Draft staff variations for the existing Doubles example. These synthetic tracks
// illustrate branches in R015/R016/R017. They are not measurements from film.
import { playerEligibility } from './eligibility';
import { jurisdictionForPlay } from './jurisdiction';
import { filmChoice } from './filmInstall';
import { installedRead, passOptions } from './passInstall';
import type { PlayDocV4, PlayPlayerV4 } from './playDocumentV4';
import { applyProtection, pointOptions, protectionReview } from './protection';
import { NOMINAL_SPEED_YD_PER_S, type PlayTimeline, type TimelineTrack } from './timelineV4';
import type { Yards } from './types';

const five = 'five_man_free_rb_release';
const six = 'six_man_half_slide_check_release';
const full = 'full_slide_no_rb_checkdown';

export function slantPlan(play: PlayDocV4) {
  if(play.defense&&(play.defense.frontId!=='43-over'||play.defense.packageId))return;
  if (play.install?.id !== 'slant-flat' || play.concept?.family !== 'pass' || play.read.length) return;
  const variant = filmChoice(play,'sf_concept_variant');
  const protection = filmChoice(play,'sf_protection_package');
  const stem = filmChoice(play,'sf_receiver_press_stem_rule');
  const timing = filmChoice(play,'sf_qb_press_timing_rule');
  const answer = filmChoice(play,'sf_mfo_and_inside_help_rule');
  if (!(variant || protection || stem || timing || answer)) return;
  if (variant && variant !== 'plain_doubles_slant_flat' && variant !== 'dragon_lion_split') return;
  const shell = play.defense?.rotation ?? play.defense?.coverageId;
  const press = play.defense?.coverageId === 'cover-0' || play.defense?.coverageId === 'cover-1';
  // Invalid dependencies are filtered by filmChoice. A missing replacement
  // for the back must not silently become a throw to a different receiver.
  const needsOutlet = !answer && (protection===full ||
    !!play.installPolicy?.install_options.sf_mfo_and_inside_help_rule?.selected);
  return { protection, timing, answer, needsOutlet, lion:variant==='dragon_lion_split',
    press, flatten:press && stem === 'tighter_coverage_flatter_stem',
    twoHigh:shell==='cover-2'||shell==='cover-4' };
}

// Keep a hand-drawn RB route intact. The five-man film example uses only
// the explicitly selected free release and never replaces a custom job.
export function projectSlantPolicy(play: PlayDocV4): PlayDocV4 {
  const mode = slantPlan(play)?.protection;
  if (!mode || ![five,six,full].includes(mode) || !installedRead(play)) return play;
  const side = play.protection?.side ?? play.formation.strength;
  const back = play.players.find(p=>p.role==='RB')!;
  const direction = Math.sign(back.at.x) || (side==='right' ? -1 : 1);
  const release = [{x:direction*3.5,y:.5},{x:direction*6.5,y:3.5},{x:direction*9,y:6}];
  if (mode === five) {
    const point = pointOptions(play).find(d=>d.role==='MIKE');
    if (!point) return play;
    const next = applyProtection(play,{kind:'big-on-big',side,pointId:point.id});
    if (next.protection?.kind !== 'big-on-big' || next.assignments.some(a=>a.playerId===back.id)) return next;
    return {...next,assignments:[...next.assignments,{kind:'route',playerId:back.id,points:release}]};
  }
  const previous=play.assignments.find(a=>a.playerId===back.id);
  if(play.protection?.kind==='big-on-big' && previous?.kind==='route' && !previous.template &&
     previous.points.length===release.length && previous.points.every((p,i)=>p.x===release[i].x&&p.y===release[i].y)){
    play={...play,assignments:play.assignments.filter(a=>a!==previous)};
  }
  return applyProtection(play,{kind:mode===six?'half-slide':'full-slide',side});
}

function track(playerId:string,path:Yards[],startsAt=0):TimelineTrack {
  const lengthYd = path.slice(1).reduce((distance,p,i)=>distance+Math.hypot(p.x-path[i].x,p.y-path[i].y),0);
  return {playerId,path,lengthYd,endsAt:startsAt+lengthYd/NOMINAL_SPEED_YD_PER_S,...(startsAt?{startsAt}:{})};
}

function releasePath(back:PlayPlayerV4) {
  const x=back.at.x, y=back.at.y, s=Math.sign(x);
  return track(back.id,[back.at,{x:x+s*.5,y:y+1.5},{x:x+s*3.5,y:y+2},{x:x+s*6.5,y:y+5.5}],.45);
}

// Only a validated install can acquire a rehearsal adjustment. The original
// diagram and route templates remain unchanged, including the authored depths.
export function slantTimeline(play:PlayDocV4,timeline:PlayTimeline):PlayTimeline {
  const plan = slantPlan(play);
  if (!plan || !installedRead(play)) return timeline;
  const players=passOptions(play).choices.find(o=>o.call.id==='slant-flat')!.receivers;
  const tracks=timeline.tracks.map(original=>{
    const i=players.findIndex(p=>p.id===original.playerId);
    if(i<0)return original;
    const [start,stem,end]=original.path;
    if(i===3 && plan.lion){
      const direction=-Math.sign(start.x);
      // A compressed boundary slot must first clear the backside end.
      // Turning immediately inside would cross the end's rush track.
      const stemDepth=Math.abs(start.x)<8?2.75:1;
      return track(original.playerId,[start,{x:start.x,y:start.y+stemDepth},{x:start.x+direction*4,y:start.y+5}]);
    }
    if(!plan.flatten)return original;
    const slot=i===1||i===3;
    return track(original.playerId,[start,{x:stem.x,y:start.y+(slot?1.5:2.5)},
      {x:end.x,y:slot?start.y+2:end.y}]);
  });
  const back=play.players.find(p=>p.role==='RB');
  if(plan.protection===six && play.protection?.kind==='half-slide' && back &&
    back.at.x*(play.protection.side==='right'?1:-1)<0 &&
    playerEligibility(back,play.players,jurisdictionForPlay(play).eligibility)==='eligible') {
    const protection=protectionReview(play);
    if(protection?.valid && !protection.jobs[back.id]?.targetId && !protection.freeIds.length)tracks.push(releasePath(back));
  }
  return {...timeline,tracks,duration:Math.max(...tracks.map(t=>t.endsAt))};
}

export function slantJobs(play: PlayDocV4, routes:Set<string>) {
  const jobs:Record<string,{title:string;detail:string}>={};
  const plan=slantPlan(play);
  if(!plan)return jobs;
  const receivers=passOptions(play).choices.find(o=>o.call.id==='slant-flat')!.receivers;
  receivers.forEach(({id},i)=>{
    const inside=i===1||i===3;
    if(i===3 && plan.lion)jobs[id]={title:'Lion · quick slant',detail:Math.abs(receivers[i].at.x)<8?
      'Clear the end before breaking inside. Show your hands under the outside slant.':
      'Take one step, cross inside and show your hands before the outside slant arrives.'};
    else if(inside)jobs[id]={title:plan.flatten?'Under-flat':'Flat',detail:plan.flatten?
      'Stay shallow under the press collision. Race to the flat, turn back and keep space to the sideline.':
      'Release outside under the slant. Stretch the flat defender and show your numbers before the sideline.'};
    else jobs[id]={title:plan.flatten?'Slant · tight press':'Slant',detail:plan.flatten?
      'Win inside leverage against press. Flatten the break, clear the hook defender and keep running through the catch.':
      'Push to the drawn break. Cut inside with leverage, show your hands in the window and run through the catch.'};
  });
  const rb=play.players.find(p=>p.role==='RB')!;
  if(routes.has(rb.id) && plan.protection===five)jobs[rb.id]={title:'Free release',detail:'Leave the five-man protection immediately. Get width, look back and settle as the outlet.'};
  if(routes.has(rb.id) && plan.protection===six)jobs[rb.id]={title:'Check and release',detail:'Scan inside out first. With no extra threat, release outside and show your hands.'};
  return jobs;
}
