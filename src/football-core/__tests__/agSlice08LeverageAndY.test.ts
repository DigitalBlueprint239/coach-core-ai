import { describe, expect, it } from 'vitest';
import { plays } from '../../features/coachDemo/catalog';
import { practiceLooks, practicePlay } from '../../features/coachDemo/rehearsal';
import { confirmProgression, inspectPlayV4 } from '../checksV4';
import { SPREAD_FORMATIONS } from '../content/formations.spread';
import { liveFronts, supportsFrontCoverage } from '../defense';
import { setDefensiveCall } from '../defensiveCalls';
import { dlTechniques } from '../dlTechniques';
import { allFilmJobs } from '../filmJobs';
import { installCheck, isPaused } from '../installCheck';
import { resolveLivePlay } from '../livePlay';
import { installedRead } from '../passInstall';
import { createPlayDocV4, FIELD_PROFILES, type PlayDocV4 } from '../playDocumentV4';
import {
  flipPlay,
  movePlayer,
  setBall,
  setDefense,
  setDefensiveFront,
  setLabel,
  setOnLine,
  setRouteDepth,
} from '../playEditsV4';
import { fieldCenterX } from '../receiverSplits';
import { teachingMotion } from '../teachingMotion';

const slantEntry = plays.find(c => c.id === 'slant-flat')!;
const zoneEntry = plays.find(c => c.id === 'inside-zone@1')!;
const HASHES: Array<'left' | 'middle' | 'right'> = ['left', 'middle', 'right'];

const byRole = (play: PlayDocV4, role: string) => play.defense!.defenders.find(d => d.role === role);
const offRole = (play: PlayDocV4, role: string) => play.players.find(p => p.role === role)!;

function makeEligibleAttachedY(play: PlayDocV4, side: 1 | -1) {
  const y = offRole(play, 'Y');
  const z = offRole(play, 'Z');
  let next = setOnLine(movePlayer(play, z.id, { x: z.at.x, y: -1.5 }), z.id, false);
  next = setOnLine(movePlayer(next, y.id, { x: side * 7, y: -0.5 }), y.id, true);
  return next;
}

function makeCoveredY(play: PlayDocV4, side: 1 | -1) {
  const y = offRole(play, 'Y');
  // Z remains on line outside Y -> Y is covered (NOT outermost on-line end)
  return setOnLine(movePlayer(play, y.id, { x: side * 7, y: -0.5 }), y.id, true);
}

function makeWingY(play: PlayDocV4, side: 1 | -1) {
  const y = offRole(play, 'Y');
  return setOnLine(movePlayer(play, y.id, { x: side * 7.5, y: -1.5 }), y.id, false);
}

function moveDefenderX(play: PlayDocV4, role: string, x: number): PlayDocV4 {
  return {
    ...play,
    defense: {
      ...play.defense!,
      defenders: play.defense!.defenders.map(d => (d.role === role ? { ...d, at: { ...d.at, x } } : d)),
    },
  };
}

