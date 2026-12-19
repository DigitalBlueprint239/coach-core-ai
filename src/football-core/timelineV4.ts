// The shared animation timeline for a v4 play. 2D playback uses it today; any later renderer must use the same one.
// Uses the saved route geometry and timed motion paths only. Both clocks meet at the stored snap alignment.
//
// Route speed is NOMINAL. Before the snap each mover has a separate coach-selected clock.
// It is not a measurement, not a prediction, and must not be presented as timing advice.
import { resolveGeometry, type PlayDocV4, type PlayerId } from './playDocumentV4';
import type { Yards } from './types';
import { motionPaths, motionStart, sampleMotion } from './preSnapPath';
import { planReaction } from './reactionPlan';

export const TIMELINE_VERSION = 'cc-timeline@1';
export const NOMINAL_SPEED_YD_PER_S = 6;

export type TimelineTrack = { playerId: PlayerId; path: Yards[]; lengthYd: number; startsAt?: number; endsAt: number };
export type PlayTimeline = {
  version: typeof TIMELINE_VERSION;
  nominal: true;
  preSnap?: {
    start:number;
    moves:ReturnType<typeof motionPaths>;
    trails:Record<string,Yards[]>;
    reaction?: Pick<ReturnType<typeof planReaction>,'status'|'message'|'ids'|'trails'> & {moverId:string};
  };
  /** Seconds from the snap until the longest route is finished. 0 when nobody has a route. */
  duration: number;
  tracks: TimelineTrack[];
  /** Assignments that have no stored geometry yet, so their players stand still. Never invented. */
  notAnimated: Array<{ playerId: PlayerId; kind: 'block' | 'protect' | 'run-track' | 'motion' }>;
};

const segment = (a: Yards, b: Yards) => Math.hypot(b.x - a.x, b.y - a.y);

export function buildTimeline(play: PlayDocV4): PlayTimeline {
  return rehearsalTimeline(play).timeline;
}

// Resolve the staff's call just once. A saved/exported timeline contains
// ordinary data; only the live rehearsal retains the continuous sampler.
export function rehearsalTimeline(play: PlayDocV4) {
  const tracks = resolveGeometry(play).routes.map(r => {
    const lengthYd = r.path.slice(1).reduce((sum, p, i) => sum + segment(r.path[i], p), 0);
    return { playerId: r.playerId, path: r.path, lengthYd, endsAt: lengthYd / NOMINAL_SPEED_YD_PER_S };
  });
  const moves = motionPaths(play);
  const reaction = moves.length && play.reaction ? planReaction(play) : undefined;
  // Project the same curved trajectory into the diagram and onto the turf.
  const preSnap = moves.length ? {
    start: motionStart(play), moves,
    ...(reaction && play.reaction && {reaction:{
      moverId:play.reaction.moverId,
      status:reaction.status,message:reaction.message,ids:reaction.ids,trails:reaction.trails,
    }}),
    trails: Object.fromEntries(moves.map(move => {
      const {startsAt,endsAt} = move.timing;
      const steps = Math.max(32,8*(move.path.length-1));
      return [move.playerId, Array.from({length:steps+1},(_,i)=>
        sampleMotion(move,startsAt+(endsAt-startsAt)*i/steps))];
    })),
  } : undefined;
  const notAnimated: PlayTimeline['notAnimated'] = [];
  for (const a of play.assignments) {
    if (a.kind === 'route' || a.kind === 'read') continue;
    if (a.kind === 'motion' && moves.some(m => m.playerId === a.playerId)) continue;
    notAnimated.push({ playerId: a.playerId, kind: a.kind });
  }
  const timeline:PlayTimeline = { version: TIMELINE_VERSION, nominal: true, ...(preSnap && {preSnap}), duration: tracks.reduce((max, t) => Math.max(max, t.endsAt), 0), tracks, notAnimated };
  return {timeline, reaction};
}

/** Where a player is `t` seconds after the snap. Before the snap he is at the start; after the route, at its end. */
export function positionOnTrack(track: TimelineTrack, t: number): Yards {
  let remaining = Math.max(0, t - (track.startsAt ?? 0)) * NOMINAL_SPEED_YD_PER_S;
  for (let i = 1; i < track.path.length; i++) {
    const [a, b] = [track.path[i - 1], track.path[i]];
    const length = segment(a, b);
    if (length > 0 && remaining < length) {
      const k = remaining / length;
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
    }
    remaining -= length;
  }
  return { ...track.path[track.path.length - 1] };
}

/** Positions of every moving player at time `t`. Absent players stay at their snap spot. */
export function positionsAt(timeline: PlayTimeline, t: number): Record<PlayerId, Yards> {
  const result = Object.fromEntries(timeline.tracks.map(track => [track.playerId, positionOnTrack(track, t)]));
  if (timeline.preSnap && t < 0) {
    for (const move of timeline.preSnap.moves) result[move.playerId] = sampleMotion(move, t);
  }
  return result;
}
