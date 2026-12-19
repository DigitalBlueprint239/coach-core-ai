import {alignPlayDefense} from './defense';
import {gapCalls,gapFormation,gapKind,type GapKind} from './gapIdentity';
import {setDefense} from './playEditsV4';
import {createPlayDocV4,FIELD_PROFILES,type AssignmentV4,type PlayDocV4} from './playDocumentV4';
import type {Rehearsal} from './zoneRehearsal';
import type {BlockRule} from './model';
import {motionIssues} from './preSnapPath';
import {planReaction} from './reactionPlan';
import {fieldCenterX} from './receiverSplits';

export {gapCalls,gapKind,isGapId,type GapKind} from './gapIdentity';

function gapRoles(play:PlayDocV4){
  const right=play.formation.strength==='right';
  return {guard:right?'RG':'LG',tackle:right?'RT':'LT',puller:right?'LG':'RG',hinge:right?'LT':'RT'};
}

function jobsByRole(play:PlayDocV4,kind:GapKind){
  const {guard,tackle,puller,hinge}=gapRoles(play);
  const side=play.formation.strength;
  const iso=kind==='iso',counter=kind==='counter';
  const kick=counter?puller:'FB',wrap=counter?'FB':puller;
  const fit=iso?'B':'C';
  const tag=(rule:BlockRule,title:string,detail:string,target:string,secondTarget?:string)=>
    ({rule,title,detail,target,...(secondTarget?{secondTarget}:{})});
  const double=iso?'NT':'DT-S';
  const seal=iso?'C':guard;
  return {
    QB:tag('base','Called handoff',counter?'Open for the counter step. Give to RB, then carry the empty-handed fake away.':'Open to the '+side+'. Give to RB and carry out the empty-handed fake away.','RB'),
    RB:tag('base',fit+' gap · '+side,iso?'Press the '+side+' B gap downhill. Follow FB onto MIKE.':
      (counter?'Jab away, then take the give. ':'Take the give downhill. ')+'Run inside the kick by '+kick+' and follow '+wrap+' through the '+side+' C gap.',iso?'FB':wrap),
    FB:iso?tag('pull-lead','Lead through B','Insert in the '+side+' B gap. Isolate MIKE in the hole.','MIKE'):
      counter?tag('pull-lead','Wrap inside '+puller,'Follow the kick. Turn up inside '+puller+' and fit MIKE.','MIKE'):
      tag('pull-kick','Kick out DE-S','Attack the inside shoulder of DE-S. Leave room inside for '+puller+'.','DE-S'),
    [puller]:iso?tag('combo','Double NT to WILL','Help C secure NT. Climb to WILL when C takes over.','NT','WILL'):
      counter?tag('pull-kick','Pull and kick DE-S','Clear the center. Kick DE-S out so FB can wrap inside.','DE-S'):
      tag('pull-lead','Pull and wrap','Clear the center and turn up inside the fullback’s kick. Fit MIKE.','MIKE'),
    [hinge]:tag('base','Hinge on DE-W','Close the inside door, then hinge to keep the backside end out.','DE-W'),
    C:iso?tag('combo','Double NT with '+puller,'Secure NT so '+puller+' can climb to WILL.','NT'):
      tag('base','Protect the pull','Snap, then cover NT and close the vacated gap.','NT'),
    [guard]:iso?tag('base','Base DT-S','Seal DT-S inside the lead path.','DT-S'):
      tag('down','Down block on DT-S','Secure DT-S with '+tackle+'. Stay when '+tackle+' climbs.','DT-S'),
    [tackle]:iso?tag('base','Base DE-S','Widen DE-S away from the B gap.','DE-S'):
      tag('down','Double '+double+' to WILL','Work down with '+seal+'. Climb to WILL once '+seal+' secures '+double+'.',double,'WILL'),
    Y:tag('base','Seal SAM','Wall SAM away from the '+fit+' gap. Keep the edge lane clear.','SAM'),
    X:tag('base','Backside stalk','Keep CB-W from folding inside on pursuit.','CB-W'),
    Z:tag('base','Frontside stalk','Keep leverage on CB-S downfield.','CB-S'),
  };
}

export function gapJobs(play:PlayDocV4,kind:GapKind):Rehearsal['jobs']{
  const jobs=jobsByRole(play,kind);
  return Object.fromEntries(play.players.map(p=>[p.id,jobs[p.role]]));
}
export function gapAssignments(play:PlayDocV4,kind:GapKind):AssignmentV4[]{
  const jobs=jobsByRole(play,kind);
  return play.players.map(({role, id:playerId}):AssignmentV4=>{
    if(role==='QB')return {kind:'read',playerId,key:'Called handoff',rule:'Give to RB on '+gapCalls[kind].name+'. Carry out the backside fake.'};
    if(role==='RB')return {kind:'run-track',playerId,track:{aimingPoint:kind==='iso'?'B-gap':'C-gap',side:'strong',read:kind==='iso'?'downhill':kind==='counter'?'follow-fullback':'follow-puller'}};
    return {kind:'block',playerId,rule:jobs[role].rule};
  });
}
export function newGapPlay(kind:GapKind,teamId='local-example'):PlayDocV4{
  const c=gapCalls[kind];
  const p=createPlayDocV4(teamId,gapFormation(kind),c.name);
  p.concept={id:c.id,family:'run'};
  p.assignments=gapAssignments(p,kind);
  return setDefense(p,'cover-3');
}

