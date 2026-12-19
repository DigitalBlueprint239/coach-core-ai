// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {confirmProgression,inspectPlayV4} from '../checksV4';
import {SPREAD_FORMATIONS} from '../content/formations.spread';
import {allFilmJobs} from '../filmJobs';
import {resolveLivePlay} from '../livePlay';
import {passDecision} from '../passDecision';
import {installPass} from '../passInstall';
import {createPlayDocV4,type PlayDocV4} from '../playDocumentV4';
import {assignRoute,flipPlay,setBall,setDefense,setRouteDepth} from '../playEditsV4';
import {setHot,togglePressure} from '../pressure';
import {applyProtection} from '../protection';
import {teachingMotion} from '../teachingMotion';
import type {CoverageId} from '../types';
import {resolveRehearsal} from '../zoneRehearsal';

function example(coverage:CoverageId='cover-3'){
  const set=SPREAD_FORMATIONS.find(f=>f.id==='doubles')!;
  const base=createPlayDocV4('synthetic',set);
  return applyProtection(installPass(setDefense(base,coverage),'slant-flat'),{kind:'half-slide',side:'right'});
}
const player=(play:PlayDocV4,role:string)=>play.players.find(p=>p.role===role)!;
const hitch=(play:PlayDocV4)=>assignRoute(play,player(play,'X').id,'hitch',7);
const order=(play:PlayDocV4,...roles:string[])=>confirmProgression(play,roles.map(role=>player(play,role).id));

function verify(play:PlayDocV4,primary:string,target:string,cue:string){
  const qb=player(play,'QB'),first=player(play,primary),receiver=player(play,target);
  const original=JSON.stringify(play);
  const base=resolveRehearsal(play);
  const live=resolveLivePlay(play);
  const choice=passDecision(play,base);
  expect(inspectPlayV4(play).qb.kind).toBe('coach');
  expect(base.jobs[qb.id].detail).toContain('Coach order · '+cue);
  expect(base.jobs[qb.id].detail).not.toMatch(/Confirm the read|Cover 3 example/);
  expect(live.jobs[qb.id]).toEqual(base.jobs[qb.id]);
  expect(choice).toMatchObject({primaryId:first.id,targetId:receiver.id,hot:false});
  expect(live.finish).toMatchObject({primaryId:first.id,targetId:receiver.id,reason:choice!.reason});
  const job=allFilmJobs(play,live).find(j=>j.id===qb.id&&j.side==='offense')!;
  expect(choice?.keyId).toBeUndefined();
  expect(live.finish?.keyId).toBeUndefined();
  expect(job.key).toBe('Throwing window');
  expect(job.first).toBe(base.jobs[qb.id].detail);
  expect(job.next).toBe(choice!.reason);
  expect(live.events.find(e=>e.label==='Read')?.detail).toBe(choice!.reason);
  // Check the live QB facing before the decision, then on release. If the first
  // window closes, these two headings should point to different sides.
  const pre=teachingMotion(play,live,choice!.readAt-.22,true),release=teachingMotion(play,live,choice!.release,true);
  expect(Math.sign(pre.facing[qb.id])).toBe(Math.sign(first.at.x));
  expect(Math.sign(release.facing[qb.id])).toBe(Math.sign(receiver.at.x));
  expect(release.football?.phase).toBe('flight');
  expect(JSON.stringify(play)).toBe(original);
}

describe('Confirmed pass progressions reach the pocket, teaching cue and throw',()=>{
  it.each(['cover-0','cover-1','cover-2','cover-3','cover-4'] as const)('respects the coach’s first open target in %s and on a flip',coverage=>{
    const play=hitch(example(coverage));
    verify(order(play,'X','Z'),'X','X','X · Hitch at 7 yd · left → Z · Slant · right');
    verify(order(play,'Z','X'),'Z','Z','Z · Slant · right → X · Hitch at 7 yd · left');
    verify(flipPlay(order(play,'X','Z')),'X','X','X · Hitch at 7 yd · right → Z · Slant · left');
    verify(order(flipPlay(play),'Z','X'),'Z','Z','Z · Slant · left → X · Hitch at 7 yd · right');
  });

  it('keeps the first read and changes the outlet when the coach reverses the next two options',()=>{
    const stock=example();
    verify(order(stock,'X','Y','Z'),'X','Y','X · Slant · left → Y · Flat · right → Z · Slant · right');
    verify(order(stock,'X','Z','Y'),'X','Z','X · Slant · left → Z · Slant · right → Y · Flat · right');
  });

  it('works through the same progression on the opposite hash after a mirrored boundary hitch',()=>{
    const call=order(hitch(setBall(example(),'left')),'X','Z');
    verify(call,'X','Z','X · Hitch at 7 yd · left → Z · Slant · right');
    const mirror=flipPlay(call);
    expect(mirror.ball.hash).toBe('right');
    verify(mirror,'X','Z','X · Hitch at 7 yd · right → Z · Slant · left');
  });

  it('preserves stock teaching and withdraws stale or edited orders before a throw',()=>{
    const base=example();
    const qb=player(base,'QB');
    const stock=resolveLivePlay(base);
    expect(stock.jobs[qb.id].detail).toContain('Cover 3 example');
    expect(stock.jobs[qb.id].detail).not.toContain('Coach order');
    const confirmed=order(hitch(base),'X','Z');
    const changed=setRouteDepth(confirmed,player(base,'X').id,8);
    for(const play of [hitch(base),changed,{...changed,read:confirmed.read}]){
      const model=resolveLivePlay(play);
      expect(inspectPlayV4(play).qb.kind).toBe('review');
      expect(model.jobs[qb.id].detail).toContain('Confirm the read for the current routes');
      expect(model.jobs[qb.id].detail).not.toContain('Coach order');
      expect(model.finish).toBeUndefined();
      expect(model.events.some(e=>e.label==='Throw')).toBe(false);
    }
  });

  it('holds against a free rusher until the coach confirms a hot answer',()=>{
    const play=hitch(example());
    const free=play.defense!.defenders.find(d=>d.role==='SAM')!.id;
    const pressure=order(togglePressure(play,free),'X','Z');
    expect(resolveLivePlay(pressure).finish).toBeUndefined();
    const hot=setHot(pressure,free,player(play,'Z').id);
    const model=resolveRehearsal(hot);
    expect(passDecision(hot,model)).toMatchObject({targetId:player(play,'Z').id,keyId:free,hot:true});
    expect(resolveLivePlay(hot).finish?.reason).toMatch(/SAM comes free.*hot answer/);
  });
});
