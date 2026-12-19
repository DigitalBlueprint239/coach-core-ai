import type { PlayDocV4, Yards } from '../../../../football-core';
import { gapKind } from '../../../../football-core/gapIdentity';
import { FIELD_PROFILES } from '../../../../football-core/playDocumentV4';

import type { TeachingMotion } from '../../../../football-core/teachingMotion';
import type { Rehearsal } from '../../../../football-core/zoneRehearsal';
import { CLIMB_START } from '../../../../football-core/zoneCalls';
import { broadcast, finishBounds, passerGaze } from './broadcast';

export type View = 'coach' | 'top' | 'end' | 'side' | 'follow' | 'qb' | 'exchange' | 'line' | 'receiver' | 'feet' | 'player' | 'broadcast' | 'contact';
export type Frame = {
  play: PlayDocV4;
  pair?: { kind: import('./pairSignals').Rep; flip:boolean; a:Yards; b:Yards; actors?:ReturnType<typeof import('./duel').duel> };
  positions: Record<string, Yards>;
  paths: Record<string, Yards[]>;
  ball?: Yards;
  headings: Record<string, number>;
  time: number;
  selected?: string;
  defenderFocus?: string;
  pickDefenders?: boolean;
  unitLabels?: Record<string,string>;
  camera: View;
  hidePaths: boolean;
  box?: boolean;
  model?: Rehearsal;
  motion?: TeachingMotion;
  clean?: boolean;
  isolate?: { offense: Set<string>; defense: Set<string>; showBall: boolean };
  ghost?: { at?: Yards; path?: Yards[] };
};

// One world unit per yard. +X is offense right, +Y is height, -Z is upfield.
// The ball is our origin. The editor has already fitted supported splits before the turf shifts.
export const world = ({ x, y }: Yards, height = 0) => ({ x, y: height, z: -y });
export function turf(play: Pick<PlayDocV4, 'ball' | 'fieldProfileId'>) {
  const { widthYd: width, hashFromCenterYd: hash } = FIELD_PROFILES[play.fieldProfileId];
  const x = play.ball.hash === 'middle' ? 0 : play.ball.hash === 'left' ? hash : -hash;
  return { width, hash, x };
}

export const radians = (deg: number) => deg * Math.PI / 180;
export const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(x, max));
export type Shot = { x: number; y: number; z: number; yaw: number; elevation: number; radius: number; fov: number };

// One crop in ball-relative yards drives the SVG viewBox and the first WebGL
// frame. Keep it fixed through the rep, including in an isolated assignment.
export function sheetBounds(frame: Pick<Frame, 'play'|'paths'|'model'|'isolate'|'box'|'ghost'>) {
  const { play, model, paths, isolate, ghost } = frame;
  if (isolate && isolate.offense.size > 0 && isolate.offense.size < play.players.length) {
    const focus = [
      ...(model?.finish && isolate.showBall ? [model.finish.spot] : []),
      ...play.players.filter(p => isolate.offense.has(p.id)).flatMap(p => [p.at, ...(paths[p.id] ?? []), ...(model?.preSnap?.trails[p.id] ?? [])]),
      ...(play.defense?.defenders ?? []).filter(d => isolate.defense.has(d.id))
        .flatMap(d => [d.at, ...(model?.preSnap?.reaction?.trails[d.id] ?? [])]),
    ];
    if (focus.length) {
      const xs = focus.map(p => p.x), ys = focus.map(p => p.y);
      const l = Math.min(...xs), r = Math.max(...xs), t = Math.max(...ys), b = Math.min(...ys);
      const w = Math.max(11.6, r-l+5.6), h = Math.max(6.8, t-b+4.8);
      return { left:(l+r-w)/2, right:(l+r+w)/2, top:(t+b+h)/2+.3, bottom:(t+b-h)/2+.3, close:true };
    }
  }
  if (frame.box) return {left:-13.3, right:13.3, top:7.5, bottom:-7.1, close:true};
  const field = turf(play);
  const points = [...anchors(frame), ...(ghost?.path ?? []), ...(ghost?.at ? [ghost.at] : [])];
  return {
    left: Math.min(field.x - field.width / 2 - .5, ...points.map(p => p.x - 1.9)),
    right: Math.max(field.x + field.width / 2 + .5, ...points.map(p => p.x + 1.9)),
    top: Math.max(15, ...points.map(p => p.y + 2.4)),
    bottom: Math.min(-9, ...points.map(p => p.y - 2.1)),
    close:false,
  };
}