describe('Slice 08/09 · Defensive spacing, leverage, attached-Y technique, and assignment certification', () => {
  it('clears unintended outside-flat leverage inversions on compressed Slant Flat (youth-53, 34-base weak SS, 43-over C3 SS & C4 SAM) while keeping inside-hook SAM untouched', () => {
    for (const mirror of [false, true]) {
      const s = mirror ? -1 : 1;
      const strongBoundary = mirror ? 'left' : 'right';
      const weakBoundary = mirror ? 'right' : 'left';

      // 1. youth-53 Cover 3: SAM (strong flat / QB read key) clears DE-S (+/-6.7); WILL (weak flat) clears DE-W (-/+6.7).
      const y53Strong = setBall(practiceLooks(slantEntry, mirror, 'youth-53')[0].play, strongBoundary);
      expect(byRole(y53Strong, 'DE-S')!.at.x).toBeCloseTo(s * 6.7, 5);
      expect(byRole(y53Strong, 'SAM')!.at.x).toBeCloseTo(s * 6.8, 5);
      expect(s * (byRole(y53Strong, 'SAM')!.at.x - byRole(y53Strong, 'DE-S')!.at.x)).toBeCloseTo(0.1, 5);
      const y53Live = resolveLivePlay(y53Strong);
      expect(y53Live.pass?.fits[byRole(y53Strong, 'SAM')!.id].task).toBe('flat');
      expect(y53Strong.defense!.defenders.find(d => d.id === y53Live.finish?.keyId)?.role).toBe('SAM');

      const y53Weak = setBall(practiceLooks(slantEntry, mirror, 'youth-53')[0].play, weakBoundary);
      expect(byRole(y53Weak, 'DE-W')!.at.x).toBeCloseTo(-s * 6.7, 5);
      expect(byRole(y53Weak, 'WILL')!.at.x).toBeCloseTo(-s * 6.8, 5);
      expect(-s * (byRole(y53Weak, 'WILL')!.at.x - byRole(y53Weak, 'DE-W')!.at.x)).toBeCloseTo(0.1, 5);
      expect(resolveLivePlay(y53Weak).pass?.fits[byRole(y53Weak, 'WILL')!.id].task).toBe('flat');

      // 2. 34-base Cover 3: weak-flat SS clears weak-edge rusher JACK (-/+6.6) on weak boundary.
      const oddWeak = setBall(
        practiceLooks(slantEntry, mirror, '34-base').find(l => l.id === 'cover-3')!.play,
        weakBoundary,
      );
      expect(byRole(oddWeak, 'JACK')!.at.x).toBeCloseTo(-s * 6.6, 5);
      expect(byRole(oddWeak, 'SS')!.at.x).toBeCloseTo(-s * 6.7, 5);
      expect(-s * (byRole(oddWeak, 'SS')!.at.x - byRole(oddWeak, 'JACK')!.at.x)).toBeCloseTo(0.1, 5);
      expect(resolveLivePlay(oddWeak).pass?.fits[byRole(oddWeak, 'SS')!.id].task).toBe('flat');

      // 3. 43-over on strong boundary:
      //    - Cover 3: SS (strong flat / QB key) clears DE-S (+/-5.6) at +/-5.7; inside-hook SAM stays +/-5.55 (FS stays 0)
      //    - Cover 4: SAM (strong flat / QB key) clears DE-S (+/-5.6) at +/-5.7
      //    - Cover 2: inside-hook SAM stays +/-5.55 (permissible hook alignment untouched)
      const looks43 = practiceLooks(slantEntry, mirror, '43-over');
      const c3 = setBall(looks43.find(l => l.id === 'cover-3')!.play, strongBoundary);
      expect(byRole(c3, 'DE-S')!.at.x).toBeCloseTo(s * 5.6, 5);
      expect(byRole(c3, 'SAM')!.at.x).toBeCloseTo(s * 5.55, 5);
      expect(byRole(c3, 'SS')!.at.x).toBeCloseTo(s * 5.7, 5);
      expect(byRole(c3, 'FS')!.at.x).toBe(0);
      const c3Live = resolveLivePlay(c3);
      expect(c3Live.pass?.fits[byRole(c3, 'SAM')!.id].task).toBe('hook');
      expect(c3Live.pass?.fits[byRole(c3, 'SS')!.id].task).toBe('flat');
      expect(c3.defense!.defenders.find(d => d.id === c3Live.finish?.keyId)?.role).toBe('SS');

      const c4 = setBall(looks43.find(l => l.id === 'cover-4')!.play, strongBoundary);
      expect(byRole(c4, 'SAM')!.at.x).toBeCloseTo(s * 5.7, 5);
      const c4Live = resolveLivePlay(c4);
      expect(c4Live.pass?.fits[byRole(c4, 'SAM')!.id].task).toBe('flat');
      expect(c4.defense!.defenders.find(d => d.id === c4Live.finish?.keyId)?.role).toBe('SAM');

      const c2 = setBall(looks43.find(l => l.id === 'cover-2')!.play, strongBoundary);
      expect(byRole(c2, 'SAM')!.at.x).toBeCloseTo(s * 5.55, 5);
      expect(resolveLivePlay(c2).pass?.fits[byRole(c2, 'SAM')!.id].task).toBe('hook');
    }
  });

  it('reconciles attached-Y technique classification across classic/sequential conventions, both sides, actual TE, slot, covered Y, wing, no TE, gap midpoint, Wide 9, and jersey label', () => {
    for (const mirror of [false, true]) {
      const s = mirror ? -1 : 1;
      const sideName = mirror ? 'left' : 'right';
      const boundHash = mirror ? 'left' : 'right';
      const sfY53 = setDefensiveFront(setBall(practicePlay(slantEntry, mirror)!, boundHash), 'youth-53');
      const attachedY = makeEligibleAttachedY(sfY53, s);

      // Reconciled positive contract (after attached-Y.patch):
      // DE-S at +/-6.7 is within 0.35 yd head-up tolerance of attached outermost on-line Y at +/-7.0 -> code '6'
      for (const style of ['classic', 'sequential'] as const) {
        const deHeadUp = dlTechniques(attachedY, style).find(t => t.role === 'DE-S');
        expect(deHeadUp).toMatchObject({
          code: '6',
          side: sideName,
          description: `Head up on ${sideName} attached Y`,
        });
        expect(deHeadUp?.ambiguous).toBeFalsy();
      }

      // Inside shoulder (+/-6.4) & outside shoulder (+/-7.6) under BOTH classic (7/6/9) and sequential (6i/6/7)
      const insidePlay = moveDefenderX(attachedY, 'DE-S', s * 6.4);
      expect(dlTechniques(insidePlay, 'classic').find(t => t.role === 'DE-S')?.code).toBe('7');
      expect(dlTechniques(insidePlay, 'sequential').find(t => t.role === 'DE-S')?.code).toBe('6i');

      const outsidePlay = moveDefenderX(attachedY, 'DE-S', s * 7.6);
      expect(dlTechniques(outsidePlay, 'classic').find(t => t.role === 'DE-S')?.code).toBe('9');
      expect(dlTechniques(outsidePlay, 'sequential').find(t => t.role === 'DE-S')?.code).toBe('7');

      // C-gap midpoint between Tackle (4.6) and attached Y (7.0) is 5.8 -> ambiguous 'C'
      const cGapMid = moveDefenderX(attachedY, 'DE-S', s * 5.8);
      expect(dlTechniques(cGapMid, 'classic').find(t => t.role === 'DE-S')).toMatchObject({
        code: 'C',
        gap: 'C',
        ambiguous: true,
      });

      // Wide 9 beyond attached Y (+/-9.0)
      const wide9 = moveDefenderX(attachedY, 'DE-S', s * 9.0);
      expect(dlTechniques(wide9, 'classic').find(t => t.role === 'DE-S')).toMatchObject({
        code: 'Wide 9',
        description: `Wide outside ${sideName} attached Y`,
      });

      // Split slot (detached Y), covered Y (Z stays on line outside Y), wing Y (off line), and opposite no-TE side -> Edge (ambiguous)
      const coveredY = makeCoveredY(sfY53, s);
      const wingY = makeWingY(sfY53, s);
      for (const nonAttached of [sfY53, coveredY, wingY]) {
        const de = dlTechniques(nonAttached, 'classic').find(t => t.role === 'DE-S');
        expect(de).toMatchObject({ code: 'Edge', ambiguous: true });
      }
      // Opposite side has no attached TE -> DE-W stays Edge (ambiguous)
      expect(dlTechniques(attachedY, 'classic').find(t => t.role === 'DE-W')).toMatchObject({
        code: 'Edge',
        ambiguous: true,
      });

      // Jersey label alone ('TE' or 'Y' label on an H/Z receiver) never grants an attached-TE landmark
      const hId = offRole(sfY53, 'H').id;
      const fakeLabelPlay = setOnLine(
        setLabel(movePlayer(sfY53, hId, { x: -s * 7, y: -0.5 }), hId, 'TE'),
        hId,
        true,
      );
      expect(dlTechniques(fakeLabelPlay, 'classic').find(t => t.role === 'DE-W')).toMatchObject({
        code: 'Edge',
        ambiguous: true,
      });
    }

    // Actual TE landmark (Trey Right, TE at +6.9) under both naming conventions & both sides
    const trey = setDefensiveFront(
      setDefense(createPlayDocV4('trey-tech', SPREAD_FORMATIONS.find(f => f.id === 'trey-right')!), 'cover-3'),
      'youth-53',
    );
    expect(dlTechniques(trey, 'classic').find(t => t.role === 'DE-S')).toMatchObject({
      code: '6',
      side: 'right',
      description: 'Head up on right tight end',
    });
    expect(dlTechniques(flipPlay(trey), 'classic').find(t => t.role === 'DE-S')).toMatchObject({
      code: '6',
      side: 'left',
      description: 'Head up on left tight end',
    });
    expect(dlTechniques(moveDefenderX(trey, 'DE-S', 6.3), 'sequential').find(t => t.role === 'DE-S')?.code).toBe('6i');
    expect(dlTechniques(moveDefenderX(trey, 'DE-S', 7.5), 'sequential').find(t => t.role === 'DE-S')?.code).toBe('7');
  });

  it('preserves all 22 IDs, 0 OOB, flipPlay twice, live motion contract, read keys, depth edits, and double pressure + paired stunts', () => {
    for (const entry of [slantEntry, zoneEntry]) {
      for (const mirror of [false, true]) {
        for (const front of liveFronts) {
          for (const look of practiceLooks(entry, mirror, front.id)) {
            if (!supportsFrontCoverage(front.id, look.id)) continue;
            for (const hash of HASHES) {
              const p = setBall(look.play, hash);
              const field = FIELD_PROFILES[p.fieldProfileId];
              const center = fieldCenterX(field, hash);
              const all22 = [...p.players, ...p.defense!.defenders];
              expect(all22).toHaveLength(22);
              expect(new Set(p.players.map(x => x.id)).size).toBe(11);
              expect(new Set(p.defense!.defenders.map(x => x.id)).size).toBe(11);
              expect(all22.every(x => Math.abs(x.at.x - center) < field.widthYd / 2)).toBe(true);

              // Flip twice restores exact original coordinates
              const twice = flipPlay(flipPlay(p));
              expect(twice.players.map(x => x.at)).toEqual(p.players.map(x => x.at));
              expect(twice.defense!.defenders.map(x => x.at)).toEqual(p.defense!.defenders.map(x => x.at));

              // Source-level contract check (browser proof in verify-ag09-rendered-2d-3d.mjs independently checks rendered 2D/3D DOM/canvas)
              const live = resolveLivePlay(p);
              const jobs = allFilmJobs(p, live);
              expect(jobs).toHaveLength(22);
              expect(live.liveMotion).toBeDefined();
              for (const t of [0, 0.45, live.duration]) {
                const s2d = live.sample(t);
                const m3d = live.liveMotion!(t);
                expect(Object.keys(s2d.positions)).toHaveLength(11);
                expect(s2d.ball).toBeDefined();
                expect(m3d.football).toBeDefined();
                expect(s2d.ball!.x).toBeCloseTo(m3d.football!.x, 5);
                expect(s2d.ball!.y).toBeCloseTo(m3d.football!.y, 5);
                expect(Object.keys(m3d.defense)).toHaveLength(11);
                if (t === 0) {
                  for (const d of p.defense!.defenders) {
                    expect(m3d.defense[d.id].x).toBeCloseTo(d.at.x, 5);
                    expect(m3d.defense[d.id].y).toBeCloseTo(d.at.y, 5);
                  }
                }
                // Verify teachingMotion is non-null and finite across all 11 defenders
                const tm = teachingMotion(p, live, t, true);
                for (const d of p.defense!.defenders) {
                  expect(Number.isFinite(tm.defense[d.id].x)).toBe(true);
                  expect(Number.isFinite(tm.defense[d.id].y)).toBe(true);
                }
              }
            }
          }
        }
      }
    }

    // Depth edits + hash order commutativity + changed-read guard on youth-53, 34-base & 43-over
    for (const frontId of ['43-over', '34-base', 'youth-53'] as const) {
      for (const mirror of [false, true]) {
        const base = practiceLooks(slantEntry, mirror, frontId).find(l => l.id === 'cover-3')!.play;
        const hash = mirror ? 'left' : 'right';
        const zId = offRole(base, 'Z').id;
        const editThenHash = setBall(setRouteDepth(base, zId, 8), hash, 'fit-library');
        const hashThenEdit = setRouteDepth(setBall(base, hash, 'fit-library'), zId, 8);
        expect(editThenHash).toEqual(hashThenEdit);
        expect(installedRead(editThenHash)).toBeUndefined();
        expect(isPaused(installCheck(editThenHash), 'player-check')).toBe(true);

        const confirmed = confirmProgression(setRouteDepth(base, zId, 8), [offRole(base, 'X').id, zId]);
        expect(setBall(confirmed, hash, 'fit-library').read).toEqual([]);
      }
    }

    // Double pressure + paired stunts on compressed boundary (nickel-425 & 34-base, both mirrors)
    for (const frontId of ['nickel-425', '34-base'] as const) {
      for (const mirror of [false, true]) {
        const hash = mirror ? 'left' : 'right';
        const base = setDefensiveFront(setBall(practicePlay(slantEntry, mirror)!, hash), frontId);
        const call = setDefensiveCall(base, 'double-fire+tex+opp-et+roll-3');
        const live = resolveLivePlay(call);
        expect(live.finish?.targetId).toBe(offRole(call, 'Z').id);
        expect(call.defense!.defenders.find(d => d.id === live.finish?.keyId)?.role).toBe(
          frontId === 'nickel-425' ? 'NICKEL' : 'SAM',
        );
      }
    }
  });

  it('classifier never grants eligibility, perimeter block, read or approval: attached Y and wing Y remain fail-closed while preserving youth-53 outside leverage', () => {
    for (const mirror of [false, true]) {
      const side = mirror ? -1 : 1;
      const boundHash = mirror ? 'left' : 'right';

      const sfY53 = setDefensiveFront(setBall(practicePlay(slantEntry, mirror)!, boundHash), 'youth-53');
      const sfAttached = makeEligibleAttachedY(sfY53, side);
      const sfWing = makeWingY(sfY53, side);

      // Even though dlTechniques now recognizes attached Y (code '6'), read/approval still fail closed!
      expect(dlTechniques(sfAttached, 'classic').find(t => t.role === 'DE-S')?.code).toBe('6');
      for (const variant of [sfAttached, sfWing]) {
        expect(inspectPlayV4(variant).findings.some(f => f.code === 'qb.review')).toBe(true);
        expect(installCheck(variant).findings.some(f => f.gate === 'G-read-cleared')).toBe(true);
        expect(isPaused(installCheck(variant), 'player-check')).toBe(true);
        expect(byRole(variant, 'SAM')!.at.x).toBeCloseTo(side * 6.8, 5);
        expect(side * (byRole(variant, 'SAM')!.at.x - byRole(variant, 'DE-S')!.at.x)).toBeCloseTo(0.1, 5);
      }

      // Inside Zone: attached Y (Z off line) & wing Y fail closed across all 5 fronts
      for (const frontId of ['43-over', 'nickel-425', '34-base', 'youth-53', 'goal-line-62'] as const) {
        const izBase = setDefensiveFront(setBall(practicePlay(zoneEntry, mirror)!, boundHash), frontId);
        const izAttached = makeEligibleAttachedY(izBase, side);
        const izWing = makeWingY(izBase, side);

        for (const variant of [izAttached, izWing]) {
          expect(inspectPlayV4(variant).findings.some(f => f.code.startsWith('formation.'))).toBe(false);
          expect(resolveLivePlay(variant).perimeter).toBeUndefined();
          if (frontId !== '43-over') {
            expect(installCheck(variant).findings.some(f => f.gate === 'G-unowned-defender')).toBe(true);
            expect(isPaused(installCheck(variant), '3d')).toBe(true);
          }
          if (frontId === 'youth-53') {
            expect(byRole(variant, 'SAM')!.at.x).toBeCloseTo(side * 6.8, 5);
          }
        }
      }
    }
  });
});
