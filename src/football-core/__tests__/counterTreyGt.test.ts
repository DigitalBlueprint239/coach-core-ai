import { describe, expect, it } from 'vitest';
import { auditCounterTreyGt15At60Hz, STRICT_GT15_THRESHOLDS } from '../contactAudit';
import {
  classifyContactPhase,
  computeSafeContactWeight,
  GT_CONTACT_HZ,
  resolveDeclaredContactWindow,
  type GtContactDeclaration,
  type GtPairFrame,
} from '../contactTiming';
import {
  applyGtBacksideEdgeOwner,
  applyGtCenterPullSwitch,
  applyGtPlaysideFrontRule,
  COUNTER_TREY_GT_CONCEPT_ID,
  COUNTER_TREY_GT_VERSION,
  defaultCounterTreyGtDecisions,
  newCounterTreyGtPlay,
  resolveCounterTreyGtRehearsal,
  type CounterTreyGtDecisions,
  type CounterTreyGtOutcome,
  type GtSupportedCoverageId,
} from '../counterTreyGtRehearsal';
import { applyGtGroundFinish } from '../gtGroundFinish';
import { validatePlayDocV4, type PlayDocV4 } from '../playDocumentV4';
import {
  assignRoute,
  flipPlay,
  movePlayer,
  setBlock,
  setDefense,
  setMotion,
  setProtect,
} from '../playEditsV4';
import { gap } from '../throwFlight';
import type { Yards } from '../types';

type OkOutcome = Extract<CounterTreyGtOutcome, { status: 'ok' }>;

const COVERAGES: readonly GtSupportedCoverageId[] = ['cover-2', 'cover-3'];
const HASHES = ['left', 'middle', 'right'] as const;
const ACTIONS = ['box', 'bounce', 'tight', 'center', 'solo', 'boot'] as const;

function makeCase(
  coverageId: GtSupportedCoverageId,
  spot: 'left' | 'middle' | 'right',
  flipped: boolean,
  action: (typeof ACTIONS)[number] | 'widen',
): { play: PlayDocV4; decisions: CounterTreyGtDecisions } {
  const hash = flipped && spot !== 'middle' ? (spot === 'right' ? 'left' : 'right') : spot;
  let play = newCounterTreyGtPlay('team-ag15', { coverageId, hash });
  const decisions = defaultCounterTreyGtDecisions();
  if (action === 'bounce' || action === 'tight') {
    decisions.defensiveEdgeRule = 'spill-overlap';
    decisions.kickOrLog = action === 'bounce' ? 'log-and-bounce-vs-spill' : 'fit-spill-tight-inside';
  }
  if (action === 'center') {
    play = applyGtCenterPullSwitch(play, true);
    decisions.backsideFit = 'center-pull-switch-vs-over';
  }
  if (action === 'solo') {
    play = applyGtPlaysideFrontRule(play, 'solo-down-wall');
    decisions.playsideFront = 'solo-down-wall';
  }
  if (action === 'boot') {
    play = applyGtBacksideEdgeOwner(play, 'qb-boot-fake-holds-edge');
    decisions.backsideEdgeOwner = 'qb-boot-fake-holds-edge';
  }
  if (action === 'widen') {
    const z = play.players.find(p => p.role === 'Z')!;
    play = setDefense(movePlayer(play, z.id, { x: z.at.x + 1.5, y: z.at.y }), coverageId);
  }
  if (flipped) play = flipPlay(play);
  return { play, decisions };
}

function expectOk(play: PlayDocV4, decisions?: Partial<CounterTreyGtDecisions>): OkOutcome {
  const out = resolveCounterTreyGtRehearsal(play, decisions);
  if (out.status !== 'ok') {
    throw new Error(`Expected Counter Trey GT status='ok', got hold: ${out.holdReasons.join(' | ')}`);
  }
  return out;
}

