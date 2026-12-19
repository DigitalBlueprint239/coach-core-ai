import { SPREAD_FORMATIONS } from '../content/formations.spread';
import { alignDefense, resolveZoneDrop } from '../defense';
import { createPlayDocV4, FIELD_PROFILES, formationOf, validatePlayDocV4 } from '../playDocumentV4';
import { flipPlay, movePlayer, receiverSplitSummary, refitFieldGeometry, setBall, setDefense, setLabel, setMotion, setRouteDepth } from '../playEditsV4';
import { installPass, installedRead, PASS_INSTALLS, passOptions } from '../passInstall';
import { resolveLivePlay } from '../livePlay';
import { setJerseyNumber, setJurisdiction, setMotionTiming } from '../profileEdits';
import { drawingKey } from '../quarterback';
import { applyProtection } from '../protection';
import { teachingMotion } from '../teachingMotion';
import { jurisdictionFindings, jurisdictionForPlay } from '../jurisdiction';
import { newZoneRehearsal, zoneReview } from '../zoneRehearsal';
import { withPerimeter } from '../perimeter';
import type { PlayDocV4 } from '../playDocumentV4';

const base = () => createPlayDocV4('demo', SPREAD_FORMATIONS.find(f => f.id === 'doubles')!, 'Quick game');

