import type { DefenderV4, PlayDocV4, PlayPlayerV4 } from './playDocumentV4';
import { ZONE_CLOCK, type InsideZoneResolution } from './runGame';
import type { LineSlot } from './model';
import type { Yards } from './types';

export type Release = NonNullable<PlayDocV4['releases']>[number];
export type ZoneCombo = {
  defender: DefenderV4;
  players: PlayPlayerV4[];
  linebackers: DefenderV4[];
  release?: Release;
};

// Teaching marks, never a prescribed release time. The down defender must be
// secured first. A coach selects one possible outcome of the post-snap read.
// https://blogs.usafootball.com/blog/1344/answering-the-5-most-common-questions-in-zone-combinations
export const CLIMB_START = ZONE_CLOCK.combo + .14;
const dist = (a: Yards, b: Yards) => Math.hypot(b.x - a.x, b.y - a.y);
const length = (points: Yards[]) => points.slice(1).reduce((sum, p, i) => sum + dist(points[i],p), 0);

function clearance(from: Yards, to: Yards, at: Yards) {
  const dx = to.x - from.x, dy = to.y - from.y;
  const u = Math.max(0, Math.min(1, ((at.x-from.x)*dx + (at.y-from.y)*dy)/(dx*dx + dy*dy || 1)));
  return Math.hypot(at.x-from.x-u*dx, at.y-from.y-u*dy);
}

// Leave around the releasing player's own shoulder instead of cutting
// through the down defender. Time the path by distance traveled.
function pathFor(combo: ZoneCombo, playerId: string, linebacker: DefenderV4) {
  const {x,y} = combo.defender.at;
  const side = combo.players[0].id === playerId ? -1 : 1;
  return [
    { x:x + side*.5, y:y-.85 },
    { x:x + side*.93, y:y-.43 },
    { x:x + side, y:y+.3 },
    { x:x + side*.87, y:y+.95 },
    { x:linebacker.at.x, y:linebacker.at.y-.85 },
  ];
}

export function climbMarks(combo: ZoneCombo, playerId: string, linebacker: DefenderV4) {
  const path = pathFor(combo,playerId,linebacker);
  const total = length(path);
  const duration = ZONE_CLOCK.landmark - CLIMB_START;
  return path.map((at,i) => ({
    at, t: CLIMB_START + duration * length(path.slice(0,i+1)) / total,
  }));
}

export function zoneCombos(play: PlayDocV4, run: InsideZoneResolution, core: Record<LineSlot, PlayPlayerV4>): ZoneCombo[] {
  const defenders = play.defense!.defenders;
  const combos: ZoneCombo[] = [];
  const direct = run.blocks.filter(b => !b.target).map(b => b.climbTo);
  const box = defenders.filter(d => ['MIKE','WILL','SAM'].includes(d.role) && d.at.y > 2 && d.at.y <= 7 &&
    Math.abs(d.at.x) < 7 && !direct.includes(d.role));
  const callers = play.releases ?? [];
  for (const block of run.blocks) {
    if (block.rule !== 'combo' || !block.target || combos.some(c => c.defender.role === block.target)) continue;
    const defender = defenders.find(d=>d.role === block.target)!;
    const players = run.blocks.filter(b=>b.target === block.target && b.rule === 'combo')
      .map(b=>core[b.blocker]).sort((a,b)=>a.at.x-b.at.x);
    if (players.length !== 2) continue;
    const release = callers.find(r=>r.defenderId === defender.id);
    // Respect a coach's choice on the other combo. Do not duplicate its
    // linebacker or ask the two blockers to cross through one another.
    const linebackers = box.filter(lb=>!callers.some(r => {
      if (r.defenderId === defender.id) return false;
      const other = defenders.find(d=>d.id === r.defenderId);
      const target = defenders.find(d=>d.id === r.linebackerId);
      return lb.id === r.linebackerId || !!(other && target &&
        (other.at.x-defender.at.x) * (target.at.x-lb.at.x) <= 0);
    })).sort((a,b)=>a.role.localeCompare(b.role));
    combos.push({defender,players,linebackers,release});
  }
  return combos;
}

/** Reject impossible rehearsals. This is deliberately conservative about
 * spacing and speed in the short window between contact and the landmark. */
export function canClimb(play: PlayDocV4, combo: ZoneCombo, playerId: string, linebackerId: string) {
  const lb = combo.linebackers.find(d=>d.id === linebackerId);
  if (!lb || !combo.players.some(p=>p.id === playerId)) return false;
  const path = pathFor(combo,playerId,lb);
  const end = path[path.length-1];
  if (end.y < path[3].y || length(path) > 6.8*(ZONE_CLOCK.landmark-CLIMB_START)) return false;
  return path.slice(1).every((p,i) =>
    play.defense!.defenders.every(d=>clearance(path[i],p,d.at) >= .8));
}

export function invalidRelease(play: PlayDocV4, combos: ZoneCombo[]) {
  const calls = play.releases ?? [];
  if (new Set(calls.map(r=>r.defenderId)).size !== calls.length) return true;
  return calls.some(r => {
    const c = combos.find(x=>x.defender.id === r.defenderId);
    return !c || !c.players.some(p=>p.id === r.partnerId && p.id !== r.playerId) ||
      !canClimb(play,c,r.playerId,r.linebackerId);
  });
}