export function opening(frame: Frame, aspect: number): Shot {
  const {left, right, top, bottom} = sheetBounds(frame);
  return { x: (left + right) / 2, y: 0, z: -(top + bottom) / 2, yaw: 0, elevation: radians(89.999),
    radius: Math.max(top - bottom, (right - left) / aspect) / (2 * Math.tan(radians(20))), fov: 40 };
}

export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export function blend(a: Shot, b: Shot, fraction: number): Shot {
  const k = fraction * fraction * (3 - 2 * fraction);
  const diff = b.yaw - a.yaw;
  return { x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), z: mix(a.z, b.z, k),
    yaw: a.yaw + Math.atan2(Math.sin(diff), Math.cos(diff)) * k,
    elevation: mix(a.elevation, b.elevation, k), radius: mix(a.radius, b.radius, k), fov: mix(a.fov, b.fov, k) };
}

export const eyePlayer = (play: PlayDocV4) => play.players.find(p => p.role === 'QB');

function anchors({ play, paths, model }: Pick<Frame, 'play'|'paths'|'model'>) {
  return [
    ...play.players.map(p => p.at),
    ...(play.defense?.defenders.map(p => p.at) ?? []),
    ...Object.values(paths).flat(),
    ...Object.values(model?.preSnap?.trails ?? {}).flat(),
    ...Object.values(model?.preSnap?.reaction?.trails ?? {}).flat(),
    ...finishBounds(model),
    { x: 0, y: 0 },
  ];
}

