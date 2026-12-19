// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { calledCoverage } from '../calledCoverage';
import { confirmProgression, inspectPlayV4 } from '../checksV4';
import { COVERAGES } from '../content/defense.43';
import { SPREAD_FORMATIONS } from '../content/formations.spread';
import { liveFronts, supportsFrontCoverage } from '../defense';
import { setDefensiveCall } from '../defensiveCalls';
import { allFilmJobs } from '../filmJobs';
import { resolveLivePlay } from '../livePlay';
import { installedRead, installPass } from '../passInstall';
import { createPlayDocV4, validatePlayDocV4, type PlayDocV4 } from '../playDocumentV4';
import { flipPlay, setBall, setDefense, setDefensiveFront, setRouteDepth } from '../playEditsV4';
import { setPreSnapMove } from '../preSnapPath';
import { togglePressure } from '../pressure';
import { applyProtection } from '../protection';
import { planReaction, reactionOptions } from '../reactionPlan';

const names=['scissors','double-post'] as const;
type Concept=typeof names[number];
const hashes=['middle','left','right'] as const;
const stock=(name:Concept)=>{
  const set=name==='scissors'?'doubles':'trips-right';
  const formation=SPREAD_FORMATIONS.find(f=>f.id===set)!;
  return applyProtection(installPass(setDefense(createPlayDocV4('test',formation),'cover-3'),name),
    {kind:'half-slide',side:'right'});
};
const id=(p:PlayDocV4,role:string)=>p.players.find(q=>q.role===role)!.id;
const defender=(p:PlayDocV4,role:string)=>p.defense!.defenders.find(q=>q.role===role)!.id;
const confirm=(p:PlayDocV4,first:string)=>{
  const order=[first,...['Y','H','Z','X'].filter(r=>r!==first)];
  return confirmProgression(p,order.map(role=>id(p,role)));
};

describe.each(names)('%s · deep combinations',name=>{
  const play=stock(name);
  const scissors=name==='scissors';
  const primary=scissors?'Z':'H';

  it('projects the study routes and six-man protection on both sides',()=>{
    for(const p of [play,flipPlay(play)]){
      const route=(role:string)=>p.assignments.find(a=>a.playerId===id(p,role));
      expect(route('Z')).toMatchObject({kind:'route',template:scissors?{routeId:'deep-post',depth:19}:{routeId:'hitch'}});
      expect(route('Y')).toMatchObject({kind:'route',template:scissors?{routeId:'switch-corner',depth:16}:{routeId:'deep-post',depth:14}});
      expect(route('H')).toMatchObject({kind:'route',template:scissors?{routeId:'flat'}:{routeId:'deep-post',depth:21}});
      expect(route('X')).toMatchObject({kind:'route',template:{routeId:scissors?'hitch':'go'}});
      expect(route('RB')?.kind).toBe('protect');
      expect(inspectPlayV4(p).protection?.valid).toBe(true);
    }
  });

  it.each(liveFronts)('aligns the QB read, ball, and 22 moving assignments on every hash against $id',({id:front})=>{
    for(const {id:coverage} of COVERAGES){
      if(!supportsFrontCoverage(front,coverage))continue;
      const base=setDefense(setDefensiveFront(play,front),coverage);
      for(const hash of hashes){
        const right=setBall(base,hash);
        let reference:ReturnType<typeof resolveLivePlay>['finish'];
        for(const p of [right,flipPlay(right)]){
          const context=[front,coverage,p.ball.hash,p.formation.strength].join(' ');
          expect(validatePlayDocV4(p),context).toEqual([]);
          const live=resolveLivePlay(p),f=live.finish!;
          expect(f?.kind,context).toBe('pass');
          expect(f.readAt).toBeLessThan(f.release);
          expect(f.release).toBeLessThan(f.arrival);
          expect(f.arrival).toBeLessThan(f.whistle);
          if(reference){
            expect([f.keyId,f.targetId]).toEqual([reference.keyId,reference.targetId]);
            expect(f.arrival).toBeCloseTo(reference.arrival);
          }else reference=f;
          const key=coverage==='cover-0'?(scissors?'CB-S':'SS'):
            coverage==='cover-2'||coverage==='cover-4'?'SS':'FS';
          expect(f.keyId).toBe(defender(p,key));
          expect(live.pass!.fits[f.keyId!].task).not.toBe('rush');
          expect(installedRead(p)?.lines[2]).toContain('Key '+key+'.');
          expect(f.reason).toContain('Key '+key+'.');
          expect(f.primaryId).toBe(id(p,scissors?'Z':'Y'));
          expect((scissors?['Z','Y','X','H']:['Y','H','Z']).map(r=>id(p,r))).toContain(f.targetId);
          expect(live.events.at(-1)?.label).toBe('Whistle');
          const jobs=allFilmJobs(p,live);
          expect(new Set(jobs.map(j=>j.qualifiedId)).size).toBe(22);
          expect(jobs.every(j=>j.first&&j.key&&j.next&&j.finish&&j.job!=='Coach Choice Needed')).toBe(true);
          const marks=[...p.players,...p.defense!.defenders],active=new Set<string>();
          let gap=Infinity;
          for(const t of [0,.2,.55,1,1.4,1.65,1.75,2,f.readAt,f.release,f.arrival,f.whistle]){
            const at={...live.sample(t).positions,...live.liveMotion!(t).defense};
            for(const [i,q] of marks.entries()){
              const a=at[q.id];
              if(!a||!Number.isFinite(a.x+a.y))throw Error(context+' missing '+q.role+' at '+t);
              if(Math.hypot(a.x-q.at.x,a.y-q.at.y)>.15)active.add(q.id);
              for(let j=0;j<i;j++){
                const b=at[marks[j].id];
                gap=Math.min(gap,Math.hypot(a.x-b.x,a.y-b.y));
              }
            }
          }
          expect(active.size,context).toBe(22);
          expect(gap,context).toBeGreaterThan(.8);
        }
      }
    }
  });

  it('invalidates a changed stem and leads the explicitly confirmed throw beyond the new turn',()=>{
    const depth=scissors?21:22;
    for(const hash of hashes){
      for(const base of [play,flipPlay(play)]){
        const source=setBall(base,hash),target=id(source,primary);
        const edit=setRouteDepth(source,target,depth);
        expect(installedRead({...edit,install:source.install})).toBeUndefined();
        expect(resolveLivePlay(edit).finish).toBeUndefined();
        const ordered=confirm(edit,primary),m=resolveLivePlay(ordered);
        expect(inspectPlayV4(ordered).qb.kind).toBe('coach');
        expect(m.finish?.targetId).toBe(target);
        const from=ordered.players.find(r=>r.id===target)!.at;
        const catchAt=m.sample(m.finish!.arrival).positions[target];
        expect(catchAt.y-from.y).toBeGreaterThan(Math.floor((depth-1)/2));
        expect(Math.abs(catchAt.x)).toBeLessThan(Math.abs(from.x));
      }
    }
  });

  it('holds an individual pressure even when the back picks it up',()=>{
    for(const linebacker of ['MIKE','WILL']){
      const pressure=togglePressure(play,defender(play,linebacker));
      for(const p of [pressure,flipPlay(pressure)]){
        expect(inspectPlayV4(p).protection?.freeIds).toEqual([]);
        const m=resolveLivePlay(p);
        expect(m.finish).toBeUndefined();
        expect(m.pass?.heldReason).toContain('Check '+linebacker+' pressure');
        expect(m.pass?.heldReason).toBe(installedRead(p)?.lines[2]);
        expect(m.events.some(e=>e.label==='Throw')).toBe(false);
      }
    }
  });

  it('tracks the rotated safety through double pressure, shifts and jet motion',()=>{
    const call=setDefensiveCall(play,'double-fire+tex+opp-et+roll-3');
    expect(calledCoverage(call.defense!)!.keys(name).key).toBe('SS');
    for(const p of [call,flipPlay(call)]){
      const f=resolveLivePlay(p).finish!;
      expect(f.keyId).toBe(defender(p,'SS'));
      expect(f.targetId).toBe(id(p,primary));
      expect(installedRead(p)?.lines[2]).toContain('Key SS.');
    }
    const shifted=setPreSnapMove(call,id(play,'X'),{kind:'shift',settle:4});
    const jet=setPreSnapMove(shifted,id(play,'Y'),{kind:'jet'});
    const reaction=reactionOptions(jet,id(play,'Y')).find(r=>r.kind==='rock')!;
    expect(reaction).toBeDefined();
    const drawing={...jet,reaction};
    expect(resolveLivePlay(drawing).finish).toBeUndefined();
    const ordered=confirm(drawing,primary);
    for(const p of [ordered,flipPlay(ordered)]){
      const m=resolveLivePlay(p);
      expect(planReaction(p).status).toBe('ready');
      expect(m.finish?.primaryId).toBe(id(play,primary));
      expect(m.preSnap?.reaction?.ids).toEqual([reaction.defenderId,reaction.partnerId]);
      expect(allFilmJobs(p,m)).toHaveLength(22);
    }
  });
});