export function gapAlignmentProblem(p:PlayDocV4,kind:GapKind):string|undefined{
  const d=p.defense, f=FIELD_PROFILES[p.fieldProfileId], src=gapFormation(kind);
  if(!f||f.widthYd<52||f.hashFromCenterYd>9||p.concept?.family!=='run'||p.formation.sourceId!==src.id||p.formation.personnel!=='21'||
    p.install||p.installPolicy||p.protection||p.read.length||p.hot||p.releases?.length||p.unresolved?.length)
    return 'Restore the '+gapCalls[kind].name+' call in '+src.name+' with 21 personnel.';
  if(!d||d.frontId!=='43-over'||!['cover-2','cover-3'].includes(d.coverageId??'')||
    d.packageId||d.rotation||d.pressureIds?.length)
    return 'Choose a 4–3 Over base defense with Cover 2 or Cover 3 for this run.';
  if(p.players.length!==11||new Set(p.players.map(q=>q.id)).size!==11)return 'Restore all 11 offensive players.';
  const dir=p.formation.strength==='right'?1:-1;
  for(const mark of src.players){
    const q=p.players.find(x=>x.role===mark.role);
    if(!q||q.onLine!==mark.onLine)return 'Restore the '+mark.role+' alignment and line status.';
    const wide=q.role==='X'||q.role==='Z';
    const depth=q.role==='FB'||q.role==='RB';
    const lateral=mark.at.x*(/^(LT|LG|RT|RG)$/.test(mark.role)?1:dir);
    const depthOK=depth?Math.abs(mark.at.y-q.at.y)<=.60001:wide?(q.onLine?q.at.y>=-1&&q.at.y<=0:q.at.y>=-3&&q.at.y< -1):q.at.y===mark.at.y;
    const acrossOK=wide?Math.sign(q.at.x)===Math.sign(lateral)&&Math.abs(q.at.x)>=11&&Math.abs(q.at.x-fieldCenterX(f,p.ball.hash))<=f.widthYd/2-1.4:q.at.x===lateral;
    if(!depthOK||!acrossOK)return wide?'Keep '+q.role+' on the original side, at least 11 yards wide and 1.4 yards inside the field.':
      'Restore '+q.role+' to '+lateral+' yd across and '+Math.abs(mark.at.y)+' yd deep for this blocking pattern.';
  }
  const generated=alignPlayDefense(p,d.coverageId!);
  if(d.defenders.length!==11||new Set(d.defenders.map(q=>q.id)).size!==11||generated.length!==11||
    generated.some(a=>!d.defenders.some(b=>a.role===b.role&&a.at.x===b.at.x&&a.at.y===b.at.y&&a.deep===b.deep)))
    return 'Realign the defense for this split before running this play.';
  if(p.assignments.some(a=>a.kind==='motion'&&(!a.path||!a.timing||!p.players.some(q=>q.id===a.playerId&&['X','Z'].includes(q.role)))))
    return 'Only X and Z have supported movement before this run. Keep the exchange and blocking surface set.';
  const issue=motionIssues(p)[0];
  if(issue)return issue.message;
  if(p.reaction){const reaction=planReaction(p);if(reaction.status==='blocked')return reaction.message;}
}

export function gapProblem(p:PlayDocV4,kind:GapKind):string|undefined{
  if(gapKind(p)!==kind)return 'Restore the '+gapCalls[kind].name+' call in '+gapFormation(kind).name+' with 21 personnel.';
  const issue=gapAlignmentProblem(p,kind);
  if(issue)return issue;
  const assigned=p.assignments.filter(a=>a.kind!=='motion');
  if(assigned.length!==11)return 'Restore all 11 jobs before rehearsing this run.';
  for(const expected of gapAssignments(p,kind)){
    const a=assigned.find(a=>a.playerId===expected.playerId);
    if(a?.kind==='block'&&expected.kind==='block'&&a.rule===expected.rule)continue;
    if(a?.kind==='run-track'&&expected.kind==='run-track'&&a.track.aimingPoint===expected.track.aimingPoint&&
      a.track.side===expected.track.side&&a.track.read===expected.track.read)continue;
    if(a?.kind==='read'&&expected.kind==='read'&&a.key===expected.key&&a.rule===expected.rule)continue;
    return 'Restore '+p.players.find(x=>x.id===expected.playerId)!.role+'’s '+gapCalls[kind].name+' assignment. The edited job needs a new fit.';
  }
}
