// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { newZoneRehearsal } from '../../../../football-core/zoneRehearsal';
import { flipPlay } from '../../../../football-core/playEditsV4';
import { gaitPlan } from './gaitPlan';
import { pairedPads } from './pairedPads';
import { solveBody } from './body';
import { pairData } from './pairData';
import * as film from './pairSignals';

describe('synchronized film samples',()=>{
  it('samples both athletes at the same event and preserves the uncertainty masks',()=>{
    for (const key of Object.keys(pairData) as film.Source[]) {
      const [lo,point,hi]=film.timing[key], track=pairData[key];
      expect(film.sampleIndex(key,lo-.2)).toBe(0);
      expect(film.sampleIndex(key,point)).toBe(track.event-track.start);
      expect(film.sampleIndex(key,hi+.2)).toBe(track.rows.length-1);
      let index=-1;
      for(let i=0;i<=240;i++){
        const u=film.sampleIndex(key,i/120);
        expect(u).toBeGreaterThanOrEqual(index);
        index=u;
      }
      for(const row of track.rows){
        expect(row.length).toBe(50);
        expect(row.every(Number.isInteger)).toBe(true);
        expect(row.slice(-2).every(m=>m>=0 && m<4096)).toBe(true);
      }
      for (const offset of [48,49]){
        expect(track.rows.some(row=>row[offset]!==4095)).toBe(true);
        expect(track.rows.some(row=>row[offset]!==0)).toBe(true);
      }
    }
  });
  it('distinguishes both bodies and settles continuously outside of the source windows',()=>{
    for(const kind of ['block','catch','handoff','tackle'] as const){
      let previous=film.pairSignals(kind,0);
      let width=0,step=0;
      for(let n=1;n<=480;n++){
        const current=film.pairSignals(kind,n/240);
        for(const key of ['lift','lean','stride','reach'] as const){
          width=Math.max(width,Math.abs(current[0][key]-current[1][key]));
          for(const i of [0,1]) step=Math.max(step,Math.abs(previous[i][key]-current[i][key]));
        }
        previous=current;
      }
      expect(width).toBeGreaterThan(.02);
      expect(step).toBeLessThan(.05);
      for (const s of previous) expect(Object.values(s).every(v=>v===0)).toBe(true);
    }
  });
  it('retargets both exchange and line partners on the play rig without changing paths or possession',()=>{
    const base=newZoneRehearsal('pairs');
    for(const play of [base,flipPlay(base)]){
      const plan=gaitPlan(play,true);
      for(const [role,t,attack] of [['QB',.78,true],['RB',.52,true],['RT',.47,true],['DE-S',.52,false]] as const){
        const p=(attack?base.players:base.defense!.defenders).find(f=>f.role===role)!;
        const {positions,motion}=plan.at(t);
        const before=JSON.stringify({positions,motion});
        const pose=()=>solveBody({role,attack,time:t,fit:true,
          at:attack?positions[p.id]:motion.defense[p.id],
          facing:attack?motion.facing[p.id]:motion.facingDefense[p.id],
          feet:(attack?plan.offense:plan.defense).get(p.id)!(t),ball:motion.football,
          contacts:pairedPads(plan,t,motion,positions)(p.id,attack)});
        const live=pose();
        const off={lift:0,lean:0,reach:0,stride:0};
        const spy=vi.spyOn(film,'pairSignals').mockReturnValue([off,off]);
        try{
          const rest=pose();
          expect(live.Torso.q.angleTo(rest.Torso.q)).toBeGreaterThan(.0001);
          expect(live.ShinL.at.distanceTo(rest.ShinL.at)).toBeGreaterThan(.0001);
          expect(live.ForearmL.at.distanceTo(rest.ForearmL.at)).toBeGreaterThan(.0001);
          expect(JSON.stringify({positions,motion})).toBe(before);
        } finally { spy.mockRestore(); }
      }
    }
  });
});