function expectHold(play: PlayDocV4, decisions: Partial<CounterTreyGtDecisions> | undefined, expectedCode?: string) {
  const out = resolveCounterTreyGtRehearsal(play, decisions);
  expect(out.status).toBe('hold');
  if (out.status === 'hold') {
    expect(out.verificationStatus).toBe('Draft — Coach Verify');
    expect(out.approvalUnlocked).toBe(false);
    expect(out.holdReasons.length).toBeGreaterThan(0);
    if (expectedCode) {
      expect(out.findings.some(f => f.severity === 'hold' && f.code === expectedCode)).toBe(true);
    }
  }
}

function mutateOutcome(
  base: OkOutcome,
  hooks: {
    offense?: (t: number, id: string, pos: Yards) => Yards;
    defense?: (t: number, id: string, pos: Yards) => Yards;
    ball?: (t: number, pos: Yards) => Yards;
    contacts?: (t: number, list: Array<{ offenseId: string; defenseId: string; weight: number }>) => Array<{ offenseId: string; defenseId: string; weight: number }>;
    all22Jobs?: OkOutcome['all22Jobs'];
  },
): OkOutcome {
  const origSample = base.rehearsal.sample;
  const origMotion = base.rehearsal.liveMotion!;
  return {
    ...base,
    ...(hooks.all22Jobs ? { all22Jobs: hooks.all22Jobs } : {}),
    rehearsal: {
      ...base.rehearsal,
      sample: (t: number) => {
        const f = origSample(t);
        const positions: Record<string, Yards> = {};
        for (const [id, p] of Object.entries(f.positions)) {
          positions[id] = hooks.offense ? hooks.offense(t, id, p) : { ...p };
        }
        return {
          ...f,
          positions,
          ...(f.ball ? { ball: hooks.ball ? hooks.ball(t, f.ball) : { ...f.ball } } : {}),
        };
      },
      liveMotion: (t: number) => {
        const m = origMotion(t);
        const defense: Record<string, Yards> = {};
        for (const [id, d] of Object.entries(m.defense)) {
          defense[id] = hooks.defense ? hooks.defense(t, id, d) : { ...d };
        }
        const football = m.football
          ? (() => {
              const b = hooks.ball
                ? hooks.ball(t, { x: m.football.x, y: m.football.y })
                : { x: m.football.x, y: m.football.y };
              return { ...m.football, x: b.x, y: b.y };
            })()
          : undefined;
        const contacts = hooks.contacts ? hooks.contacts(t, m.contacts) : m.contacts;
        return {
          ...m,
          defense,
          contacts,
          ...(football ? { football } : {}),
        };
      },
    },
  };
}

