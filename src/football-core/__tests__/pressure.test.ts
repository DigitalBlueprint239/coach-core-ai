import { describe,expect,it } from 'vitest';
import { SPREAD_FORMATIONS } from '../content/formations.spread';
import { createPlayDocV4, validatePlayDocV4 } from '../playDocumentV4';
import { assignRoute, setDefense, flipPlay } from '../playEditsV4';
import { installPass } from '../passInstall';
import { applyProtection } from '../protection';
import { inspectPlayV4, confirmProgression } from '../checksV4';
import { hotAnswer, pressureLook, setHot, setRotation, togglePressure } from '../pressure';
import { newZoneRehearsal, resolveRehearsal } from '../zoneRehearsal';
import { compareRevisions } from '../rehearsalChanges';

const pass = (id='slant-flat') => installPass(setDefense(createPlayDocV4('demo',SPREAD_FORMATIONS[0]),'cover-2'),id);
const overload=()=> ['d6','d7','d5'].reduce(togglePressure,applyProtection(pass(),{kind:'half-slide',side:'right'}));
describe('a pressure answer on this drawing',()=>{
  it('projects a rotated look while keeping the actual pre-snap defenders',()=>{
    const play=pass();
    const changed=setRotation(play,'cover-1');
    expect(changed.defense?.defenders).toEqual(play.defense?.defenders);
    expect(inspectPlayV4(changed).qb.lines.join(' ')).toMatch(/man leverage/i);
    expect(pressureLook(changed)).toContain('Cover 2 → Cover 1');
    expect(setRotation(changed,'cover-2')).toEqual(play);
    expect(inspectPlayV4(flipPlay(changed)).qb.kind).toBe('install');
  });
  it('preserves a conditional quick answer through a mirror and detects stale hot calls',()=>{
    const p=overload();
    const {qb,protection}=inspectPlayV4(p);
    expect(qb.kind).toBe('install');
    expect(protection?.freeIds).toContain('d5');
    const hot=setHot(p,'d5','p11');
    expect(validatePlayDocV4(hot)).toEqual([]);
    expect(hotAnswer(hot)).toMatch(/SAM.*Z.*Slant.*right/i);
    const flip=flipPlay(hot);
    expect(hotAnswer(flip)).toMatch(/SAM.*Z.*Slant.*left/i);
    expect(flipPlay(flip)).toEqual(hot);
    const changed=assignRoute(hot,'p9','go');
    expect(hotAnswer({...changed,hot:hot.hot})).toBeUndefined();
    expect(inspectPlayV4(changed).qb.kind).toBe('review');
    expect(togglePressure(hot,'d6').hot).toBeUndefined();
    expect(setRotation(hot,'cover-3').hot).toBeUndefined();
    expect(setHot(p,'d2','p9')).toBe(p);
  });
  it('does not offer a slow route or any animation as a hot answer',()=>{
    const play=togglePressure(pass('four-verticals'),'d6');
    expect(setHot(play,'d6','p11')).toBe(play);
    const run=newZoneRehearsal('demo');
    expect(togglePressure(run,'d6')).toBe(run);
    expect(setRotation(run,'cover-4')).toBe(run);
    expect(togglePressure(play,'d3')).toBe(play);
    expect(setHot(setDefense(play,null),'d5','p8').hot).toBeUndefined();
  });
  it('keeps a coach order ahead of the install until the declaration changes',()=>{
    const p=confirmProgression(pass(),['p9','p11']);
    expect(inspectPlayV4(p).qb.kind).toBe('coach');
    const next=togglePressure(p,'d6');
    expect(next.read).toHaveLength(0);
    expect(inspectPlayV4(next).qb.kind).toBe('install');
    expect(inspectPlayV4({...next,read:p.read}).qb.kind).toBe('review');
    expect(inspectPlayV4(setDefense(p,null)).qb.kind).toBe('install');
  });
  it('projects protected roles into rehearsal and shows the actual changed call on revision review',()=>{
    const p=overload();
    const other=applyProtection(p,{kind:'half-slide', side:'left'});
    const review=compareRevisions(p,{...other,revision:2});
    expect(review.team).toContain('Pass protection');
    expect(review.roles.find(r=>r.id==='p3')?.after).toMatch(/Left A/);
    expect(resolveRehearsal(p).jobs.p3.title).toMatch(/Right A/);
    expect(resolveRehearsal(p).warnings.join(' ')).toMatch(/unaccounted.*SAM/i);
  });
});
