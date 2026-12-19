import { SPREAD_FORMATIONS } from './content/formations.spread';
import { defensiveCallIssue } from './callRules';
import { zoneLock } from './filmZone';
import { spreadSplits } from './receiverSplits';
import { alignDefense, isLiveFront, supportsFrontCoverage } from './defense';
import { FIELD_PROFILES, formationOf, LIMITS, type PlayDocV4 } from './playDocumentV4';
import { ZONE_CLOCK } from './runGame';
import type { DefenderRole,Yards } from './types';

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
      !d?.coverageId || !/^cover-[1-4]$/.test(d.coverageId) || !isLiveFront(d.frontId) || !supportsFrontCoverage(d.frontId,d.coverageId) ||
      d.rotation || (d.packageId ? defensiveCallIssue(play) : d.pressureIds?.length) || play.players.length !== 11 || d.defenders.length !== 11 ||
      new Set(play.players.map(p => p.id)).size !== 11 || new Set(d.defenders.map(p => p.id)).size !== 11) return;
  const offense = new Map(play.players.map(p => [p.role, p]));
  const defense = new Map(d.defenders.map(p => [p.role, p]));
  const dir = play.formation.strength === 'right' ? 1 : -1;
  const track = play.assignments.find(a => a.kind === 'run-track');
  if (offense.size !== 11 || track?.track.side !== 'strong' || track.playerId !== offense.get('RB')?.id) return;
  if (!spreadSplits(play, FIELD_PROFILES[play.fieldProfileId], play.ball.hash)) return;
  for (const role of receivers) {
    const slot=offense.get(role);
    if (!slot||play.assignments.some(a => a.playerId === slot.id && a.kind !== 'motion')) return;
  }
  for (const expected of alignDefense(d.coverageId, formationOf(play), FIELD_PROFILES[play.fieldProfileId], play.ball.hash,d.frontId)) {
    const p = defense.get(expected.role);
    if (!p || p.at.x !== expected.at.x || p.at.y !== expected.at.y || p.deep !== expected.deep) return;
  }
  return { offense, defense, dir, front:d.frontId, coverage:d.coverageId };
}

// Give a concrete recovery path for a receiver dragged beyond the fit.
export function zoneLookIssue(play:PlayDocV4): string | undefined {
  if (lineup(play)) return;
  if (!spreadSplits(play, FIELD_PROFILES[play.fieldProfileId], play.ball.hash)) {
    if (play.defense?.frontId === '43-over' && !play.defense.packageId)
      return 'Restore the Doubles alignment with Undo or start from the original Inside Zone play. X and Z line up on the line, H and Y off it.';
    return 'Restore the Doubles line and backfield. Keep receiver splits within one yard of the hash landmarks, X and Z on the line and H and Y off it.';
  }
  return 'Restore the strong Doubles alignment and its matched defense. Remove custom routes, pressure and rotation.';
}

export function withPerimeter(play: PlayDocV4): PlayDocV4 {
  if (play.tags.includes(TAG) || play.tags.length >= LIMITS.tags || !lineup(play)) return play;
  return { ...play, tags: [...play.tags, TAG] };
}

// A named pressure is itself an explicit all-22 example. Legacy runs
// without that choice still require their opt-in perimeter tag.
export function usesZonePerimeter(play: PlayDocV4) {
  return play.tags.includes(TAG) || !!play.defense?.packageId;
}

export function perimeter(play: PlayDocV4) {
  if (!usesZonePerimeter(play)) return;
  const set = lineup(play);
  if (!set) return;
  const { offense, defense, dir } = set;
  const jobs: Record<string, Job> = {};
  // Preserve these matches through the press, including a mirrored fit.
  const blockTargets = new Map<string, string>();
  const wide: Move[] = [], support: Move[] = [];

  // Close under control. Turn the shoulders back toward the threat on the
  // final steps. Deep pursuit takes longer than this rep, so H keeps climbing.
  function release(role: typeof receivers[number], target: DefenderRole, job: Job, dx: number, dy: number, square: number, end: number = finish) {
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
  function fill(role: DefenderRole,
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
  if(set.front!=='43-over'||play.defense?.packageId){
    // Keep the two slots on their own side. A receiver aligned across the
    // field cannot arrive at an inside linebacker in time to promise a seal.
    const matchedSlot=(role:'Y'|'H',target:DefenderRole,dx:number,dy:number)=>{
      const side=role==='Y'?1:-1;
      const at=defense.get(target)!.at, start=offense.get(role)!.at;
      // A tight split cannot take a straight line through the tackle or
      // the contain defender. Clear the widest edge first, then work inside
      // toward the assigned fit during pursuit. JACK widens the weak edge.
      const edge=defense.get(role==='Y'?'DE-S':set.front==='34-base'?'JACK':'DE-W')!;
      const lane=Math.max(Math.abs(edge.at.x)+1.2,side*(dir*at.x+dx)-.38);
      const across=side*lane-dir*start.x, up=at.y+dy-.98-start.y;
      const scale=Math.min(1,6.7/Math.hypot(across,up));
      release(role,target,{
        title:'Track '+target,
        detail:'Work upfield and inside toward '+target+'. Stay square and screen his pursuit only if he comes into reach.',
      },across*scale,up*scale,side*.32);
      fill(target,dx,dy,.19,side*.38);
    };
    if(set.front==='goal-line-62'){
      matchedSlot('Y','MIKE',.44,-1.56);
      matchedSlot('H','WILL',.38,-1.24);
    }else{
      matchedSlot('Y',set.front==='nickel-425'?'NICKEL':'SAM',-.76,-1.53);
      if(set.front==='youth-53'){
        matchedSlot('H','WILL',.92,-1.28);
        fill('MIKE',.91,-1.86,.16,-.29);
      }else if(set.front==='43-over'){
        // The strong safety rotates down on the strong side in Over.
        // H tracks pursuit across the field without promising an early seal.
        release('H','FS',{title:'Track FS',detail:'Stay outside the edge before climbing toward the free safety.'},
          Math.min(2.8,Math.max(0,Math.abs(offense.get('H')!.at.x)-7.4)),5.42,.42);
        fill('SS',-.92,-1.55,.35,.45);
      }else if(set.coverage==='cover-3'){
        matchedSlot('H','SS',.95,-1.57);
      }else{
        matchedSlot('H','FS',.45,-2.1);
        fill('SS',-.68,-2.14,.48,.46);
      }
    }
    if(set.coverage==='cover-3')fill('FS',1.62,-2.23,.45,-.49);
    if(set.front==='34-base')fill('JACK',.58,-3.18,.10,-.35);
    if(set.front==='nickel-425'||set.front==='43-over'||set.front==='goal-line-62')fill('DE-W',1.22,-2.64,.08,-.47);
  }else{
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

  }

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