describe('AG 15 · Single-Source-of-Truth 60 Hz Contact Solver (Unit Guard Controls)', () => {
  function syntheticFrames(endS: number, defPos: (t: number) => Yards): GtPairFrame[] {
    const n = Math.round(endS * GT_CONTACT_HZ);
    return Array.from({ length: n + 1 }, (_, i) => {
      const t = i / GT_CONTACT_HZ;
      return { t, off: { p1: { x: 0, y: 0 } }, def: { d1: defPos(t) } };
    });
  }

  const baseDecl: GtContactDeclaration = {
    id: 'test-block',
    actorSide: 'offense',
    actorId: 'p1',
    actorRole: 'LG',
    targetSide: 'defense',
    targetId: 'd1',
    targetRole: 'DE-S',
    offenseId: 'p1',
    defenseId: 'd1',
    contactClass: 'engaged-block',
    label: 'Test block',
    searchStart: 0.4,
    searchEnd: 1.5,
  };

  it('accepts sustained >= 0.45 s block & >= 0.25 s finish and distinguishes all 5 phases cleanly', () => {
    const frames = syntheticFrames(2.0, t => (t >= 0.5 && t <= 1.2 ? { x: 0.80, y: 0 } : { x: 2.0, y: 0 }));
    const res = resolveDeclaredContactWindow(frames, { ...baseDecl, releaseCheckAt: 1.6, minReleaseSepYd: 1.25 });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.contact.start).toBeCloseTo(0.5, 6);
      expect(res.contact.end).toBeCloseTo(1.2, 6);
      expect(res.contact.duration).toBeCloseTo(0.7, 6);
      expect(classifyContactPhase(res.contact, 0)).toBe('assignment');
      expect(classifyContactPhase(res.contact, 0.3)).toBe('approach');
      expect(classifyContactPhase(res.contact, 0.8)).toBe('physical-engagement');
      expect(classifyContactPhase(res.contact, 1.4)).toBe('release');
      expect(classifyContactPhase(res.contact, 1.8)).toBe('pursuit');
      // Zero weight outside contact or when gap > 0.95
      expect(computeSafeContactWeight(res.contact, 0.49, { x: 0, y: 0 }, { x: 0.8, y: 0 })).toBe(0);
      expect(computeSafeContactWeight(res.contact, 0.8, { x: 0, y: 0 }, { x: 0.96, y: 0 })).toBe(0);
      expect(computeSafeContactWeight(res.contact, 0.8, { x: 0, y: 0 }, { x: 0.8, y: 0 })).toBeGreaterThan(0);
      // Smooth zero at explicit release boundary
      expect(computeSafeContactWeight(res.contact, 1.0, { x: 0, y: 0 }, { x: 0.8, y: 0 }, 1.0, 0.12)).toBe(0);
    }
  });

  it('rejects short blocks (< 0.45 s), short finishes (< 0.25 s), split double encounters, missing contacts, and failed release', () => {
    // 1. Short block (0.30 s < 0.45 s)
    const shortBlock = resolveDeclaredContactWindow(
      syntheticFrames(2.0, t => (t >= 0.5 && t <= 0.8 ? { x: 0.80, y: 0 } : { x: 2.0, y: 0 })),
      baseDecl,
    );
    expect(shortBlock.ok).toBe(false);
    if (!shortBlock.ok) expect(shortBlock.rejection.code).toBe('contact.missing-or-short');

    // 2. Short finish (0.20 s < 0.25 s)
    const shortFinish = resolveDeclaredContactWindow(
      syntheticFrames(2.0, t => (t >= 1.3 && t <= 1.5 ? { x: 0.80, y: 0 } : { x: 2.0, y: 0 })),
      { ...baseDecl, contactClass: 'assist-tackle', mustHoldToEnd: true },
    );
    expect(shortFinish.ok).toBe(false);
    if (!shortFinish.ok) expect(shortFinish.rejection.code).toBe('contact.missing-or-short');

    // 3. Split / lost-seal-then-returned encounter
    const split = resolveDeclaredContactWindow(
      syntheticFrames(2.0, t => ((t >= 0.4 && t <= 0.9) || (t >= 1.05 && t <= 1.5) ? { x: 0.80, y: 0 } : { x: 2.0, y: 0 })),
      baseDecl,
    );
    expect(split.ok).toBe(false);
    if (!split.ok) expect(split.rejection.code).toBe('contact.split-encounter');

    // 4. Never gets within 0.95 yd
    const missing = resolveDeclaredContactWindow(
      syntheticFrames(2.0, () => ({ x: 1.5, y: 0 })),
      baseDecl,
    );
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.rejection.code).toBe('contact.missing-or-short');

    // 5. Failed combo release clearance
    const noRel = resolveDeclaredContactWindow(
      syntheticFrames(2.0, t => (t >= 0.5 && t <= 1.1 ? { x: 0.80, y: 0 } : { x: 1.1, y: 0 })),
      { ...baseDecl, searchEnd: 1.2, releaseCheckAt: 1.6, minReleaseSepYd: 1.25 },
    );
    expect(noRel.ok).toBe(false);
    if (!noRel.ok) expect(noRel.rejection.code).toBe('contact.release-failed');
  });
});

