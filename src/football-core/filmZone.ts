// Synthetic strong Inside Zone against our 4–3 Over. R004 informs an overtake
// and R012 a landmark. Neither clip supplies coordinates or a release clock.
import { filmChoice } from './filmInstall';
import { formationOf, type DefenderV4, type PlayDocV4, type PlayPlayerV4 } from './playDocumentV4';
import { LINE_SLOTS, type LineSlot } from './model';
import { resolveInsideZone, type InsideZoneResolution } from './runGame';
import { canClimb, zoneCombos } from './zoneCalls';

const strongGive = (play:PlayDocV4) => play.concept?.id==='inside-zone@1' && play.concept.family==='run' &&
  play.defense?.frontId==='43-over' && play.assignments.some(a=>a.kind==='run-track' && a.track.side==='strong');

export const zoneMovement = (play:PlayDocV4) => strongGive(play) &&
  filmChoice(play,'iz_combo_climber_rule')==='movement_triggered_hands_overtake';
export const zoneLock = (play:PlayDocV4) => strongGive(play) &&
  filmChoice(play,'iz_backside_end_rule')==='lock_emol_with_bst';

export function zoneLandmark(play:PlayDocV4) {
  const track=play.assignments.find(a=>a.kind==='run-track');
  const right=(play.formation.strength==='right') !== (track?.track.side==='weak');
  const side=right?'right':'left';
  const mark=filmChoice(play,'iz_rb_aiming_landmark');
  if(mark==='crack_of_center')return 'center';
  if(mark==='playside_a_gap')return side+' A gap';
  return side+' guard’s outside hip';
}

export function zoneCutCue(play:PlayDocV4) {
  if(!zoneLock(play) && !filmChoice(play,'iz_rb_aiming_landmark'))return 'Press the guard, then cut through the open seam.';
  return 'Press the '+zoneLandmark(play)+(zoneLock(play)
    ? '. WILL is free. Cut away from his leverage.' : ', then cut through the open seam.');
}

/** The coached look is a widening tackle and a nose slant toward the ball.
 * R004 does not establish the backside call. This nose is a separate example.
 * Only model a movement if there is space on the drawing for that displacement. */
export function zoneDrift(play:PlayDocV4, defender:DefenderV4):number {
  if(!zoneMovement(play))return 0;
  const dir=play.formation.strength==='right'?1:-1;
  const dx=defender.role==='DT-S' ? dir*.5 : defender.role==='NT' && !zoneLock(play) ? dir*.42 : 0;
  if(!dx || play.defense!.defenders.some(other=>other.id!==defender.id &&
    Math.hypot(other.at.x-defender.at.x-dx,other.at.y-defender.at.y)<1.5))return 0;
  return dx;
}

/** Apply only to the transient rehearsal projection. A saved manual release
 * always wins. If the simulated step or legal climb is missing, leave it open. */
export function projectFilmZone(play:PlayDocV4, source?:InsideZoneResolution):PlayDocV4 {
  if(!zoneMovement(play))return play;
  let run=source;
  if(!run) {
    const resolved=resolveInsideZone(formationOf(play),'strong',play.defense!.defenders);
    if(resolved.status!=='ok')return play;
    run=resolved.value;
  }
  const line={} as Record<LineSlot,PlayPlayerV4>;
  for(const role of LINE_SLOTS) {
    const player=play.players.find(p=>p.role===role);
    if(!player)return play;
    line[role]=player;
  }
  let projection=play;
  for(const pair of zoneCombos(play,run,line)) {
    if(pair.release)continue;
    const dx=zoneDrift(play,pair.defender);
    if(!dx)continue;
    // zoneCombos orders the blockers left-to-right. The blocker on the
    // movement side overtakes, leaving the opposite partner free to climb.
    const hold=pair.players[dx>0 ? 1 : 0], climb=pair.players[dx>0 ? 0 : 1];
    const role=pair.defender.role==='DT-S'?'MIKE':'WILL';
    const lb=pair.linebackers.find(d=>d.role===role);
    if(!lb || !canClimb(projection,pair,climb.id,lb.id))continue;
    const release={defenderId:pair.defender.id,playerId:climb.id,partnerId:hold.id,linebackerId:lb.id};
    projection={...projection,releases:[...projection.releases??[],release]};
  }
  return projection;
}
