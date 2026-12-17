import { describe, expect, it } from 'vitest';
import { newZoneRehearsal, resolveRehearsal, setZoneRelease } from '../../../../football-core/zoneRehearsal';
import { flipPlay } from '../../../../football-core/playEditsV4';
import { breakdown, isolate } from '../studio';
import { gaitPlan } from '../scene/gaitPlan';

const call = setZoneRelease(newZoneRehearsal('demo'),'d2','p3','d6');

describe('second-level teaching film', () => {
  it.each(['p3','p4'])('frames both levels for either half of the combo, selected %s',id => {
    for (const play of [call,flipPlay(call)]) {
      const model = resolveRehearsal(play);
      const focus = isolate(play,model,id,'assignment')!;
      expect(focus.defense).toEqual(new Set(['d2','d6']));
      expect(focus.offense).toEqual(new Set(['p3','p4']));
      const climb = breakdown(play,model,id).find(c=>c.action === 'Inspect climb');
      expect(climb).toMatchObject({player:'p3',view:'line',from:.6,to:1.7});
      expect(climb?.cue).toContain('MIKE');
    }
  });
  it('does not add an unrelated climb to another double team', () => {
    const model = resolveRehearsal(call);
    expect(isolate(call,model,'p1','assignment')!.defense).toEqual(new Set(['d3']));
    expect(breakdown(call,model,'p1').some(c=>c.action === 'Inspect climb')).toBe(false);
  });
  it('keeps planted feet fixed with a continuous turn during the release', () => {
    for (const id of ['p3','p4']) {
      const play = setZoneRelease(call,'d2',id,'d6');
      const plan = gaitPlan(play,true);
      const feet = plan.offense.get(id)!;
      let slip = 0, airborne = 0, peakTurn = 0;
      for (let i=145;i<=408;i++) {
        const t = i/240, before = (i-1)/240;
        const a = feet(before), b = feet(t);
        const delta = plan.at(t).motion.facing[id]-plan.at(before).motion.facing[id];
        peakTurn = Math.max(peakTurn,Math.abs(Math.atan2(Math.sin(delta),Math.cos(delta))));
        if (!b.left.planted && !b.right.planted) airborne++;
        for (const side of ['left','right'] as const) {
          if (!a[side].planted || !b[side].planted) continue;
          slip = Math.max(slip,Math.hypot(a[side].at.x-b[side].at.x,a[side].at.y-b[side].at.y));
        }
      }
      expect(slip).toBeLessThan(1e-6);
      expect(airborne).toBe(0);
      expect(peakTurn).toBeLessThan(.1);
    }
  });
});
