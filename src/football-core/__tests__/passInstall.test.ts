import { describe, it, expect } from 'vitest';
import { SPREAD_FORMATIONS } from '../content/formations.spread';
import { createPlayDocV4, resolveGeometry, validatePlayDocV4 } from '../playDocumentV4';
import { assignRoute, flipPlay, movePlayer, moveRoutePoint, setBlock, setDefense, setLabel, setMotion, setOnLine, setProtect } from '../playEditsV4';
import { installPass, installedRead, PASS_INSTALLS } from '../passInstall';
import { confirmProgression, inspectPlayV4 } from '../checksV4';

const plays = (name: string) => createPlayDocV4('demo', SPREAD_FORMATIONS.find(f => f.id === name)!, 'Our call');
const doubles = () => plays('doubles');
const trips = () => plays('trips-right');
const options = [
  ['smash', 'doubles', ['hitch', 'corner', 'corner', 'hitch']],
  ['curl-flat', 'doubles', ['curl', 'flat', 'flat', 'curl']],
  ['concept-dagger', 'doubles', ['go', 'drag', 'seam', 'dig']],
  ['four-verticals', 'doubles', ['go', 'seam', 'seam', 'go']],
  ['mesh', 'doubles', ['go', 'drag', 'drag', 'corner']],
  ['slant-flat', 'doubles', ['slant', 'flat', 'flat', 'slant']],
  ['flood', 'trips-right', ['dig', 'flat', 'sail', 'go']],
  ['stick', 'trips-right', ['hitch', 'stick', 'flat', 'go']],
] as const;

