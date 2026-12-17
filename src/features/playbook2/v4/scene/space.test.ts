import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { newZoneRehearsal, resolveRehearsal } from '../../../../football-core/zoneRehearsal';
import { teachingMotion } from '../../../../football-core/teachingMotion';
import { flipPlay } from '../../../../football-core/playEditsV4';
import { fromSvg, sx, sy } from '../../field/geometry';
import { blend, opening, preset, radians, turf, world, type Frame, type Shot } from './space';

const play = newZoneRehearsal('synthetic-team');
const model = resolveRehearsal(play);
const frame: Frame = { play, ...model.sample(0), camera: 'coach', selected: 'p7', paths: model.paths, time: 0, hidePaths: false };
const project = (s: Shot, aspect: number) => {
  const camera = new PerspectiveCamera(s.fov, aspect, .09, 1200);
  const radius = s.radius * Math.cos(s.elevation);
  camera.position.set(s.x + radius * Math.sin(s.yaw), s.y + s.radius * Math.sin(s.elevation), s.z + radius * Math.cos(s.yaw));
  camera.lookAt(s.x, s.y, s.z);
  camera.updateMatrixWorld();
  return (p: { x: number; y: number }, h = 0) => {
    const v = world(p, h);
    return new Vector3(v.x, v.y, v.z).project(camera);
  };
};

describe('v4 3D teaching perspective', () => {
  it('holds the player framing on either side of the formation from cleats to helmet', () => {
    for (const role of ['QB', 'RG', 'X']) {
      const selected = play.players.find(p => p.role === role)!.id;
      for (const aspect of [1.94, 1.25, .58]) {
        const side = (doc: typeof play) => {
          const shot = preset({ ...frame, play:doc, positions:{}, selected, camera:'player' }, aspect);
          const at = doc.players.find(p => p.id === selected)!.at;
          const screen = project(shot,aspect);
          expect(screen(at,shot.y).x).toBeCloseTo(0);
          expect(screen(at,0).y).toBeGreaterThan(-1);
          expect(screen(at,role === 'RG' ? 1.8 : 1.95).y).toBeLessThan(1);
          if (role === 'X') expect(Math.abs(screen({x:at.x, y:at.y+1.5},1).x)*aspect).toBeGreaterThan(1);
          return shot.yaw;
        };
        expect(side(play)).toBeCloseTo(-side(flipPlay(play)));
      }
    }
  });

  it('keeps the same yard scale, upfield direction, ball spot and mirrored sides as the sheet', () => {
    expect(world({ x: 6, y: 1.5 }, .4)).toEqual({ x: 6, y: .4, z: -1.5 });
    expect(world({ x: -6, y: 1.5 }, .4)).toEqual({ x: -6, y: .4, z: -1.5 });
    for (const t of [-1, 0, .35, .65, .85, 1.1]) {
      const sample = model.sample(t);
      for (const p of [...Object.values(sample.positions), sample.ball!, ...Object.values(model.paths).flat()]) {
        const svg = fromSvg(sx(p.x), sy(p.y));
        expect(Math.hypot(world(p).x - svg.x, -world(p).z - svg.y)).toBeLessThan(.01);
      }
    }
  });

  it('shifts the turf under a fixed origin when the ball is on either hash', () => {
    const right = turf({ ...play, ball: { hash: 'right' } });
    const left = turf({ ...play, ball: { hash: 'left' } });
    expect(right.x + right.hash).toBe(0);
    expect(left.x - left.hash).toBe(0);
    expect(turf(play).x).toBe(0);
    expect(left.width).toBe(53.33);
  });

  it('starts at the SVG crop and projects upfield toward the top of the view', () => {
    const shot = opening({ ...frame, box: true }, 266 / 146);
    const screen = project(shot, 266 / 146);
    const corner = screen({ x: -13.3, y: 7.5 });
    expect(corner.x).toBeCloseTo(-1, 4);
    expect(corner.y).toBeCloseTo(1, 4);
    const wide = project(opening(frame, 1.25), 1.25);
    expect(wide({ x: -27.165, y: 0 }).x).toBeCloseTo(-1, 4);
    expect(wide({ x: 27.165, y: 0 }).x).toBeCloseTo(1, 4);
  });

  it('keeps every full-field position and path in frame at desktop and phone ratios', () => {
    const points = [...play.players.map(p => p.at), ...play.defense!.defenders.map(d => d.at), ...Object.values(model.paths).flat()];
    for (const camera of ['coach', 'end', 'side', 'top'] as const) {
      for (const aspect of [1.95, 1.25, .72]) {
        const screen = project(preset({ ...frame, camera }, aspect), aspect);
        for (const p of points) {
          for (const h of [0, 2]) {
            const projected = screen(p, h);
            expect(Math.abs(projected.x)).toBeLessThan(.91);
            expect(Math.abs(projected.y)).toBeLessThan(.79);
            expect(Math.abs(projected.z)).toBeLessThan(1);
          }
        }
      }
    }
  });

  it('tracks the moving focus while leaving the full-field camera steady', () => {
    const moved = { ...frame, time: .85, ...model.sample(.85) };
    const follow = preset({ ...moved, camera: 'follow' }, 1.95);
    expect(follow.x).toBe(moved.positions.p7.x);
    expect(follow.z).toBe(-moved.positions.p7.y - 2);
    expect(preset(moved, 1.95)).toEqual(preset(frame, 1.95));
    const eye = preset({ ...moved, camera: 'qb' }, 1.95);
    expect(eye.x).toBe(moved.positions.p6.x);
    expect(eye.y).toBe(1.7);
    expect(eye.z).toBeCloseTo(-moved.positions.p6.y);
  });

  it('keeps perimeter figures either in or out of the Inside Zone box crop', () => {
    for (const aspect of [1.25, 768 / 445, 990 / 518, 2.1, 2.4]) {
      const screen = project(preset({ ...frame, box: true }, aspect), aspect);
      for (const { at } of [...play.players, ...play.defense!.defenders]) {
        const side = Math.sign(at.x);
        const inside = Math.abs(screen({ ...at, x: at.x + side * .55 }, 2).x) < 1;
        const outside = Math.abs(screen({ ...at, x: at.x - side * .55 }, 0).x) > 1;
        expect(inside || outside).toBe(true);
      }
    }
  });

  it('uses a short, bounded lift with no change to the underlying play', () => {
    const snapshot = JSON.stringify(frame);
    const start = opening(frame, 1.25), end = preset(frame, 1.25);
    expect(blend(start, end, 0)).toEqual(start);
    expect(blend(start, end, 1).radius).toBeCloseTo(end.radius);
    expect(blend(start, end, .5).elevation).toBeLessThan(radians(90));
    expect(blend(start, end, .5).elevation).toBeGreaterThan(end.elevation);
    expect(JSON.stringify(frame)).toBe(snapshot);
  });
});

