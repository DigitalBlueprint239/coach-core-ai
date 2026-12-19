// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildFiveStudy } from '../fiveBuilder';
import { confirmProgression, inspectPlayV4 } from '../checksV4';
import { allFilmJobs } from '../filmJobs';
import { resolveLivePlay } from '../livePlay';
import { flipPlay, setRouteDepth } from '../playEditsV4';
import { hotAnswer, setHot, togglePressure } from '../pressure';

const choices = [
  ['hank', 'SAM', 'H'],
  ['air-96', 'WILL', 'H'],
  ['air-96', 'SAM', 'H'],
  ['air-96', 'WILL', 'Y'],
] as const;

describe('Film room five-receiver QB assignment', () => {
  for (const [id, threat, target] of choices) it(id + ' · ' + threat + ' to ' + target, () => {
    const order = id === 'hank' ? ['TE','X','Z','H','RB'] : ['Z','RB','H','X','Y'];
    const {play, holds} = buildFiveStudy({id, profile:'hs-11@1', hash:'middle',
      look:'cover-3', approveHankRelease:true, order});
    expect(holds).toEqual([]);
    const roleId = (role:string) => play.players.find(p => p.role === role)!.id;
    const rusher = play.defense!.defenders.find(d => d.role === threat)!.id;
    const named = setHot(togglePressure(play,rusher), rusher, roleId(target));
    const saved = confirmProgression(named, order.map(roleId));
    for (const p of [saved, flipPlay(saved)]) {
      const live = resolveLivePlay(p);
      const qb = allFilmJobs(p,live).find(j => j.label === 'QB')!;
      const answer = hotAnswer(p);
      expect(answer).toBeTruthy();
      expect(qb.key).toBe(threat);
      expect(qb.first).toBe(live.jobs[roleId('QB')].detail);
      expect(qb.first).toContain(answer);
      expect(qb.trigger).toMatch(/picks up the pressure/i);
      expect(qb.next).toBe('Coach order · ' + inspectPlayV4(p).qb.lines.join(' → '));
      expect(qb.next).not.toMatch(/hot|comes free|hitch up/i);
      expect(qb.first).not.toContain('Coach order');

      const expired = {...p, hot:{...p.hot!, key:'expired'}};
      expect(allFilmJobs(expired,live).find(j => j.label === 'QB')?.job).toBe('Coach Choice Needed');
      const edited = setRouteDepth(p, roleId('X'), 13);
      const stale = {...edited, hot:p.hot};
      expect(allFilmJobs(stale,live).find(j => j.label === 'QB')?.job).toBe('Coach Choice Needed');
      const next = confirmProgression(setHot(edited,rusher,roleId(target)), [...order].reverse().map(roleId));
      const card = allFilmJobs(next,resolveLivePlay(next)).find(j => j.label === 'QB')!;
      expect(card.first).toContain(hotAnswer(next)!);
      expect(card.next).toBe('Coach order · ' + inspectPlayV4(next).qb.lines.join(' → '));
    }
  });
});
