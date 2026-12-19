import {exampleGt,gtRehearsal,isTreyGt,readGt} from '../../football-core/treyGt';
import {gapKind,gapCalls,gapProblem,newGapPlay,isGapId} from '../../football-core/gapPlays';
import {zoneLandmark} from '../../football-core/filmZone';
import { teachingLibrary } from '../../football-core/library';
import { installCheck } from '../../football-core/installCheck';
import { STATUS_BADGE } from '../../football-core/verification';
import { newZoneRehearsal, zoneReview } from '../../football-core/zoneRehearsal';
import { setDefense, setDefensiveFront, flipPlay } from '../../football-core/playEditsV4';
import { supportsFrontCoverage } from '../../football-core/defense';
import { createPlayDocV4 } from '../../football-core/playDocumentV4';
import { withPerimeter } from '../../football-core/perimeter';
import { applyProtection, protectionReview } from '../../football-core/protection';
import { installedRead, installPass, passOptions } from '../../football-core/passInstall';
import type { PlayDocV4 } from '../../football-core';
import type { Play } from './catalog';
import type { DiagramFormation } from './catalogFormations';

// Only offer a live install if it resolves to the same call on its actual
// formation. The research catalog can never write to an existing team.
const zone=withPerimeter(newZoneRehearsal('local-example'));
export function practicePlay(call:Play,mirror=false):PlayDocV4|undefined {
  if(call.id==='counter-trey'&&call.formationId==='off-sb-deuce-close')return exampleGt('cover-3','middle',mirror);
  if(isGapId(call.id)){
    const p=newGapPlay(call.id);
    if(p.formation.sourceId!==call.formationId)return;
    return mirror?flipPlay(p):p;
  }
  const formation=teachingLibrary().formations.find(f=>f.id===call.formationId);
  if (!formation) return;
  const base=createPlayDocV4('local-example',formation,call.name);
  const play=call.id===zone.concept?.id && call.formationId===zone.formation.sourceId ? zone
    : passOptions(base).choices.some(o=>o.call.id===call.id)
      ? installPass(setDefense(base,'cover-3'),call.id) : undefined;
  const live=play?.install?applyProtection(play,{kind:'half-slide',side:play.formation.strength}):play;
  return live && mirror ? flipPlay(live) : live;
}

// These are the demo's authored descriptions and offensive line positions.
// Keep receiver identities intact and never rewrite a coach's own text.
const opposite:Record<string,string>={
  left:'right',right:'left',Left:'Right',Right:'Left',LT:'RT',RT:'LT',LG:'RG',RG:'LG',
};
export function sideText(text:string,mirror:boolean) {
  return mirror ? text.replace(/\b(?:left|right|Left|Right|LT|RT|LG|RG)\b/g,key=>opposite[key]) : text;
}

export function chalkboard(formation:DiagramFormation,call:Play|undefined,mirror:boolean) {
  if(call?.id==='counter-trey'&&formation.id==='off-sb-deuce-close'){
    const p=exampleGt('cover-3','middle',mirror);
    const field=p.players.map(u=>({role:u.role,x:u.at.x,y:u.at.y,onLine:u.onLine}));
    const rep=gtRehearsal(p);
    return {name:p.formation.name,field,routes:p.players.filter(u=>u.role==='RB'||p.assignments.some(a=>a.kind==='block'&&a.playerId===u.id&&
      (a.rule==='pull-lead'||a.rule==='pull-kick'))).map(u=>({role:u.role,points:rep.paths[u.id]??[u.at]}))};
  }
  const routes=call?.routes??[];
  if (!mirror) return {name:formation.name,field:formation.players,routes};
  return {
    name:sideText(formation.name,true),
    field:formation.players.map(p=>({...p,role:sideText(p.role,true),x:0-p.x})),
    routes:routes.map(r=>({
      role:sideText(r.role,true),points:r.points.map(p=>({x:0-p.x,y:p.y})),
    })),
  };
}