describe('V4 active field', () => {
  it.each(['left', 'middle', 'right'] as const)('T-11 supports Slant Flat on the %s hash before and after the install', hash => {
    const original = setLabel(base(), 'p8', 'Alpha');
    const stock = setDefense(original, 'cover-3');
    const play = setBall(stock, hash);
    for (const rep of [play, flipPlay(play)]) {
      const before = structuredClone(rep);
      expect(passOptions(rep).choices.some(o => o.call.id === 'slant-flat')).toBe(true);
      expect(installedRead(installPass(rep,'slant-flat'))).toBeDefined();
      expect(rep).toEqual(before);
    }
    const game = installPass(stock, 'slant-flat');
    expect(installPass(play,'slant-flat')).toEqual(setBall(game,hash));
    expect(setBall(setBall(game,hash),'middle')).toEqual(game);
    expect(flipPlay(play)).toEqual(setBall(flipPlay(stock), hash === 'middle' ? hash : hash === 'left' ? 'right' : 'left'));
    expect(play.players.find(p=>p.role==='X')?.label).toBe('Alpha');
    if (hash !== 'middle') expect(receiverSplitSummary(play)).toMatch(/Boundary splits/);
    expect(original.players.find(p=>p.role==='X')?.at.x).toEqual(-19);
  });

  it.each(['left','right'] as const)('T-11 retains coach splits and explains impossible routes on the %s hash', hash => {
    const sign = hash === 'left' ? -1 : 1;
    const moved = movePlayer(base(), hash === 'left' ? 'p8' : 'p11', {x:sign*21,y:-.5});
    const rep = setBall(moved,hash);
    expect(rep.players).toEqual(moved.players);
    expect(receiverSplitSummary(rep)).toBeUndefined();
    expect(installPass(rep, 'slant-flat')).toBe(rep);
    const finding = passOptions(rep).findings?.find(f=>f.callId==='slant-flat');
    expect(finding).toMatchObject({gate:'G-geometry',hash,landmark:'sideline-buffer'});
    expect(finding?.message).toContain(hash+' hash');
    expect(finding?.message).toContain('sideline');
    const edited = setRouteDepth(installPass(setDefense(base(),'cover-2'),'slant-flat'),'p8',8);
    const switched = setBall(edited,hash);
    expect(switched.players).toEqual(edited.players);
    expect(switched.assignments).toEqual(edited.assignments);
    expect(installedRead(switched)).toBeUndefined();
    expect(jurisdictionFindings(switched,jurisdictionForPlay(switched))).toEqual(
      expect.arrayContaining([expect.objectContaining({ruleLocator:'sideline-buffer'})]));
    const custom = installPass(setDefense(base(),'cover-2'),'slant-flat');
    custom.defense!.defenders[0].at.y += 1;
    const retained = setBall(custom,hash);
    expect(retained.defense).toEqual(custom.defense);
    expect(installedRead(retained)).toBeUndefined();
  });

  it('T-11 reflows stock splits on a profile change and restores high school landmarks on return', () => {
    const hs = setBall(installPass(setDefense(base(),'cover-2'),'slant-flat'),'right');
    const college = refitFieldGeometry(hs,'ncaa-11@1');
    expect(college.players.find(x=>x.role==='Y')!.at.x).toBeGreaterThan(hs.players.find(x=>x.role==='Y')!.at.x);
    expect(college.defense!.defenders.find(d=>d.role==='SS')!.at.x).toBe(0);
    expect(installedRead(college)).toBeDefined();
    expect(refitFieldGeometry(college,'hs-11@1')).toEqual(hs);
    expect(refitFieldGeometry(hs,'unknown')).toBe(hs);
  });

  it('T-11 reflows an older unassigned stock drawing on install without rewriting it on open', () => {
    const stock = setDefense(base(), 'cover-3');
    const saved = { ...stock, ball: { hash: 'left' as const } };
    const before = structuredClone(saved);
    expect(passOptions(saved).choices.map(o => o.call.id)).toContain('slant-flat');
    expect(installPass(saved,'slant-flat')).toEqual(installPass(setBall(stock,'left'),'slant-flat'));
    expect(saved).toEqual(before);
  });

  it.each(['hs-11@1','ncaa-11@1'])('T-11 preserves full routes and holds an impossible Trips flat on %s', fieldId => {
    for (const call of PASS_INSTALLS) {
      const formation = SPREAD_FORMATIONS.find(f => f.id === (call.formation === 'trips' ? 'trips-right' : call.formation === 'trey' ? 'trey-right' : 'doubles'))!;
      const play = setDefense(refitFieldGeometry(createPlayDocV4('demo',formation,call.name),fieldId), 'cover-3');
      for (const side of [play,flipPlay(play)]) {
        const middle = installPass(side,call.id);
        expect(installedRead(middle)).toBeDefined();
        for (const hash of ['left','right'] as const) {
          const blank = setBall(side,hash);
          const shifted = setBall(middle,hash);
          const installed = installPass(blank,call.id);
          const context = [call.id,side.formation.strength,hash].join(' ');
          expect(shifted.assignments,context).toEqual(middle.assignments);
          if (fieldId==='hs-11@1' && call.id==='stick' && hash===side.formation.strength) {
            expect(installed,context).toBe(blank);
            expect(installedRead(shifted)).toBeUndefined();
            expect(passOptions(shifted).findings?.find(f => f.callId===call.id)?.message).toContain('opposite hash');
          } else {
            expect(installed,context).toEqual(shifted);
            expect(installedRead(shifted),context).toBeDefined();
          }
        }
      }
    }
  });

  it('binds a read to the spot, staff calls and timing while tolerating mirrors and reordered map keys', () => {
    const left = setBall(newZoneRehearsal('demo'), 'left');
    const edge = 'inside-zone-edge@1', dt = 'inside-zone-strong-dt@1';
    const choices = { [edge]: 'unblocked-by-design', [dt]: 'center-to-mike' };
    const scope = { teamId: left.teamId, jurisdictionId: left.ruleProfileId };
    const called = { ...left, staffOverrides: { ...scope, choices } };
    const key = drawingKey(called);
    expect(drawingKey(flipPlay(called))).toBe(key);
    expect(drawingKey(setBall(called,'right'))).not.toBe(key);
    const updated = (pick: string) => drawingKey({ ...called, staffOverrides:
      { ...scope, choices: { [dt]: pick, [edge]: choices[edge] } } });
    expect(updated(choices[dt])).toBe(key);
    expect(updated('playside-guard-to-mike')).not.toBe(key);
    const moving = setMotion(setBall(base(), 'right'), 'p9', 'across');
    const timed = (startsAt: number) => setMotionTiming(moving, 'p9', { startsAt, endsAt: -1 });
    expect(drawingKey(timed(-2))).not.toBe(drawingKey(timed(-3)));
    expect(drawingKey(timed(-2))).toBe(drawingKey(flipPlay(timed(-2))));
  });

  it.each([6.17, 8.89])('T-12 Cover 2 and inside-hash-2 at 10 yards use %s from center', hashFromCenterYd => {
    const field = { ...FIELD_PROFILES['hs-11@1'], hashFromCenterYd };
    const look = alignDefense('cover-2', formationOf(base()), field);
    for (const role of ['SS', 'FS']) {
      const side = role === 'SS' ? 'right' : 'left';
      const sign = side === 'right' ? 1 : -1;
      expect(look.find(d => d.role === role)?.at).toEqual({ x: sign * hashFromCenterYd, y: 12 });
      expect(resolveZoneDrop(field, 'inside-hash-2', 10, side)).toEqual({ x: sign * (hashFromCenterYd - 2), y: 10 });
      expect(resolveZoneDrop(field, 'inside-hash-2', 10, side, side)?.x).toBeCloseTo(-2 * sign);
    }
  });

  it('T-12 preserves the stored v1 look until the coach explicitly reapplies it', () => {
    const original = setDefense(base(), 'cover-2');
    original.defense!.alignedBy = 'cc-align@1';
    original.defense!.defenders.find(d => d.role === 'SS')!.at.x = 8.9;
    const saved = JSON.parse(JSON.stringify(original));
    expect(validatePlayDocV4(saved)).toEqual([]);
    const updated = setDefense(saved, 'cover-2');
    expect(updated.defense?.alignedBy).toBe('cc-align@2');
    expect(updated.defense?.defenders.find(d => d.role === 'SS')?.at.x).toBe(8.89);
    expect(saved).toEqual(original);
  });

  it('T-12 editor and installed read resolve the same non-default field', () => {
    const play = { ...base(), fieldProfileId: 'ncaa-11@1' };
    const rep = setDefense(installPass(play, 'slant-flat'), 'cover-2');
    expect(rep.defense?.defenders.find(d => d.role === 'SS')?.at.x).toBe(FIELD_PROFILES[play.fieldProfileId].hashFromCenterYd);
    expect(installedRead(rep)).toBeDefined();
    expect(installedRead({ ...rep, fieldProfileId: 'hs-11@1' })).toBeUndefined();
  });
});

