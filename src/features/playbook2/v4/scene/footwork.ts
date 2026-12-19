import type { Yards } from '../../../../football-core';
import { NOMINAL_SPEED_YD_PER_S } from '../../../../football-core/timelineV4';

import { runningSwing } from './capture';
import { cutResponse, recoveryHeight } from './filmMotion';

export type Foot = { at: Yards; height: number; heading: number; pitch: number; planted: boolean };
export type FootPose = {
  hip: number; left: Foot; right: Foot; swing: number; effort: number;
  /** Distinguish a protected passer and a scanning back from an exchange. */
  pass?: 'drop' | 'set' | 'scan' | 'route' | 'rush';
  /** The player is already moving into the snap, or resetting from a shift. */
  approach?: boolean;
  /** Signed transfer toward the supporting leg. +1 is the right foot. */
  transfer?: number;
  /** Load response already applied to hip height, in yards. */
  compression?: number;
  /** Distance (yards) since starting and until the next stationary hold. */
  travel?: { into: number; remaining: number };
  /** Left contact = 0, right = .5. Weight is zero on a stop, shuffle or loaded turn. */
  cycle: number;
  runWeight: number;
  /** Has a moving track, including its initial and final holds. */
  moving: boolean;
  /** Positive on a rightward bend. */
  bank: number;
  /** Signed change in shoulder lead as the runner crosses a plant. */
  counter?: number;
  /** Outside at alignment, independent of crossing the middle of the field. */
  outside: number;
};
type Body = { at: Yards; heading: number };

// No pressure data are measured. Show direction, never load percentages.
export function balanceCue(feet: FootPose) {
  const airborne = !feet.left.planted && !feet.right.planted;
  const shift = airborne ? 0 : Math.max(-1,Math.min(1,feet.transfer ?? 0));
  const label = airborne ? 'In flight' : shift < -.12 ? 'Shift left' : shift > .12 ? 'Shift right' : 'Centered';
  return { label, airborne, shift };
}

type Point = Body & { s: number; beat: number; width: number; forward: number; lift: number; elapsed:number };
type Contact = { point: Point; foot: Foot; enter: number; leave: number; start: number; stop: number; bend?:Yards };
type Side = -1 | 1;
const GROUND = .094;
const REACH = .837;
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, u: number) => a + (b - a) * u;
const smooth = (x: number) => { const t = clamp(x); return t * t * (3 - 2 * t); };
const turn = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const offset = ({ at, heading }: Body, right: number, forward: number): Yards => ({
  x: at.x + right * Math.cos(heading) + forward * Math.sin(heading),
  y: at.y - right * Math.sin(heading) + forward * Math.cos(heading),
});
const span = (a: Yards, b: Yards) => Math.hypot(a.x - b.x, a.y - b.y);

// Find a path interval by arc length, never by the nearest spatial point.
// Returning over the same ground must not rewind a runner's stride.
function floorIndex<T>(items: T[], value: number, key: (item: T) => number) {
  let low = 0, high = items.length;
  while (low + 1 < high) {
    const mid = (low + high) >>> 1;
    if (key(items[mid]) <= value) low = mid; else high = mid;
  }
  return low;
}

function plant(p: Point, sign: Side, enter: number, leave: number): Contact {
  const at = offset(p, sign * p.width, p.forward);
  return {
    point: p, enter, leave, start: 0, stop: 0,
    foot: { at, heading: p.heading + sign * .09, height: GROUND, pitch: 0, planted: true },
  };
}

// A short lineman's recovery needs a brief push and catch with nearly
// constant travel in between. Integrate a trapezoidal velocity profile so
// both endpoints still have zero velocity, without the mid-step whip.
function drive(u: number) {
  const ramp = .205;
  if (u < ramp) return .5 * u * u / (ramp * (1 - ramp));
  if (u > 1 - ramp) return 1 - .5 * (1 - u) ** 2 / (ramp * (1 - ramp));
  return (u - .5 * ramp) / (1 - ramp);
}

// A foot in flight has its own clock. The body's velocity can change
// sharply during a defensive read or route break. Map each distance
// landmark to its moving time, excluding holds, before interpolation.
function onPath(path: Point[], s: number) {
  const j = floorIndex(path, s, p => p.s);
  const a = path[j], b = path[j + 1] ?? a;
  const v = b.s > a.s ? (s - a.s)/(b.s - a.s) : 0;
  return { a,b,v,elapsed:mix(a.elapsed,b.elapsed,v) };
}

