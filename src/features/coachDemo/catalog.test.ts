// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { SPREAD_FORMATIONS } from '../../football-core/content/formations.spread';
import { formations, plays, searchPlays } from './catalog';

function unique(values: string[]) {
  expect(new Set(values).size).toBe(values.length);
}
const sides = [1, -1];
const pointKey = (sign: number) => ({x, y}: {x:number; y:number}) => [sign*x,y].join(',');

describe('coach study catalog', () => {
  it('keeps V4 identities and original coordinates', () => {
    for (const { id, players } of SPREAD_FORMATIONS) {
      expect(formations.find(f => f.id === id)?.players).toEqual(
        players.map(({ role, at, onLine }) => ({ role, ...at, onLine })),
      );
    }
    expect(plays.map(p => p.id)).toEqual(expect.arrayContaining([
      'inside-zone@1','smash','mesh','slant-flat','curl-flat','four-verticals','flood','stick',
    ]));
    expect(plays.find(p => p.id === 'inside-zone@1')?.routes.map(r => r.role))
      .toEqual(expect.arrayContaining(['QB','RB','LT','LG','C','RG','RT']));
  });

  it('rejects extra players, incomplete units and duplicate or mirrored alignments', () => {
    unique(formations.map(f => f.id));
    unique(formations.map(f => sides.map(sign => f.players.map(pointKey(sign)).sort().join('|')).sort()[0]));
    for (const { players, family, id } of formations) {
      expect(players, id).toHaveLength(11);
      unique(players.map(p => p.role));
      unique(players.map(pointKey(1)));
      for (const { x,y } of players) {
        expect(Math.abs(x)).toBeLessThanOrEqual(80/3);
        expect(family === 'Defense' ? y > 0 : y < 0, id).toBe(true);
      }
      if (family === 'Defense') continue;
      expect(players.filter(p => p.onLine), id).toHaveLength(7);
      if (family !== 'Special teams') expect(plays.some(p => p.formationId === id), id).toBe(true);
    }
  });

  it('has distinct plays, referenced diagrams and real start points for each path', () => {
    unique(plays.map(p => p.id));
    unique(plays.map(p => p.name.toLowerCase()));
    unique(plays.map(p => p.formationId + ' ' + sides.map(sign =>
      p.routes.map(r => r.points.map(pointKey(sign)).join('/')).sort().join('|')).sort()[0]));
    for (const play of plays) {
      const formation = formations.find(f => f.id === play.formationId)!;
      expect(formation, play.id).toBeDefined();
      expect(play.sources.length).toBeGreaterThan(0);
      for (const url of play.sources) expect(new URL(url).protocol).toBe('https:');
      expect(play.routes.length).toBeGreaterThan(0);
      unique(play.routes.map(r => r.role));
      for (const {role,points} of play.routes) {
        const {x,y} = formation.players.find(p => p.role === role)!;
        expect(points[0], play.id).toEqual({x,y});
        expect(points.length).toBeGreaterThan(1);
        for (const [i,point] of points.entries()) {
          expect(Math.abs(point.x)).toBeLessThanOrEqual(80/3);
          expect(Number.isFinite(point.y)).toBe(true);
          if (i > 0) expect(point).not.toEqual(points[i-1]);
        }
      }
    }
  });

  it('resolves common names and repository IDs without expanding mirror variants', () => {
    expect(searchPlays('4 VERTS').map(p => p.id)).toEqual(['four-verticals']);
    expect(searchPlays('gun_doubles_left   inside-zone').map(p => p.id)).toContain('inside-zone@1');
    const bunch = searchPlays('off-sg-bunch-right');
    expect(bunch.length).toBeGreaterThan(0);
    expect(bunch.every(p => p.formationId === 'gun_bunch_right')).toBe(true);
    expect(searchPlays('pro_left').map(p => p.formationId)).toEqual(['pro_right']);
    expect(searchPlays('RB')).toEqual(plays.filter(p => p.routes.some(r => r.role === 'RB')));
    expect(searchPlays(' ')).toEqual(plays);
  });
});
