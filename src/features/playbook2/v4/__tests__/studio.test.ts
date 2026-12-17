import { describe, expect, it } from 'vitest';
import { newZoneRehearsal, resolveRehearsal } from '../../../../football-core/zoneRehearsal';
import { createPlayDocV4, setRoutePoints } from '../../../../football-core';
import { SPREAD_FORMATIONS } from '../../../../football-core/content/formations.spread';
import { breakdown, cutTime, isolate } from '../studio';

describe('film study', () => {
  const play = newZoneRehearsal('synthetic');
  const model = resolveRehearsal(play);
  const id = (role:string) => play.players.find(p => p.role === role)!.id;
  const cuts = breakdown(play,model,id('RG'));

  it('replays the same exchange from either perspective and keeps the chosen blocker', () => {
    expect(cuts.map(c => c.view)).toEqual(['line','qb','exchange','follow']);
    expect(cuts[0].player).toBe(id('RG'));
    expect(cuts[1].to).toBe(cuts[2].to);
    expect(model.sample(cuts[1].to).carrier).toBe(id('RB'));
    expect(cuts[3].from).toBe(cuts[2].to);
    expect(cuts[3].to).toBe(model.duration);
  });

  it('never infers a walkthrough from an invalid exchange or a route', () => {
    const incomplete = { ...play, players:play.players.filter(p => p.role !== 'QB') };
    expect(breakdown(incomplete,resolveRehearsal(incomplete),id('C'))).toEqual([]);
    expect(breakdown(play,{...model,zone:false},id('C'))).toEqual([]);
    expect(breakdown(play,{...model,sample:t=>({...model.sample(t),ball:undefined})},id('C'))).toEqual([]);
  });

  it('holds the start and finish, then advances once at quarter speed', () => {
    const line = cuts[0];
    expect(cutTime(line,249,.25)).toEqual({ time:0,done:false });
    expect(cutTime(line,1450,.25).time).toBeCloseTo(.3);
    expect(cutTime(line,3599,.25)).toEqual({ time:.6,done:false });
    expect(cutTime(line,3600,.25)).toEqual({ time:.6,done:true });
  });

  it('times the largest real turn without adding a cut to a straight route', () => {
    const base = createPlayDocV4('synthetic',SPREAD_FORMATIONS.find(f=>f.id==='doubles')!,'Spacing');
    const y = id('Y');
    const path = [{x:0,y:2},{x:0,y:2},{x:0,y:6}];
    const straight = setRoutePoints(base,y,path);
    expect(breakdown(straight,resolveRehearsal(straight),y).map(c=>c.view)).toEqual(['follow','coach']);
    const bent = setRoutePoints(base,y,[...path,{x:3,y:6}]);
    const clips = breakdown(bent,resolveRehearsal(bent),y);
    expect(clips[1]).toMatchObject({view:'receiver',to:1,player:y});
    expect(clips[2]).toMatchObject({view:'coach',to:1.5,diagram:true});
    expect(breakdown(bent,resolveRehearsal(bent),id('X'))).toEqual([]);
  });

  it('keeps the combo pair and the right target, excluding the ball', () => {
    const combo = isolate(play,model,id('RG'),'assignment');
    expect(combo?.offense).toEqual(new Set([id('C'),id('RG')]));
    expect(combo?.defense).toEqual(new Set(play.defense!.defenders.filter(d=>d.role==='DT-S').map(d=>d.id)));
    expect(combo?.showBall).toBe(false);
  });

  it('includes the snap on the RB track and keeps unit filters mutually exclusive', () => {
    const mesh = isolate(play,model,id('RB'),'assignment');
    expect(mesh?.offense).toEqual(new Set([id('QB'),id('RB'),id('C')]));
    expect(mesh?.showBall).toBe(true);
    const defense = isolate(play,model,id('RB'),'defense');
    expect(defense?.defense.size).toBe(play.defense!.defenders.length);
    expect(defense?.offense.size).toBe(0);
    expect(defense?.showBall).toBe(false);
    expect(isolate(play,model,id('C'),'offense')?.offense.size).toBe(play.players.length);
    expect(isolate(play,model,id('C'),'team')).toBeUndefined();
  });
});