function samples(play:PlayDocV4) {
  const model = resolveLivePlay(play);
  const finish = model.finish!;
  expect(finish, [play.ball.hash,play.concept?.id,play.defense?.coverageId].join(' ')).toBeDefined();
  expect(Object.keys(model.jobs)).toHaveLength(11);
  expect(finish.whistle).toBeGreaterThan(finish.arrival);
  expect(jurisdictionFindings(play,jurisdictionForPlay(play))).toEqual([]);
  const field = FIELD_PROFILES[play.fieldProfileId];
  const offset = (play.ball.hash==='left'?-1:1)*field.hashFromCenterYd;
  let widest = 0;
  for(let t=0;t<finish.whistle+.03;t+=1/30){
    const frame = model.sample(t);
    const defense = teachingMotion(play,model,t,true).defense;
    const all = [...Object.values(frame.positions), ...Object.values(defense)];
    if(all.length!==22)throw new Error('Incomplete frame at '+t);
    widest = Math.max(widest,...all.map(p=>Math.abs(p.x+offset)));
  }
  expect(widest,[play.ball.hash,play.concept?.id,play.defense?.coverageId].join(' ')).toBeLessThan(field.widthYd/2);
  return finish;
}

// Synthetic legal numbers exercise the jurisdiction gates as well as the field dimensions.
function numbered(play: PlayDocV4, ruleId: string) {
  return play.players.reduce((p,player,i) => setJerseyNumber(p,player.id,i<5 ? i+50 : i),
    setJurisdiction(play,ruleId));
}

describe('live hash geometry',()=>{
  for(const ruleId of ['nfhs-11@2026','ncaa-11@2026']) {
    it.each(['left','right'] as const)('carries all 22 through Slant Flat from the %s hash on '+ruleId,hash=>{
      for(const shell of ['cover-0','cover-1','cover-2','cover-3','cover-4'] as const){
        const play = applyProtection(installPass(setDefense(setBall(numbered(base(),ruleId),hash),shell),'slant-flat'),
          {kind:'half-slide',side:'right'});
        const rep=JSON.parse(JSON.stringify(play));
        expect(validatePlayDocV4(rep)).toEqual([]);
        expect(installedRead(rep)).toBeDefined();
        const x = play.players.find(player => player.role === 'X')!;
        expect(installedRead(setJerseyNumber(play,x.id,55))).toBeUndefined();
        const a=samples(rep),b=samples(flipPlay(rep));
        expect(a.readAt).toBeCloseTo(1.06);
        expect(a.release).toBeGreaterThan(a.readAt);
        expect(a.arrival).toBeGreaterThan(a.release);
        expect(a.targetId).toBe(b.targetId);
        expect(a.keyId).toBe(b.keyId);
        expect(a.arrival).toBeCloseTo(b.arrival);
      }
    },15000);
    it.each(['left','right'] as const)('preserves run fits, mesh and perimeter on the %s hash on '+ruleId, hash=>{
      for(const shell of ['cover-1','cover-2','cover-3','cover-4'] as const) {
        const stock = numbered(withPerimeter(newZoneRehearsal('demo')),ruleId);
        const p=setBall(setDefense(stock,shell),hash);
        for(const play of [p,flipPlay(p)]){
          expect(zoneReview(play)?.paused).toBe(false);
          const finish=samples(play);
          expect(finish.kind).toBe('run');
          expect(finish.targetId).toBe(play.players.find(p=>p.role==='RB')?.id);
        }
      }
    },15000);
  }
});