function schedule(path: Point[], contacts: Contact[], maxFlight = Infinity) {
  for (let i=0; i<contacts.length; i++) {
    const old = contacts[i], next = contacts[i+1];
    old.start = onPath(path,old.enter).elapsed;
    old.stop = onPath(path,old.leave).elapsed;
    if (!next) continue;
    // The pocket can yield a few inches over a full second. Keep the
    // boot planted through that pressure, then re-seat it with a short
    // recovery instead of suspending it in the air for the whole drift.
    const land = onPath(path,next.enter).elapsed;
    const support = i && Number.isFinite(maxFlight) ? Math.min(.034,(land-old.start)*.14) : 0;
    const push = Math.max(old.start+support,land-maxFlight);
    if (push > old.stop) {
      const i = floorIndex(path,push,p=>p.elapsed);
      const a = path[i], b = path[i+1];
      old.leave = Math.min(old.leave+.29, mix(a.s,b.s,(push-a.elapsed)/(b.elapsed-a.elapsed)));
      old.stop = onPath(path,old.leave).elapsed;
    }
    // Round only the recovering boot's path at a hard vertex, using
    // the midpoint of the real stem as a quadratic guide. Grounded feet
    // and the authored body track remain exactly where the coach put them.
    const {a,b,v} = onPath(path,(old.point.s + next.point.s)*.5);
    const deviation = (key: 'x'|'y') =>
      mix(a.at[key],b.at[key],v) - (old.point.at[key]+next.point.at[key])*.5;
    old.bend = {x:deviation('x'),y:deviation('y')};
  }
}

// Smooth upper bound with a short quadratic join. A hard reach clamp
// creates a velocity jump when the swinging foot passes the limit.
function ceiling(x:number, limit:number, margin:number) {
  const d = x-limit;
  return d < -margin ? x : d > margin ? limit : x - (d+margin)**2 / (4*margin);
}

// Peak support just before midstance, followed by extension into push-off.
// Initial and held poses have no landing impulse.
function pressure(contact: Contact, elapsed:number) {
  if (contact.start===0 || contact.stop<=contact.start) return 0;
  const length = contact.stop-contact.start;
  const u = (elapsed-contact.start)/length;
  return smooth(u/.43)*smooth((1-u)/.57)*smooth(length/.12);
}

