// Presentation only. Every call reconstructs one frame from the same immutable play and cursor.
// The play's paths, possession, targets and defensive alignment never absorb these display offsets.
import type { PlayDocV4 } from './playDocumentV4';
import { NOMINAL_SPEED_YD_PER_S, type TimelineTrack } from './timelineV4';
import { ZONE_CLOCK } from './runGame';
import { zoneDrift, zoneMovement } from './filmZone';
import type { Yards } from './types';
import { atMark, type Rehearsal } from './zoneRehearsal';
import { CLIMB_START } from './zoneCalls';
import { filmExchange } from './filmExchangeData';
import { motionCurve } from './motionCurve';

type Football = Yards & {
  height: number;
  /** The pocket opens to this side of the runner, independent of his instantaneous heading. */
  exchangeSide: number;
  /** Radians from +y towards +x. Pitch is measured from horizontal. */
  yaw: number;
  pitch: number;
  phase: 'set' | 'snap' | 'catch' | 'mesh' | 'carry' | 'flight';
};
export type TeachingMotion = {
  finish?: import('./finishTypes').Finish;
  pass?: boolean;
  // The two sides have separate ID spaces. A defender ID need not be disjoint from offensive IDs.
  defense: Record<string, Yards>;
  facing: Record<string, number>;
  facingDefense: Record<string, number>;
  contacts: Array<{ offenseId: string; defenseId: string; weight: number }>;
  football?: Football;
  enabled: boolean;
  available: boolean;
};

const dist = (a: Yards, b: Yards) => Math.hypot(b.x - a.x, b.y - a.y);
const yaw = (a: Yards, b: Yards) => Math.atan2(b.x - a.x, b.y - a.y);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const turn = (a: number, b: number, k: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
const mix = (a: Yards, b: Yards, k: number) => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) });
function ease(start: number, end: number, t: number) {
  const s = Math.min(1, Math.max(0, (t - start) / (end - start)));
  return s * s * (3 - 2 * s);
}
function offset(at: Yards, heading: number, forward: number, right = 0) {
  return {
    x: at.x + forward * Math.sin(heading) + right * Math.cos(heading),
    y: at.y + forward * Math.cos(heading) - right * Math.sin(heading),
  };
}

// Blend changes in segment direction instead of measuring the tangent
// across the break. On an exact retrace the tangent collapses to zero,
// flipping the helmet through a half-turn in a single frame. Turn toward
// the middle on that tie, keeping the authored path and speed unchanged.
export function routeFacing(track: TimelineTrack, time: number) {
  const t = Math.min(track.endsAt, Math.max(0, time));
  let angle = 0, previous = 0, elapsed = track.startsAt ?? 0;
  for (let i = 1; i < track.path.length; i++) {
    const a = track.path[i - 1], b = track.path[i];
    const duration = dist(a,b) / NOMINAL_SPEED_YD_PER_S;
    if (duration < 1e-8) continue;
    const next = yaw(a,b);
    const difference = next - previous;
    let delta = Math.atan2(Math.sin(difference),Math.cos(difference));
    if (Math.abs(Math.abs(delta) - Math.PI) < 1e-7) delta = (a.x > 0 ? -1 : 1) * Math.PI;
    const window = .095 + .082 * (Math.abs(delta) / Math.PI);
    const from = Math.max(0, elapsed - window);
    if (elapsed - .177 > t) break;
    angle += delta * ease(from,Math.min(track.endsAt,elapsed + window),t);
    elapsed += duration;
    previous = next;
  }
  return angle;
}

