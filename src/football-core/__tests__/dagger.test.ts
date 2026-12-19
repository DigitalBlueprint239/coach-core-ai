// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { confirmProgression, inspectPlayV4 } from '../checksV4';
import { COVERAGES } from '../content/defense.43';
import { SPREAD_FORMATIONS } from '../content/formations.spread';
import { liveFronts, supportsFrontCoverage } from '../defense';
import { setDefensiveCall } from '../defensiveCalls';
import { allFilmJobs } from '../filmJobs';
import { resolveLivePlay } from '../livePlay';
import { isPassRusher } from '../passFront';
import { installedRead, installPass } from '../passInstall';
import { createPlayDocV4, validatePlayDocV4, type PlayDocV4 } from '../playDocumentV4';
import { flipPlay, setBall, setDefense, setDefensiveFront, setRouteDepth } from '../playEditsV4';
import { setPreSnapMove } from '../preSnapPath';
import { setHot, togglePressure } from '../pressure';
import { applyProtection } from '../protection';
import { planReaction, reactionOptions } from '../reactionPlan';
import { RULE_NODES } from '../ruleNode';
import { NOMINAL_SPEED_YD_PER_S } from '../timelineV4';

const concept='concept-dagger';
const formation=SPREAD_FORMATIONS.find(f=>f.id==='doubles')!;
const stock=applyProtection(installPass(setDefense(createPlayDocV4('test',formation),'cover-3'),concept),
  {kind:'half-slide',side:'right'});
const id=(role:string)=>stock.players.find(p=>p.role===role)!.id;
const hashes=['middle','left','right'] as const;
const confirm=(p:PlayDocV4)=>confirmProgression(p,['Z','H','Y','X'].map(id));

