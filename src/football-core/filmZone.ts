// Synthetic strong Inside Zone against our 4–3 Over. R004 informs an overtake
// and R012 a landmark. Neither clip supplies coordinates or a release clock.
import { zonePackage } from './zonePackages';
import { filmChoice } from './filmInstall';
import { isLiveFront } from './defense';
import { frontThreat } from './zoneFronts';
import { formationOf, type DefenderV4, type PlayDocV4, type PlayPlayerV4 } from './playDocumentV4';
import { LINE_SLOTS, type LineSlot } from './model';
import { resolveInsideZone, type InsideZoneResolution } from './runGame';
import { canClimb, zoneCombos } from './zoneCalls';

const strongGive = (play:PlayDocV4) => play.concept?.id==='inside-zone@1' && play.concept.family==='run' &&
  play.defense?.frontId==='43-over' && !play.defense.packageId && play.assignments.some(a=>a.kind==='run-track' && a.track.side==='strong');

export const zoneMovement = (play:PlayDocV4) => strongGive(play) &&
  filmChoice(play,'iz_combo_climber_rule')==='movement_triggered_hands_overtake';
export const zoneLock = (play:PlayDocV4) => strongGive(play) &&
  filmChoice(play,'iz_backside_end_rule')==='lock_emol_with_bst';

export function zoneLandmark(play:PlayDocV4) {
  const track=play.assignments.find(a=>a.kind==='run-track');
  const right=(play.formation.strength==='right') !== (track?.track.side==='weak');
  const side=right?'right':'left';
  const mark=play.defense?.frontId==='43-over'&&!play.defense.packageId?filmChoice(play,'iz_rb_aiming_landmark'):undefined;
  if(mark==='crack_of_center')return 'center';
  if(mark==='playside_a_gap')return side+' A gap';
  return side+' guard’s outside hip';
}

