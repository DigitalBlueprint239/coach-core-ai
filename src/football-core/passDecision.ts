// Teaching decisions for a live rehearsal. Read the actual defensive movement up to
// the release decision. Only offensive route geometry may be sampled beyond it.
import { projectSlantPolicy, slantPlan } from './slantPolicy';
import { inspectPlayV4 } from './checksV4';
import { passOptions, slantFlatKeys } from './passInstall';
import type { PlayDocV4 } from './playDocumentV4';
import { hotAnswer } from './pressure';
import { teachingMotion } from './teachingMotion';
import { positionOnTrack, type TimelineTrack } from './timelineV4';
import type { Yards } from './types';
import type { Rehearsal } from './zoneRehearsal';

export type PassDecision = {
  targetId: string;
  primaryId: string;
  keyId?: string;
  readAt: number;
  release: number;
  arrival: number;
  aim: Yards;
  hot: boolean;
  reason: string;
};

type Cover = { id: string; role: string; at: Yards; before: Yards };
const distance = (a: Yards, b: Yards) => Math.hypot(a.x - b.x, a.y - b.y);

// Nominal flight time in this animation. Solve for the moving receiver's position
// at arrival, including a break or stop that occurs while the pass is in the air.
function lead(route: TimelineTrack, from: Yards, release: number) {
  let arrival = release;
  for (let i = 0; i < 8; i++) {
    const yards = distance(from, positionOnTrack(route, arrival));
    const speed = Math.min(23.5, 20.5 + Math.max(0, yards - 18) * .28);
    arrival = release + Math.max(.32, yards / speed);
  }
  return { arrival, aim: positionOnTrack(route, arrival) };
}

// Consider both a defender sitting in the throwing lane and a defender at the
// catch point. A defender at the line of scrimmage belongs to the pressure read.
function windowFor(route: TimelineTrack, from: Yards, readAt: number, release: number, coverage: Cover[]) {
  const { arrival, aim } = lead(route, from, release);
  const receiver = positionOnTrack(route, readAt);
  const dx = aim.x - from.x, dy = aim.y - from.y;
  const depth = Math.max(1, dx * dx + dy * dy);
  let room = Infinity, separation = Infinity, key: Cover | undefined;
  for (const defender of coverage) {
    const { at } = defender;
    separation = Math.min(separation, distance(receiver, at));
    const along = ((at.x - from.x) * dx + (at.y - from.y) * dy) / depth;
    // A short throw must clear underneath help. A deep ball can go over it.
    const min = dy > 16 ? .80 : .61;
    const k = Math.max(min, Math.min(1, along));
    const gap = distance(at, { x: from.x + k * dx, y: from.y + k * dy });
    if (gap < room) { room = gap; key = defender; }
  }
  return { id: route.playerId, arrival, aim, room, key, separation };
}

type Window = ReturnType<typeof windowFor>;

// Prefer the first unobstructed option in the progression. If every window
// is contested, preserve the best available matchup for the contest resolver.
function progression(options: Window[]) {
  return options.find(w => w.room >= 1.35 && w.separation >= .95) ??
    options.reduce((best, w) => w.room > best.room ? w : best);
}

