// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { plays } from '../../../coachDemo/catalog';
import { practiceLooks, practicePlay } from '../../../coachDemo/rehearsal';
import { resolveLivePlay } from '../../../../football-core/livePlay';
import { confirmProgression } from '../../../../football-core/checksV4';
import { SPREAD_FORMATIONS } from '../../../../football-core/content/formations.spread';
import { installPass } from '../../../../football-core/passInstall';
import { createPlayDocV4 } from '../../../../football-core/playDocumentV4';
import { flipPlay, setBall, setDefense, setRouteDepth } from '../../../../football-core/playEditsV4';
import { applyProtection } from '../../../../football-core/protection';
import { local } from '../../../../football-core/throwFlight';
import type { Yards } from '../../../../football-core/types';
import { preset, world, type Frame } from './space';

function rehearsal(play: Frame['play']) {
  const model = resolveLivePlay(play);
  const at = (time: number, camera: Frame['camera'] = 'broadcast'): Frame => ({
    ...model.sample(time), time, camera, play, model, motion: model.liveMotion!(time),
    paths: model.paths, hidePaths: true,
  });
  return { at, finish: model.finish! };
}

// Project actual positions into the view. A magnitude of 1 touches an edge.
function extent(frame: Frame, aspect: number) {
  const s = preset(frame, aspect);
  const camera = new PerspectiveCamera(s.fov, aspect, .09, 1200);
  const origin = new Vector3(s.x, s.y, s.z);
  const radius = s.radius * Math.cos(s.elevation);
  const offset = new Vector3(radius * Math.sin(s.yaw), s.radius * Math.sin(s.elevation), radius * Math.cos(s.yaw));
  camera.position.copy(origin);
  if (frame.camera === 'qb') camera.lookAt(origin.sub(offset));
  else {
    camera.position.add(offset);
    camera.lookAt(origin);
  }
  camera.updateMatrixWorld();
  return (p: Yards, height: number) => {
    const v = world(p, height);
    const screen = new Vector3(v.x, v.y, v.z).project(camera);
    return Math.max(Math.abs(screen.x), Math.abs(screen.y), Math.abs(screen.z) > 1 ? Infinity : 0);
  };
}

