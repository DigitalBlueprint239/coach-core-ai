// Draft staff examples. Rush and coverage are complementary responsibilities.
// In the odd front JACK is a called fourth rusher, never an extra deep defender.
import {defensiveCallIssue} from './callRules';
import {alignPlayDefense,isLiveFront,supportsFrontCoverage} from './defense';
import {FIELD_PROFILES,type DefenderV4,type PlayDocV4} from './playDocumentV4';
import {treyReceivers} from './receiverSplits';

type Defense=NonNullable<PlayDocV4['defense']>;
export function frontRushRoles(frontId?:string):readonly string[]{
  switch(frontId){
    case '34-base': return ['DE-S','NT','DE-W','JACK'];
    case 'youth-53': return ['DE-S','DT-S','NT','DT-W','DE-W'];
    case 'goal-line-62': return ['DE-S','DT-S','NG-S','NG-W','DT-W','DE-W'];
    case 'nickel-425':
    case '43-over':
    case undefined: return ['DE-S','DT-S','NT','DE-W'];
    default: return [];
  }
}
export function isPassRusher(defense:Defense,defender:DefenderV4){
  return frontRushRoles(defense.frontId).includes(defender.role)||!!defense.pressureIds?.includes(defender.id);
}

// Validate named packages on all fronts. Preserve the original Over validator,
// including its separate pressure, hot throw and rulebook paths.
export function passFrontIssue(play:PlayDocV4):string|undefined{
  const d=play.defense;
  const dragon=play.concept?.id==='dragon-over'||play.install?.id==='dragon-over';
  if(dragon){
    if(!treyReceivers(play))
      return 'Restore Trey with X and the attached TE on the line, Z and H off. Keep 2½ yards between receivers.';
    if(d?.frontId!=='43-over'||(d.coverageId!=='cover-2'&&d.coverageId!=='cover-3')||
      d.packageId!==undefined||d.rotation||d.pressureIds?.length||play.hot||play.releases?.length||play.installPolicy)
      return 'Use 4–3 Over with Cover 2 or Cover 3 and a base rush for Dragon Over.';
  }
  if(!d||(!dragon&&d.frontId==='43-over'&&d.packageId===undefined))return;
  const issue=defensiveCallIssue(play);
  if(issue)return issue;
  if(!d.frontId||!isLiveFront(d.frontId)||!d.coverageId||!supportsFrontCoverage(d.frontId,d.coverageId))
    return 'Choose a supported front and coverage for this pass.';
  if(!d.packageId&&(d.rotation||d.pressureIds?.length||play.hot||play.releases?.length||play.installPolicy))
    return 'Use the base rush on this front. Review pressure, rotation and staff variations separately.';
  if(d.defenders.length!==11||new Set(d.defenders.map(p=>p.id)).size!==11||
    new Set(d.defenders.map(p=>p.role)).size!==11||!Object.hasOwn(FIELD_PROFILES,play.fieldProfileId))
    return 'Check all eleven defenders and the field profile.';
  const expected=alignPlayDefense(play,d.coverageId);
  if(expected.length!==11||!expected.every(mark=>{
    const player=d.defenders.find(p=>p.role===mark.role);
    // Route and split edits retain or refit the defense. Reject imported
    // mismatches, even if a coach progression survived the stale drawing.
    return player&&player.deep===mark.deep&&player.at.x===mark.at.x&&player.at.y===mark.at.y;
  }))return 'Realign this defense before teaching the rush and protection.';
}

export function passCountCue(frontId:string,extra=0){
  const rush=frontRushRoles(frontId).length+extra;
  return rush+' rush · '+(11-rush)+' in coverage.';
}