function recover(contacts: Contact[], i:number, s: number, elapsed:number, socket: Yards, runWeight: number, openStride:boolean): Foot {
  const old = contacts[i], next = contacts[i + 1];
  if (!next || s <= old.leave) return old.foot;

  // Move along the actual bent path between plants. Smooth the offset separately
  // so the foot has zero speed at touchdown, including when scrubbing backwards.
  const flight = next.start-old.stop;
  const u = clamp((elapsed-old.stop) / Math.max(1e-8,flight));
  const recorded = runWeight > 0 ? runningSwing(u) : undefined;
  // The plant targets are authoritative. Retarget a normalized swing inside
  // them and ease out of capture for start, plant, shuffle and recovery.
  // Don't squeeze the pitch and vertical arc of a full running step
  // into a brief first release or final gather.
  // When the endpoints face different directions, a straight sprint arc
  // would disappear halfway through the swing. Fade the entire step.
  const angleChange = Math.abs(turn(next.point.heading - old.point.heading));
  const stride = runWeight * smooth((flight-.13)/.18) * (1-smooth((angleChange-.08)/.72));
  const weight = stride * smooth(u/.15)*smooth((1-u)/.15);
  const shallow = Math.max(old.point.lift, next.point.lift) < .10;
  // Ease the first short release out of the stance over a longer ramp.
  // A full stride can tolerate the faster rise toward the first apex.
  const first = old.stop===0 && next.point.lift>.13 && flight<.22;
  const launch = first ? mix(smooth(u),u*u*u*(10-15*u+6*u*u),.58) : smooth(u);
  const push = shallow ? drive(u) : launch;
  const advance = recorded ? mix(push,clamp(recorded.progress),weight) : push;
  // Let a trailing cleat rock onto its toe before it comes through.
  // Very short, flat shuffles need almost the whole interval to travel.
  const k = advance * mix(1,smooth((u-.06)/.16),stride);
  const axis = (key: 'x' | 'y') => mix(old.foot.at[key],next.foot.at[key],k)
    + 3.2*k*(1-k)*(old.bend?.[key] ?? 0);
  let at = { x:axis('x'), y:axis('y') };
  const travel = next.point.s - old.point.s;
  const lift = Math.min(.25 * travel, .72*flight, (old.point.lift + next.point.lift) * .5);
  const arc = Math.sin(Math.PI * u) ** 2 * (first ? 1 : 1.24 - .48 * u);
  // The football drills show a quicker heel recovery than the CMU run.
  // Keep the original pivot during release and the settled touchdown.
  const observed = recorded ? mix(clamp(recorded.height),recoveryHeight(u),.68) : arc;
  // Give a free-running leg room to fold beneath the hip. Keep the short
  // step cap through the first toe roll, jogs and changes of direction.
  const room = Math.max(0,Math.min(.36,1.19*flight,.24*travel)-lift);
  const high = openStride ? room * smooth((lift-.16)/.06) * stride * Math.sin(u*Math.PI)**2 : 0;
  const baseRise = lift * mix(arc,observed,weight);
  const rise = baseRise + high;
  // Heel lifts first. Keep the toe above ground, unload the ankle at
  // maximum knee flexion and flatten just before accepting body weight.
  const swingPitch = baseRise * (u * 5.9 - 4.55);
  // The source ankle pitch changes rapidly between marker samples.
  // Filter around the current phase, never from the previous display
  // frame, so forward and backward seeks produce identical toe angles.
  const capturedPitch = recorded && weight > 0 ?
    .5*recorded.pitch + .25*(runningSwing(u-.042).pitch + runningSwing(u+.042).pitch) : 0;
  const angle = mix(swingPitch,capturedPitch,weight*clamp(lift/.25));
  // Conservative toe/heel envelopes in yards. A smooth saturation avoids
  // the vertical slope of asin when the heel approaches maximum height.
  const limit = baseRise / (angle < 0 ? .24 : .10);
  const pitch = limit > 0 ? Math.sign(angle)*ceiling(Math.abs(angle),limit,.25*limit) : 0;
  const heading = old.foot.heading + turn(next.foot.heading - old.foot.heading) * k;
  // As the heel rolls up, keep the front stud under the toe until the
  // foot leaves the turf. Release that pivot before the ankle passes.
  const pivot = (1-smooth((u-.10)/.25)) * (.194*(1-Math.cos(pitch)) - GROUND*Math.sin(pitch));
  at = offset({at,heading},0,pivot);
  const horizontal = span(at,socket);
  if (horizontal > .56) {
    const ratio = ceiling(horizontal,.63,.07)/horizontal;
    at = {x:mix(socket.x,at.x,ratio),y:mix(socket.y,at.y,ratio)};
  }
  return {
    at, height: GROUND + rise, heading, pitch, planted:false,
  };
}

// Reserve a lateral lane for each cleat as a shuffle changes direction.
// Adjust a planned receiving contact once, never a planted boot at draw time.
function separatePlants(left: Contact[], right: Contact[]) {
  let l = 0, r = 0;
  while (l < left.length-1 || r < right.length-1) {
    if (r+1===right.length || (l+1<left.length && left[l+1].enter < right[r+1].enter)) l++;
    else r++;
    const a = left[l].foot, b = right[r].foot;
    if (span(a.at,b.at) > .48) continue;
    const heading = a.heading + .5*turn(b.heading-a.heading);
    const x = Math.cos(heading), y = -Math.sin(heading);
    const lane = (b.at.x-a.at.x)*x + (b.at.y-a.at.y)*y;
    const shift = clamp((.218-lane)/(l&&r ? 2 : 1),0,.14);
    if (l) { a.at.x -= shift*x; a.at.y -= shift*y; }
    if (r) { b.at.x += shift*x; b.at.y += shift*y; }
  }
}

// Re-seat a short base after initial pad contact. Each side has a separate
// support interval, tied to the weight transfer in blockLoad. Movement stops
// after two short drives and one recovery. The opposing boot bears the load.
function braceStep(foot: Foot, elapsed: number, phase: number, sign: Side, attack: boolean): Foot {
  const step = elapsed*4.7 + phase;
  const n = Math.floor(step);
  if (n<0) return foot;
  const lift = (attack ? .057 : .043)*(n===0 ? 1 : .82);
  const change = attack ? .102 : -.073;
  const u = clamp((step-n-.12)/.76);
  const moving = n<3 && n%2===0 && u>0 && u<1;
  const weight = n===0 ? smooth(u) : n===1 ? 1 : n===2 ? 1-smooth(u) : 0;
  if (!weight && !moving) return foot;
  // The trailing heel leads the short drive, then drops before the
  // toes. Re-seating after contact uses a shallower recovery step.
  const rise = moving ? Math.sin(u*Math.PI)**2*lift*(1.2-.4*u) : 0;
  const pitch = rise*(u*4.9-4.08);
  const roll = (1-smooth(u/.58)) * (.194*(1-Math.cos(pitch))-GROUND*Math.sin(pitch));
  return {
    at: offset(foot,sign*.023*weight,change*weight+roll), planted: !moving,
    height: GROUND+rise, pitch,
    heading:foot.heading+sign*.076*weight,
  };
}

