import {zoneLandmark} from '../../football-core/filmZone';
import { teachingLibrary } from '../../football-core/library';
import { installCheck } from '../../football-core/installCheck';
import { STATUS_BADGE } from '../../football-core/verification';
import { newZoneRehearsal, zoneReview } from '../../football-core/zoneRehearsal';
import { setDefense, flipPlay } from '../../football-core/playEditsV4';
import { createPlayDocV4 } from '../../football-core/playDocumentV4';
import { withPerimeter } from '../../football-core/perimeter';
import { applyProtection } from '../../football-core/protection';
import { installedRead, installPass, passOptions } from '../../football-core/passInstall';
import type { PlayDocV4 } from '../../football-core';
import type { Play } from './catalog';
import type { DiagramFormation } from './catalogFormations';

// Only offer a live install if it resolves to the same call on its actual
// formation. The research catalog can never write to an existing team.
const zone=withPerimeter(newZoneRehearsal('local-example'));
export function practicePlay(call:Play,mirror=false):PlayDocV4|undefined {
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
  mesh:'As H and Y cross, who has room past the linebackers?',
  smash:'What would make you check the hitch before the corner route?',
  'curl-flat':'Where can you throw if the curl is covered?',
  'slant-flat':'Who is your first key, and what could close the slant window?',
  'four-verticals':'How does the safety alignment change which seam you check?',
  flood:'If the flat is covered, where do you look next?',
  stick:'If Y is covered inside, which route gives you width?',
};
export function demoRead(play:PlayDocV4):{question:string;answer:string;nodeId:string}|undefined {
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
  const question=play.install&&questions[play.install.id];
  // A pressure can remove the underneath key. Do not teach the base read on a blitz.
  if (play.install?.id==='slant-flat' && (play.defense?.pressureIds?.length || play.hot)) return;
  const answer=installedRead(play)?.lines[2];
  if (question&&answer&&play.install) return {question,answer,nodeId:play.install.id+'@'+play.install.version};
}

// Each option owns its projected play and read. A front that pauses a run
// or invalidates a read never appears as a launchable choice.
export function practiceLooks(call:Play,mirror:boolean) {
  const base=practicePlay(call,mirror);
  if (!base) return [];
  return teachingLibrary().coverages.flatMap(({id,name})=>{
    const play=id===base.defense?.coverageId?base:setDefense(base,id);
    const read=demoRead(play);
    const {weakest}=installCheck(play);
    return read&&weakest!=='rejected'?[{id,name,play,read,draft:weakest==='draft',badge:STATUS_BADGE[weakest]}]:[];
  });
}