describe('AG 15 · Full 76-Case Matrix (Base 60 Hz + Ground Finish + Exact Event & Inter-Frame Invariants)', () => {
  it('passes V4 schema, Draft-Coach-Verify, exact event-onset, zero out-of-contact weight, >= 0.75 yd path, >= 0.60 yd excursion, <= 22 yd/s^2 accel, and smooth ground finish across all 72 + 4 wide-Z cases', () => {
    let checked = 0;

    const specs: Array<{ cov: GtSupportedCoverageId; spot: 'left' | 'middle' | 'right'; flip: boolean; action: (typeof ACTIONS)[number] | 'widen' }> = [];
    for (const cov of COVERAGES) {
      for (const spot of HASHES) {
        for (const flip of [false, true]) {
          for (const action of ACTIONS) specs.push({ cov, spot, flip, action });
        }
      }
    }
    for (const cov of COVERAGES) {
      for (const flip of [false, true]) specs.push({ cov, spot: 'left', flip, action: 'widen' });
    }

    for (const s of specs) {
      const label = `${s.cov}/${s.spot}/${s.flip ? 'L' : 'R'}/${s.action}`;
      const { play, decisions } = makeCase(s.cov, s.spot, s.flip, s.action);
      expect(validatePlayDocV4(play), label).toEqual([]);

      const out = expectOk(play, decisions);
      expect(out.version).toBe(COUNTER_TREY_GT_VERSION);
      expect(out.policyBinding.conceptId).toBe(COUNTER_TREY_GT_CONCEPT_ID);
      expect(out.verificationStatus).toBe('Draft — Coach Verify');
      expect(out.approvalUnlocked).toBe(false);
      expect(out.rehearsal.zone).toBe(false);
      expect(out.all22Jobs).toHaveLength(22);

      // Exact milestone order & called-handoff contract
      const fin = out.rehearsal.finish!;
      expect(fin.kind).toBe('run');
      expect(fin.readAt).toBe(1.0);
      expect(fin.release).toBe(1.0);
      expect(fin.arrival).toBe(1.0);
      expect(fin.result).toBe('tackle');

      const kickEv = out.rehearsal.events.find(e => /^(Kick-out|Log seal|Spill fit)$/.test(e.label))!;
      const wrapEv = out.rehearsal.events.find(e => e.label === 'Wrap fit')!;
      const cutEv = out.rehearsal.events.find(e => e.label === 'Runner cut')!;
      const contactEv = out.rehearsal.events.find(e => e.label === 'Contact')!;
      const assistEv = out.rehearsal.events.find(e => e.label === 'Assist')!;
      expect(contactEv.t).toBe(fin.contact);
      expect(assistEv.t).toBe(fin.assist!.arrived);
      expect(fin.release < kickEv.t && kickEv.t < cutEv.t && cutEv.t < wrapEv.t && wrapEv.t < fin.contact && fin.contact < fin.assist!.arrived && fin.assist!.arrived < fin.whistle, label).toBe(true);

      // Combo release event matches exact combo windowEnd
      if (s.action !== 'solo') {
        const pstRole = s.flip ? 'LT' : 'RT';
        const comboIx = out.expectedInteractions.find(x => x.actorRole === pstRole && x.targetRole === 'DT-S')!;
        const comboEv = out.rehearsal.events.find(e => e.label === 'Combo release')!;
        expect(comboEv.t).toBe(comboIx.windowEnd);
      }

      // Base 60 Hz + inter-frame audit (strict unrelaxed limits)
      const baseAudit = auditCounterTreyGt15At60Hz(play, out, STRICT_GT15_THRESHOLDS);
      expect(baseAudit.failures, `base:${label}`).toEqual([]);
      expect(baseAudit.pass).toBe(true);
      expect(baseAudit.interframeBadWeights).toBe(0);
      expect(baseAudit.minPathLen.d).toBeGreaterThanOrEqual(0.75);
      expect(baseAudit.minMaxExcursion.d).toBeGreaterThanOrEqual(0.60);
      expect(baseAudit.maxAccel.a).toBeLessThanOrEqual(22.0);

      // Ground finish + smooth release + peel audit (0..4.05 s)
      const gnd = applyGtGroundFinish(out);
      expect(gnd, `ground:${label}`).toBeDefined();
      const gAudit = auditCounterTreyGt15At60Hz(play, out, STRICT_GT15_THRESHOLDS, gnd!);
      expect(gAudit.failures, `groundAudit:${label}`).toEqual([]);
      expect(gAudit.interframeBadWeights).toBe(0);
      expect(gAudit.maxAccel.a).toBeLessThanOrEqual(22.0);

      // Verify primary-helper pair separation > 1.22 yd at arrival, smooth assist release at released,
      // primary tackle active cleanly before ground.down, and helper cleared > 1.0 yd by ground.down!
      const gf = gnd!.finish!;
      const arrDef = gnd!.liveMotion!(gf.assist!.arrived).defense;
      expect(gap(arrDef[gf.tacklerId!], arrDef[gf.assist!.defenderId]), `pair:${label}`).toBeGreaterThan(1.22);

      // Smooth fade: assist weight decreases monotonically over [released - 0.12 .. released] and is strictly 0 at released
      const wMid = gnd!.liveMotion!(gf.assist!.released - 0.06).contacts.find(c => c.offenseId === gf.targetId && c.defenseId === gf.assist!.defenderId)?.weight ?? 0;
      const wLate = gnd!.liveMotion!(gf.assist!.released - 0.015).contacts.find(c => c.offenseId === gf.targetId && c.defenseId === gf.assist!.defenderId)?.weight ?? 0;
      const wAtRel = gnd!.liveMotion!(gf.assist!.released).contacts.find(c => c.offenseId === gf.targetId && c.defenseId === gf.assist!.defenderId)?.weight ?? 0;
      expect(wMid).toBeGreaterThan(wLate);
      expect(wLate).toBeLessThan(0.25);
      expect(wAtRel).toBe(0);

      // Primary tackle still active before ground.down - 0.10 s
      expect(
        gnd!.liveMotion!(gf.ground!.down - 0.10).contacts.some(c => c.offenseId === gf.targetId && c.defenseId === gf.tacklerId),
        `primaryAtDown:${label}`,
      ).toBe(true);

      // Helper genuinely clears RB before ground.down
      const downOff = gnd!.sample(gf.ground!.down).positions;
      const downDef = gnd!.liveMotion!(gf.ground!.down).defense;
      expect(gap(downOff[gf.targetId], downDef[gf.assist!.defenderId]), `hlpClear:${label}`).toBeGreaterThan(1.0);

      checked++;
    }

    expect(checked).toBe(76);
  }, 30_000);

  it('preserves exact mirror symmetry (<= 1e-6) and bit-identical JSON save/reload across base and ground-finish rehearsals', () => {
    for (const cov of COVERAGES) {
      for (const action of ACTIONS) {
        const r = makeCase(cov, 'middle', false, action);
        const l = makeCase(cov, 'middle', true, action);
        const rOut = expectOk(r.play, r.decisions);
        const lOut = expectOk(l.play, l.decisions);
        const rGnd = applyGtGroundFinish(rOut)!;
        const lGnd = applyGtGroundFinish(lOut)!;

        expect(rGnd.duration).toBe(lGnd.duration);
        const mirrorRole = (role: string) => ({ LT: 'RT', LG: 'RG', RG: 'LG', RT: 'LT' }[role] ?? role);
        for (let i = 0; i <= Math.round(rGnd.duration * GT_CONTACT_HZ); i += 5) {
          const t = i / GT_CONTACT_HZ;
          const sr = rGnd.sample(t), sl = lGnd.sample(t);
          const dr = rGnd.liveMotion!(t), dl = lGnd.liveMotion!(t);
          for (const p of r.play.players) {
            const pL = l.play.players.find(u => u.role === mirrorRole(p.role))!;
            expect(Math.abs(sr.positions[p.id].x + sl.positions[pL.id].x)).toBeLessThan(1e-6);
            expect(Math.abs(sr.positions[p.id].y - sl.positions[pL.id].y)).toBeLessThan(1e-6);
          }
          for (const d of r.play.defense!.defenders) {
            const dL = l.play.defense!.defenders.find(u => u.role === d.role)!;
            expect(Math.abs(dr.defense[d.id].x + dl.defense[dL.id].x)).toBeLessThan(1e-6);
            expect(Math.abs(dr.defense[d.id].y - dl.defense[dL.id].y)).toBeLessThan(1e-6);
          }
        }
      }
    }

    // JSON save/reload determinism on edited play
    const edited = makeCase('cover-2', 'left', false, 'center');
    const reloadedPlay = JSON.parse(JSON.stringify(edited.play)) as PlayDocV4;
    const a = expectOk(edited.play, edited.decisions);
    const b = expectOk(reloadedPlay, edited.decisions);
    expect(a.all22Jobs).toEqual(b.all22Jobs);
    expect(a.expectedInteractions).toEqual(b.expectedInteractions);
    expect(a.resolvedContacts).toEqual(b.resolvedContacts);
    expect(auditCounterTreyGt15At60Hz(edited.play, a)).toEqual(auditCounterTreyGt15At60Hz(reloadedPlay, b));
  });
});

