import { SPREAD_FORMATIONS } from '../content/formations.spread';
import { receiverEligibility } from '../eligibility';
import { jurisdictionFindings, jurisdictionForPlay, resolveJurisdiction, sidelineOutputs, type PreSnap } from '../jurisdiction';
import { createPlayDocV4, formationOf, validatePlayDocV4 } from '../playDocumentV4';
import { assignRoute, setDefense, setMotion } from '../playEditsV4';
import { ruleProfile } from '../rules';
import { inspectPlayV4 } from '../checksV4';

const nfhs = resolveJurisdiction('nfhs-11@2026');
const youth = ['pw-8u@2026', 'pw-9u@2026'].map(resolveJurisdiction);
const rookie = resolveJurisdiction('rookie-tackle-7@2026');
function lineup() {
  const formation = SPREAD_FORMATIONS.find(f => f.id === 'doubles')!;
  const play = createPlayDocV4('demo', formation, 'Doubles');
  play.players.forEach((p,i) => { p.jerseyNumber = i < 5 ? 55 + i : 1 + i; });
  return { ...play, ruleProfileId: nfhs.id };
}

describe('Versioned jurisdiction examples', () => {
  it('T-13 eligibility is conditional on jersey policy, and display labels carry no authority', () => {
    const play = lineup();
    const x = play.players.find(p => p.role === 'X')!;
    x.label = '81';
    x.jerseyNumber = 55;
    play.players[0].jerseyNumber = 60;
    const f = formationOf(play);
    expect(receiverEligibility(f, ruleProfile(nfhs.id)).get('X')).toBe('ineligible');
    expect(receiverEligibility(f, ruleProfile('pw-11@2026')).get('X')).toBe('eligible');
    expect(resolveJurisdiction('pw-11@2026').verification.status).toBe('draft');
    const called = assignRoute(play, x.id, 'go');
    expect(jurisdictionFindings(called, nfhs)).toContainEqual(expect.objectContaining({ ruleLocator: 'receiver-number' }));
    expect(inspectPlayV4(called).findings).toContainEqual(expect.objectContaining({ message: expect.stringContaining('#55') }));
    delete x.jerseyNumber;
    expect(receiverEligibility(formationOf(play), ruleProfile(nfhs.id)).get('X')).toBe('unsupported');
    x.jerseyNumber = 101;
    expect(validatePlayDocV4(play).join(' ')).toMatch(/jersey/);
  });

  it('T-13 checks backs separately from five numbered linemen and fails closed on unknown profiles', () => {
    const play = lineup();
    play.players[7].onLine = false;
    expect(jurisdictionFindings(play, nfhs).map(f => f.ruleLocator)).toEqual(['max-backs']);
    play.players[0].jerseyNumber = 24;
    expect(jurisdictionFindings(play, nfhs).map(f => f.ruleLocator)).toContain('line-numbering');
    const unrecognized = { ...play, ruleProfileId: 'missing@7' };
    const profile = jurisdictionForPlay(unrecognized);
    expect(jurisdictionFindings(unrecognized, profile)[0].ruleLocator).toBe('unknown-profile');
    expect(sidelineOutputs(profile).wristband).toBe(false);
    expect(() => resolveJurisdiction('__proto__')).toThrow(/Unknown/);
  });

  it.each(youth)('T-14 $id flags a head-up nose using actual coordinates', profile => {
    const play = setDefense(lineup(), 'cover-3');
    play.defense!.frontId = 'tite-4i-0-4i';
    const nose = play.defense!.defenders.find(d => d.role === 'NT')!;
    nose.at.x = 0;
    expect(jurisdictionFindings(play, nfhs)).toEqual([]);
    expect(jurisdictionFindings(play, profile)).toContainEqual(expect.objectContaining({
      ruleLocator: 'head-up-center', defenderIds: [nose.id],
    }));
    nose.at.x = 0.8;
    expect(jurisdictionFindings(play, profile).map(f => f.ruleLocator)).not.toContain('head-up-center');
  });

  it('T-14 Rookie Tackle rechecks trips, QB sneak, and the A-gap', () => {
    const play = setDefense(lineup(), 'cover-3');
    play.players = play.players.filter(p => ['LG', 'C', 'RG', 'QB', 'X', 'Z', 'H'].includes(p.role));
    play.players.find(p => p.role === 'Z')!.onLine = false;
    play.players.find(p => p.role === 'Z')!.at.x = -6;
    play.concept = { id: 'qb-sneak', family: 'run' };
    expect(jurisdictionFindings(play, rookie).map(f => f.ruleLocator)).toEqual(expect.arrayContaining(['trips', 'qb-sneak', 'a-gap']));
  });

  it('T-15 a trade can cover X and two overlapping shifts need a common reset', () => {
    const play = lineup();
    const x = play.players.find(p => p.role === 'X')!;
    const y = play.players.find(p => p.role === 'Y')!;
    y.role = 'TE';
    const call = assignRoute(play, x.id, 'go');
    const before = structuredClone(call);
    const moves: PreSnap['moves'] = [
      { playerId: y.id, startsAt: 0, endsAt: 1, at: { x: -21, y: -0.5 }, onLine: true },
      { playerId: 'p7', startsAt: 0.5, endsAt: 1.5, at: { x: 2, y: -5 }, onLine: false },
    ];
    expect(jurisdictionFindings(call, nfhs)).toEqual([]);
    const findings = jurisdictionFindings(call, nfhs, { moves, snapAt: 2 });
    expect(findings.map(f => f.ruleLocator)).toEqual(['one-second-set', 'covered-receiver']);
    expect(findings[1].playerIds).toEqual([x.id]);
    for (const f of findings) {
      expect(f.gate).toBe('G-jurisdiction');
      expect(f.pauses).toEqual(['3d', 'player-check', 'print', 'wristband', 'belt-card']);
    }
    expect(jurisdictionFindings(call, nfhs, { moves, snapAt: 2.5 }).map(f => f.ruleLocator)).toEqual(['covered-receiver']);
    expect(jurisdictionFindings(setMotion(call, y.id, 'across'), nfhs)[0].ruleLocator).toBe('post-shift-recheck');
    expect(call).toEqual(before);
  });

  it('T-15 protects field boundaries at the snap without redrawing or locking the board', () => {
    const play = lineup();
    play.ball.hash = 'left';
    const blocked = jurisdictionFindings(play, nfhs);
    expect(blocked).toContainEqual(expect.objectContaining({ ruleLocator: 'sideline-buffer', playerIds: ['p8'] }));
    expect(blocked.every(f => !f.pauses.some(output => String(output) === '2d'))).toBe(true);
    expect(play.players.find(p => p.id === 'p8')?.at.x).toBe(-19);
  });

  it('T-16 sideline policy is inherited without changing the parent or granting player-video sharing', () => {
    expect(sidelineOutputs(nfhs)).toMatchObject({
      wristband: true, beltCard: true, playerVideoShare: false, digitalWearable: 'withheld',
    });
    const tx = resolveJurisdiction('tx-uil-11@2026');
    expect(tx.extends).toBe('ncaa-11@2026');
    expect(sidelineOutputs(tx)).toMatchObject({ digitalWearable: 'booth only', playerVideoShare: false });
    expect(tx.field.widthYd).toBe(resolveJurisdiction(tx.extends!).field.widthYd);
    for (const profile of [resolveJurisdiction('pw-11@2026'), ...youth]) {
      expect(Object.isFrozen(profile.sidelineTech.playCards)).toBe(true);
      expect(sidelineOutputs(profile)).toEqual({
        wristband: true, beltCard: true, printedOnly: true, digitalWearable: 'withheld', playerVideoShare: false,
      });
    }
  });
});
