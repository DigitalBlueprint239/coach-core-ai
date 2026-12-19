// @vitest-environment node
import {describe,expect,it} from 'vitest';
import type {Finish, ReadStep} from '../../../../football-core/finishTypes';
import type {Rehearsal} from '../../../../football-core/zoneRehearsal';
import type {TeachingMotion} from '../../../../football-core/teachingMotion';
import {finishCue} from './finishPose';
import {passerGaze} from './broadcast';
import {checkIndex} from './fiveGaze';

const steps:ReadStep[]=[
  {playerId:'x',at:1.4,open:false,keyId:'b',reason:'The corner stays underneath.'},
  {playerId:'z',at:1.67,open:false,keyId:'x',reason:'The safety closes.'},
  {playerId:'b',at:1.94,open:true,reason:'The back has space.'},
];
const finish:Finish={kind:'pass',qbId:'q',primaryId:'x',targetId:'b',readAt:1.94,release:2.12,arrival:2.6,contact:2.9,whistle:3.2,
  result:'tackle',spot:{x:-4,y:5},side:-1,reason:'Three windows.',readSteps:steps};
function demo(side:number,time:number,f:Finish=finish){
  const positions={q:{x:0,y:-5},x:{x:-10*side,y:4},z:{x:12*side,y:4},b:{x:-4*side,y:5}};
  // Offense and defense can reuse IDs. The first key is not the back.
  const motion:TeachingMotion={enabled:false,available:false,pass:true,finish:f,
    defense:{b:{x:-6*side,y:2},x:{x:9*side,y:3}},facing:{q:0},facingDefense:{},contacts:[],
    football:{x:0,y:-4.6,height:1.3,exchangeSide:1,yaw:0,pitch:0,phase:'catch'}};
  const head=finishCue('q',true,time,positions,motion)!;
  const model={finish:f} as Rehearsal;
  const frame={time,model,motion,positions};
  const pov=passerGaze(frame,positions.q,0);
  return {head, pov, index:checkIndex(steps,time)};
}

describe('timed window camera and quarterback gaze',()=>{
  it('tracks each side in order on the same clock, including reverse seek',()=>{
    const marked=steps.map(({at})=>demo(1,at));
    expect(marked.map(p=>p.index)).toEqual([0,1,2]);
    expect(marked.map(p=>Math.sign(p.pov))).toEqual([-1,1,-1]);
    for(const [i,p] of marked.entries()){
      expect(p.head.watch).toBe(1);
      expect(p.head.eyes).toBeCloseTo(-p.pov,8);
      expect(demo(-1,steps[i].at).pov).toBeCloseTo(-p.pov,8);
    }
    expect(demo(1,steps[0].at)).toEqual(marked[0]);
    expect(demo(1,0).pov).toBe(0);
  });
  it('keeps the current read independent of the eventual target and key',()=>{
    const alternate={...finish,targetId:'z',keyId:'x',readSteps:[steps[0],{...steps[1],open:true}]};
    const initial=demo(1,1.39),changed=demo(1,1.39,alternate);
    expect(initial.pov).toBe(changed.pov);
    expect(initial.head.eyes).toBe(changed.head.eyes);
  });
  it('moves across a closed window continuously rather than teleporting',()=>{
    let previous=demo(1,1.36).pov;
    for(let i=1;i<=139;i++){
      const p=demo(1,1.36+i/240);
      expect(Math.abs(p.pov-previous)).toBeLessThan(.06);
      expect(Math.abs(p.head.eyes)).toBeLessThanOrEqual(1.08);
      previous=p.pov;
    }
  });
  it('keeps the old single-key POV untouched for other plays',()=>{
    expect(demo(1,1.4,{...finish,readSteps:undefined}).pov).toBe(0);
  });
});