describe('close camera geography', () => {
  for (const side of ['strong','weak'] as const) {
    it(side + ' keeps the exchange and both backs framed through release on phone and desktop',() => {
      const play = newZoneRehearsal('synthetic-team',side);
      const model = resolveRehearsal(play);
      for (const aspect of [1.2, 1.6, 2.1]) {
        for (const time of [.25,.4,.62,.76,.8,.91,1.08]) {
          const motion = teachingMotion(play,model,time,true);
          const sample = model.sample(time);
          const shot = preset({ ...frame, play, model, time, motion, ...sample, camera:'exchange' },aspect);
          const screen = project(shot,aspect);
          const ball = screen(motion.football!,motion.football!.height);
          expect(Math.abs(ball.x)).toBeLessThan(.86);
          expect(Math.abs(ball.y)).toBeLessThan(.86);
          for (const role of ['QB','RB']) {
            const at = sample.positions[play.players.find(p => p.role === role)!.id];
            for (const h of [0,1.95]) {
              const point = screen(at,h);
              expect(Math.abs(point.x)).toBeLessThan(.99);
              expect(Math.abs(point.y)).toBeLessThan(.99);
              expect(Math.abs(point.z)).toBeLessThan(1);
            }
          }
        }
      }
    });
    it(side + ' aims the QB eye toward the exchange and keeps the ball on screen', () => {
      const play = newZoneRehearsal('synthetic-team',side);
      const model = resolveRehearsal(play);
      for (const time of [.25,.33,.4,.5,.65,.8]) {
        const motion = teachingMotion(play,model,time,false);
        const s = preset({ ...frame, camera:'qb', play, time, model, motion, ...model.sample(time) },1.2);
        const camera = new PerspectiveCamera(s.fov,1.2,.09,1200);
        camera.position.set(s.x,s.y,s.z);
        camera.lookAt(s.x-Math.sin(s.yaw),s.y-Math.tan(s.elevation),s.z-Math.cos(s.yaw));
        camera.updateMatrixWorld();
        const b = world(motion.football!,motion.football!.height);
        const projected = new Vector3(b.x,b.y,b.z).project(camera);
        expect(Math.abs(projected.x)).toBeLessThan(.8);
        expect(Math.abs(projected.y)).toBeLessThan(.85);
        expect(Math.abs(projected.z)).toBeLessThan(1);
      }
    });

    it(side + ' holds the line camera on the same side while the center crosses zero', () => {
      const play = newZoneRehearsal('synthetic-team',side);
      const model = resolveRehearsal(play);
      const selected = play.players.find(p => p.role === 'C')!.id;
      const angles = [0,.1,.3,.6,.8].map(time => preset({ ...frame, camera:'line', play, selected, time,
        ...model.sample(time), model, motion: teachingMotion(play,model,time,true) },1.6).yaw);
      expect(new Set(angles).size).toBe(1);
    });
  }
});