describe('full-play cameras', () => {
  it.each([
    ['scissors','doubles',['Z','Y']],
    ['double-post','trips-right',['Z','H','Y']],
    ['dragon-over','trey-right',['TE','H','Z']],
  ] as const)('keeps the %s read, its help and the QB on screen through release', (call,formation,receivers)=>{
    const base=createPlayDocV4('camera',SPREAD_FORMATIONS.find(p=>p.id===formation)!);
    for(const coverage of ['cover-2','cover-3'] as const)for(const hash of ['left','middle','right'] as const){
      const play=installPass(setBall(setDefense(base,coverage),hash),call);
      const id=(role:string)=>play.players.find(p=>p.role===role)!.id;
      const stock=applyProtection(play,{kind:'half-slide',side:'right'});
      // Reproduce the saved, flipped 20-yard post that lost both reads.
      const reps=[stock];
      if(call==='scissors')reps.push(confirmProgression(setRouteDepth(stock,id('Z'),20),['Z','Y','H','X'].map(id)));
      for(const rep of reps)for(const p of [rep,flipPlay(rep)]){
        const {at,finish:f}=rehearsal(p);
        const reason=[coverage,hash,p.formation.strength,rep===stock?'stock':'edited'].join('/');
        expect(f?.kind,reason).toBe('pass');
        for(const aspect of [.53,1.46,2.2]){
          const reading=preset(at(f.readAt),aspect);
          expect(reading).toEqual(preset(at(0),aspect));
          for(const t of [0,f.readAt,f.release]){
            const frame=at(t),project=extent(frame,aspect);
            const actors=['QB',...receivers].map(role=>frame.positions[id(role)]);
            for(const d of p.defense!.defenders){
              if(d.id===f.keyId||['CB-S','SAM','SS','MIKE'].includes(d.role))actors.push(frame.motion!.defense[d.id]);
            }
            for(const q of actors)expect(Math.max(project(q,0),project(q,2.1)),reason).toBeLessThan(.97);
          }
          preset(at(f.whistle),aspect);
          expect(preset(at(f.readAt),aspect)).toEqual(reading);
        }
      }
    }
  });

  it('frames the pocket, flight, catch and closing defender in both directions against each look', () => {
    for (const call of plays) for (const mirror of [false, true]) for (const { play, id } of practiceLooks(call, mirror)) {
      const { at, finish: f } = rehearsal(play);
      const pocket = play.players.filter(p => /^(QB|RB|C|LT|LG|RT|RG)$/.test(p.role));
      let edge = 0;
      for (const t of [0, f.readAt, f.release, (f.release + f.arrival) / 2, f.arrival, f.contact, f.whistle]) {
        const frame = at(t);
        const ball = frame.motion!.football!;
        for (const aspect of [.65, 1.2, 2.2]) {
          const shot = extent(frame, aspect);
          const player = (p: Yards) => Math.max(shot(p, 0), shot(p, 2));
          edge = Math.max(edge, shot(ball, ball.height));
          if (t <= f.release) for (const p of pocket) edge = Math.max(edge, player(frame.positions[p.id]));
          if (t >= f.arrival) edge = Math.max(edge, player(frame.positions[f.targetId]));
          if (t >= f.contact && f.tacklerId) edge = Math.max(edge, player(frame.motion!.defense[f.tacklerId]));
          if (t >= f.release && f.kind === 'pass') {
            const eye = extent({ ...frame, camera: 'qb' }, aspect);
            edge = Math.max(edge, eye(ball, ball.height), eye(frame.positions[f.targetId], 1));
          }
        }
      }
      expect(edge, [call.id, id, mirror].join('/')).toBeLessThan(.97);
    }
  }, 20000);

  it('tracks Slant Flat without cutting across the field or relying on playback history', () => {
    const call = plays.find(p => p.id === 'slant-flat')!;
    for (const mirror of [false, true]) {
      const { at, finish: f } = rehearsal(practicePlay(call, mirror)!);
      const shot = (t: number) => preset(at(t), 1.2);
      const catchShot = shot(f.arrival);
      let last = shot(0);
      for (let i = 1; i <= Math.ceil(f.whistle * 60); i++) {
        const next = shot(Math.min(f.whistle, i / 60));
        expect(Math.hypot(next.x - last.x, next.z - last.z)).toBeLessThan(.6);
        expect(Math.abs(next.radius - last.radius)).toBeLessThan(.65);
        expect(next.yaw).toBe(last.yaw);
        last = next;
      }
      expect(last.radius).toBeLessThan(shot(0).radius);
      expect(shot(f.arrival)).toEqual(catchShot);
    }
  });

  it('keeps the runner, opponent and football in the close-up during every landing', () => {
    let reps=0;
    for (const call of plays) for (const mirror of [false, true]) for (const { play, id } of practiceLooks(call, mirror)) {
      const { at, finish: f } = rehearsal(play);
      if (f.result !== 'tackle') continue;
      const label=[call.id,id,mirror].join('/');
      const ground=f.ground!;
      expect(ground,label).toBeDefined();
      if (f.kind==='pass') {
        // A paused read still shows the pocket. Do not tip the receiver
        // by panning to one of the two routes before the QB commits.
        expect(preset(at(f.readAt,'contact'),1.2),label).toEqual(preset(at(0,'contact'),1.2));
      }
      let edge=0;
      for (const t of [f.arrival,f.contact,(f.contact+ground.down)/2,ground.down,f.whistle]) {
        const frame=at(t,'contact'), motion=frame.motion!;
        const ball=motion.football!;
        for (const aspect of [.53,1.12,2.25]) {
          const shot=extent(frame,aspect);
          edge=Math.max(edge,shot(ball,ball.height));
          if (t<f.contact) continue;
          for (const p of [frame.positions[f.targetId], motion.defense[f.tacklerId!]]) {
            if (t<ground.down) edge=Math.max(edge,shot(p,0),shot(p,1.85));
            else for(const along of [-1.04,1.04])for(const side of [-.26,.26]){
              // Pad space for a trailing boot and the helmet in front
              // of the hip as each body rotates onto the turf.
              const point=local(p,ground.heading,side,along);
              edge=Math.max(edge,shot(point,.05),shot(point,.88));
            }
          }
        }
      }
      expect(edge,label).toBeLessThan(.97);
      reps++;
    }
    expect(reps).toBeGreaterThan(0);
  },30000);

  it('glides into the ground close-up and reproduces a paused landing after a reverse seek', () => {
    for(const call of plays.filter(c=>c.id==='inside-zone@1'||c.id==='slant-flat'))for(const mirrored of [true,false]){
      const {at,finish:f}=rehearsal(practicePlay(call,mirrored)!);
      const shot=(time:number)=>preset(at(time,'contact'),1.65);
      const landing=shot(f.ground!.down);
      let last=shot(0);
      for(let i=1;i<=Math.ceil(60*f.whistle);i++){
        const next=shot(Math.min(f.whistle,i/60));
        expect(Math.abs(Math.log(next.radius/last.radius))).toBeLessThan(.032);
        expect(Math.hypot(next.x-last.x,next.z-last.z)).toBeLessThan(.6);
        expect(Math.abs(next.y-last.y)).toBeLessThan(.08);
        expect(next.yaw).toBe(last.yaw);
        last=next;
      }
      expect(last.y).toBeLessThan(.65);
      expect(last.radius).toBeLessThan(preset(at(f.whistle),1.65).radius);
      expect(shot(f.ground!.down)).toEqual(landing);
    }
  });

  it('holds all 22 in the fixed wide angles through the whistle', () => {
    const { at, finish: f } = rehearsal(practicePlay(plays.find(p => p.id === 'four-verticals')!)!);
    for (const view of ['coach', 'top'] as const) for (const aspect of [.65, 2.2]) {
      const frame = at(f.whistle, view);
      expect(preset(frame, aspect)).toEqual(preset(at(0, view), aspect));
      const players = [...Object.values(frame.positions), ...Object.values(frame.motion!.defense)];
      expect(players).toHaveLength(22);
      const shot = extent(frame, aspect);
      for (const p of players) expect(Math.max(shot(p, 0), shot(p, 2))).toBeLessThan(.95);
    }
  });
});