it('Double Post attacks the later lane when the middle safety can drive on Y',()=>{
  const call=stock('double-post');
  for(const p of [call,flipPlay(call)]){
    const split=setDefense(p,'cover-2');
    expect(resolveLivePlay(split).finish).toMatchObject({keyId:defender(p,'SS'),targetId:id(p,'Y')});
    expect(resolveLivePlay(p).finish).toMatchObject({keyId:defender(p,'FS'),targetId:id(p,'H')});
  }
});

it('Scissors holds simultaneous crossings and throws arriving before a corner break even after confirmation',()=>{
  const right=stock('scissors');
  for(const p of [right,flipPlay(right)]){
    const collision=resolveLivePlay(confirm(setRouteDepth(p,id(p,'Z'),14),'Z'));
    expect(collision.finish).toBeUndefined();
    expect(collision.pass?.heldReason).toContain('share a lane');
    const late=resolveLivePlay(confirm(setRouteDepth(p,id(p,'Y'),28),'Y'));
    expect(late.finish).toBeUndefined();
    expect(late.pass?.heldReason).toContain('before the break');
  }
});

it('Double Post gives the man covering #3 room inside the spare hook against nickel and odd looks',()=>{
  for(const front of ['nickel-425','34-base'] as const){
    const base=setDefensiveFront(stock('double-post'),front);
    for(const hash of hashes){
      const call=setDefensiveCall(setBall(base,hash),'man-free');
      for(const p of [call,flipPlay(call)]){
        const m=resolveLivePlay(p);
        const mike=defender(p,'MIKE'),will=defender(p,'WILL');
        expect(m.pass?.fits[mike]?.key?.id).toBe(id(p,'Y'));
        expect(m.pass?.fits[will]?.task).toBe('hook');
        let gap=Infinity;
        for(let i=0;i<=(m.finish!.release*60);i++){
          const at=m.liveMotion!(i/60).defense;
          gap=Math.min(gap,Math.hypot(at[mike].x-at[will].x,at[mike].y-at[will].y));
        }
        expect(gap).toBeGreaterThan(.9);
      }
    }
  }
});