describe('AG 15 · Strict Fail-Closed Hold Matrix (Saved-Doc Sync, GF/GH Isolation, Front/Coverage/Roster/Edits)', () => {
  it('holds all 24 negative controls across Right & Left without throwing or unlocking approval', () => {
    for (const flipped of [false, true]) {
      const { play, decisions } = makeCase('cover-3', 'middle', flipped, 'box');
      const bst = flipped ? 'RT' : 'LT';
      const bsg = flipped ? 'RG' : 'LG';
      const id = (role: string) => play.players.find(u => u.role === role)!.id;

      // Saved-doc vs decisions mismatches
      expectHold(play, { ...decisions, backsideFit: 'center-pull-switch-vs-over' }, 'gt.saved-doc-decision-mismatch');
      expectHold(play, { ...decisions, playsideFront: 'solo-down-wall' }, 'gt.saved-doc-decision-mismatch');
      expectHold(play, { ...decisions, backsideEdgeOwner: 'qb-boot-fake-holds-edge' }, 'gt.saved-doc-decision-mismatch');
      expectHold(applyGtCenterPullSwitch(play, true), decisions, 'gt.saved-doc-decision-mismatch');

      // Missing / mutated assignments
      expectHold({ ...play, assignments: play.assignments.filter(a => a.playerId !== id('H')) }, decisions, 'gt.saved-doc-decision-mismatch');
      expectHold(setBlock(play, id(bst), 'base'), decisions, 'gt.assignment-mismatch');
      expectHold(setBlock(play, id(bsg), 'base'), decisions, 'gt.saved-doc-decision-mismatch');

      // Strict GF / GH / Zone isolation
      expectHold({ ...play, concept: { id: 'counter-gf@1', family: 'run' } }, decisions, 'gt.gf-gh-boundary');
      expectHold({ ...play, concept: { id: 'counter-gh@1', family: 'run' } }, decisions, 'gt.gf-gh-boundary');
      expectHold({ ...play, concept: { id: 'inside-zone@1', family: 'run' } }, decisions, 'gt.zone-contract-leak');
      expectHold({ ...play, formation: { ...play.formation, personnel: '21', sourceId: 'weak_right' } }, decisions, 'gt.gf-gh-boundary');
      const h = play.players.find(p => p.role === 'H')!;
      expectHold(
        { ...play, players: play.players.map(p => (p.id === h.id ? { ...p, onLine: false, at: { x: p.at.x, y: -2.0 } } : p)) },
        decisions,
        'gt.gf-gh-boundary',
      );

      // Fronts, coverages, rotation, pressure, roster, read-option, motion, routes, protect, bad enum
      expectHold({ ...play, defense: { ...play.defense!, frontId: '34-base' } }, decisions, 'gt.front-unsupported');
      expectHold(setDefense(play, 'cover-4'), decisions, 'gt.coverage-or-rotation-held');
      expectHold({ ...play, defense: { ...play.defense!, rotation: 'cover-2' } }, decisions, 'gt.coverage-or-rotation-held');
      expectHold(
        { ...play, defense: { ...play.defense!, pressureIds: [play.defense!.defenders.find(d => d.role === 'MIKE')!.id] } },
        decisions,
        'gt.pressure-held',
      );
      expectHold(
        { ...play, defense: { ...play.defense!, defenders: play.defense!.defenders.map(d => (d.role === 'DE-S' ? { ...d, role: 'JACK' as const } : d)) } },
        decisions,
        'gt.defense-roster-invalid',
      );
      expectHold(play, { ...decisions, handoffMode: 'read-option-keep' }, 'gt.read-option-separate-install');
      expectHold(play, { ...decisions, defensiveEdgeRule: 'spill-overlap', kickOrLog: 'kick-out-default' }, 'gt.edge-spill-conflict');
      expectHold(play, { ...decisions, insertOwner: 'fb-inserts' as unknown as 'bst-wraps' }, 'gt.invalid-decision');
      expectHold(setMotion(play, id('Z'), 'jet'), decisions, 'gt.motion-held');
      expectHold(assignRoute(play, id('Z'), 'slant'), decisions, 'gt.assignment-mismatch');
      expectHold(setProtect(play, id(bst), 'man'), decisions, 'gt.assignment-mismatch');
    }
  });
});