// Joint display anchors for inside-zone@1. These seconds match the stored example's nominal
// exchange cues. The root ball in Rehearsal.sample remains authoritative for ownership.
const { receive: RECEIVE, mesh: MESH, handoff: HANDOFF } = ZONE_CLOCK;
function exchange(
  t: number, model: Rehearsal, positions: Record<string, Yards>, release: Record<string, Yards>,
  qbId: string, rbId: string, runnerYaw: number,
): Football {
  const qb = positions[qbId], rb = positions[rbId], from = release[qbId], to = release[rbId];
  const side = Math.sign(to.x - from.x);
  const spot = { x: 0, y: 0 };
  if (t < 0) return { ...spot, exchangeSide: side, height: .16, yaw: 0, pitch: 0, phase: 'set' };
  // Anchor the start of the turn at the catch, even as the QB steps away.
  const catchPoint = offset(t >= RECEIVE && t < MESH ? model.sample(RECEIVE).positions[qbId] : qb, 0, .46);
  if (t < RECEIVE) {
    // Integrate the launch and catch windows. Both endpoints have zero
    // speed. The ball clears the low stance before it rises to chest height.
    const launch = .035, brake = .035;
    const coast = RECEIVE - (launch + brake) * .5;
    const remaining = RECEIVE - t;
    const travel = t < launch ? t*t / (2*launch*coast)
      : remaining < brake ? 1 - remaining*remaining / (2*brake*coast)
      : (t - launch*.5) / coast;
    return {
      ...mix(spot, catchPoint, travel), exchangeSide: side,
      height: .16 + .13 * ease(.015,.067,t) + .88 * travel * (2-travel),
      yaw: 0, pitch: -.4 * ease(0,.065,t) * (1 - ease(.065,RECEIVE,t)), phase: 'snap',
    };
  }
  const pocketAt = (passer: Yards, runner: Yards, give: number) =>
    offset(mix(passer, runner, .5 + .08 * give), yaw(passer, runner), 0, side * .16 * give);
  if (t < HANDOFF) {
    // Turn the ball across the backs' shared pocket, sliding it toward the near arm.
    // The direction across the pocket is perpendicular to the line joining their hips.
    const open = ease(RECEIVE, MESH, t);
    // The observed covering glove accelerates across the quarterback late.
    // Adapt the measured progress to the play's existing ownership window.
    const give = motionCurve(filmExchange, (t-MESH)/(HANDOFF-MESH));
    const angle = yaw(qb, rb);
    const pocket = pocketAt(qb, rb, give);
    return {
      ...mix(catchPoint, pocket, open), exchangeSide: side,
      height: lerp(1.17, 1.08, open) - .028*Math.sin(Math.PI*open),
      yaw: (angle + side * Math.PI / 2) * open, pitch: .08 * open, phase: t < MESH ? 'catch' : 'mesh',
    };
  }
  // Roll around the runner's side rather than interpolating through the torso. The offset
  // at the instant of release is identical to the end of the two-player pocket above.
  const angle = yaw(from, to);
  const pocket = pocketAt(from, to, 1);
  const tuck = ease(HANDOFF, 1.075, t);
  const direction = turn(yaw(to, pocket), runnerYaw + side * .848, tuck);
  const carry = offset(rb, direction, lerp(dist(to, pocket), .39, tuck));
  // The runner cuts at release. Continue the pocket's incoming velocity
  // briefly so the ball and both pairs of gloves don't jerk at the cut.
  const elapsed = t - HANDOFF, followThrough = .044;
  let at = carry;
  if (elapsed < followThrough) {
    const interval = .01;
    const incoming = model.sample(HANDOFF - interval).positions[rbId];
    const follow = mix(pocket, pocketAt(from, incoming, 1), -elapsed / interval);
    at = mix(carry, follow, (1 - elapsed / followThrough) ** 2);
  }
  return {
    ...at, exchangeSide: side,
    yaw: turn(angle + side * Math.PI / 2, runnerYaw - side * .255, tuck),
    height: lerp(1.08, 1.165, tuck), pitch: lerp(.08, .47, tuck), phase: 'carry',
  };
}

// Cadence and separation are visual constraints only. Reserve half the free space around
// other defenders for their own step. A pre-existing collision never moves a stored player.
function boundedStep(at: Yards, dx: number, dy: number, offense: Yards[], defense: Yards[]) {
  const length = Math.hypot(dx, dy);
  if (!length) return { ...at };
  let room = length;
  for (const p of offense) room = Math.min(room, dist(at, p) - .82);
  for (const p of defense) if (p !== at) room = Math.min(room, (dist(at, p) - .82) / 2);
  const scale = Math.max(0, room) / length;
  return { x: at.x + dx * scale, y: at.y + dy * scale };
}

/** The optional fit adds one read step and brace. Only an explicit combo call
 * changes a player's target. There is no prediction of pursuit or a cut. */