// Carry the question into 3D, but let V4 validate the current routes and
// defensive look before offering an answer. Protection follows the saved call.
const questions:Record<string,string>={
  scissors:'Which deep defender can drive on the post or carry the corner as the routes cross?',
  'double-post':'Which post breaks first? Where can the deep safety close the second window?',
  'dragon-over':'Can the tight end settle under MIKE? If he closes that window, who can take away the flat?',
  'concept-dagger':'Which defender can close the dig under the seam? When would you come down to the drag?',
  mesh:'As H and Y cross, who has room past the linebackers?',
  smash:'What would make you check the hitch before the corner route?',
  'curl-flat':'Where can you throw if the curl is covered?',
  'slant-flat':'Who is your first key, and what could close the slant window?',
  'four-verticals':'How does the safety alignment change which seam you check?',
  flood:'If the flat is covered, where do you look next?',
  stick:'If Y is covered inside, which route gives you width?',
};
export function demoRead(play:PlayDocV4):{question:string;answer:string;nodeId:string}|undefined {
  if(isTreyGt(play)){
    if(!gtRehearsal(play).finish)return;
    const puller=(rule:string)=>play.players.find(p=>play.assignments.some(a=>a.kind==='block'&&a.rule===rule&&a.playerId===p.id))?.role;
    const action=readGt(play)?.kickOrLog==='log-and-bounce-vs-spill'?'logs':'fits';
    return {nodeId:'counter-gt@1',question:'Who takes the end and who wraps to SAM?',
      answer:'Called handoff. '+puller('pull-kick')+' '+action+' DE-S. '+puller('pull-lead')+' wraps to SAM. Y walls MIKE.'};
  }
  const kind=gapKind(play);
  if(kind){
    if(gapProblem(play,kind))return;
    const guard=play.formation.strength==='right'?'LG':'RG';
    const key=kind==='iso'?'Follow FB through the '+play.formation.strength+' B gap. FB isolates MIKE.':
      kind==='counter'?'Jab away, then follow FB inside the kick by '+guard+'. FB wraps to MIKE.':
      'Follow '+guard+' through the C gap inside the fullback’s kick. '+guard+' wraps to MIKE.';
    return {nodeId:gapCalls[kind].id,question:kind==='iso'?'Who leads through the B gap and which linebacker does he fit?':'Who kicks out the end and who wraps to the linebacker?',
      answer:'Called handoff. '+key};
  }
  if (play.concept?.id===zone.concept!.id) {
    const review=zoneReview(play);
    const qb=play.players.find(p=>p.role==='QB');
    const rb=play.players.find(p=>p.role==='RB');
    if (!review||review.paused||!qb||!rb||!review.jobs[qb.id]) return;
    const side=rb.at.x<qb.at.x?'right':'left';
    return {
      nodeId:'inside-zone-give@1',
      question:'As the back crosses toward the '+(play.installPolicy ? zoneLandmark(play) : side+' guard')+', what is your job at the mesh?',
      answer:'This is a called handoff. '+review.jobs[qb.id].detail,
    };
  }
  if (['concept-dagger','scissors','double-post','dragon-over'].includes(play.install?.id??'') && !protectionReview(play)?.valid) return;
  const question=play.install&&questions[play.install.id];
  // A pressure can remove the underneath key. Do not teach the base read on a blitz.
  if ((play.defense?.pressureIds?.length&&!play.defense.packageId) || play.hot) return;
  const answer=installedRead(play)?.lines[2];
  if (question&&answer&&play.install) return {question,answer,nodeId:play.install.id+'@'+play.install.version};
}

// Each option owns its projected play and read. A front that pauses a run
// or invalidates a read never appears as a launchable choice.
export function practiceLooks(call:Play,mirror:boolean,frontId='43-over') {
  const drawing=practicePlay(call,mirror);
  if (!drawing) return [];
  const base=setDefensiveFront(drawing,frontId);
  if(base.defense?.frontId!==frontId)return [];
  return teachingLibrary().coverages.flatMap(({id,name})=>{
    if(!supportsFrontCoverage(frontId,id))return [];
    const play=id===base.defense?.coverageId?base:setDefense(base,id);
    if(play.defense?.coverageId!==id||play.defense.frontId!==frontId)return [];
    const read=demoRead(play);
    const {weakest}=installCheck(play);
    return read&&weakest!=='rejected'?[{id,name,play,read,draft:weakest==='draft',badge:STATUS_BADGE[weakest]}]:[];
  });
}