export function passDecision(play: PlayDocV4, model: Rehearsal, onHold?: (reason:string)=>void): PassDecision | undefined {
  play = projectSlantPolicy(play);
  const pocket = model.pass, defense = play.defense;
  const shell = defense?.rotation ?? defense?.coverageId;
  const qb = play.players.find(p => p.role === 'QB');
  if (!pocket || !defense || !shell || !qb || !model.routes.length) return;
  const { qb: read, protection } = inspectPlayV4(play);
  if (!protection?.valid || !['install', 'coach'].includes(read.kind)) return;
  const plan = read.kind==='install' ? slantPlan(play) : undefined;
  const free = protection.freeIds;
  const hot = free.length > 0;
  // The saved hot answer is keyed to one exact drawing and pressure threat.
  if (hot && (free.length !== 1 || play.hot?.defenderId !== free[0] || !hotAnswer(play, read))) return;

  const readAt = hot ? Math.min(pocket.decision, pocket.plant + .05) : pocket.decision;
  const release = readAt + .18;
  const now = teachingMotion(play, model, readAt, true).defense;
  const before = teachingMotion(play, model, Math.max(.25, readAt - .32), true).defense;
  const coverage = defense.defenders
    .filter(d => !['DE-W', 'DE-S', 'NT', 'DT-S'].includes(d.role) && !defense.pressureIds?.includes(d.id))
    .map(d => ({ id: d.id, role: d.role, at: now[d.id], before: before[d.id] }));
  const from = model.sample(readAt).positions[qb.id];
  const windows = model.routes.map(r => windowFor(r, from, readAt, release, coverage));
  const find = (id: string) => windows.find(w => w.id === id);
  const finish = (primary: Window, pick: Window, key: {id: string} | undefined, reason: string): PassDecision | undefined => {
    if (!(pick.aim.y > from.y) || !Number.isFinite(pick.arrival)) return;
    const option = read.options.find(o => o.id === pick.id);
    // The checked release is conditional on a clear scan, so it is never a
    // stored hot answer. Only the rehearsal can supply this extra track.
    const name = plan && !hot && model.jobs[pick.id]?.title;
    if (!option && !name) return;
    const target = option?.role ?? 'RB';
    return { primaryId: primary.id, targetId: pick.id, keyId: key?.id, readAt, release,
      aim: pick.aim, arrival: pick.arrival, hot, reason: reason + ' · ' + target + ' ' + (name || option!.name) };
  };
  if (hot) {
    const target = find(play.hot!.playerId);
    const threat = defense.defenders.find(d => d.id === free[0])!;
    if (!target) return;
    return finish(target, target, threat, threat.role + ' comes free. Use the hot answer.');
  }
  if (read.kind === 'coach') {
    const order = read.orderedIds.map(find).filter((w): w is Window => !!w);
    if (!order.length || order.length !== read.orderedIds.length) return;
    const pick = progression(order);
    return finish(order[0], pick, order[0].key, pick === order[0] ?
      'Start with the coach’s first read.' : 'The first window is tight. Work through the coach’s order.');
  }

  const install = passOptions(play).choices.find(o => o.call.id === play.install?.id);
  if (!install) return;
  // Resolve outside-in from the actual formation. In Trips, three is the
  // innermost strong receiver, while Doubles uses the opposite outside receiver.
  const [one, two, three, four] = install.receivers.map(p => find(p.id));
  if (!one || !two || !three || !four) return;
  const sign = play.formation.strength === 'right' ? 1 : -1;
  const man = shell === 'cover-0' || shell === 'cover-1';
  const byRole = (role: string) => coverage.find(d => d.role === role);
  const corner = byRole('CB-S');
  const flat = byRole(shell === 'cover-2' ? 'CB-S' : shell === 'cover-4' ? 'SAM' : 'SS');
  const outside = (p: Yards) => sign * p.x;
  const widening = !!flat && outside(flat.at) > outside(flat.before) + .3;

  switch (install.call.id) {
    case 'slant-flat': {
      const keys = slantFlatKeys(shell);
      const key = byRole(keys.key);
      const help = keys.help && byRole(keys.help);
      // Picking up the blitz does not replace a vacated coverage assignment.
      // A current hot answer or coach progression has already been handled above.
      if (!key || (keys.help && !help)) return;
      const inside = man
        ? outside(key.at) > outside(one.aim)
        : widening && outside(key.at) >= outside(one.aim) - 1;
      if (plan) {
        const open = (w:Window) => w.room >= 1.35 && w.separation >= .95;
        const rb = play.players.find(p=>p.role==='RB');
        const outlet = rb && plan.protection!=='full_slide_no_rb_checkdown' ? find(rb.id) : undefined;
        const lion = plan.twoHigh && plan.answer==='switch_to_lion_side_vs_2high';
        // The wall is a specific teaching reaction, not a universal quarters rule.
        // Measure its actual leverage relative to the lane at this read time.
        const wall = plan.twoHigh ? byRole(shell==='cover-2'?'SAM':'SS') : help;
        const walled = !!wall && distance(wall.at,one.aim)<2.35;
        const slant = open(one) && !walled;
        const cue = 'Key '+key.role+'. '+(wall?'Check '+(shell==='cover-4'?'MIKE and ':'')+wall.role+' inside. ':'');
        if(plan.needsOutlet && !(slant && inside)) {
          onHold?.(cue+'The staff outlet is unavailable. Protect the ball and confirm a replacement.');
          return;
        }
        if (!lion && slant && (inside || !open(two))) return finish(one,one,key,cue+'The slant has space.');
        if (!lion && slant && open(two)) return finish(one,two,key,cue+'Take the open flat.');
        const fallback = 'The slant window is closed. ';
        let options: Window[] = [];
        let reason = fallback;
        if (lion && plan.lion) {
          options=[four,three];
          reason='Two high. Work the double slants on the Lion side.';
        } else if(plan.answer==='reset_backside_slant_flat' && !plan.lion) {
          options=[three,four];
          reason+='Reset to the weak pair.';
        } else if(plan.answer==='checkdown_to_rb') {
          options=outlet?[outlet]:[];
          reason+='The back is clear of protection.';
        } else if(plan.answer==='work_flat_or_checkdown') {
          options=outlet?[two,outlet]:[two];
          reason+='Look underneath.';
        } else if(!plan.answer || plan.answer==='switch_to_lion_side_vs_2high'&&!plan.twoHigh) {
          options=[two];
          reason+='Look at the flat.';
        }
        const pick=options.find(open);
        if(pick)return finish(one,pick,key,cue+reason);
        onHold?.(cue+(lion?'No safe Lion throw. ':fallback)+
          (plan.answer==='throwaway_protect_ball'?'Protect the ball. Check the rules before attempting a throwaway.':
            'No clear staff outlet. Keep the ball secure and review the next answer.'));
        return;
      }
      const pick = progression(inside ? [one, two] : [two, one]);
      const cue = help ? 'Key ' + key.role + '. Check ' + help.role + ' inside. ' : '';
      return finish(one, pick, key, cue + (pick === one ?
        (man ? 'Check inside separation on the slant.' : 'Check the slant window.') :
        'Check the flat outside.'));
    }
    case 'smash': {
      const squat = !!corner && corner.at.y < one.aim.y + 3 && !man;
      const pick = progression(squat ? [two, one] : [one, two]);
      return finish(one, pick, corner, pick === two ?
        'The hitch draws the corner. Check the window under the safety.' : 'Take the hitch underneath the coverage.');
    }
    case 'curl-flat': {
      const carriesFlat = !man && !!flat && (widening || outside(flat.at) > outside(one.aim) - 1);
      const pick = progression(carriesFlat ? [one, two] : [two, one]);
      return finish(man ? two : one, pick, flat, pick === one ?
        'The underneath defender widens. Hit the curl coming back.' : 'The curl has inside help. Take the flat.');
    }
    case 'stick': {
      const leverage = flat && outside(flat.at) > outside(three.aim) + 2;
      const pick = progression(!man && leverage ? [three, two, four] : [two, three, four]);
      return finish(three, pick, man ? byRole('SAM') : flat, pick === three ?
        'The overhang widens. Throw to the inside stop.' : pick === two ?
        'The inside defender squeezes the stick. Throw outside.' : 'Both frontside windows tighten. Check the backside hitch.');
    }
    case 'flood': {
      const key = man ? byRole('SAM') : flat;
      const drives = !!key && key.at.y < three.aim.y + 3 && distance(key.at, three.aim) < 4.6;
      const pick = progression(drives ? [two, three] : [three, two]);
      return finish(three, pick, key, pick === two ?
        'The low defender takes the flat. Lead the sail toward the sideline.' : 'The deeper window is capped. Take the flat underneath.');
    }
    case 'mesh': {
      const middle = byRole('MIKE');
      const deep = !man && middle && middle.at.y > two.aim.y + 3;
      const pick = progression(deep ? [two, four, one] : [four, two, one]);
      return finish(four, pick, man ? four.key : middle, pick === one ?
        'Both crossers draw help. Check the corner route.' : 'Lead the crossing receiver away from underneath help.');
    }
    case 'four-verticals': {
      const safety = byRole(shell === 'cover-3' || shell === 'cover-1' ? 'FS' : 'SS');
      const capped = safety && distance(safety.at, two.aim) < 3;
      const pick = progression(capped ? [one, two, four, three] : [two, one, four, three]);
      return finish(two, pick, man ? two.key : safety, pick === one || pick === three ?
        'The seam draws help. Look for the outside release.' : 'Check the safety’s leverage. Lead the seam upfield.');
    }
  }
}
