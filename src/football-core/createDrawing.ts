import {SPREAD_FORMATIONS} from './content/formations.spread';
import {createPlayDocV4,type PlayDocV4} from './playDocumentV4';
import {assignRoute,jobOf,removeJob,setDefense,setProtect,setRoutePoints} from './playEditsV4';
import {applyProtection,canApplyProtection,protectionReview,type ProtectionCall} from './protection';
import {inspectPlayV4} from './checksV4';
import {setJurisdiction} from './profileEdits';
import {designCustomRun} from './customRun';
import {newGapPlay,type GapKind} from './gapPlays';

export type DrawingChoice =
  | {family:'run';blocking:GapKind}
  | {family:'pass';formation:string;blank:boolean};

export function canDrawRoute(p:PlayDocV4,id:string){
  const player=p.players.find(x=>x.id===id);
  return p.concept?.id==='custom-pass@1'&&!!player&&['X','H','Y','Z','TE','RB'].includes(player.role)&&!jobOf(p,id);
}

// A library drawing can opt out of its install. Never strip a pressure,
// release, run job or a teammate's read to make it qualify.
export function canConvertPass(p:PlayDocV4){
  return p.concept?.family==='pass'&&p.concept.id!=='custom-pass@1'&&!p.releases?.length&&!p.hot&&
    p.assignments.every(a=>a.kind==='protect'||a.kind==='motion'||a.kind==='route'||
      (a.kind==='read'&&p.players.some(q=>q.role==='QB'&&q.id===a.playerId)));
}
export function convertPass(play:PlayDocV4):PlayDocV4{
  if(!canConvertPass(play))return play;
  const next:PlayDocV4={...play,concept:{id:'custom-pass@1',family:'pass'},read:[],
    assignments:play.assignments.filter(a=>a.kind!=='read')};
  delete next.install;
  delete next.installPolicy;
  delete next.staffOverrides;
  return next;
}

// Only offer a previous coach choice when the entire receiving group still
// matches. A click runs confirmProgression on the current document.
export function priorOrder(play:PlayDocV4,history:readonly PlayDocV4[]){
  const current=inspectPlayV4(play).qb;
  if(current.kind!=='review'||!current.options.length)return;
  for(let i=history.length-1;i>=0;i--){
    const prev=history[i];
    if(!prev.read.length)continue;
    const qb=inspectPlayV4(prev).qb;
    if(qb.kind!=='coach')continue;
    if(qb.options.length!==current.options.length||
       !qb.options.every(o=>current.options.some(r=>o.id===r.id&&o.role===r.role)))return;
    return qb.orderedIds;
  }
}

// Changing the back's job is one explicit, undoable edit. Validate the line
// and the new responsibility together before replacing any assignment.
export function backChange(p:PlayDocV4){
  const rb=p.players.find(x=>x.role==='RB');
  const pointId=p.defense?.defenders.find(d=>d.role==='MIKE')?.id;
  if(!rb||!pointId||p.concept?.id!=='custom-pass@1'||!p.protection||p.hot||
    p.defense?.packageId||p.defense?.pressureIds?.length||p.defense?.rotation||
    p.assignments.some(a=>a.kind==='motion'&&a.playerId===rb.id))return;
  const release=p.protection.kind!=='big-on-big';
  const job=jobOf(p,rb.id);
  if(release?job?.kind!=='protect':job?.kind!=='route')return;
  const current=protectionReview(p);
  if(!current?.valid||current.freeIds.length)return;
  const call:ProtectionCall=release?{kind:'big-on-big',side:p.protection.side,pointId}:
    {kind:'half-slide',side:p.formation.strength};
  const base=release?p:removeJob(p,rb.id);
  if(canApplyProtection(base,call))return;
  const swapped=applyProtection(base,call);
  const next=release?assignRoute(swapped,rb.id,'swing'):swapped;
  const review=protectionReview(next);
  if(!review?.valid||review.freeIds.length||next.protection?.kind!==call.kind)return;
  return {play:next,release,id:rb.id};
}

export function createDrawing(choice:DrawingChoice,name:string,profile?:string):PlayDocV4{
  if(choice.family==='run'){
    const base=newGapPlay(choice.blocking);
    const run=designCustomRun(base,choice.blocking);
    return {...(profile?setJurisdiction(run,profile):run),name:name.trim()||base.name};
  }
  const formation=SPREAD_FORMATIONS.find(f=>f.id===choice.formation);
  if(!formation)throw Error('Choose a starting formation.');
  const empty=formation.id==='empty';
  let p=createPlayDocV4('local-example',formation,name.trim()||formation.name+' pass');
  p={...p,concept:{id:'custom-pass@1',family:'pass'},read:[]};
  if(profile)p=setJurisdiction(p,profile);
  for(const {role,id} of p.players){
    if(role==='QB')continue;
    if(['LT','LG','C','RG','RT'].includes(role)||(role==='RB'&&!empty)){
      p=setProtect(p,id,'unspecified');
    }else if(!choice.blank){
      if(role==='TE')p=setRoutePoints(p,id,[{x:1.5,y:2},{x:1.5,y:5},{x:-1,y:7}]);
      else if(role==='X'||role==='Z')p=assignRoute(p,id,'curl',12);
      else if(role==='H'||(role==='Y'&&formation.id!=='trips-right'))p=assignRoute(p,id,'hitch',6);
      else p=assignRoute(p,id,'go',14);
    }
  }
  p=setDefense(p,'cover-3');
  return applyProtection(p,empty?
    {kind:'big-on-big',side:'right',pointId:p.defense!.defenders.find(d=>d.role==='MIKE')!.id}:
    {kind:'half-slide',side:'right'});
}
