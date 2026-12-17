import { SPREAD_FORMATIONS } from './content/formations.spread';
import { zoneLock } from './filmZone';
import { spreadSplits } from './receiverSplits';
import { alignDefense } from './defense';
import { FIELD_PROFILES, formationOf, LIMITS, type PlayDocV4 } from './playDocumentV4';
import { ZONE_CLOCK } from './runGame';
import type { Yards } from './types';

// This example is paired with the strong Doubles give. It adds neither stored
// routes nor manual blocks to the drawing. An ordinary saved run stays untouched.
const TAG = 'demo:zone-perimeter@1';
const receivers = ['X', 'H', 'Y', 'Z'] as const;
const template = SPREAD_FORMATIONS.find(f => f.id === 'doubles')!;
const finish = ZONE_CLOCK.landmark;
type Job = { title: string; detail: string };
type Move = { id: string; position(t: number): Yards; heading(t: number): number };

function ease(t: number, from: number, to: number) {
  const k = Math.max(0, Math.min(1, ((Number.isFinite(t) ? t : 0) - from) / (to - from)));
  return k * k * (3 - 2 * k);
}

// The box, exchange and combination calls are checked by the run resolver.
// Check the four additional jobs and their defensive look here. A custom
// route, changed split or adjusted defender invalidates this entire example.
function lineup(play: PlayDocV4) {
  const d = play.defense;
  if (play.concept?.id !== 'inside-zone@1' || play.concept.family !== 'run' ||
      play.formation.sourceId !== template.id || play.formation.personnel !== '10' ||
      play.unresolved.length ||
      !d?.coverageId || !/^cover-[1-4]$/.test(d.coverageId) || d.frontId !== '43-over' ||
      d.rotation || d.pressureIds?.length || play.players.length !== 11 || d.defenders.length !== 11 ||
      new Set(play.players.map(p => p.id)).size !== 11 || new Set(d.defenders.map(p => p.id)).size !== 11) return;
  const offense = new Map(play.players.map(p => [p.role, p]));
  const defense = new Map(d.defenders.map(p => [p.role, p]));
  const dir = play.formation.strength === 'right' ? 1 : -1;
  const track = play.assignments.find(a => a.kind === 'run-track');
  if (offense.size !== 11 || track?.track.side !== 'strong' || track.playerId !== offense.get('RB')?.id) return;
  if (!spreadSplits(play, FIELD_PROFILES[play.fieldProfileId], play.ball.hash)) return;
  for (const role of receivers) {
    if (play.assignments.some(a => a.playerId === offense.get(role)!.id)) return;
  }
  for (const expected of alignDefense(d.coverageId, formationOf(play), FIELD_PROFILES[play.fieldProfileId], play.ball.hash)) {
    const p = defense.get(expected.role);
    if (!p || p.at.x !== expected.at.x || p.at.y !== expected.at.y || p.deep !== expected.deep) return;
  }
  return { offense, defense, dir };
}

export function withPerimeter(play: PlayDocV4): PlayDocV4 {
  if (play.tags.includes(TAG) || play.tags.length >= LIMITS.tags || !lineup(play)) return play;
  return { ...play, tags: [...play.tags, TAG] };
}

export function perimeter(play: PlayDocV4) {
  if (!play.tags.includes(TAG)) return;
  const set = lineup(play);
  if (!set) return;
  const { offense, defense, dir } = set;
  const jobs: Record<string, Job> = {};
  // Preserve these matches through the press, including a mirrored fit.
  const blockTargets = new Map<string, string>();
  const wide: Move[] = [], support: Move[] = [];

  // Close under control. Turn the shoulders back toward the threat on the
  // final steps. Deep pursuit takes longer than this rep, so H keeps climbing.
  function release(role: typeof receivers[number], target: 'CB-S' | 'CB-W' | 'SAM' | 'FS', job: Job, dx: number, dy: number, square: number, end: number = finish) {
    const { id, at } = offense.get(role)!;
    jobs[id] = job;
    blockTargets.set(id, defense.get(target)!.id);
    const angle = Math.atan2(dx, dy);
    wide.push({
      id,
      position(t) {
        const k = ease(t, 0, end);
        return { x: at.x + dir * dx * k, y: at.y + dy * k };
      },
      heading(t) {
        const turn = angle * ease(t, 0, .26) + (square - angle) * ease(t, end * .64, end);
        return dir * turn;
      },
    });
  }

  // The corners read the release before folding toward the ball. The deep
  // safety tracks the runner with depth. Keep the unblocked end outside the
  // mesh and separate from the inside defenders already working against the line.
  function fill(role: 'CB-S' | 'CB-W' | 'SAM' | 'SS' | 'FS' | 'DE-W',
    dx: number, dy: number, delay: number, turn: number, pedal = 0) {
    const { id, at } = defense.get(role)!;
    support.push({
      id,
      position(t) {
        const k = ease(t, delay, finish);
        const read = ease(t, 0, delay);
        return { x: at.x + dir * dx * k, y: at.y + pedal * read * (1 - k) + dy * k };
      },
      heading: t => Math.PI + dir * turn * ease(t, 0, delay + .42),
    });
  }
  for (const strong of [false, true]) {
    const corner = strong ? 'CB-S' : 'CB-W';
    const side = strong ? 1 : -1;
    const depth = defense.get(corner)!.at.y;
    const press = depth < 2;
    const drop = press ? .25 : depth > 5 ? -1.35 : -.9;
    const close = strong ? .78 : 1.14;
    fill(corner, -side * close, drop, press ? .18 : .39, side * .44, press ? .08 : .36);
    const role = strong ? 'Z' : 'X';
    const start = offense.get(role)!.at;
    release(role, corner, {
      title: 'Stalk ' + corner,
      detail: 'Close the cushion, square up and mirror the corner. Keep inside leverage for the run.',
    }, side * (1 - close - .42), depth + drop - 1.1 - start.y, side * .32, press ? 1.1 : finish);
  }
  // Settle just inside SAM's final fit regardless of the slot's actual split.
  release('Y', 'SAM', {
    title: 'Work to SAM',
    detail: 'Take the inside angle to the outside linebacker. Settle between him and the runner.',
  }, dir * (defense.get('SAM')!.at.x - offense.get('Y')!.at.x) - 1.10, 3.33, .26);
  release('H', 'FS', {
    title: 'Cut off pursuit',
    detail: 'Work upfield and inside. Track the safety coming across from the back side.',
  }, 3.15, 5.6, .49);
  fill('SAM', -.79, -1.63, .1, .4);
  fill('SS', -.92, -1.55, .35, .45);
  fill('FS', 1.8, -2.24, .48, -.52);
  // A locked end is fitted to the tackle by teachingMotion, not a free
  // pursuer. Do not overwrite that contact with the chase path.
  if(!zoneLock(play))fill('DE-W', 1.28, -2.83, .04, -.54);

  const locations = (moves: Move[], t: number): Record<string, Yards> =>
    Object.fromEntries(moves.map(m => [m.id, m.position(t)]));
  const angles = (moves: Move[], t: number): Record<string, number> =>
    Object.fromEntries(moves.map(m => [m.id, m.heading(t)]));
  return {
    jobs, blockTargets,
    positions: (t: number) => locations(wide, t),
    headings: (t: number) => angles(wide, t),
    defense: (t: number) => locations(support, t),
    facingDefense: (t: number) => angles(support, t),
  };
}