export function zoneCutCue(play:PlayDocV4) {
  const plan=zonePackage(play);
  if(plan)return 'Staff example · Press the '+zoneLandmark(play)+'. '+plan.action+' '+plan.threat;
  const front=play.defense?.frontId;
  if(isLiveFront(front)&&front!=='43-over')return 'Staff example · Press the '+zoneLandmark(play)+', then find the seam. '+frontThreat[front];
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

export type ZoneProjectedChange = {
  comboDefender: string;
  climberId: string;
  climberRole: string;
  holderId: string;
  holderRole: string;
  linebackerId: string;
  linebackerRole: string;
  source: 'manual-named' | 'movement-overtake';
  trigger: string;
  replacement: string;
};

export type ZoneConflict = {
  code: 'lock-vs-nt-climb' | 'manual-vs-movement-climber' | 'separate-install-required' | 'front-mismatch';
  message: string;
  playerIds: string[];
  defenderIds: string[];
};

export type ZoneInstallProjection = {
  calledGive: true;
  mode: 'named' | 'movement' | 'unresolved';
  projected: PlayDocV4;
  changes: ZoneProjectedChange[];
  conflicts: ZoneConflict[];
};

/**
 * Pure inspection of base Inside Zone install projections. Always preserves
 * a called give (never infers Zone Read or RPO), compares named climbers vs.
 * movement-triggered overtakes, and surfaces conflicts explicitly.
 */
export function zoneInstallProjection(play:PlayDocV4):ZoneInstallProjection {
  const front=play.defense?.frontId;
  if(isLiveFront(front)&&front!=='43-over')return {calledGive:true,mode:'unresolved',projected:play,changes:[],conflicts:[]};
  const climberRaw = play.installPolicy?.install_options.iz_combo_climber_rule?.selected ?? null;
  const edgeRaw = play.installPolicy?.install_options.iz_backside_end_rule?.selected ?? null;
  const rpoRaw = play.installPolicy?.install_options.iz_rpo_attachment_mode?.selected ?? null;
  const climberRule = filmChoice(play,'iz_combo_climber_rule');
  const mode = climberRule==='movement_triggered_hands_overtake' ? 'movement'
    : climberRule==='fixed_named_climber' ? 'named' : 'unresolved';
  const conflicts: ZoneConflict[] = [];
  const qbIds = play.players.filter(p=>p.role==='QB').map(p=>p.id);
  const rbIds = play.players.filter(p=>p.role==='RB').map(p=>p.id);
  if (edgeRaw==='leave_unblocked_switch_to_zone_read' || edgeRaw==='split_zone_h_back_sift') {
    conflicts.push({
      code: 'separate-install-required',
      message: 'Base Inside Zone stays a called give. Install Zone Read or Split Zone separately.',
      playerIds: [...qbIds, ...rbIds],
      defenderIds: play.defense?.defenders.filter(d=>d.role==='DE-W').map(d=>d.id) ?? [],
    });
  }
  if (rpoRaw==='behind_los_screen_rpo' || rpoRaw==='downfield_pass_rpo') {
    conflicts.push({
      code: 'separate-install-required',
      message: rpoRaw==='downfield_pass_rpo'
        ? 'Base Inside Zone stays a called give. Official check needed before installing a downfield RPO.'
        : 'Base Inside Zone stays a called give. Install a screen RPO separately.',
      playerIds: [...qbIds, ...rbIds],
      defenderIds: [],
    });
  }
  if (climberRaw==='double_gate_center_vertical') {
    conflicts.push({
      code: 'front-mismatch',
      message: 'Double-gate center vertical requires two 3-techniques. This Over front has a nose.',
      playerIds: play.players.filter(p=>p.role==='C').map(p=>p.id),
      defenderIds: play.defense?.defenders.filter(d=>d.role==='NT').map(d=>d.id) ?? [],
    });
  }
  const projected = projectFilmZone(play);
  const changes: ZoneProjectedChange[] = [];
  if (!strongGive(play) || !play.defense) {
    return { calledGive: true, mode, projected, changes, conflicts };
  }
  const resolved = resolveInsideZone(formationOf(play),'strong',play.defense.defenders);
  if (resolved.status !== 'ok') return { calledGive: true, mode, projected, changes, conflicts };
  const line = {} as Record<LineSlot,PlayPlayerV4>;
  for (const role of LINE_SLOTS) {
    const player = play.players.find(p=>p.role===role);
    if (!player) return { calledGive: true, mode, projected, changes, conflicts };
    line[role] = player;
  }
  const locked = zoneLock(play);
  const ntDef = play.defense.defenders.find(d=>d.role==='NT');
  if (locked && ntDef && play.releases?.some(r=>r.defenderId===ntDef.id)) {
    const bad = play.releases.find(r=>r.defenderId===ntDef.id)!;
    conflicts.push({
      code: 'lock-vs-nt-climb',
      message: 'Saved climb off NT conflicts with backside tackle lock on DE-W (WILL is unblocked cut key).',
      playerIds: [bad.playerId, bad.partnerId],
      defenderIds: [ntDef.id, bad.linebackerId],
    });
  }
  for (const pair of zoneCombos(projected, resolved.value, line)) {
    if (locked && pair.defender.role==='NT') continue;
    const savedManual = play.releases?.find(r=>r.defenderId===pair.defender.id);
    const dx = zoneDrift(play, pair.defender);
    const movementHold = dx ? pair.players[dx>0 ? 1 : 0] : undefined;
    const movementClimb = dx ? pair.players[dx>0 ? 0 : 1] : undefined;
    if (savedManual && mode==='movement' && movementClimb && savedManual.playerId!==movementClimb.id) {
      conflicts.push({
        code: 'manual-vs-movement-climber',
        message: 'Manual climb (' + (play.players.find(p=>p.id===savedManual.playerId)?.role ?? savedManual.playerId) +
          ') conflicts with movement overtake (' + movementClimb.role + ') off ' + pair.defender.role + '. Confirm which rule applies.',
        playerIds: [savedManual.playerId, movementClimb.id],
        defenderIds: [pair.defender.id, savedManual.linebackerId],
      });
    }
    if (!pair.release) continue;
    const climber = pair.players.find(p=>p.id===pair.release!.playerId)!;
    const holder = pair.players.find(p=>p.id===pair.release!.partnerId)!;
    const lb = pair.linebackers.find(d=>d.id===pair.release!.linebackerId)!;
    const isMovement = !savedManual && mode==='movement' && movementHold?.id===holder.id;
    changes.push({
      comboDefender: pair.defender.role,
      climberId: climber.id, climberRole: climber.role,
      holderId: holder.id, holderRole: holder.role,
      linebackerId: lb.id, linebackerRole: lb.role,
      source: isMovement ? 'movement-overtake' : 'manual-named',
      trigger: isMovement
        ? (pair.defender.role==='DT-S' ? 'DT-S widens; ' : 'NT slants; ') + holder.role + ' overtakes with both hands'
        : 'Once ' + holder.role + ' secures ' + pair.defender.role + ' and ' + lb.role + ' declares',
      replacement: holder.role,
    });
  }
  return { calledGive: true, mode, projected, changes, conflicts };
}
