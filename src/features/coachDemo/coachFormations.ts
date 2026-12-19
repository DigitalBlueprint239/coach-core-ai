import {inspectPlayV4} from '../../football-core/checksV4';
import {assignRoute,describeJob,outsideOf,refitFront,routeOf,setRoutePoints,templatePoints} from '../../football-core/playEditsV4';
import {FIELD_PROFILES,LIMITS,type PlayDocV4,type PlayPlayerV4} from '../../football-core/playDocumentV4';
import {minimumRouteDepth,ROUTES} from '../../football-core/routes';
import {RULE_PROFILES} from '../../football-core/rules';
import type {RouteId,Yards} from '../../football-core/types';
import {checkLocal,listDrafts,saveDraft} from './coachDraftStore';

// Reusable formation and route concept snapshots are local to the synthetic tab.
// Never persist a play, roster reference, label, notes, staff decision, or reference to an installed draft.
export const FORMATIONS_KEY='coach-core.demo.formations.v1';
export const CONCEPTS_KEY='coach-core.demo.concepts.v1';

type Spot=Pick<PlayPlayerV4,'role'|'at'|'onLine'>;
export type CoachFormation={
  name:string;
  scheme:'doubles'|'trips-right';
  strength:PlayDocV4['formation']['strength'];
  hash:PlayDocV4['ball']['hash'];
  field:string;
  rules:string;
  spots:Spot[];
};

export type CoachConceptRoute={
  role:PlayPlayerV4['role'];
  routeId?:RouteId;
  depth?:number;
  side?:'left'|'right';
  points:Yards[];
};

export type CoachConcept={
  name:string;
  scheme:'doubles'|'trips-right';
  strength:PlayDocV4['formation']['strength'];
  hash:PlayDocV4['ball']['hash'];
  field:string;
  rules:string;
  routes:CoachConceptRoute[];
};

export type FormationPreview=
  |{issue:string;next?:never;changes?:never}
  |{issue?:never;next:PlayDocV4;changes:{before:PlayPlayerV4;after:PlayPlayerV4}[]};

export type ConceptRoleChange={
  playerId:string;
  role:PlayPlayerV4['role'];
  before:string;
  after:string;
};

export type ConceptSkip={
  role:string;
  reason:string;
};

export type ConceptPreview=
  |{issue:string;next?:never;changes?:never;skipped?:never}
  |{issue?:never;next:PlayDocV4;changes:ConceptRoleChange[];skipped:ConceptSkip[]};

export type DraftTarget={
  id:string;
  revision:number;
  play:PlayDocV4;
  installed?:boolean;
};

export type MultiDraftPreviewRow={
  id:string;
  revision:number;
  expected?:PlayDocV4;
  name:string;
  installed:boolean;
  status:'ready'|'blocked';
  issue?:string;
  affectedRoles:string[];
  skipped:ConceptSkip[];
  next?:PlayDocV4;
};

export type MultiDraftApplyItem={
  id:string;
  expectedRevision:number;
  expected:PlayDocV4;
  name:string;
  next:PlayDocV4;
};

export type MultiDraftApplyResult={
  applied:number;
  failed:{id:string;name:string;reason:string}[];
};

export type MultiDraftApplyCallback=(selected:MultiDraftApplyItem[])=>MultiDraftApplyResult;

const roles=['LT','LG','C','RG','RT','QB','RB','X','H','Y','Z'];
const skillRoles=new Set(['RB','X','H','Y','Z']);
const nameOf=(value:string)=>value.trim().replace(/\s+/g,' ');
const lookup=(name:string)=>nameOf(name).toLowerCase();
const same=(a:Spot,b:Spot)=>a.at.x===b.at.x&&a.at.y===b.at.y&&a.onLine===b.onLine;
const validName=(name:string)=>typeof name==='string'&&nameOf(name)===name&&name.length>0&&
  name.length<=LIMITS.nameChars&&!/[\p{Cc}]/u.test(name);

// The same contract applies to local libraries and imported backups. An extra
// field (e.g. coach notes or roster links) must never travel with a template.
const onlyKeys=(value:unknown,keys:string[])=>!!value&&typeof value==='object'&&
  !Array.isArray(value)&&Object.keys(value).every(k=>keys.includes(k));