export function preset(frame: Frame, aspect: number): Shot {
  const { play, camera, positions, selected } = frame;
  if (frame.pair) {
    const {kind,flip,a,b}=frame.pair;
    const side=flip ? -1 : 1;
    const gap=Math.hypot(a.x-b.x,a.y-b.y);
    const t=frame.time;
    const u=clamp((t-1.16)/.8,0,1);
    const down=u*u*(3-2*u);
    const primary=kind==='catch'?104:kind==='tackle'?180-17*down:kind==='block'?84:104;
    const angle=frame.camera==='end'?primary-56:frame.camera==='side'?primary+168:primary;
    const focus=kind==='tackle'?.88-down*.23:kind==='catch'?1.04+.19*Math.exp(-(((t-1)/.255)**2)):kind==='handoff'?.98:.82;
    const span=kind==='catch'?2.97:kind==='tackle'?2.46:kind==='block'?2.27:2.56;
    const radius=Math.max(span*1.62, (gap+1.77)*1.71/Math.max(.45,aspect),3.53+gap*.55);
    return {x:(a.x+b.x)/2,y:focus,z:-(a.y+b.y)/2,yaw:radians(angle)*side,
      elevation:radians(frame.camera==='end'?29:kind==='tackle'?11:10),fov:35,radius};
  }
  if ((camera === 'broadcast' || camera === 'contact') && frame.model?.finish) {
    const live=broadcast(frame.model,frame.model.finish,frame.time,aspect,camera === 'contact');
    if (camera==='broadcast' && frame.model.preSnap && frame.time < .55) {
      // Hold the whole formation in view until the last mover reaches the snap spot.
      const wide=preset({...frame,camera:'coach',box:false},aspect);
      return blend(wide,live,clamp(frame.time/.55,0,1));
    }
    return live;
  }
  const qb = eyePlayer(play);
  if (camera === 'qb' && qb) {
    const at = positions[qb.id] ?? qb.at;
    // The eye stays at the QB. Ease downward to include the exchange,
    // then look upfield over the runner's shoulder as the back departs.
    const t = frame.time;
    const ease = (n: number) => { const k = clamp(n,0,1); return k*k*(3-2*k); };
    const exchange = frame.motion?.football && !frame.motion.pass ? ease(t / .23) * (1 - ease((t - .79) / .48)) : 0;
    const chest = frame.motion?.football ? frame.motion.facing[qb.id] ?? 0 : 0;
    const facing = passerGaze(frame,at,chest);
    // A constant setback in pass examples gives the release room without
    // swinging the camera at the instant the throwing hand passes the lens.
    const offset = frame.model?.pass ? -.29 : frame.motion?.football ? .115 : 0;
    const eye = { x: at.x + offset * Math.sin(facing), y: at.y + offset * Math.cos(facing) };
    // Preserve a full throwing-side shoulder's worth of peripheral vision
    // in portrait layouts. FieldScene caps the first-person lens at 104°.
    const fov = frame.model?.finish?.kind === 'pass'
      ? clamp(2 * Math.atan(.78 / aspect) * 180 / Math.PI, 77, 104) : 77;
    return { ...world(eye, 1.7), yaw: -facing, elevation: mix(Math.atan2(.7, 8),radians(36),exchange),
      radius: Math.hypot(.7, 8), fov };
  }
  const focus = play.players.find(p => p.id === selected) ?? qb ?? play.players[0];
  if (camera === 'player' && focus) {
    const at = positions[focus.id] ?? focus.at;
    // Keep the camera on one side throughout a cut. Frame the front shoulder
    // in space, or look from the backfield to avoid standing inside a tackle.
    const line = /^(C|LG|RG|LT|RT|TE)$/.test(focus.role);
    const side = focus.at.x === 0
      ? (play.players.find(p => p.role==='RB')?.at.x ?? 0) > 0 ? -1 : 1
      : Math.sign(focus.at.x);
    // Look across the stem from the sideline. A downfield camera can put
    // the cornerback between the receiver and the lens during the release.
    const receiver = /^(X|Z|H|Y|F)$/.test(focus.role);
    const angle = line ? 25 : receiver ? 111 : 146;
    return { x:at.x, y:line ? .8 : .955, z:-at.y, yaw:radians(angle)*side,
      elevation:radians(line ? 19 : 9), radius:4.25*Math.max(1,.62/aspect), fov:30 };
  }
  // These two teaching views hold their side of the formation throughout the rep.
  // Pull out as the runner leaves the mesh. Never let a moving focus flip the camera.
  const back = play.players.find(p => p.role === 'RB');
  if (camera === 'exchange' && qb && back && frame.motion?.football) {
    const passer = positions[qb.id] ?? qb.at;
    const runner = positions[back.id] ?? back.at;
    // Under center, the QB and back separate across the field at the
    // exchange. A sideline lens would put the near player over the ball.
    const underCenter = !!gapKind(play);
    const direction = qb.at.x >= back.at.x ? 1 : -1;
    const separation = Math.hypot(passer.x - runner.x, passer.y - runner.y);
    const wide = Math.max(0, separation - 1.2);
    const span = Math.max(1, 1.56 / aspect);
    return {
      x: (passer.x + runner.x) * .5, y: 1, z: -(passer.y + runner.y) * .5,
      yaw: underCenter ? 0 : radians(104) * direction, elevation: radians((underCenter ? 24 : 16) + Math.min(wide * 4, 15)),
      radius: (4.5 + wide * .86) * span, fov: 36,
    };
  }
  if (camera === 'line') {
    const who = focus && frame.model?.jobs[focus.id]?.target ? focus : play.players.find(p => p.role === 'C');
    if (who) {
      const at = positions[who.id] ?? who.at;
      const mark = play.defense?.defenders.find(d => d.role === frame.model?.jobs[who.id]?.target);
      let target = mark && (frame.motion?.defense[mark.id] ?? mark.at);
      const second = play.defense?.defenders.find(d => d.role === frame.model?.jobs[who.id]?.secondTarget);
      if (second && target) {
        const end = frame.motion?.defense[second.id] ?? second.at;
        const u = clamp((frame.time-CLIMB_START)/.65,0,1);
        const k = u*u*(3-2*u);
        target = {x:mix(target.x,end.x,k),y:mix(target.y,end.y,k)};
      }
      // A pulling guard may start several yards away from his target. Follow
      // his departure before centering the contact instead of framing empty turf.
      const distance=target?Math.hypot(target.x-at.x,target.y-at.y):0;
      const proximity=gapKind(play)?clamp((5-distance)/2.5,0,1):1;
      const blend=.5*proximity*proximity*(3-2*proximity);
      return { x: target ? mix(at.x,target.x,blend) : at.x, y: .88, z: -(target ? mix(at.y,target.y,blend) : (at.y+1)/2),
        yaw: radians((mark?.at.x ?? who.at.x) > 0 ? -37 : 37), elevation: radians(28), radius: 5.8 * Math.max(1, 1.3 / aspect), fov: 41 };
    }
  }
  if (camera === 'feet' && focus) {
    // Hold the original sideline through a cut. Look from behind a lineman's
    // shoulder so the next guard doesn't stand between the lens and the cleat.
    const at = positions[focus.id] ?? focus.at;
    const side = focus.at.x >= 0 ? 1 : -1;
    const crowded = Math.abs(focus.at.x) < 4.5;
    return { x:at.x, y:.87, z:-at.y, yaw:radians(crowded ? 39 : 81)*side,
      elevation:radians(crowded ? 14 : 7), radius:4.15*Math.max(1,1.14/aspect), fov:34 };
  }
  if (camera === 'receiver' && focus) {
    const at = positions[focus.id] ?? focus.at;
    // Track from the original sideline even on a crossing route.
    const side = focus.at.x >= 0 ? 1 : -1;
    return { x:at.x, y:1, z:-at.y, yaw:radians(69)*side, elevation:radians(13),
      radius:5.2*Math.max(1,1.16/aspect), fov:37 };
  }
  if (camera === 'follow' && focus) {
    const at = positions[focus.id] ?? focus.at;
    return { x: at.x, y: .65, z: -at.y - 2, yaw: 0, elevation: radians(27), radius: 9, fov: 56 };
  }

  // Fit every player and path endpoint throughout the rep. Basing the framing on
  // the entire static play avoids zooming in and out while scrubbing.
  const all = anchors(frame);
  const points = frame.box && camera !== 'top'
    ? [...all.filter(p => Math.abs(p.x) <= 11 && Math.abs(p.y) < 8), { x: -9.5, y: 7 }, { x: 9.5, y: -6.5 }]
    : all;
  const xs = points.map(p => p.x);
  const ys = points.map(p => p.y);
  const x = (Math.min(...xs) + Math.max(...xs)) / 2;
  const z = -(Math.min(...ys) + Math.max(...ys)) / 2;
  const y = .75;
  const yaw = radians(camera === 'side' ? 90 : 0);
  const elevation = radians(camera === 'top' ? 89.999 : camera === 'end' ? 18 : camera === 'side' ? 33 : 39);
  const fov = camera === 'end' ? 49 : camera === 'coach' && frame.box ? 29 : 41;
  const slope = Math.tan(radians(fov / 2));
  let radius = 13;
  for (const p of points) {
    const lateral = (p.x - x) * Math.cos(yaw) - (-p.y - z) * Math.sin(yaw);
    const radial = (p.x - x) * Math.sin(yaw) + (-p.y - z) * Math.cos(yaw);
    for (const height of [0, 2]) {
      const depth = radial * Math.cos(elevation) + (height - y) * Math.sin(elevation);
      const vertical = -radial * Math.sin(elevation) + (height - y) * Math.cos(elevation);
      radius = Math.max(radius, depth + Math.max(
        (Math.abs(lateral) + .6) / (.90 * aspect * slope),
        (Math.abs(vertical) + .6) / (.78 * slope),
      ));
    }
  }
  if (frame.box && camera === 'coach') {
    // Keep a box crop from cutting a slot or cornerback in half as the
    // viewport widens. Include a figure once its near edge enters the shot.
    const halfWidth = aspect * slope;
    const margins = [...play.players, ...(play.defense?.defenders ?? [])].map(({ at }) => {
      const d = (-at.y - z) * Math.cos(elevation) - y * Math.sin(elevation);
      const offset = Math.abs(at.x - x);
      return { enters: d + (offset - .58) / halfWidth, fits: d + 2 * Math.sin(elevation) + (offset + .85) / halfWidth };
    });
    for (const m of margins.sort((a, b) => a.enters - b.enters)) {
      if (radius >= m.enters) radius = Math.max(radius, m.fits);
    }
  }
  return { x, y, z, elevation, yaw, radius, fov };
}
