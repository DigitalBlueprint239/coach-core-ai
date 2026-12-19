import { SPREAD_FORMATIONS } from '../../football-core/content/formations.spread';
import { createPlayDocV4 } from '../../football-core/playDocumentV4';
import { passOptions } from '../../football-core/passInstall';
import { newZoneRehearsal, resolveRehearsal } from '../../football-core/zoneRehearsal';
import { coachingCards, sourcesFor } from '../../football-core/knowledge';
import { formations } from './catalogFormations';
import { additions } from './catalogStudies';

export { formations };
export type Route = {role:string;points:{x:number;y:number}[]};
export type Play = {
  id:string; name:string; formationId:string; family:string; summary:string;
  routes:Route[]; aliases:string[]; sources:string[];
};

// Keep the staff examples live. No copies of the editor's route tables or
// assumptions about receiver sort order. Never write a research row to V4.
const notes:Record<string,[card:string,focus:string]>={
  smash:['smash-height','Compare the outside hitch with the slot corner over it.'],
  'curl-flat':['curl-return','Follow X or Z back toward the ball as the slot widens underneath.'],
  'slant-flat':['slant-flat-window','Watch each slot widen as the outside receiver breaks in.'],
  mesh:['mesh-cross','Track H underneath Y where they meet between the hashes.'],
  'four-verticals':['vertical-spacing','Follow the two seams inside the outside verticals.'],
  flood:['flood-levels','Compare Z clearing deep, H breaking out and Y in the flat.'],
  stick:['stick-order','Follow Y settling inside the flat route as Z clears deep.'],
  zone:['zone-landmark','The back crosses the quarterback and presses toward the right guard.'],
};
const tags:Record<string,string[]>={
  smash:['concept-smash'],mesh:['concept-mesh','92'],flood:['concept-flood','sail'],
  stick:['concept-stick'],'four-verticals':['4 verts','four verts','4 verticals'],
};
function context(id:string) {
  const [key,focus]=notes[id];
  const card=coachingCards.find(c=>c.id===key)!;
  return {summary:focus+' '+card.cue,sources:sourcesFor(card).map(s=>s.url)};
}
const installs:Play[]=SPREAD_FORMATIONS.filter(f=>['doubles','trips-right'].includes(f.id)).flatMap(f=>{
  const { choices }=passOptions(createPlayDocV4('local',f));
  // Preserve existing studies, their formation, references and search identity.
  return choices.filter(({call})=>!additions.some(row=>row.id===call.id)).map(({call,routes,receivers})=>({
    id:call.id,name:call.name,formationId:f.id,family:'Pass',aliases:tags[call.id]??[],...context(call.id),
    routes:routes.map((route,i)=>{
      const {role,at}=receivers[i];
      return {role,points:[{...at},...route.points.map(p=>({x:p.x+at.x,y:p.y+at.y}))]};
    }),
  }));
});
const zone=newZoneRehearsal('local');
const {paths}=resolveRehearsal(zone);
const give:Play={
  id:zone.concept!.id, name:'Inside Zone',formationId:zone.formation.sourceId!,family:'Run',
  aliases:['IZ','inside zone strong'],...context('zone'),
  routes:zone.players.filter(p=>paths[p.id]?.length>1).map(p=>({role:p.role,points:paths[p.id]})),
};
export const plays:Play[]=[give,...installs,...additions];

const normalize=(q:string)=>q.toLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const roles=new Set(plays.flatMap(p=>p.routes.map(r=>normalize(r.role))));
const legacyId=(value:string)=>value.includes('_') || /^(concept|off)-/.test(value);
const byId=new Map<string,Play[]>();
const index=plays.map(play=>{
  const f=formations.find(item=>item.id===play.formationId)!;
  for (const key of [play.id,...play.aliases,f.id,...f.aliases].filter(legacyId)) {
    const rows=byId.get(key)??[];
    if (!rows.includes(play)) rows.push(play);
    byId.set(key,rows);
  }
  return normalize([play.id,play.name,play.family,...play.aliases,play.summary,f.name,f.family,f.id,...f.aliases,
    ...play.routes.map(r=>r.role)].join(' '));
});

export function searchPlays(query=''):Play[]{
  const exact=byId.get(query.trim().toLowerCase());
  if (exact) return [...exact];
  const terms=normalize(query).split(' ');
  return plays.filter((play,i)=>terms.every(term=>roles.has(term)
    ? play.routes.some(r=>r.role.toLowerCase()===term)
    : index[i].includes(term)));
}
