import { renderToStaticMarkup } from 'react-dom/server';
import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { flipPlay } from '../../../../football-core/playEditsV4';
import { teachingMotion } from '../../../../football-core/teachingMotion';
import { newZoneRehearsal, resolveRehearsal } from '../../../../football-core/zoneRehearsal';
import { fromSvg } from '../../field/geometry';
import { RehearsalField } from '../RehearsalField';
import { opening, world } from './space';

describe('sheet to field', () => {
  it('projects actual SVG crops and all yard anchors within .01 yard', () => {
    const sample = newZoneRehearsal('synthetic-team');
    let maxError = 0;
    for (const doc of [sample,flipPlay(sample)]) {
      for (const hash of ['left','middle','right'] as const) {
        const play = {...doc,ball:{...doc.ball,hash}};
        const model = resolveRehearsal(play);
        const selected = play.players.find(p => p.role === 'RB')!.id;
        const time = .68, frame = model.sample(time), motion = teachingMotion(play,model,time,true);
        const isolate = {offense:new Set([selected]),defense:new Set<string>(),showBall:true};
        const ghost = {path:[{x:-29,y:27},{x:28,y:-12}]};
        const anchors = [
          {x:0,y:0}, ...Object.values(frame.positions), ...Object.values(motion.defense),
          ...Object.values(model.paths).flat(), ...ghost.path,
        ];
        for (const mode of [{box:false},{box:true},{box:false,ghost},{box:true,isolate}]) {
          const shared = {play,model,motion,selected,hidePaths:false,...mode};
          const svg = renderToStaticMarkup(<RehearsalField {...shared} frame={frame} onSelect={() => {}}/>);
          const [x,y,w,h] = svg.match(/viewBox="([^"]+)"/)![1].split(' ').map(Number);
          for (const aspect of [.52,1.25,2.17]) {
            const shot = opening({...shared,...frame,paths:model.paths,time,camera:'coach'},aspect);
            const camera = new PerspectiveCamera(shot.fov,aspect,.09,1200);
            camera.position.set(shot.x,shot.radius*Math.sin(shot.elevation),shot.z+shot.radius*Math.cos(shot.elevation));
            camera.lookAt(shot.x,0,shot.z);
            camera.updateMatrixWorld();
            // SVG preserveAspectRatio defaults to xMidYMid meet.
            const halfHeight = Math.max(h,w/aspect)/2;
            for (const at of anchors) {
              const v = world(at);
              const p = new Vector3(v.x,v.y,v.z).project(camera);
              const sheet = fromSvg(x+w/2+p.x*halfHeight*aspect,y+h/2-p.y*halfHeight);
              maxError = Math.max(maxError,Math.hypot(at.x-sheet.x,at.y-sheet.y));
            }
          }
        }
      }
    }
    expect(maxError).toBeLessThan(.01);
  });
});