export function teachingMotion(play: PlayDocV4, model: Rehearsal, time: number, fit: boolean): TeachingMotion {
  const t = Number.isFinite(time) ? Math.max(model.preSnap?.start ?? -1, Math.min(time, model.duration)) : 0;
  if (model.liveMotion) return model.liveMotion(t);
  const sample = model.sample(t);
  const { positions } = sample;
  const defenders = play.defense?.defenders ?? [];
  const defense = Object.fromEntries(defenders.map(d => [d.id, { ...d.at }]));
  const facingDefense = Object.fromEntries(defenders.map(d => [d.id, Math.PI]));
  const facing = { ...sample.headings };
  const qb = play.players.find(p => p.role === 'QB');
  const rb = play.players.find(p => p.role === 'RB');
  if (model.preSnap && t < 0) {
    // Only the named response may change pre-snap landmarks. Square back up
    // at the end of a shift or the snap before the installed fits take over.
    const response = model.preSnap.reaction;
    const mover = response && model.preSnap.moves.find(m=>m.playerId===response.moverId);
    if (response?.status==='ready' && model.defensiveApproach && mover) {
      const moving = model.defensiveApproach(t);
      const {startsAt,endsAt}=mover.timing;
      const weight = ease(startsAt,startsAt+.19,t)*(1-ease(endsAt-.21,endsAt,t));
      for (const id of response.ids) {
        if (!defense[id] || !moving[id]) continue;
        defense[id] = moving[id];
        const key=positions[mover.playerId];
        if(key) facingDefense[id] = turn(Math.PI, yaw(moving[id],key), .48*weight);
      }
    }
    const football: Football | undefined = sample.ball && (model.zone && qb && rb
      ? exchange(t,model,positions,model.sample(HANDOFF).positions,qb.id,rb.id,facing[rb.id])
      : {...sample.ball, phase:'set', pitch:0, yaw:0, height:.16, exchangeSide:1});
    return { defense, facingDefense, facing, contacts: [], football, pass: !!model.pass,
      available: model.zone && !!football, enabled: model.zone && !!football && fit };
  }
  for (const route of model.routes) facing[route.playerId] = routeFacing(route,t);
  if(model.pass)return model.pass.motion(t,positions,facing);
  const contacts: TeachingMotion['contacts'] = [];
  const distinct = (people: Array<{ id: string }>) =>
    people.every(p => p.id.length > 0) && new Set(people.map(p => p.id)).size === people.length;
  if (!sample.ball || !model.zone || play.concept?.id !== 'inside-zone@1' || !qb || !rb ||
      !distinct(play.players) || !distinct(defenders) || !positions[qb.id] || !positions[rb.id]) {
    return { defense, facingDefense, facing, contacts, available: false, enabled: false };
  }

  const release = model.sample(HANDOFF).positions;
  const exchangeAt = mix(release[qb.id], release[rb.id], .5);
  const blockers = play.players.filter(p => model.jobs[p.id]?.target).sort((a, b) => a.id.localeCompare(b.id));
  const matches = blockers.flatMap(p => {
    const defender = defenders.find(d => d.role === model.jobs[p.id].target);
    const second = defenders.find(d=>d.role === model.jobs[p.id].secondTarget);
    return defender ? [{ player: p, defender, second }] : [];
  });
  if (fit && t > 0) {
    const roots = Object.values(positions);
    const origins = defenders.map(d => d.at);
    for (const d of defenders) {
      const line = matches.filter(m => m.defender.id === d.id);
      const backer = ['MIKE', 'WILL', 'SAM'].includes(d.role) && Math.abs(d.at.x) < 7 && d.at.y > 2 && d.at.y <= 7;
      if (!backer && line.length === 0) continue;
      let look: Yards;
      let dx: number, dy: number, orientation: number;
      if (backer) {
        // A direct climb names the linebacker as the primary target. A
        // combo release names him second. In both cases plant before
        // contact and shift attention from the exchange to the blocker.
        const incoming = matches.find(m=>m.second?.id === d.id) ?? line[0];
        const gather = incoming ? ease(1.09, 1.65, t) : 0;
        const shuffle = ease(.15, 1.08, t) * (1 - gather);
        dx = Math.max(-.65, Math.min(.65, (exchangeAt.x - d.at.x) * .26)) * shuffle;
        dy = -.42 * shuffle;
        orientation = ease(.08, .56, t);
        look = incoming ? mix(exchangeAt,positions[incoming.player.id],ease(CLIMB_START,1.45,t)) : exchangeAt;
      } else {
        // Split attention between both members of a double team. Settle on the
        // original side of the line without displacing the approaching blockers.
        const hold = line.find(m=>!m.second);
        look = line.reduce((center, { player,second }, i) => {
          const at = second && hold ? mix(positions[player.id],positions[hold.player.id],ease(CLIMB_START-.065,.975,t)) : positions[player.id];
          return mix(center,at,1/(i+1));
        }, d.at);
        const step = ease(.03, .32, t);
        dx = Math.max(-.16, Math.min(.16, (look.x - d.at.x) * .22)) * step;
        dy = -.17 * step + .15 * ease(.32, .6, t);
        orientation = step;
      }
      const at = boundedStep(d.at, dx, dy, roots, origins);
      defense[d.id] = at;
      facingDefense[d.id] = turn(Math.PI, yaw(at, look), orientation);
    }
  }
  if(fit&&model.perimeter){
    Object.assign(defense,model.perimeter.defense(t));
    Object.assign(facingDefense,model.perimeter.facingDefense(t));
  }
  // Package paths are explicit assignments even with the optional
  // reaction overlay off. The contacts below use these same coordinates.
  if(t>0&&model.zoneTracks)for(const [id,path] of Object.entries(model.zoneTracks)){
    const here=defense[id]=atMark(path,t);
    const before=atMark(path,t-.08),after=atMark(path,t+.08);
    const target=matches.find(m=>m.defender.id===id)?.player;
    const square=target?yaw(here,positions[target.id]):yaw(here,positions[rb.id]);
    const heading=dist(before,after)>.01?yaw(before,after):square;
    const arrive=target?1-ease(1.05,1.53,dist(here,positions[target.id])):0;
    facingDefense[id]=turn(Math.PI,turn(heading,square,arrive),ease(0,.15,t));
  }
  if(t>0 && zoneMovement(play)) {
    // The simulated line movement is an input to an installed release,
    // independent of the optional fit overlay. The down defender finishes
    // square to the blocker who takes over before the climber departs.
    for(const d of defenders) {
      const dx=zoneDrift(play,d);
      if(!dx)continue;
      const pair=matches.filter(m=>m.defender.id===d.id);
      const hold=pair.find(m=>!m.second), climb=pair.find(m=>m.second);
      if(!hold || !climb || (hold.player.at.x-climb.player.at.x)*dx<=0)continue;
      const step=ease(.05,ZONE_CLOCK.combo,t);
      defense[d.id]={x:d.at.x+dx*step,y:d.at.y};
      facingDefense[d.id]=turn(Math.PI,yaw(defense[d.id],positions[hold.player.id]),step);
    }
  }
  // A short centered tangent softens changes in stride direction while preserving all path vertices.
  const before = model.sample(t - .11).positions;
  const after = model.sample(t + .11).positions;
  for (const p of play.players) {
    if (!model.paths[p.id] || model.routes.some(r => r.playerId === p.id)) continue;
    if (dist(before[p.id], after[p.id]) > 1e-6) {
      facing[p.id] = turn(0, yaw(before[p.id], after[p.id]), ease(0, .18, t));
    }
  }
  facing[qb.id] = turn(0, yaw(positions[qb.id], positions[rb.id]), ease(RECEIVE, MESH, t));
  for (const { player, defender, second } of matches) {
    const at = positions[player.id], target = defense[defender.id];
    const gap = dist(at, target);
    const firstLook = turn(0, yaw(at, target), ease(0, .22, t));
    // Separate withdrawal from the turn. Keeping an inside hand through
    // the whole pivot pulls the forearm back through the first defender.
    const off = second ? ease(CLIMB_START-.125,CLIMB_START+.035,t) : 0;
    const pivot = second ? ease(CLIMB_START-.087,CLIMB_START+.154,t) : 0;
    if (second && off > 0) {
      // Follow the arc around the down defender, then square to the new
      // target. Only create hand contacts when the gap actually closes.
      const lb = defense[second.id];
      const arrive = ease(1.15,ZONE_CLOCK.landmark,t);
      const pathLook = turn(facing[player.id],yaw(at,lb),arrive);
      facing[player.id] = turn(firstLook,pathLook,pivot);
      const fitWeight = arrive * (1-ease(.99,1.38,dist(at,lb)));
      if (fitWeight>0) contacts.push({offenseId:player.id, defenseId:second.id, weight:fitWeight});
    } else facing[player.id] = firstLook;
    // Pad contact fades in within reach. A distant assignment cannot trigger a reach pose.
    const weight = ease(.08, .30, t) * (1 - ease(.99, 1.38, gap)) * (1-off);
    if (weight > 0) contacts.push({ offenseId: player.id, defenseId: defender.id, weight });
  }
  const football = exchange(t, model, positions, release, qb.id, rb.id, facing[rb.id]);
  // The back stays open to the give as the path bends upfield. Limit hip
  // rotation so the feet can plant into the cut. The shoulders complete the turn.
  const run = facing[rb.id];
  const angle = yaw(positions[rb.id], football) - run;
  const pivot = Math.max(-.65, Math.min(.65, Math.atan2(Math.sin(angle), Math.cos(angle)) * .36));
  facing[rb.id] = run + pivot * ease(.36, .71, t) * (1 - ease(.83, 1.07, t));
  return { defense, facingDefense, facing, contacts, available: true, enabled: fit, football };
}