const templateKeys=['name','scheme','strength','hash','field','rules'];
function validPoint(pt:unknown):pt is Yards{
  return onlyKeys(pt,['x','y'])&&
    Number.isFinite((pt as Yards).x)&&Number.isFinite((pt as Yards).y)&&
    Math.abs((pt as Yards).x)<=LIMITS.coordinateYd&&Math.abs((pt as Yards).y)<=LIMITS.coordinateYd;
}

function valid(template:CoachFormation){
  return onlyKeys(template,[...templateKeys,'spots'])&&validName(template.name)&&['doubles','trips-right'].includes(template.scheme)&&
    ['left','right'].includes(template.strength)&&['left','middle','right'].includes(template.hash)&&
    typeof template.field==='string'&&Object.hasOwn(FIELD_PROFILES,template.field)&&
    typeof template.rules==='string'&&RULE_PROFILES[template.rules]?.playersPerSide===11&&
    Array.isArray(template.spots)&&template.spots.length===11&&
    template.spots.every(s=>onlyKeys(s,['role','at','onLine'])&&typeof s.onLine==='boolean'&&validPoint(s.at))&&
    roles.every(role=>template.spots.some(s=>s.role===role));
}

function validConcept(concept:CoachConcept){
  return onlyKeys(concept,[...templateKeys,'routes'])&&validName(concept.name)&&['doubles','trips-right'].includes(concept.scheme)&&
    ['left','right'].includes(concept.strength)&&['left','middle','right'].includes(concept.hash)&&
    typeof concept.field==='string'&&Object.hasOwn(FIELD_PROFILES,concept.field)&&
    typeof concept.rules==='string'&&RULE_PROFILES[concept.rules]?.playersPerSide===11&&
    Array.isArray(concept.routes)&&concept.routes.length>0&&concept.routes.length<=5&&
    new Set(concept.routes.map(r=>r?.role)).size===concept.routes.length&&
    concept.routes.every(r=>onlyKeys(r,['role','side','points','routeId','depth'])&&skillRoles.has(r.role)&&
      (r.side==='left'||r.side==='right')&&
      Array.isArray(r.points)&&r.points.length>0&&r.points.length<=LIMITS.routePoints&&r.points.every(validPoint)&&
      (r.routeId===undefined?r.depth===undefined:
        typeof r.routeId==='string'&&Object.hasOwn(ROUTES,r.routeId)&&
        (r.depth===undefined||(Number.isFinite(r.depth)&&r.depth>=minimumRouteDepth(r.routeId)&&r.depth<=40))&&
        samePoints(r.points,templatePoints(r.routeId,r.side,r.depth))));
}

export function validCoachFormations(rows:unknown):rows is CoachFormation[]{
  return Array.isArray(rows)&&rows.every(valid)&&new Set(rows.map(row=>lookup(row.name))).size===rows.length;
}

export function validCoachConcepts(rows:unknown):rows is CoachConcept[]{
  return Array.isArray(rows)&&rows.every(validConcept)&&new Set(rows.map(row=>lookup(row.name))).size===rows.length;
}

export function listCoachFormations():CoachFormation[]{
  let raw:string|null;
  try{raw=sessionStorage.getItem(FORMATIONS_KEY);}
  catch{throw Error('This browser blocked the formation library. Your drawing is unchanged.');}
  if(raw===null)return [];
  try{
    const rows=JSON.parse(raw);
    if(!validCoachFormations(rows))throw Error();
    return rows;
  }catch{throw Error('Saved formations could not be read. No formations were replaced.');}
}

export function clearCoachFormations(){
  try{sessionStorage.removeItem(FORMATIONS_KEY);return true;}
  catch{return false;}
}

export function listCoachConcepts():CoachConcept[]{
  let raw:string|null;
  try{raw=sessionStorage.getItem(CONCEPTS_KEY);}
  catch{throw Error('This browser blocked the concept library. Your drawing is unchanged.');}
  if(raw===null)return [];
  try{
    const rows=JSON.parse(raw);
    if(!validCoachConcepts(rows))throw Error();
    return rows;
  }catch{throw Error('Saved concepts could not be read. No concepts were replaced.');}
}

export function clearCoachConcepts(){
  try{sessionStorage.removeItem(CONCEPTS_KEY);return true;}
  catch{return false;}
}

