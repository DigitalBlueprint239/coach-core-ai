import { checkPlayV4, confirmProgression, inspectPlayV4 } from '../checksV4';
import { SPREAD_FORMATIONS } from '../content/formations.spread';
import { installCheck, isPaused } from '../installCheck';
import { jurisdictionFindings, jurisdictionForPlay, storedPreSnap, type MotionTiming } from '../jurisdiction';
import { installPass } from '../passInstall';
import { createPlayDocV4, duplicatePlayDocV4, validatePlayDocV4, type PlayDocV4 } from '../playDocumentV4';
import { assignRoute, flipPlay, movePlayer, setBall, setDefense, setMotion } from '../playEditsV4';
import { jurisdictionOptions, setJerseyNumber, setJurisdiction, setMotionTiming } from '../profileEdits';
import { applyProtection } from '../protection';

const base = () => createPlayDocV4('team-a', SPREAD_FORMATIONS.find(f => f.id === 'doubles')!);
const quickGame = () => applyProtection(installPass(setDefense(base(), 'cover-3'), 'slant-flat'),
  {kind: 'half-slide', side: 'right'});
const numberPlayers = (play: PlayDocV4) => play.players.reduce((current, p, i) =>
  setJerseyNumber(current, p.id, i < 5 ? 50 + i : i), play);
const findings = (play: PlayDocV4) => jurisdictionFindings(play, jurisdictionForPlay(play)).map(f => f.ruleLocator);

describe('V4 competition edits', () => {
  it('offers only compatible profiles and does not silently apply one', () => {
    const play = base();
    expect(jurisdictionOptions(play).map(p => p.id)).toEqual([
      'eleven-player@1', 'nfhs-11@2026', 'ncaa-11@2026', 'tx-uil-11@2026',
      'pw-11@2026', 'pw-8u@2026', 'pw-9u@2026',
    ]);
    for (const id of ['rookie-tackle-7@2026', 'unlisted', '__proto__', play.ruleProfileId]) {
      expect(setJurisdiction(play, id)).toBe(play);
    }
    expect(play.players.every(p => p.jerseyNumber === undefined)).toBe(true);
  });

  it.each(['left','middle','right'] as const)('fits a deliberate field change and keeps the saved %s hash', hash => {
    const original = setBall(numberPlayers(quickGame()), hash);
    const before = JSON.stringify(original);
    const college = setJurisdiction(original, 'ncaa-11@2026');
    const texas = setJurisdiction(college, 'tx-uil-11@2026');
    expect(college.fieldProfileId).toBe('ncaa-11@1');
    expect(texas.fieldProfileId).toBe('hs-11@1');
    for (const play of [college, texas]) {
      expect(play.ball.hash).toBe(hash);
      expect(play.players.map(p => [p.id, p.jerseyNumber])).toEqual(original.players.map(p => [p.id, p.jerseyNumber]));
      expect(validatePlayDocV4(JSON.parse(JSON.stringify(play)))).toEqual([]);
      expect(findings(play)).toEqual([]);
      expect(inspectPlayV4(play).qb.kind).toBe('install');
      expect(isPaused(installCheck(play), '3d')).toBe(false);
    }
    expect(JSON.stringify(original)).toBe(before);
  });

  it('holds old mismatched field markings until the coach explicitly reapplies the profile', () => {
    const play = { ...numberPlayers(base()), ruleProfileId: 'ncaa-11@2026' };
    expect(validatePlayDocV4(play)).toEqual([]);
    expect(findings(play)).toContain('field-profile');
    expect(isPaused(installCheck(play), '3d')).toBe(true);
    expect(findings(setJurisdiction(play, play.ruleProfileId))).toEqual([]);
    expect(play.fieldProfileId).toBe('hs-11@1');
  });

  it('rechecks every numbered route and line group, with no number guessed from a role or label', () => {
    const unnumbered = setJurisdiction(quickGame(), 'nfhs-11@2026');
    expect(checkPlayV4(unnumbered)).toContainEqual(expect.objectContaining({
      code: 'jurisdiction.line-numbering', basis: expect.objectContaining({ profileId: 'nfhs-11@2026', authority: 'draft' }),
    }));
    const unknown = installCheck(unnumbered).findings.filter(f => f.ruleLocator === 'eligibility-unknown');
    expect(unknown).toHaveLength(1);
    expect(unknown[0].playerIds.sort()).toEqual(unnumbered.assignments.filter(a => a.kind === 'route').map(a => a.playerId).sort());
    expect(inspectPlayV4(unnumbered).qb.kind).toBe('review');
    expect(isPaused(installCheck(unnumbered), 'print')).toBe(true);
    const ready = numberPlayers(unnumbered);
    const x = ready.players.find(p => p.role === 'X')!;
    const restricted = setJerseyNumber(ready, x.id, 55);
    expect(findings(restricted)).toContain('receiver-number');
    expect(isPaused(installCheck(restricted), 'player-check')).toBe(true);
    expect(isPaused(installCheck(restricted), '2d')).toBe(false);
    expect(findings(setJerseyNumber(restricted, x.id))).toContain('eligibility-unknown');
    expect(findings(setJurisdiction(restricted, 'pw-11@2026'))).toEqual([]);
    for (const invalid of [-1, 100, 3.1, NaN]) expect(setJerseyNumber(ready, x.id, invalid)).toBe(ready);
    expect(setJerseyNumber(ready, 'p999', 80)).toBe(ready);
    expect(setJerseyNumber(ready, x.id, 0).players.find(p => p.id === x.id)?.jerseyNumber).toBe(0);
    expect(isPaused(installCheck(ready), '3d')).toBe(false);
  });

  it('uses the selected youth restrictions for stored defender edits in checks and output gates', () => {
    const play = setJurisdiction(setDefense(base(), 'cover-3'), 'pw-8u@2026');
    const nose = play.defense!.defenders.find(d => d.role === 'NT')!;
    nose.at.x = 0;
    expect(checkPlayV4(play)).toContainEqual(expect.objectContaining({
      code:'jurisdiction.head-up-center', defenderIds:[nose.id],
      basis:{profileId:'pw-8u@2026', rule:'head-up-center', authority:'draft'},
    }));
    expect(isPaused(installCheck(play), '3d')).toBe(true);
    expect(findings(setJurisdiction(numberPlayers(play), 'nfhs-11@2026'))).not.toContain('head-up-center');
  });

  it('invalidates coach-selected reads and drops foreign overrides on competition changes', () => {
    const called = confirmProgression(assignRoute(base(),'p8','slant'), ['p8']);
    expect(called.read).toHaveLength(1);
    expect(setJerseyNumber(called, 'p8', 88).read).toEqual([]);
    expect(setJurisdiction(called, 'pw-11@2026').read).toEqual([]);
    const play = quickGame();
    play.staffOverrides = { teamId:play.teamId, jurisdictionId:play.ruleProfileId,
      choices: { 'slant-flat-cover-2@1':'corner' } };
    const copy = duplicatePlayDocV4(play,'source','Copy');
    expect(validatePlayDocV4(copy)).toEqual([]);
    expect(copy.staffOverrides).toEqual(play.staffOverrides);
    expect(validatePlayDocV4({...copy,teamId:'team-b'}).join(' ')).toMatch(/Staff choices/);
    expect(validatePlayDocV4({...copy,ruleProfileId:'pw-11@2026'}).join(' ')).toMatch(/Staff choices/);
    expect(validatePlayDocV4({...copy,staffOverrides:{...copy.staffOverrides,choices:{'new@1':'guess'}}})).not.toEqual([]);
    expect(setJurisdiction(play,'pw-11@2026').staffOverrides).toBeUndefined();
  });
});