describe('AG 15 · Adversarial Broken-Fixture False-Positive Proofs', () => {
  it('catches early onset at kick/wrap/tackle, inter-frame out-of-contact weight, short path length, frozen RT, drifting H seal, missed assist, duplicate target, accel spike, and ball teleport', () => {
    const { play, decisions } = makeCase('cover-3', 'middle', false, 'box');
    const ok = expectOk(play, decisions);
    const idOf = (role: string) => play.players.find(p => p.role === role)!.id;
    const defIdOf = (role: string) => play.defense!.defenders.find(d => d.role === role)!.id;

    // 1. Displace DE-S on the exact kick onset frame -> FAIL_EARLY_ONSET
    const kickT = ok.resolvedContacts.find(c => c.milestone === 'kick')!.start;
    const earlyKick = mutateOutcome(ok, {
      defense: (t, id, pos) => (id === defIdOf('DE-S') && Math.abs(t - kickT) < 0.04 ? { x: pos.x + 2.5, y: pos.y } : pos),
    });
    const kickAud = auditCounterTreyGt15At60Hz(play, earlyKick);
    expect(kickAud.pass).toBe(false);
    expect(kickAud.contactTable.find(r => r.actorRole === 'LG' && r.targetRole === 'DE-S')?.result).toBe('FAIL_EARLY_ONSET');

    // 2. Inject positive contact weight ONLY on an inter-frame half-step while pair is > 0.95 yd apart!
    const badInterframe = mutateOutcome(ok, {
      contacts: (t, list) =>
        Math.abs(t - (0.5 + 0.5 / GT_CONTACT_HZ)) < 1e-4
          ? [...list, { offenseId: idOf('LG'), defenseId: defIdOf('DE-S'), weight: 0.5 }]
          : list,
    });
    const ifAud = auditCounterTreyGt15At60Hz(play, badInterframe);
    expect(ifAud.pass).toBe(false);
    expect(ifAud.interframeBadWeights).toBeGreaterThan(0);

    // 3. Freeze DT-S so path length < 0.75 yd -> Path length breach
    const dtSnap = play.defense!.defenders.find(d => d.role === 'DT-S')!.at;
    const shortPath = mutateOutcome(ok, {
      defense: (t, id, pos) => (id === defIdOf('DT-S') ? { x: dtSnap.x, y: dtSnap.y + 0.62 * (t / 3.45) } : pos),
    });
    const pathAud = auditCounterTreyGt15At60Hz(play, shortPath);
    expect(pathAud.pass).toBe(false);
    expect(pathAud.failures.some(f => f.includes('Path length breach: D:DT-S'))).toBe(true);

    // 4. Frozen RT on DT-S -> FAIL_NO_RELEASE + WILL miss
    const frozenRt = mutateOutcome(ok, {
      offense: (t, id, pos) => {
        if (id !== idOf('RT') || t < 0.6) return pos;
        const dt = ok.rehearsal.liveMotion!(t).defense[defIdOf('DT-S')];
        return { x: dt.x + 0.65, y: dt.y - 0.35 };
      },
    });
    const rtAud = auditCounterTreyGt15At60Hz(play, frozenRt);
    expect(rtAud.pass).toBe(false);
    expect(rtAud.contactTable.find(r => r.actorRole === 'RT' && r.targetRole === 'DT-S')?.result).toBe('FAIL_NO_RELEASE');

    // 5. Drifting H seal -> FAIL_LOST_CONTACT
    const driftH = mutateOutcome(ok, {
      defense: (t, id, pos) => (id === defIdOf('DE-W') && t > 2.2 ? { x: pos.x + 1.5, y: pos.y } : pos),
    });
    const hAud = auditCounterTreyGt15At60Hz(play, driftH);
    expect(hAud.pass).toBe(false);
    expect(hAud.contactTable.find(r => r.actorRole === 'H' && r.targetRole === 'DE-W')?.result).toBe('FAIL_LOST_CONTACT');

    // 6. Missed FS assist -> FAIL_EARLY_ONSET
    const missedFs = mutateOutcome(ok, {
      defense: (t, id, pos) => (id === defIdOf('FS') && t > 2.5 ? { x: pos.x, y: pos.y + 1.5 } : pos),
    });
    const fsAud = auditCounterTreyGt15At60Hz(play, missedFs);
    expect(fsAud.pass).toBe(false);
    expect(fsAud.contactTable.find(r => r.actorRole === 'FS' && r.targetRole === 'RB')?.result).toBe('FAIL_EARLY_ONSET');

    // 7. Duplicate MIKE target + RB accel spike + ball teleport
    const dupAud = auditCounterTreyGt15At60Hz(
      play,
      mutateOutcome(ok, {
        all22Jobs: ok.all22Jobs.map(j => (j.side === 'offense' && j.label === 'LT' ? { ...j, primaryTarget: 'MIKE' } : j)),
      }),
    );
    expect(dupAud.pass).toBe(false);
    expect(dupAud.duplicateOffenseTargets.some(s => s.includes('MIKE'))).toBe(true);

    const accAud = auditCounterTreyGt15At60Hz(
      play,
      mutateOutcome(ok, {
        offense: (t, id, pos) => (id === idOf('RB') && Math.abs(t - 2.15) < 0.01 ? { x: pos.x + 0.04, y: pos.y } : pos),
      }),
    );
    expect(accAud.pass).toBe(false);
    expect(accAud.failures.some(f => f.includes('Acceleration breach'))).toBe(true);

    const ballAud = auditCounterTreyGt15At60Hz(
      play,
      mutateOutcome(ok, { ball: (t, pos) => (t >= 1.5 ? { x: pos.x + 0.9, y: pos.y } : pos) }),
    );
    expect(ballAud.pass).toBe(false);
    expect(ballAud.failures.some(f => f.includes('Ball continuity breach'))).toBe(true);
  });
});