function checkDrawing(play:PlayDocV4){
  if(play.concept?.family!=='pass'||RULE_PROFILES[play.ruleProfileId]?.playersPerSide!==11||
    !['doubles','trips-right'].includes(play.formation.sourceId??'')||play.formation.personnel!=='10'||
    !play.protection||play.releases?.length||play.assignments.some(a=>a.kind!=='route'&&a.kind!=='protect'))
    return 'Use an 11-player Doubles or Trips pass play with routes and pass protection only.';
  try{checkLocal(play);}
  catch(err){return err instanceof Error?err.message:'Check the drawing before using this template.';}
  if(!roles.every(role=>play.players.some(p=>p.role===role)))return 'The eleven offensive roles must match.';
  const qb=play.players.find(p=>p.role==='QB')!;
  if(qb.at.y> -2||qb.at.y< -9)return 'Use a supported shotgun quarterback alignment.';
  for(const [index,p] of play.players.entries()){
    const overlap=play.players.slice(index+1).find(q=>Math.hypot(p.at.x-q.at.x,p.at.y-q.at.y)<.5);
    if(overlap)return 'Separate '+p.role+' and '+overlap.role+' before using this formation.';
  }
  const review=inspectPlayV4(play);
  const issue=review.findings.find(f=>f.severity==='error'||f.code==='field.route-out-of-bounds'||f.code==='assignment.missing');
  if(issue)return issue.message;
  if(!review.protection?.valid||!review.qb.options.length)return 'Check the receiver routes and protection before using this formation.';
}

export function saveCoachFormation(play:PlayDocV4,raw:string):CoachFormation{
  const name=nameOf(raw);
  if(!validName(name))throw Error('Give this formation a name.');
  const problem=checkDrawing(play);
  if(problem)throw Error(problem);
  const scheme=play.formation.sourceId;
  if(scheme!=='doubles'&&scheme!=='trips-right')throw Error('Choose a supported formation.');
  const rows=listCoachFormations();
  if(rows.some(t=>lookup(t.name)===lookup(name)))throw Error('That formation name is taken. Choose a different name.');
  const template:CoachFormation={name,scheme,strength:play.formation.strength,hash:play.ball.hash,
    field:play.fieldProfileId,rules:play.ruleProfileId,
    spots:play.players.map(({role,at,onLine})=>({role,at:{x:at.x,y:at.y},onLine}))};
  try{sessionStorage.setItem(FORMATIONS_KEY,JSON.stringify([template,...rows]));}
  catch{throw Error('This tab could not save the formation. Your play is unchanged.');}
  return template;
}

export function saveCoachConcept(play:PlayDocV4,raw:string):CoachConcept{
  const name=nameOf(raw);
  if(!validName(name))throw Error('Give this concept a name.');
  const problem=checkDrawing(play);
  if(problem)throw Error(problem);
  const scheme=play.formation.sourceId;
  if(scheme!=='doubles'&&scheme!=='trips-right')throw Error('Choose a supported formation.');
  const routes:CoachConceptRoute[]=[];
  for(const pl of play.players){
    if(!skillRoles.has(pl.role))continue;
    const rt=routeOf(play,pl.id);
    if(!rt)continue;
    routes.push({
      role:pl.role,
      side:outsideOf(play,pl.id),
      ...(rt.template?{routeId:rt.template.routeId,depth:rt.template.depth}:{}),
      points:rt.points.map(pt=>({x:pt.x,y:pt.y})),
    });
  }
  if(!routes.length)throw Error('Assign at least one receiver route before saving a concept.');
  const rows=listCoachConcepts();
  if(rows.some(c=>lookup(c.name)===lookup(name)))throw Error('That concept name is taken. Choose a different name.');
  const concept:CoachConcept={
    name,scheme,strength:play.formation.strength,hash:play.ball.hash,
    field:play.fieldProfileId,rules:play.ruleProfileId,routes,
  };
  if(!validConcept(concept))throw Error('Recheck the route directions and depths before saving this concept.');
  try{sessionStorage.setItem(CONCEPTS_KEY,JSON.stringify([concept,...rows]));}
  catch{throw Error('This tab could not save the concept. Your play is unchanged.');}
  return concept;
}