describe('Motion timing belongs to a saved assignment', () => {
  const shifting = () => setMotion(setJurisdiction(numberPlayers(base()), 'nfhs-11@2026'), 'p9', 'across');
  it('validates timing without pretending that a movement label supplies a path', () => {
    const play = shifting();
    expect(findings(play)).toContain('post-shift-recheck');
    const late = setMotionTiming(play, 'p9', { startsAt:-2, endsAt:-0.5 });
    expect(findings(late)).toContain('one-second-set');
    expect(checkPlayV4(late).map(f => f.code)).toContain('jurisdiction.one-second-set');
    const timed = setMotionTiming(late, 'p9', { startsAt:-2, endsAt:-1 });
    const reopened = JSON.parse(JSON.stringify(timed));
    expect(validatePlayDocV4(reopened)).toEqual([]);
    expect(findings(reopened)).toEqual([]);
    expect(storedPreSnap(flipPlay(timed))!.moves[0].at.x).toBe(-storedPreSnap(timed)!.moves[0].at.x);
    expect(findings(setMotionTiming(timed,'p9'))).toContain('post-shift-recheck');
    const final = movePlayer(timed, 'p9', {x: -10, y: -2});
    expect(storedPreSnap(final)?.moves[0].at).toEqual({x:-10,y:-2});
    expect(isPaused(installCheck(timed),'3d')).toBe(true);
  });

  it('checks direction, rejects corrupt timing and blocks a second moving back', () => {
    const play = shifting();
    const timing: MotionTiming = { startsAt:-1, endsAt:0, inMotionAtSnap:true };
    const unknown = setMotionTiming(play,'p9',timing);
    expect(findings(unknown)).toContain('motion-not-forward');
    const committed = setMotionTiming(unknown,'p9',{...timing,forwardAtSnap:false});
    expect(findings(committed)).toEqual([]);
    expect(findings(setMotionTiming(setMotion(committed,'p10','jet'),'p10',{...timing,forwardAtSnap:false})))
      .toContain('motion-count');
    for (const invalid of [{...timing, startsAt:0},{...timing,endsAt:1},{...timing,endsAt:-0.5}]) {
      expect(setMotionTiming(play,'p9',invalid)).toBe(play);
      expect(validatePlayDocV4({...play,assignments:[{...play.assignments[0],timing:invalid}]}).join(' '))
        .toContain('motion timing');
    }
  });
});
