// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { COVERAGES } from '../content/defense.43';
import { SPREAD_FORMATIONS } from '../content/formations.spread';
import { confirmProgression, inspectPlayV4 } from '../checksV4';
import { resolveLivePlay } from '../livePlay';
import { passDecision } from '../passDecision';
import { PASS_INSTALLS, installPass } from '../passInstall';
import { createPlayDocV4, type PlayDocV4 } from '../playDocumentV4';
import { assignRoute, flipPlay, setDefense } from '../playEditsV4';
import { setHot, setRotation, togglePressure } from '../pressure';
import { applyProtection } from '../protection';
import { teachingMotion } from '../teachingMotion';
import { positionOnTrack } from '../timelineV4';
import type { CoverageId } from '../types';
import { resolveRehearsal } from '../zoneRehearsal';

function example(call: string, coverage: CoverageId = 'cover-3') {
  const formation = PASS_INSTALLS.find(p => p.id === call)!.formation;
  const set = SPREAD_FORMATIONS.find(f => f.id === (formation === 'trips' ? 'trips-right' : formation === 'trey' ? 'trey-right' : 'doubles'))!;
  const draft = createPlayDocV4('example', set);
  return applyProtection(installPass(setDefense(draft, coverage), call), { kind: 'half-slide', side: 'right' });
}
const decide = (p: PlayDocV4) => passDecision(p, resolveRehearsal(p));

describe('quarterback read before the throw', () => {
  it.each(PASS_INSTALLS)('uses current coverage and the stored route for $name in both directions', call => {
    const picks = new Set<string>();
    for (const { id } of COVERAGES) {
      const p = example(call.id, id);
      const original = JSON.stringify(p);
      const model = resolveRehearsal(p);
      if(call.formation==='trey'&&id!=='cover-2'&&id!=='cover-3'){
        expect(passDecision(p,model)).toBeUndefined();
        expect(decide(flipPlay(p))).toBeUndefined();
        continue;
      }
      const choice = passDecision(p, model)!;
      expect(choice, id).toBeDefined();
      expect(choice.readAt).toBeGreaterThanOrEqual(model.pass!.plant);
      expect(choice.release).toBeGreaterThan(choice.readAt);
      expect(choice.arrival).toBeGreaterThan(choice.release);
      const track = model.routes.find(r => r.playerId === choice.targetId)!;
      const live = resolveLivePlay(p);
      const actual = live.sample(choice.arrival).positions[choice.targetId];
      expect(choice.aim.x).toBeCloseTo(actual.x, 9);
      expect(choice.aim.y).toBeCloseTo(actual.y, 9);
      if ((call.id === 'slant-flat'||call.id==='dragon-over') && model.jobs[track.playerId].title === 'Slant' && choice.arrival > track.endsAt) {
        // Lead a crossing receiver beyond the drawn stem in the break direction.
        const end = positionOnTrack(track, track.endsAt);
        expect(Math.abs(choice.aim.x)).toBeLessThan(Math.abs(end.x));
        expect(choice.aim.y).toBeGreaterThan(end.y);
      } else {
        expect(choice.aim).toEqual(positionOnTrack(track, choice.arrival));
      }
      expect(model.routes.some(r => r.playerId === choice.primaryId)).toBe(true);
      expect(p.defense!.defenders.some(d => d.id === choice.keyId)).toBe(true);
      const mirror = decide(flipPlay(p))!;
      expect(mirror.targetId).toBe(choice.targetId);
      expect(mirror.primaryId).toBe(choice.primaryId);
      expect(mirror.arrival).toBeCloseTo(choice.arrival);
      expect(mirror.aim.x).toBeCloseTo(-choice.aim.x);
      expect(mirror.aim.y).toBeCloseTo(choice.aim.y);
      expect(passDecision(p, model)).toEqual(choice);
      expect(JSON.stringify(p)).toBe(original);
      picks.add(choice.targetId);
    }
    expect(picks.size).toBeGreaterThan(1);
  });

  it('reads leverage before the throw, even with the same coverage call', () => {
    const play = example('slant-flat');
    const base = resolveRehearsal(play);
    const first = passDecision(play, base)!;
    expect(first).toMatchObject({ targetId: 'p11', keyId: 'd10', readAt: 1.06, release: 1.24 });
    const samples: number[] = [];
    const changed = passDecision(play, { ...base, liveMotion(t) {
      samples.push(t);
      const motion = teachingMotion(play, base, t, true);
      // The safety sits in the slant lane instead of expanding underneath the flat.
      return { ...motion, defense: { ...motion.defense, d10: { x: 13, y: 4.8 } } };
    } });
    expect(changed).toMatchObject({ primaryId: 'p11', targetId: 'p10', keyId: 'd10' });
    expect(Math.max(...samples)).toBe(first.readAt);
    expect(Math.min(...samples)).toBeLessThan(first.readAt);
    const rotation = decide(setRotation(play, 'cover-2'));
    expect(rotation).toMatchObject({ targetId: 'p10', keyId: 'd8' });
  });

  it('requires a matching free threat and a current coach-confirmed hot target', () => {
    const p = example('slant-flat');
    const rush = togglePressure(p, 'd5');
    expect(decide(rush)).toBeUndefined();
    const hot = setHot(rush, 'd5', 'p10');
    expect(decide(hot)).toMatchObject({ targetId: 'p10', keyId: 'd5', hot: true });
    expect(decide(hot)!.release).toBeLessThan(decide(p)!.readAt);
    expect(decide(flipPlay(hot))!.targetId).toBe('p10');
    expect(decide({ ...hot, hot: { ...hot.hot!, key: 'stale' } })).toBeUndefined();
    const more = togglePressure(rush, 'd7');
    expect(decide(setHot(more, 'd7', 'p10'))).toBeUndefined();
    // WILL has a blocker. His pressure alone cannot trigger a hot throw.
    expect(decide(setHot(togglePressure(p, 'd7'), 'd7', 'p10'))!.hot).toBe(false);
  });

  it.each(['cover-2','cover-3','cover-4'] as const)('holds a %s read when a blocked SAM blitz removes a key or help', shell => {
    const base = applyProtection(example('slant-flat',shell), {kind:'half-slide',side:'left'});
    const rush = togglePressure(base, 'd5');
    expect(inspectPlayV4(rush).protection).toMatchObject({ valid:true, freeIds:[] });
    expect(decide(base)).toBeDefined();
    expect(decide(rush)).toBeUndefined();
    expect(decide(flipPlay(rush))).toBeUndefined();
  });

  it('invalidates the old read after an edit and uses only a confirmed progression', () => {
    const edit = assignRoute(example('slant-flat'), 'p8', 'go');
    expect(decide(edit)).toBeUndefined();
    const order = confirmProgression(edit, ['p8']);
    expect(decide(order)).toMatchObject({ primaryId: 'p8', targetId: 'p8' });
    expect(decide(flipPlay(order))!.aim.x).toBeGreaterThan(0);
    const stale = { ...assignRoute(order, 'p8', 'out'), read: order.read };
    expect(decide(stale)).toBeUndefined();
    expect(decide(setDefense(order, null))).toBeUndefined();
  });
});