describe('coach passing installs', () => {
  it.each(options)('binds %s to receiver IDs and updates its teaching read for five looks and both orientations', (id, formation, calls) => {
    const source = setProtect(setLabel(plays(formation), 'p8', '83'), 'p2', 'slide');
    const draft = installPass({ ...source, read: [{ focus:'Old', text:'Outdated cue' }] }, id);
    expect(draft.name).toBe('Our call');
    expect(draft.players).toEqual(source.players);
    expect(draft.assignments).toContainEqual({ kind: 'protect', playerId: 'p2', rule: 'slide' });
    expect(draft.read).toEqual([]);
    expect(installedRead(draft)?.lines.join(' ')).not.toMatch(/outdated/i);
    expect(installedRead(draft)?.title).toBe(PASS_INSTALLS.find(c => c.id === id)?.name);
    expect(draft.players.slice(7).map(p => draft.assignments.find(a => a.kind === 'route' && a.playerId === p.id)).map(a =>
      a?.kind === 'route' && a.template?.routeId)).toEqual(calls);
    expect(flipPlay(flipPlay(draft))).toEqual(draft);
    expect(installPass(flipPlay(source), id)).toEqual(flipPlay(draft));
    const reads = new Set<string>();
    for (const coverage of ['cover-0','cover-1','cover-2','cover-3','cover-4'] as const) {
      const play = setDefense(draft, coverage);
      expect(validatePlayDocV4(play)).toEqual([]);
      const read = installedRead(JSON.parse(JSON.stringify(play)));
      expect(read?.reason).toContain('Cover ' + coverage.at(-1));
      expect(read?.lines.join(' ')).toMatch(/right/i);
      expect(installedRead(flipPlay(play))?.lines.join(' ')).toMatch(/left/i);
      expect(inspectPlayV4(play).qb.kind).toBe('install');
      expect(inspectPlayV4(flipPlay(play)).qb.kind).toBe('install');
      expect(inspectPlayV4(confirmProgression(play, ['p8','p9'])).qb.kind).toBe('coach');
      reads.add(read!.lines.join(' '));
    }
    expect(reads.size).toBe(5);
  });

  it('sends both mesh drags across the ball with separate over and under landmarks', () => {
    const routes = resolveGeometry(installPass(doubles(), 'mesh')).routes;
    const drags = routes.filter(a => ['p9','p10'].includes(a.playerId));
    expect(drags).toHaveLength(2);
    const depths = drags.map(a => {
      const [turn,end] = a.path.slice(-2);
      expect(turn.x * end.x).toBeLessThan(0);
      expect(turn.y).toBe(end.y);
      return turn.y;
    });
    expect(Math.abs(depths[0] - depths[1])).toBeGreaterThanOrEqual(1);
    expect(Math.max(...depths)).toBeLessThanOrEqual(6);
  });

  it('rejects incompatible formations, mixed jobs and motion without changing the call', () => {
    const source = doubles();
    for (const play of [trips(), plays('empty'), plays('trey-right'), setBlock(source, 'p8', 'base'),
      setOnLine(source,'p9',true), setMotion(source,'p9','jet'), assignRoute(source,'p7','swing'),
      movePlayer(source,'p9',{x:9,y:-2})]) {
      expect(installPass(play, 'mesh')).toBe(play);
    }
    expect(installPass(source,'flood')).toBe(source);
    expect(installPass(trips(),'unknown')).toEqual(trips());
  });

  it('refuses stale route cues even after the marker is pasted back onto a changed drawing', () => {
    const call = installPass(doubles(), 'mesh');
    for (const changed of [assignRoute(call, 'p9','go'), assignRoute(call,'p10','drag',2),
      moveRoutePoint(call, 'p8', 0, {x:0,y:3}), movePlayer(call,'p10',{x:20,y:-2}),
      setOnLine(call,'p9',true), setMotion(call,'p9','across'),setBlock(call,'p9','base')]) {
      expect(installedRead({...changed, install:call.install})).toBeUndefined();
    }
    const broken = structuredClone(call);
    const route = broken.assignments.find(a => a.kind === 'route');
    if (route?.kind === 'route') route.points[0].x += 1;
    expect(installedRead(broken)).toBeUndefined();
    expect(installedRead({...call, concept:{family:'pass',id:'smash'}})).toBeUndefined();
    expect(installedRead({...call, read:[{focus:'Target',text:'fake'}]})).toBeUndefined();
  });

  it('uses the drawn pressure ID and calls for a hot check without prescribing a hot route', () => {
    const call = installPass(setDefense(trips(), 'cover-3'), 'flood');
    const sam = call.defense!.defenders.find(d => d.role === 'SAM')!;
    const look = {...call, defense:{...call.defense!,pressureIds:[sam.id]}};
    expect(installedRead(look)?.reason).toMatch(/SAM.*hot/i);
    expect(installedRead({...call,defense:{...look.defense,pressureIds:['missing']}})).toBeUndefined();
    expect(installedRead({...call,defense:{...look.defense,defenders:look.defense.defenders.slice(1)}})).toBeUndefined();
  });

  it('clears a previous hot answer on replacement and rejects a stale pre-snap shell', () => {
    const call = installPass(setDefense(trips(), 'cover-2'), 'flood');
    const defense = { ...call.defense!, rotation:'cover-3' as const, pressureIds:['d5'] };
    const rotated = { ...call, defense };
    expect(installedRead(rotated)?.reason).toContain('Cover 3');
    expect(installedRead(flipPlay(rotated))?.reason).toContain('Cover 3');
    const hot = {playerId:'p9', defenderId:'d5', key:'v1-1234123412341234'};
    expect(installPass({...rotated,hot}, 'stick')).not.toHaveProperty('hot');
    const stale = structuredClone(rotated);
    stale.defense.defenders[0].at.x += 1;
    expect(installedRead(stale)).toBeUndefined();
    expect(installedRead({...call,defense:{ ...defense,coverageId:'cover-4' }})).toBeUndefined();
    expect(installedRead({...call,defense:{ ...defense,pressureIds:['d1'] }})).toBeUndefined();
  });

  it('keeps an explicit back route with five-man big-on-big and flags the separate check', () => {
    const initial = assignRoute(doubles(),'p7','swing');
    const play = {...initial, protection:{kind:'big-on-big' as const,side:'left' as const}};
    const call = installPass(play,'curl-flat');
    expect(call.assignments).toContainEqual(initial.assignments[0]);
    expect(call.assignments.filter(a => a.kind === 'route')).toHaveLength(5);
    expect(installedRead(call)?.reason).toMatch(/RB/);
    expect(installPass({...play,protection:{kind:'full-slide',side:'right'}},'curl-flat')).toEqual(
      {...play,protection:{kind:'full-slide',side:'right'}});
  });
});
