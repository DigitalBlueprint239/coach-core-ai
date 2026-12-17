import { describe, expect, it } from 'vitest';
import { motionCurve } from '../../../../football-core/motionCurve';
import { filmExchange } from '../../../../football-core/filmExchangeData';
import { newZoneRehearsal } from '../../../../football-core/zoneRehearsal';
import { FILM_CUT } from './filmCutData';
import { FILM_BRAKE, BRAKE_PEAK_PHASE } from './filmBrakeData';
import { FILM_STRIDE } from './filmStrideData';
import { BLOCK_FILM } from './filmBlockData';
import { brakingLoad, cutResponse, padCompression, recoveryHeight } from './filmMotion';
import { buildFootwork } from './footwork';
import { gaitPlan } from './gaitPlan';
import { plantTimes, strideWindow } from './plants';
import { SPREAD_FORMATIONS } from '../../../../football-core/content/formations.spread';
import { createPlayDocV4 } from '../../../../football-core/playDocumentV4';
import { flipPlay, setRoutePoints } from '../../../../football-core/playEditsV4';

describe('game film retargeting', () => {
  it('blends the arm and shoulder cues between two close turns', () => {
    const doc=createPlayDocV4('study',SPREAD_FORMATIONS.find(f=>f.id==='doubles')!);
    const x=doc.players.find(p=>p.role==='X')!;
    const play=setRoutePoints(doc,x.id,[{x:0,y:6},{x:1.3,y:6},{x:1.3,y:1}]);
    const sample=gaitPlan(play,false).offense.get(x.id)!;
    let max=0, active=0;
    for(let tick=900;tick<1300;tick++) {
      const a=sample(tick/1000).counter ?? 0;
      const b=sample((tick+1)/1000).counter ?? 0;
      max=Math.max(max,Math.abs(a-b));
      active=Math.max(active,Math.abs(a));
    }
    expect(active).toBeGreaterThan(.15);
    expect(max).toBeLessThan(.05);
  });

  it('keeps a 45 degree cut between sample ticks, including after a flip', () => {
    const doc=createPlayDocV4('study',SPREAD_FORMATIONS.find(f=>f.id==='doubles')!);
    const x=doc.players.find(p=>p.role==='X')!;
    const route=setRoutePoints(doc,x.id,[{x:0,y:6.05},{x:4,y:10.05}]);
    for (const play of [route,flipPlay(route)]) {
      const feet=gaitPlan(play,false).offense.get(x.id)!;
      const values=Array.from({length:100},(_,i)=>Math.abs(feet(.8+i/240).counter ?? 0));
      expect(Math.max(...values)).toBeGreaterThan(.2);
    }
  });

  it('preserves measured extrema without overshoot, including reverse seeks', () => {
    for (const keys of [filmExchange, FILM_STRIDE, FILM_BRAKE, FILM_CUT.map(k=>k[1]),
      BLOCK_FILM.map(k=>k.defender),BLOCK_FILM.map(k=>k.blocker)]) {
      expect(motionCurve(keys,-2)).toBe(keys[0]);
      expect(motionCurve(keys,2)).toBe(keys.at(-1));
      for(let i=keys.length-2;i>=0;i--) {
        const a=keys[i], b=keys[i+1];
        expect(motionCurve(keys,i/(keys.length-1))).toBeCloseTo(a,8);
        for (let j=1;j<8;j++) {
          const k=motionCurve(keys,(i+j/8)/(keys.length-1));
          expect(k).toBeGreaterThanOrEqual(Math.min(a,b)-1e-12);
          expect(k).toBeLessThanOrEqual(Math.max(a,b)+1e-12);
        }
      }
    }
  });

  it('matches late glove travel on both sides and preserves possession', () => {
    for (const side of ['strong','weak'] as const) {
      const play=newZoneRehearsal('study',side);
      const plan=gaitPlan(play,true);
      const id=(role:string)=>play.players.find(p=>p.role===role)!.id;
      const t=.4+.4*14/22;
      const {positions,motion}=plan.at(t);
      const qb=positions[id('QB')], rb=positions[id('RB')], ball=motion.football!;
      const dx=rb.x-qb.x, dy=rb.y-qb.y;
      const along=((ball.x-qb.x)*dx+(ball.y-qb.y)*dy)/(dx*dx+dy*dy);
      expect((along-.5)/.08).toBeCloseTo(.5049,4);
      expect(plan.model.sample(.7999).carrier).toBe(id('QB'));
      expect(plan.model.sample(.8).carrier).toBe(id('RB'));
      expect(plan.at(t).motion.football).toEqual(ball);
    }
  });

  it('separates the two contact responses and fades before the climb', () => {
    expect(padCompression(.30,true)).toBeCloseTo(.4524,4);
    expect(padCompression(.30,false)).toBeCloseTo(.5781,4);
    expect(padCompression(.40,true)).toBeGreaterThan(padCompression(.40,false));
    expect(padCompression(0,true)).toBe(0);
    expect(padCompression(.70,false)).toBe(0);
  });

  it('mirrors shoulder lead and keeps the crouch over both changes of support', () => {
    for(const offset of [-.54,0,.68]) {
      const a=cutResponse(offset,.89), b=cutResponse(offset,-.89);
      expect(a.drop).toBeCloseTo(b.drop,8);
      expect(a.turn).toBeCloseTo(-b.turn,8);
    }
    expect(cutResponse(-.5,1).drop).toBeGreaterThan(cutResponse(0,1).drop);
    expect(cutResponse(.8,1).drop).toBeGreaterThan(cutResponse(0,1).drop);
    expect(motionCurve(FILM_BRAKE,BRAKE_PEAK_PHASE)).toBeCloseTo(1,5);
    expect(brakingLoad(.62)).toBeCloseTo(1,5);
    expect(brakingLoad(0)).toBe(0);
    expect(brakingLoad(4)).toBe(0);
  });

  it('recovers the heel earlier in open space and retains turf clearance', () => {
    expect(recoveryHeight(.3125)).toBe(1);
    const run=buildFootwork(t=>({at:{x:0,y:6*t},heading:0}),2,'X');
    const window=strideWindow(run,plantTimes(run,2))!;
    const mid=run(window.start+window.span*.5);
    expect(Math.max(mid.left.height,mid.right.height)).toBeGreaterThan(.35);
    expect(strideWindow(run,[])).toBeUndefined();
    let peak=0, low=1;
    for(let j=96;j<=384;j++) {
      const pose=run(j/240);
      for(const boot of [pose.left,pose.right]){
        const h=boot.height-.094*Math.cos(boot.pitch);
        peak=Math.max(peak,boot.height-.094);
        low=Math.min(low,h+.194*Math.sin(boot.pitch),h-.063*Math.sin(boot.pitch));
      }
    }
    if(process.env.CC_CONTACT_REPORT) console.log('Open sprint',{peak,low});
    expect(peak).toBeGreaterThan(.32);
    expect(peak).toBeLessThan(.37);
    expect(low).toBeGreaterThanOrEqual(-1e-6);
  });
});
