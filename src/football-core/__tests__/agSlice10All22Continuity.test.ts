import { describe, expect, it } from 'vitest';
import { plays } from '../../features/coachDemo/catalog';
import { practiceLooks } from '../../features/coachDemo/rehearsal';
import { setDefensiveCall } from '../defensiveCalls';
import { resolveLivePlay } from '../livePlay';
import { FIELD_PROFILES } from '../playDocumentV4';
import { setBall } from '../playEditsV4';
import { fieldCenterX } from '../receiverSplits';
import { teachingMotion } from '../teachingMotion';

const slantEntry = plays.find(c => c.id === 'slant-flat')!;
const zoneEntry = plays.find(c => c.id === 'inside-zone@1')!;

describe('AG 10 · 60 Hz All-22 simulation continuity, mesh/hand integrity, stationary audit & failure fixtures', () => {
  it('verifies zero discontinuities, zero stationary athletes, valid ball/mesh continuity, and in-bounds travel across 4-3, 4-2-5, 3-4, 5-3 Youth, stunts, double pressure & both mirrors', () => {
    const cases: Array<{
      label: string;
      entry: typeof slantEntry;
      front: '43-over' | 'nickel-425' | '34-base' | 'youth-53';
      hash: 'left' | 'middle' | 'right';
      mirror: boolean;
      pkg?: string;
    }> = [
      { label: '43-over SF base right', entry: slantEntry, front: '43-over', hash: 'right', mirror: false },
      { label: '43-over SF double-fire+tex left-mir', entry: slantEntry, front: '43-over', hash: 'left', mirror: true, pkg: 'double-fire+tex' },
      { label: 'nickel-425 SF double-fire+tex+opp-et+roll-3', entry: slantEntry, front: 'nickel-425', hash: 'right', mirror: false, pkg: 'double-fire+tex+opp-et+roll-3' },
      { label: '34-base SF double-fire+tex+opp-et weak-left', entry: slantEntry, front: '34-base', hash: 'left', mirror: false, pkg: 'double-fire+tex+opp-et' },
      { label: '34-base SF double-fire+tex+opp-et weak-right-mir', entry: slantEntry, front: '34-base', hash: 'right', mirror: true, pkg: 'double-fire+tex+opp-et' },
      { label: 'youth-53 SF mirrored boundary', entry: slantEntry, front: 'youth-53', hash: 'left', mirror: true },
      { label: '43-over IZ mike-fire+tex', entry: zoneEntry, front: '43-over', hash: 'middle', mirror: false, pkg: 'mike-fire+tex' },
      { label: 'nickel-425 IZ double-fire+tex+opp-et mir', entry: zoneEntry, front: 'nickel-425', hash: 'left', mirror: true, pkg: 'double-fire+tex+opp-et' },
      { label: '34-base IZ will-fire+et', entry: zoneEntry, front: '34-base', hash: 'right', mirror: false, pkg: 'will-fire+et' },
      { label: 'youth-53 IZ base', entry: zoneEntry, front: 'youth-53', hash: 'middle', mirror: false },
    ];

    const dt = 1 / 60;
    for (const c of cases) {
      const base = setBall(
        practiceLooks(c.entry, c.mirror, c.front).find(l => l.id === 'cover-3')!.play,
        c.hash,
      );
      const play = c.pkg ? setDefensiveCall(base, c.pkg) : base;
      const live = resolveLivePlay(play);
      expect(live.liveMotion, `${c.label} missing liveMotion`).toBeDefined();
      const field = FIELD_PROFILES[play.fieldProfileId];
      const mid = fieldCenterX(field, c.hash);
      const halfW = field.widthYd / 2;

      const maxTravel: Record<string, number> = {};
      let prevOff = live.sample(0).positions;
      let prevDef = live.liveMotion!(0).defense;

      // Sample 60 Hz across align/snap (0), decision, exchange/throw, pursuit, and whistle
      for (let t = dt; t <= live.duration + 1e-6; t += dt) {
        const tc = Math.min(t, live.duration);
        const s = live.sample(tc);
        const m = live.liveMotion!(tc);
        expect(s.ball, `${c.label} missing ball at t=${tc.toFixed(2)}`).toBeDefined();

        for (const p of play.players) {
          const p0 = prevOff[p.id], p1 = s.positions[p.id];
          const stepDist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
          expect(stepDist / dt, `${c.label} off teleport ${p.role}@${tc.toFixed(2)}`).toBeLessThan(13.5);
          expect(Math.abs(p1.x - mid), `${c.label} off OOB ${p.role}`).toBeLessThanOrEqual(halfW + 0.05);
          maxTravel['O:' + p.role] = (maxTravel['O:' + p.role] ?? 0) + stepDist;
        }
        for (const d of play.defense!.defenders) {
          const d0 = prevDef[d.id], d1 = m.defense[d.id];
          const stepDist = Math.hypot(d1.x - d0.x, d1.y - d0.y);
          expect(stepDist / dt, `${c.label} def teleport ${d.role}@${tc.toFixed(2)}`).toBeLessThan(13.5);
          expect(Math.abs(d1.x - mid), `${c.label} def OOB ${d.role}`).toBeLessThanOrEqual(halfW + 0.05);
          maxTravel['D:' + d.role] = (maxTravel['D:' + d.role] ?? 0) + stepDist;
        }
        prevOff = s.positions;
        prevDef = m.defense;
      }

      // Every single one of the 22 athletes participates (no accidentally frozen players)
      for (const [roleKey, total] of Object.entries(maxTravel)) {
        expect(total, `${c.label} stationary athlete ${roleKey}`).toBeGreaterThan(0.15);
      }

      // On Inside Zone, verify exact mesh & handoff ball/hand continuity via teachingMotion
      if (c.entry.id === 'inside-zone@1') {
        const qb = play.players.find(p => p.role === 'QB')!;
        const rb = play.players.find(p => p.role === 'RB')!;
        const atMesh = live.sample(0.4);
        const atGive = live.sample(0.8);
        const mGive = teachingMotion(play, live, 0.8, false);
        expect(mGive.football).toBeDefined();
        expect(Math.hypot(atMesh.positions[qb.id].x - atMesh.positions[rb.id].x, atMesh.positions[qb.id].y - atMesh.positions[rb.id].y)).toBeLessThan(1.4);
        expect(Math.hypot(atGive.positions[qb.id].x - atGive.positions[rb.id].x, atGive.positions[qb.id].y - atGive.positions[rb.id].y)).toBeLessThan(1.4);
        // Ball transitions cleanly from QB carrier before handoff to RB carrier at handoff
        expect(atMesh.carrier).toBe(qb.id);
        expect(atGive.carrier).toBe(rb.id);
      }
    }
  }, 30000);
});