// Treat the leg as two links with a small extension reserve for the knee.
// Lower the pelvis instead of dragging a planted ankle into range.
const heightLimit = (socket: Yards, foot: Foot) =>
  foot.height + Math.sqrt(Math.max(0, REACH ** 2 - span(socket, foot.at) ** 2));

/**
 * Presentation-only gait. The canonical sampler supplies every body position.
 * Rest and contact are absolute field positions. Nothing depends on the last
 * displayed frame, playback rate, or the order in which timestamps are read.
 */
export function buildFootwork(sample: (t: number) => Body, duration: number, role: string, engaged = false,
  routeBreaks?: readonly number[], pass?: FootPose['pass'], live = false): (t: number) => FootPose {
  const line = /^(LT|LG|C|RG|RT|DE-S|DE-W|DT-S|DT-W|NG-S|NG-W|NT)$/.test(role);
  const defender = /^(SAM|MIKE|WILL|NICKEL|JACK|CB-S|CB-W|SS|FS)$/.test(role);
  const guard = role === 'LG' || role === 'RG';
  const backer = /^(MIKE|WILL|SAM|JACK)$/.test(role);
  const rest = role === 'C' ? .63 : line ? .676 : role === 'QB' ? .823 : backer ? .738 : .768;
  const width = line ? .268 : defender || pass === 'scan' ? .234 : role === 'QB' ? .203 : .173;
  const end = Number.isFinite(duration) ? Math.max(0, duration) : 0;
  const stride = Math.max(1, Math.ceil(end / 200));
  const count = Math.ceil(end * 60 / stride);
  const lengths = new Float64Array(count + 1);
  const start: Point = { ...sample(0), s: 0, beat: 0, width, forward: line ? -.09 : -.03, lift: .078, elapsed:0 };
  // Track the actual turn through a reception even when the player pivots
  // in place. Arc length alone cannot distinguish opposite sides of a hold.
  const headings=live ? new Float64Array(count+1) : undefined;
  if(headings) headings[0]=start.heading;
  const path: Point[] = [start];
  // Align a loaded stance over a staggered base. The outside leg trails
  // on the edges. A center keeps room between the boots for the snap.
  const outside = pass !== 'drop' && start.at.x * Math.cos(start.heading) < 0 ? -1 : 1;
  const stagger = role === 'C' ? 0 : guard ? .062 : line ? .111 : role === 'QB' ? .051 :
    defender ? (backer ? .067 : .104) : role === 'RB' ? .079 : .132;
  function stance(point: Point, side: Side, scale = 1) {
    return { ...point, forward: point.forward - side * outside * stagger * scale };
  }
  const feet = { left: [plant(stance(start,-1), -1, 0, 0)], right: [plant(stance(start,1), 1, 0, 0)] };
  const runs: { start: number; stop: number }[] = [];
  const beats: Point[] = [start];
  const breaks: number[] = routeBreaks ? [...routeBreaks] : [];
  let moving = false;
  let firstMove = end, lastMove = 0;
  // Deterministic variation separates the cadence of players on parallel
  // routes while preserving the yard positions and the play clock.
  const style = [...role].reduce((h,c)=>(h*31+c.charCodeAt(0))%17,0)/16;
  const tempo = .955 + .09 * style;
  const cadence = ((role.charCodeAt(0) || 0)*7)%19 / 18;
  // A coverage defender running to the catch needs a flight phase on a
  // long stride. Keeping both boots down past mid-stride collapses the hips.
  const grounded = line || (defender && !live) || role === 'QB' || pass === 'scan';
  const strikes: { s: number; side: Side }[] = [];

  // Integrate desired cadence against actual displacement. A short lateral
  // shuffle has a wider base and a smaller reach than a forward sprint.
  for (let i = 1; i <= count; i++) {
    const t = Math.min(end, i * stride / 60);
    const body = sample(t);
    if(headings) headings[i]=headings[i-1]+turn(body.heading-headings[i-1]);
    const last = path[path.length - 1];
    const ds = span(body.at, last.at);
    lengths[i] = last.s;
    if (ds < 1e-6) { moving = false; continue; }
    if (!moving) runs.push({ start: path.length - 1, stop: path.length });
    const run = runs[runs.length - 1];
    run.stop = path.length;
    if (!lastMove) firstMove = (i - 1) * stride / 60;
    lastMove = t;
    moving = true;
    const speed = ds / Math.max(1e-6, t - (i - 1) * stride / 60);
    const angle = Math.atan2(body.at.x - last.at.x, body.at.y - last.at.y) - body.heading;
    const lateral = Math.abs(Math.sin(angle));
    const back = Math.cos(angle) < -.52;
    const shuffle = lateral > .70;
    const limit = shuffle ? .48 : line ? .74 : back ? .72 : 1.34;
    const step = clamp(tempo * speed / (line || shuffle ? 4.7 : back ? 4.3 : 3.5 + speed * .17), .19, limit);
    const point: Point = {
      ...body, s: last.s + ds, beat: last.beat + ds / step, elapsed:last.elapsed+t-(i-1)*stride/60,
      width: shuffle ? .319 : line ? .226 : back ? .19 : .153,
      forward: back ? -.025 : line ? -.045 : 0,
      lift: shuffle ? .077 : line ? .085 : back ? .12 : clamp(.055 + speed * .034, .09, .261),
    };
    path.push(point);
    lengths[i] = point.s;
  }
  if (path.length === 1) {
    const pose = { left: feet.left[0].foot, right: feet.right[0].foot, hip: rest, effort: 0, swing: 0, moving: false, bank: 0, outside, cycle: 0, runWeight: 0, transfer:0, compression:0, pass };
    return () => pose;
  }

  // Separate the downhill hitch from the end of the drop. Likewise,
  // complete both steps of the initial pass set before yielding to a
  // slow bull rush. A flat point in the path may already separate them.
  if (pass==='drop' || pass==='set') {
    for (let i=runs.length-1; i>=0; i--) {
      const {start,stop}=runs[i];
      let cut=start;
      for (let j=start+1;j<stop;j++) {
        const a=path[j],b=path[j+1];
        if (pass==='drop' && a.at.y<path[cut].at.y) cut=j;
        if (pass==='set' && a.elapsed-path[start].elapsed>.45 &&
          a.s-path[start].s>.4 && b.s-a.s < .62*(b.elapsed-a.elapsed)) {
          cut=j;
          break;
        }
      }
      if (cut>start && path[stop].s-path[cut].s>.045)
        runs.splice(i,1,{start,stop:cut},{start:cut,stop});
    }
  }
  for (const { start: from, stop } of runs) {
    const first = path[from], last = path[stop];
    const travel = last.s - first.s;
    if (pass === 'drop' || pass === 'set' || pass === 'scan') {
      // A quick shotgun set gets one rear plant and a gather. A deeper
      // drop adds a compact pair in front of that plant. Both directions
      // keep a right-handed passer. Protectors kick with the outside boot
      // against width and post with the near foot against an inside move.
      const drop = pass === 'drop';
      const hitch = drop && last.at.y>first.at.y;
      const point = (s:number):Point => {
        const {a,b,v,elapsed} = onPath(path,s);
        return {
          ...a,s,elapsed,heading:a.heading+turn(b.heading-a.heading)*v,
          at:{x:mix(a.at.x,b.at.x,v),y:mix(a.at.y,b.at.y,v)},
          forward:drop ? 0 : -.035, width, lift:drop ? .108 : pass === 'scan' ? .076 : .059,
        };
      };
      const lateral = (a:Point,b:Point) =>
        (b.at.x-a.at.x)*Math.cos(a.heading)-(b.at.y-a.at.y)*Math.sin(a.heading);
      // A passer following the play walks forward more slowly than he
      // drops. Replant the back foot before the moving hip outruns it.
      const cycles = live && hitch ? Math.max(1,Math.ceil(travel/.54),Math.ceil((last.elapsed-first.elapsed)/.82)) :
        drop ? Math.ceil(travel/.97) :
        Math.max(1,Math.ceil(travel/.71),Math.ceil(Math.abs(lateral(first,last))/.44),
          Math.ceil((last.elapsed-first.elapsed)/.73));
      for(let i=0; i<cycles; i++) {
        const begin = first.s + travel*i/cycles, end = first.s + travel*(i+1)/cycles;
        const to = point(end), across = lateral(point(begin),to);
        const side:Side = drop ? hitch ? -1 : 1 : Math.abs(across) < .06 ? outside : across < 0 ? -1 : 1;
        const kick = side===1 ? feet.right : feet.left;
        const slide = side===1 ? feet.left : feet.right;
        const meet = mix(begin,end,drop ? .55 : .49);
        const trail = side===1 ? -1 : 1;
        const stagger = drop ? 1.62 : pass==='scan' ? .66 : 1;
        // Advance the kick and follow with the post. Both land relative
        // to the same body mark, with a brief double-support window.
        slide[slide.length-1].leave = meet + .023*(end-begin);
        kick.push(plant(stance(to,side,stagger),side,meet,end));
        slide.push(plant(stance(to,trail,stagger),trail,end,end));
        beats.push(point(meet),to);
        strikes.push({s:meet,side},{s:end,side:trail});
      }
      continue;
    }
    const steps = Math.max(2, Math.round(last.beat - first.beat));
    const gap = (last.beat - first.beat) / steps;
    const ahead = path[Math.min(from + 3, stop)];
    const right = (ahead.at.x - first.at.x) * Math.cos(first.heading) - (ahead.at.y - first.at.y) * Math.sin(first.heading);
    let lead: Side = Math.abs(right) < 1e-6 ? outside : right > 0 ? 1 : -1;
    const cuts = new Map<number, Point>();
    let openStep = 0;

    // Put the outside foot down at a route break. Line play instead leads
    // with the play-side foot on the short opening step.
    if (!line) {
      for (let i = from + 1; i < stop; i++) {
        const prev = path[i - 1], p = path[i], next = path[i + 1];
        const angle = turn(Math.atan2(next.at.x - p.at.x, next.at.y - p.at.y) -
          Math.atan2(p.at.x - prev.at.x, p.at.y - prev.at.y));
        if (Math.abs(angle) < .48) continue;
        const n = Math.round((p.beat - first.beat) / gap);
        if (n < 1 || n >= steps || cuts.has(n)) continue;
        if (cuts.size === 0 && !defender && role !== 'QB') {
          const wanted = (n % 2 ? -1 : 1) * Math.sign(angle) as Side;
          // A lateral launch requires the step-side boot first. Changing
          // lead here just to fit a later turn would cross the ankles.
          if (Math.abs(right) < .45 * span(ahead.at,first.at)) lead = wanted;
          else if (wanted !== lead && n>=3) openStep = n;
        }
        cuts.set(n, p);
        if (!grounded && !routeBreaks) breaks.push(p.s);
      }
    }
    const points = [first];
    for (let j = 1; j < steps; j++) {
      // When a lateral release and the first outside plant would use
      // the same foot twice, spread one fewer approach step over the stem.
      if (j===openStep-1) continue;
      // Equal-length parallel routes otherwise make the whole receiving
      // corps run in lockstep even after adjusting the desired cadence.
      const release = !grounded && cuts.size===0 && steps>=4 ? (cadence-.5)*.23 : 0;
      const beat = first.beat + gap * (j<openStep ? j*openStep/(openStep-1) : j+release);
      const index = floorIndex(path, beat, p => p.beat);
      const a = path[index], b = path[index + 1];
      const k = (beat - a.beat) / (b.beat - a.beat);
      points.push(cuts.get(j) ?? {
        ...a, s: mix(a.s, b.s, k), heading: a.heading + turn(b.heading - a.heading) * k,
        at: { x: mix(a.at.x, b.at.x, k), y: mix(a.at.y, b.at.y, k) },
      });
    }
    const settle = { ...last, width, forward: line ? -.115 : -.03 };
    const endPose = (side: Side) => stance(settle,side, line ? 1.14 : .67);
    points.push(settle);
    for (let j = 1; j < points.length; j++) beats.push(points[j]);
    const leadFeet = lead === 1 ? feet.right : feet.left;
    const other = lead === 1 ? feet.left : feet.right;
    // A tiny exchange adjustment needs only a lead step and a gather.
    if (travel <= .45) {
      other[other.length - 1].leave = first.s + travel * .48;
      leadFeet.push(plant(endPose(lead), lead, first.s + travel * .48, last.s));
      const trail = lead === 1 ? -1 : 1;
      other.push(plant(endPose(trail), trail, last.s, last.s));
      continue;
    }
    const firstStep = points[1].s - first.s;
    const landingStep = points.length-1;
    const turns = new Set(cuts.values());
    other[other.length - 1].leave = first.s + (grounded ? .515*firstStep : Math.min(.30,.54*firstStep));
    for (let j = 1; j < landingStep; j++) {
      const p = points[j];
      const side: Side = j % 2 ? lead : lead === 1 ? -1 : 1;
      const incoming = p.s - points[j-1].s, outgoing = points[j+1].s - p.s;
      // A walking/shuffling athlete cannot have a flight phase. Allocate
      // shared support at each handover, even on a speed change.
      const radius = turns.has(p) ? .21 : .30;
      const enter = p.s - (grounded ? .505*incoming : Math.min(radius,.52*incoming));
      const leave = p.s + (grounded ? .505*outgoing : Math.min(radius,.52*outgoing));
      const list = side === 1 ? feet.right : feet.left;
      list.push(plant(p, side, enter, leave));
      strikes.push({s:enter,side});
    }
    // The final step receives the load first; gather the other boot
    // behind it. Two simultaneous arrivals look like a standing jump.
    const final: Side = landingStep%2 ? lead : lead===1 ? -1 : 1;
    const gapToEnd = last.s - points[landingStep-1].s;
    const landing = last.s - (grounded ? .505*gapToEnd : Math.min(.30,.52*gapToEnd));
    for (const foot of [-1,1] as const) {
      const plantAt = endPose(foot);
      if (!grounded) plantAt.forward += foot===final ? -.08 : .08;
      const list = foot===1 ? feet.right : feet.left;
      list.push(plant(plantAt, foot, foot===final ? landing : last.s,last.s));
    }
    strikes.push({s:landing,side:final});
  }

  if (grounded) separatePlants(feet.left,feet.right);
  const maxFlight = pass === 'set' || pass === 'rush' ? .212 : pass === 'scan' || pass === 'drop' ? .255 : Infinity;
  schedule(path,feet.left,maxFlight);
  schedule(path,feet.right,maxFlight);
  const front = role==='C' || guard || role==='LT' || role==='RT';
  const firstReset: Side = role==='C'||guard ? 1 : -1;
  const bracePhase = Math.min(0, (lastMove-.55)*4.7 + (front ? 0 : .76/Math.PI) - 1 + .13*(style-.5));
  function headingAt(s: number) {
    const i = floorIndex(path, s, p => p.s);
    const a = path[i], b = path[i + 1];
    if (!b || s <= a.s) return a.heading;
    return a.heading + turn(b.heading - a.heading) * ((s - a.s) / (b.s - a.s));
  }
  function liveHeading(track:Float64Array,t:number){
    if(t<=0)return track[0];
    if(t>=end)return track[count];
    const i=Math.min(count-1,Math.floor(t*60/stride));
    const a=i*stride/60,b=Math.min(end,(i+1)*stride/60);
    return mix(track[i],track[i+1],(t-a)/(b-a));
  }

  return cursor => {
    const time = clamp(Number.isFinite(cursor) ? cursor : 0, 0, end);
    const index = Math.min(count - 1, Math.floor(time * 60 / stride));
    const a = index * stride / 60;
    const k = time >= end ? 1 : clamp((time - a) / (Math.min(end, (index + 1) * stride / 60) - a));
    const s = mix(lengths[index], lengths[index + 1], k);
    const body = sample(time);
    const l = offset(body, -.145, 0), r = offset(body, .145, 0);
    const run = runs[floorIndex(runs, s, section => path[section.start].s)];
    const into = s-path[run.start].s, remaining = path[run.stop].s-s;
    const margin = Math.min(into,remaining);
    // Short adjustments (especially the QB catch step) can be shorter
    // than the two easing windows. Blend both instead of switching sides
    // at the midpoint and reversing hip velocity in a single frame.
    const effort = smooth(into/.33)*smooth(remaining/.33);
    const n = floorIndex(beats, s, point => point.s);
    const next = beats[n + 1];
    const phase = next ? (s - beats[n].s) / (next.s - beats[n].s) : 0;
    const bounce = Math.sin(Math.PI * phase) ** 2 * Math.min(.062, beats[n].lift * .21);
    const ready = role === 'C' ? mix(rest, .675, smooth(s / .42)) : rest;
    const nominal = mix(ready, line ? .662 : defender ? .742 : .77, effort) + bounce * effort;
    const turning = headings ? liveHeading(headings,time+.11)-liveHeading(headings,time-.11)
      : turn(headingAt(s + .68) - headingAt(s - .68));
    const straight = 1 - smooth((Math.abs(turning) - .09)/.80);
    const lift = next ? mix(beats[n].lift,next.lift,phase) : 0;
    const runWeight = grounded ? 0 : straight * smooth(margin / .95) * smooth((lift-.12)/.105);
    const strike = floorIndex(strikes,s,c=>c.s);
    const contact = strikes[strike], upcoming = strikes[strike+1];
    const fraction = contact && s<contact.s ? s/contact.s-1 :
      contact && upcoming ? clamp((s-contact.s)/(upcoming.s-contact.s)) : 0;
    const cycle = contact ? (1 + (contact.side===1 ? .5 : 0) + .5*fraction)%1 : 0;
    const reach = !pass && role==='QB' && runs.length===1 && path[path.length-1].s<=.45 ?
      path[path.length-1].s*clamp((time-firstMove)/Math.max(.22,lastMove-firstMove)) : s;
    const elapsed = onPath(path,reach).elapsed;
    const li = floorIndex(feet.left,reach,c=>c.enter), ri = floorIndex(feet.right,reach,c=>c.enter);
    const openStride = (role!=='RB' || pass === 'route') && !grounded;
    let left = recover(feet.left,li,reach,elapsed,l,runWeight,openStride);
    let right = recover(feet.right,ri,reach,elapsed,r,runWeight,openStride);
    let load = 0;
    if (line && engaged && time>lastMove && end-lastMove>.8) {
      left = braceStep(left,time-lastMove,bracePhase-(firstReset===1?1:0),-1,front);
      right = braceStep(right,time-lastMove,bracePhase-(firstReset===-1?1:0),1,front);
      load = .19*(left.height+right.height-2*GROUND);
    }
    // The lift differential carries weight across a flight interval. The
    // stance pulse adds load to the receiving leg, including the last
    // gather. A defensive drive reset only leans over the supporting boot.
    const lp = pressure(feet.left[li],elapsed), rp = pressure(feet.right[ri],elapsed);
    const balance = (left.height-right.height)/(.058+.36*(left.height+right.height-2*GROUND));
    const transfer = .68*Math.tanh(balance) + .32*(rp-lp);
    const cut = grounded ? 0 : smooth((Math.abs(turning)-.18)/1.24)*effort;
    const forward = (right.at.x - left.at.x) * Math.sin(body.heading) + (right.at.y - left.at.y) * Math.cos(body.heading);
    // Anticipate a bend from the path, then bank back out of it, with no
    // dependency on playback direction or a prior frame. Positive = right cut.
    const bank = grounded ? 0 :
      clamp(turning*.65,-1,1) * effort;
    let counter = 0, drop = 0;
    if (bank && breaks.length) {
      const routeDistance = routeBreaks ? time*NOMINAL_SPEED_YD_PER_S : s;
      const i = floorIndex(breaks,routeDistance,x=>x);
      const response = cutResponse(routeDistance-breaks[i], bank);
      counter = response.turn;
      drop = response.drop;
      // A short double move can overlap two plant windows. Crossfade from
      // one vertex to the next instead of changing targets at the midpoint.
      const nextBreak = breaks[i+1];
      if (nextBreak!==undefined && routeDistance>nextBreak-1.2) {
        const begin=Math.max(breaks[i],nextBreak-1.2);
        const end=Math.min(breaks[i]+1.2,nextBreak);
        const f=end>begin ? smooth((routeDistance-begin)/(end-begin)) : 1;
        const nextCue=cutResponse(routeDistance-nextBreak,bank);
        counter=mix(counter,nextCue.turn,f);
        drop=mix(drop,nextCue.drop,f);
      }
    }
    const compression = load + (grounded ? .008 : .016)*(lp+rp) + .038*cut + .051*drop;
    const limit = ceiling(heightLimit(l,left),heightLimit(r,right),.045);
    // Reach toward a straighter supporting leg on the stem of the route.
    // Both ankle limits still constrain the hips through push-off.
    const extension = openStride ? smooth(margin/1.30)*smooth((lift-.12)/.105) : 0;
    const hip = ceiling(nominal+.075*extension-compression,limit,(line ? .012 : .056)+.06*extension);
    return { hip, left, right, cycle, runWeight, swing: clamp(forward / .78, -1, 1) * effort,
      effort, moving:true, bank, outside, transfer, compression, counter, travel:{into, remaining}, pass };
  };
}
