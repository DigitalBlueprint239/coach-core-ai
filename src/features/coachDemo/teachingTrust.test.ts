// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { plays } from './catalog';
import { demoRead, practiceLooks, practicePlay } from './rehearsal';
import { setDefense, setRouteDepth } from '../../football-core/playEditsV4';
import { resolveLivePlay } from '../../football-core/livePlay';
import { setRotation, togglePressure } from '../../football-core/pressure';

const insideZone = plays.find(c => c.id === 'inside-zone@1')!;
const slantFlat = plays.find(c => c.id === 'slant-flat')!;

describe('coaching cues on the actual demo installs', () => {
  it('flags all supported practice looks and orientations as staff drafts', () => {
    for (const flip of [false,true]) {
      const looks = plays.flatMap(call => practiceLooks(call,flip));
      expect(looks).toHaveLength(39);
      for (const look of looks) expect(look.draft, look.id).toBe(true);
    }
  });

  it.each([false,true])('teaches the called give on both sides, mirror %s', flip => {
    const looks = practiceLooks(insideZone,flip);
    expect(looks.map(l => l.id)).toEqual(['cover-1','cover-2','cover-3','cover-4']);
    for (const {play,read} of looks) {
      const model = resolveLivePlay(play);
      const qb = play.players.find(p => p.role === 'QB')!;
      const rb = play.players.find(p => p.role === 'RB')!;
      expect(read.question).toContain(flip ? 'left guard' : 'right guard');
      expect(read.question).toMatch(/mesh/);
      expect(read.question+' '+read.answer).not.toMatch(/keep|option|pull|give or|throw/i);
      expect(read.answer).toContain('called handoff');
      expect(read.answer).toContain(model.jobs[qb.id].detail);
      expect(model.finish?.targetId).toBe(rb.id);
      expect(model.sample(model.finish!.arrival+.01).carrier).toBe(rb.id);
    }
    const unsupported=setDefense(practicePlay(insideZone,flip)!,'cover-0');
    expect(demoRead(unsupported)).toBeUndefined();
  });

  it.each([false,true])('ties the Slant Flat cue to the shell, direction and actual target, mirror %s', flip => {
    const base = practicePlay(slantFlat,flip)!;
    const answers = new Set<string>();
    for (const [coverage, key, help] of [
      ['cover-2','CB-S','SAM'], ['cover-3','SS','SAM'], ['cover-4','SAM','MIKE']
    ] as const) {
      const play=setDefense(base,coverage);
      const read=demoRead(play)!;
      const finish=resolveLivePlay(play).finish!;
      const defender=play.defense!.defenders.find(d => d.id===finish.keyId);
      expect(defender?.role).toBe(key);
      expect(read.answer).toContain('('+key+')');
      expect(read.answer).toContain(help+' inside');
      expect(finish.reason).toContain('Key '+key);
      expect(finish.reason).toContain(help+' inside');
      const target=play.players.find(p => p.id===finish.targetId)!;
      expect(finish.reason).toContain(' · '+target.role+' ');
      if (coverage!=='cover-4') expect(target.role).toBe(coverage==='cover-2'?'Y':'Z');
      answers.add(read.answer);
    }
    expect(answers.size).toBe(3);
    const rotated = setRotation(base, 'cover-2');
    expect(demoRead(rotated)?.answer).toContain('Cover 2');
    expect(demoRead(rotated)?.answer).toContain('(CB-S)');
    const sam = base.defense!.defenders.find(d => d.role==='SAM')!;
    expect(demoRead(togglePressure(base,sam.id))).toBeUndefined();
    const z = base.players.find(p => p.role==='Z')!;
    expect(demoRead(setRouteDepth(base,z.id,8))).toBeUndefined();
  });
});