describe('Dagger · Doubles with a protected dig and a shallow outlet',()=>{
  it('installs the exact study routes and keeps the RB in the six-man protection',()=>{
    expect(RULE_NODES[concept+'@1'].verification.status).toBe('draft');
    for(const p of [stock,flipPlay(stock)]){
      const route=(role:string)=>p.assignments.find(a=>a.playerId===id(role));
      expect(route('X')).toMatchObject({kind:'route',template:{routeId:'go'}});
      expect(route('Y')).toMatchObject({kind:'route',template:{routeId:'seam'}});
      expect(route('Z')).toMatchObject({kind:'route',template:{routeId:'dig',depth:16}});
      expect(route('H')).toMatchObject({kind:'route',template:{routeId:'drag',depth:5}});
      expect(route('RB')).toMatchObject({kind:'protect'});
      expect(inspectPlayV4(p).protection?.valid).toBe(true);
      expect(installedRead(p)?.lines[0]).toContain(p.formation.strength+' · Y clears');
    }
  });

  it.each(liveFronts)('executes all 22, matches the QB cue and protects the shallow release against $id',({id:front})=>{
    for(const {id:coverage} of COVERAGES){
      if(!supportsFrontCoverage(front,coverage))continue;
      const base=setDefense(setDefensiveFront(stock,front),coverage);
      for(const hash of hashes){
        const right=setBall(base,hash);
        let ref:ReturnType<typeof resolveLivePlay>['finish'];
        for(const p of [right,flipPlay(right)]){
          const context=[front,coverage,p.ball.hash,p.formation.strength].join(' ');
          expect(validatePlayDocV4(p),context).toEqual([]);
          const live=resolveLivePlay(p),f=live.finish!;
          expect(f?.kind,context).toBe('pass');
          if(ref){
            expect([f.targetId,f.keyId],context).toEqual([ref.targetId,ref.keyId]);
            expect(f.arrival).toBeCloseTo(ref.arrival);
          }else ref=f;
          const marks=[...p.players,...p.defense!.defenders];
          const defenders=p.defense!.defenders;
          const key=defenders.find(d=>d.id===f.keyId)!;
          expect(installedRead(p)?.lines[2],context).toContain('Key '+key.role+'.');
          expect(live.pass!.fits[key.id].task).not.toBe('rush');
          if(coverage==='cover-0'||coverage==='cover-1'){
            expect(live.pass!.fits[key.id].key?.id).toBe(id('H'));
            expect(f.primaryId).toBe(id('H'));
          }else{
            expect(f.primaryId).toBe(id('Z'));
          }
          if(f.targetId===id('Z'))expect(f.arrival).toBeGreaterThan(16/NOMINAL_SPEED_YD_PER_S);
          else expect(f.targetId).toBe(id('H'));
          const jobs=allFilmJobs(p,live);
          expect(new Set(jobs.map(j=>j.qualifiedId)).size,context).toBe(22);
          expect(jobs.every(j=>j.first&&j.key&&j.next&&j.finish&&j.job!=='Coach Choice Needed')).toBe(true);
          expect(live.events.at(-1)?.label).toBe('Whistle');
          const active=new Set<string>();
          let gap=Infinity;
          for(const t of [0,.16,.25,.32,.35,.37,.42,.5,.78,f.readAt,f.release,f.arrival,f.whistle]){
            const at={...live.sample(t).positions,...live.liveMotion!(t).defense};
            for(const player of marks){
              const q=at[player.id];
              if(!q||!Number.isFinite(q.x+q.y))throw Error(context+' missing '+player.role+' at '+t);
              if(Math.hypot(q.x-player.at.x,q.y-player.at.y)>.15)active.add(player.id);
            }
            if(t<=f.release){
              const h=at[id('H')];
              for(const d of defenders.filter(b=>isPassRusher(p.defense!,b)))
                gap=Math.min(gap,Math.hypot(h.x-at[d.id].x,h.y-at[d.id].y));
            }
          }
          expect(active.size,context).toBe(22);
          expect(gap,context).toBeGreaterThan(.85);
        }
      }
    }
  });

  it('clears a stale read, then leads the edited dig beyond the new break on both hashes and mirrors',()=>{
    for(const hash of hashes){
      for(const p of [stock,flipPlay(stock)]){
        const source=setBall(p,hash);
        const edited=setRouteDepth(source,id('Z'),20);
        expect(installedRead({...edited,install:source.install})).toBeUndefined();
        expect(resolveLivePlay(edited).finish).toBeUndefined();
        const order=confirm(edited),model=resolveLivePlay(order);
        expect(model.finish?.targetId).toBe(id('Z'));
        expect(model.finish!.arrival).toBeGreaterThan(20/NOMINAL_SPEED_YD_PER_S);
        expect(model.finish!.readAt).toBeGreaterThan(resolveLivePlay(source).finish!.readAt);
        expect(model.sample(model.finish!.arrival).positions[id('Z')].y)
          .toBeCloseTo(p.players.find(q=>q.role==='Z')!.at.y+20);
        const tooDeep=confirm(setRouteDepth(order,id('Z'),30));
        const held=resolveLivePlay(tooDeep);
        expect(held.finish).toBeUndefined();
        expect(held.pass?.heldReason).toMatch(/before the dig clears/);
      }
    }
  });

  it('holds the stock read against individual pressure even if the RB picks it up',()=>{
    for(const {id:coverage} of COVERAGES){
      for(const role of ['MIKE','WILL']){
        const d=stock.defense!.defenders.find(p=>p.role===role)!;
        const pressure=togglePressure(setDefense(stock,coverage),d.id);
        for(const p of [pressure,flipPlay(pressure)]){
          expect(inspectPlayV4(p).protection?.freeIds).toEqual([]);
          const m=resolveLivePlay(p);
          expect(m.finish).toBeUndefined();
          expect(m.pass?.heldReason).toContain('Check '+role+' pressure');
          expect(m.pass?.heldReason).toBe(installedRead(p)!.lines[2]);
          expect(m.events.some(e=>e.label==='Throw')).toBe(false);
        }
      }
    }
  });

  it('respects the hot-route filter and coach order and shares one man cue across both surfaces',()=>{
    const pressure=(role:string)=>stock.defense!.defenders.find(p=>p.role===role)!.id;
    const sam=pressure('SAM');
    const free=togglePressure(stock,sam);
    expect(resolveLivePlay(free).finish).toBeUndefined();
    // A five-yard drag is still a crosser, not an installed hot answer.
    expect(setHot(free,sam,id('H')).hot).toBeUndefined();
    const coach=confirm(togglePressure(stock,pressure('MIKE')));
    expect(resolveLivePlay(coach).finish?.primaryId).toBe(id('Z'));
    const named=setDefensiveCall(stock,'man-free');
    for(const p of [named,flipPlay(named),setDefense(stock,'cover-0')]){
      const f=resolveLivePlay(p).finish!;
      const cue='Key '+p.defense!.defenders.find(d=>d.id===f.keyId)!.role+'. Check CB-S on the dig.';
      expect(f.reason).toContain(cue);
      expect(installedRead(p)!.lines[2]).toContain(cue);
      expect(f.reason).not.toContain('for deep help');
    }
  });

  it('ties a shift, jet and a rotating pressure to the edited drawing and the called defender pair',()=>{
    const call=setDefensiveCall(stock,'double-fire+tex+opp-et+roll-3');
    const shifted=setPreSnapMove(call,id('X'),{kind:'shift',settle:4});
    const jet=setPreSnapMove(shifted,id('Y'),{kind:'jet'});
    const reaction=reactionOptions(jet,id('Y')).find(r=>r.kind==='rock')!;
    expect(reaction).toBeDefined();
    const drawing={...jet,reaction};
    expect(installedRead(drawing)).toBeUndefined();
    expect(resolveLivePlay(drawing).finish).toBeUndefined();
    const order=confirm(drawing);
    for(const p of [order,flipPlay(order)]){
      expect(inspectPlayV4(p).qb.kind).toBe('coach');
      expect(planReaction(p).status).toBe('ready');
      const live=resolveLivePlay(p);
      expect(live.finish?.primaryId).toBe(id('Z'));
      expect(allFilmJobs(p,live)).toHaveLength(22);
      expect(live.preSnap?.reaction?.ids).toEqual([reaction.defenderId,reaction.partnerId]);
      const marks=live.liveMotion!(0).defense;
      for(const d of p.defense!.defenders)expect(marks[d.id]).toEqual(d.at);
      const change=setRouteDepth(p,id('Z'),18);
      expect(change.read).toEqual([]);
      expect(resolveLivePlay(change).finish).toBeUndefined();
    }
  });
});