export function previewCoachFormation(play:PlayDocV4,template:CoachFormation):FormationPreview{
  if(!valid(template))return {issue:'Check the saved formation before continuing.'};
  const current=checkDrawing(play);
  if(current)return {issue:current};
  if(template.rules!==play.ruleProfileId||template.field!==play.fieldProfileId)
    return {issue:'Choose a formation saved for this competition and field.'};
  if(template.scheme!==play.formation.sourceId)
    return {issue:'Choose a formation from the same set. Doubles and Trips use different receiver alignments.'};
  if(template.strength!==play.formation.strength)
    return {issue:'This formation faces the other way. Use Mirror play first if the entire call should flip.'};
  if(template.hash!==play.ball.hash)
    return {issue:'Choose the '+template.hash+' hash before applying this formation.'};
  const spots=new Map(template.spots.map(s=>[s.role,s]));
  const changes:{before:PlayPlayerV4;after:PlayPlayerV4}[]=[];
  // Copy exact decimal alignments. Drag snapping would shift unchanged line splits and receiver depths.
  const players=play.players.map(before=>{
    const spot=spots.get(before.role)!;
    if(same(before,spot))return before;
    const after={...before,at:{x:spot.at.x,y:spot.at.y},onLine:spot.onLine};
    changes.push({before,after});
    return after;
  });
  if(!changes.length)return {issue:'All eleven positions already match this formation.'};
  if(changes.some(({before,after})=>play.assignments.some(a=>a.kind==='route'&&a.playerId===before.id)
      && Math.sign(before.at.x)!==Math.sign(after.at.x)))
    return {issue:'A receiver would cross the ball. Review the route direction in the editor instead.'};
  // Same invalidations as a geometry change in playEditsV4. Keep the destination's
  // athlete IDs, assignments, protection, front, cues, and unmodified routes.
  const next:PlayDocV4={...play,players,read:[]};
  delete next.hot;
  delete next.install;
  if(next.installPolicy?.kind==='slant-flat')delete next.installPolicy;
  const fitted=next.defense?.frontId==='43-over'&&!next.defense.packageId?next:refitFront(next);
  const issue=checkDrawing(fitted);
  return issue?{issue}:{next:fitted,changes};
}

function samePoints(a:readonly Yards[],b:readonly Yards[]){
  return a.length===b.length&&a.every((p,i)=>p.x===b[i].x&&p.y===b[i].y);
}

/**
 * Preview applying a reusable route concept onto a destination pass play.
 * Protects player IDs, labels, alignments, cues, pass protection, incompatible slots,
 * and (by default) hand-drawn custom routes.
 */
export function previewCoachConcept(
  play:PlayDocV4,
  concept:CoachConcept,
  opts:{preserveCustomRoutes?:boolean}={},
):ConceptPreview{
  const preserveCustom=opts.preserveCustomRoutes!==false;
  if(!validConcept(concept))return {issue:'Check the saved concept before continuing.'};
  const current=checkDrawing(play);
  if(current)return {issue:current};
  if(concept.rules!==play.ruleProfileId||concept.field!==play.fieldProfileId)
    return {issue:'Choose a concept saved for this competition and field.'};
  if(concept.scheme!==play.formation.sourceId)
    return {issue:'Choose a concept from the same set. Doubles and Trips use different receiver slots.'};
  if(concept.strength!==play.formation.strength)
    return {issue:'This concept faces the other way. Use Mirror play first if the entire call should flip.'};
  if(concept.hash!==play.ball.hash)
    return {issue:'Choose the '+concept.hash+' hash before applying this concept.'};

  let working:PlayDocV4=play;
  const changes:ConceptRoleChange[]=[];
  const skipped:ConceptSkip[]=[];

  for(const cr of concept.routes){
    const target=working.players.find(p=>p.role===cr.role);
    if(!target){
      skipped.push({role:cr.role,reason:'Slot not in this formation'});
      continue;
    }
    const existingJob=working.assignments.find(a=>a.playerId===target.id&&a.kind!=='motion'&&a.kind!=='read');
    if(existingJob&&existingJob.kind!=='route'){
      skipped.push({role:cr.role,reason:'Pass protection kept'});
      continue;
    }
    if(existingJob?.kind==='route'&&!existingJob.template&&preserveCustom){
      skipped.push({role:cr.role,reason:'Custom route kept'});
      continue;
    }
    const beforeText=existingJob?describeJob(working,existingJob):'No route';
    let updated:PlayDocV4;
    if(cr.routeId){
      updated=assignRoute(working,target.id,cr.routeId,cr.depth);
    }else{
      if(cr.side!==outsideOf(working,target.id)){
        skipped.push({role:cr.role,reason:'Custom route starts on the other side'});
        continue;
      }
      updated=setRoutePoints(working,target.id,cr.points);
      if(!samePoints(routeOf(updated,target.id)!.points,cr.points))
        return {issue:'Check the half-yard points on '+cr.role+' before applying this concept.'};
    }
    const afterRoute=routeOf(updated,target.id)!;
    const sameTemplate=existingJob?.kind==='route'&&
      existingJob.template?.routeId===afterRoute.template?.routeId&&
      existingJob.template?.depth===afterRoute.template?.depth&&
      samePoints(existingJob.points,afterRoute.points);
    if(sameTemplate)continue;
    working=updated;
    changes.push({
      playerId:target.id,
      role:target.role,
      before:beforeText,
      after:describeJob(working,afterRoute),
    });
  }

  if(!changes.length){
    return {
      issue:skipped.length
        ?'No routes changed ('+skipped.map(s=>s.role+': '+s.reason).join('; ')+').'
        :'All matching receiver routes already match this concept.',
    };
  }

  const next:PlayDocV4={...working,read:[]};
  delete next.hot;
  delete next.install;
  if(next.installPolicy?.kind==='slant-flat')delete next.installPolicy;
  const issue=checkDrawing(next);
  return issue?{issue}:{next,changes,skipped};
}

