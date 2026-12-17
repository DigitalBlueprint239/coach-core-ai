import { SPREAD_FORMATIONS } from '../../football-core/content/formations.spread';
import { COVERAGES } from '../../football-core/content/defense.43';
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
  const formation=SPREAD_FORMATIONS.find(f=>f.id===call.formationId);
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
  'slant-flat':'If the slant closes, where is your next window?',
  'four-verticals':'How does the safety alignment change which seam you check?',
  flood:'If the flat is covered, where do you look next?',
  stick:'If Y is covered inside, which route gives you width?',
};
export function demoRead(play:PlayDocV4):{question:string;answer:string}|undefined {
  if (play.concept?.id===zone.concept!.id) {
    const review=zoneReview(play);
    const qb=play.players.find(p=>p.role==='QB');
    const rb=play.players.find(p=>p.role==='RB');
    if (!review||review.paused||!qb||!rb||!review.jobs[qb.id]) return;
    const side=rb.at.x<qb.at.x?'right':'left';
    return {
      question:'As the back crosses toward the '+side+' guard, do you give or keep?',
      answer:review.jobs[qb.id].detail,
    };
  }
  const question=play.install&&questions[play.install.id];
  const answer=installedRead(play)?.lines[2];
  if (question&&answer) return {question,answer};
}

// Each option owns its projected play and read. A front that pauses a run
// or invalidates a read never appears as a launchable choice.
export function practiceLooks(call:Play,mirror:boolean) {
  const base=practicePlay(call,mirror);
  if (!base) return [];
  return COVERAGES.flatMap(({id,name,verification})=>{
    const play=id===base.defense?.coverageId?base:setDefense(base,id);
    const read=demoRead(play);
    return read?[{id,name,play,read,draft:verification.status==='draft'}]:[];
  });
}
