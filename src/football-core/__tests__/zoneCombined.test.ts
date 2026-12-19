// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {setDefensiveCall} from '../defensiveCalls';
import {allFilmJobs} from '../filmJobs';
import {installCheck,isPaused} from '../installCheck';
import {resolveLivePlay} from '../livePlay';
import {withPerimeter} from '../perimeter';
import {formationOf,validatePlayDocV4,type PlayDocV4} from '../playDocumentV4';
import {flipPlay,setAlignmentAxis,setBall,setDefensiveFront} from '../playEditsV4';
import {resolveInsideZone,ZONE_CLOCK} from '../runGame';
import {zonePackage} from '../zonePackages';
import {newZoneRehearsal,zoneReview} from '../zoneRehearsal';

const base=withPerimeter(newZoneRehearsal('combined-run'));
const player=(p:PlayDocV4,role:string)=>p.players.find(x=>x.role===role)!;
const defender=(p:PlayDocV4,role:string)=>p.defense!.defenders.find(x=>x.role===role)!;
const calls=['43-over','nickel-425','34-base','youth-53'].flatMap(front=>
  (front==='youth-53'?['mike-fire']:['mike-fire','will-fire']).flatMap(pressure=>
    ['tex','et'].map(game=>({front,pressure,game}))));

describe('Strong Inside Zone against a blitz and a line exchange together',()=>{
  for(const {front,pressure,game} of calls){
    const id=pressure+'+'+game, odd=front==='34-base', five=front==='youth-53';
    const mike=pressure==='mike-fire', rusher=mike?'MIKE':'WILL';
    const free=five?'MIKE':'DE-W';
    const inside=odd?'DE-W':'DT-S',outside=odd?'JACK':'DE-S';
    const [first,loop]=game==='tex'?[inside,outside]:[outside,inside];
    it(front+' '+id+' has one assignment per blocker after edits, both hashes and flips',()=>{
      const copy=setDefensiveCall(setDefensiveFront(base,front),id);
      for(const hash of ['left','middle','right'] as const)for(const delta of [-1,0,1]){
        let normal=setBall(copy,hash);
        for(const role of ['H','Y']){
          const {id:slot,at}=player(normal,role);
          normal=setAlignmentAxis(normal,slot,'x',at.x+Math.sign(at.x)*delta);
        }
        const mirrored=flipPlay(normal);
        expect(flipPlay(mirrored)).toStrictEqual(normal);
        const pair=[normal,mirrored].map(p=>{
          const saved=JSON.stringify(p);
          const plan=zonePackage(p)!;
          expect(p.defense!.packageId).toBe(id);
          expect(p.defense!.pressureIds).toEqual([defender(p,rusher).id]);
          expect(validatePlayDocV4(p)).toEqual([]);
          expect(isPaused(installCheck(p),'3d')).toBe(false);
          expect(new Set(plan.pickups.map(x=>x.blocker)).size).toBe(plan.pickups.length);
          const result=resolveInsideZone(formationOf(p),'strong',p.defense!.defenders,front,plan);
          if(result.status!=='ok')throw Error(result.reason);
          const unblocked=result.value.unblocked.map(x=>x.defender);
          expect(unblocked).toContain(free);
          if(odd)expect(unblocked).not.toContain('JACK');

          const model=resolveLivePlay(p),jobs=allFilmJobs(p,model);
          expect(model.jobs).toEqual(zoneReview(p)!.jobs);
          expect(model.finish?.kind).toBe('run');
          expect(model.finish?.reason).toContain(rusher+' fires');
          expect(model.finish?.reason).toContain(first+' goes first');
          expect(model.finish?.reason).toContain(free+' is ');
          expect(model.events.find(e=>e.label==='Pressure')?.detail).toContain(rusher);
          expect(model.events.find(e=>e.label==='Exchange')?.detail).toContain(first+' goes first');
          expect(model.sample(.79).carrier).toBe(player(p,'QB').id);
          expect(model.sample(.81).carrier).toBe(player(p,'RB').id);
          expect(jobs).toHaveLength(22);
          expect(jobs.every(j=>j.job&&j.first&&j.key&&j.trigger&&j.next&&j.finish)).toBe(true);
          expect(JSON.stringify(jobs)).not.toMatch(/Coach Choice Needed|give or keep|NaN|undefined/i);
          const cue=(role:string)=>jobs.find(j=>j.label===role)!;
          expect(cue(first).job).toMatch(/^Penetrate/);
          expect(cue(loop).key).toBe(first);
          expect(cue(rusher).job).toContain(rusher+' fire');
          const crossing=model.liveMotion!(.61).defense;
          expect(crossing[defender(p,first).id].y+.7).toBeLessThan(crossing[defender(p,loop).id].y);
          const strongRight=p.formation.strength==='right';
          const fromStrong=strongRight?['RT','RG','C','LG','LT']:['LT','LG','C','RG','RT'];
          const finalTargets=five?['DT-S','DE-S','NT','DT-W','DE-W']:
            odd?['DE-S','MIKE','NT','WILL','JACK']:['DT-S','DE-S','MIKE','NT','WILL'];
          const fitted=model.liveMotion!(ZONE_CLOCK.landmark);
          for(const [i,role] of fromStrong.entries()){
            const lineman=player(p,role),job=model.jobs[lineman.id],target=finalTargets[i];
            expect(job.secondTarget??job.target).toBe(target);
            const key=defender(p,target).id;
            expect(fitted.contacts.some(c=>c.offenseId===lineman.id&&c.defenseId===key&&c.weight>.1)).toBe(true);
            if(target===rusher){
              expect(job.secondTarget).toBeUndefined();
              expect(cue(rusher).key).toBe(role);
              expect(model.liveMotion!(.9).contacts.some(c=>c.offenseId===lineman.id&&c.defenseId===key)).toBe(true);
            }
          }
          if(five){
            expect(cue('RB').next).toContain('MIKE is free');
            expect(cue('RB').next).toContain('cut away');
            expect(fitted.defense[defender(p,'MIKE').id].y).toBeLessThan(0);
            // Judge the first cut, not who might eventually make the tackle.
            const rb=player(p,'RB').id;
            const press=model.sample(ZONE_CLOCK.landmark).positions[rb].x;
            const cut=model.sample(ZONE_CLOCK.landmark+.33).positions[rb].x;
            const fit=fitted.defense[defender(p,'MIKE').id].x;
            expect((cut-press)*Math.sign(press-fit)).toBeGreaterThan(.5);
          }
          expect(JSON.stringify(p)).toBe(saved);
          return model;
        });
        expect(pair[0].duration).toBeCloseTo(pair[1].duration,5);
        const points=(m:typeof pair[number],t:number)=>({...m.sample(t).positions,...m.liveMotion!(t).defense});
        const initial=points(pair[0],0),ids=Object.keys(initial),moved=new Set<string>();
        expect(ids).toHaveLength(22);
        let nearest=Infinity,mirrorError=0;
        for(let i=0;i<=Math.ceil(pair[0].duration*30);i++){
          const t=i/30,a=points(pair[0],t),b=points(pair[1],t);
          for(const [index,key] of ids.entries()){
            const {x,y}=a[key];
            mirrorError=Math.max(mirrorError,Math.abs(x+b[key].x),Math.abs(y-b[key].y));
            if(t>ZONE_CLOCK.landmark)continue;
            if(Math.hypot(initial[key].x-x,initial[key].y-y)>.05)moved.add(key);
            for(let j=index+1;j<ids.length;j++){
              const target=a[ids[j]];
              nearest=Math.min(nearest,Math.hypot(x-target.x,y-target.y));
            }
          }
        }
        expect(moved.size).toBe(22);
        expect(nearest).toBeGreaterThan(.81);
        expect(mirrorError).toBeLessThan(1e-4);
      }
    });
  }

  it('withholds combined jobs for stale defensive assignments and changed blockers',()=>{
    const p=setDefensiveCall(base,'mike-fire+tex');
    expect(p.defense?.packageId).toBe('mike-fire+tex');
    const d=p.defense!;
    for(const invalid of [
      {...p,defense:{...d,pressureIds:[defender(p,'WILL').id]}},
      {...p,defense:{...d,pressureIds:[]}},
      {...p,assignments:p.assignments.filter(a=>a.playerId!==player(p,'C').id)},
      setAlignmentAxis(p,player(p,'RG').id,'x',4),
    ]){
      expect(zoneReview(invalid)?.paused).toBe(true);
      expect(resolveLivePlay(invalid).finish).toBeUndefined();
      expect(isPaused(installCheck(invalid),'3d')).toBe(true);
    }
  });
});