/**
 * Pure read-only preview of a saved formation or route concept across multiple saved drafts.
 * Unselected, incompatible, and installed drafts are never mutated.
 */
export function previewTemplateAcrossDrafts(
  kind:'formation'|'concept',
  template:CoachFormation|CoachConcept,
  drafts:readonly DraftTarget[],
  opts:{preserveCustomRoutes?:boolean}={},
):MultiDraftPreviewRow[]{
  return drafts.map(d=>{
    if(kind==='formation'){
      const res=previewCoachFormation(d.play,template as CoachFormation);
      return res.next
        ?{id:d.id,revision:d.revision,name:d.play.name,installed:Boolean(d.installed),status:'ready',
          affectedRoles:res.changes.map(c=>c.before.role),skipped:[],expected:structuredClone(d.play),next:res.next}
        :{id:d.id,revision:d.revision,name:d.play.name,installed:Boolean(d.installed),status:'blocked',
          issue:res.issue,affectedRoles:[],skipped:[]};
    }
    const res=previewCoachConcept(d.play,template as CoachConcept,opts);
    return res.next
      ?{id:d.id,revision:d.revision,name:d.play.name,installed:Boolean(d.installed),status:'ready',
        affectedRoles:res.changes.map(c=>c.role),skipped:res.skipped,expected:structuredClone(d.play),next:res.next}
      :{id:d.id,revision:d.revision,name:d.play.name,installed:Boolean(d.installed),status:'blocked',
        issue:res.issue,affectedRoles:[],skipped:[]};
  });
}

/**
 * Explicit multi-draft persistence helper for coachDemo drafts.
 * Always saves a new revision (expectedRevision + 1) via saveDraft so prior/installed revisions
 * and approved lessons are never overwritten.
 */
export function applyTemplateToSavedDrafts(selected:MultiDraftApplyItem[]):MultiDraftApplyResult{
  let applied=0;
  const failed:{id:string;name:string;reason:string}[]=[];
  for(const item of selected){
    try{
      if(!item.expected||item.expected.revision!==item.expectedRevision)throw Error('Preview this play again.');
      saveDraft(item.next,{kind:'stored',id:item.id,revision:item.expectedRevision},item.expected);
      applied++;
    }catch(err){
      failed.push({
        id:item.id,
        name:item.name,
        reason:err instanceof Error?err.message:'Could not save a new revision.',
      });
    }
  }
  return {applied,failed};
}

/** Read latest saved draft heads from tab storage for optional multi-draft preview. */
export function readLatestDraftTargets(excludeId?:string):DraftTarget[]{
  try{
    return listDrafts()
      .filter(r=>r.id!==excludeId&&r.revisions.length>0)
      .map(r=>{
        const latest=r.revisions[r.revisions.length-1];
        return {id:r.id,revision:latest.revision,play:latest};
      });
  }catch{
    return [];
  }
}
