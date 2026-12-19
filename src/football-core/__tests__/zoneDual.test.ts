// @vitest-environment node
import {describe,it,expect} from 'vitest';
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

const base=withPerimeter(newZoneRehearsal('dual-run'));
const player=(p:PlayDocV4,role:string)=>p.players.find(q=>q.role===role)!;
const defender=(p:PlayDocV4,role:string)=>p.defense!.defenders.find(q=>q.role===role)!;
const calls=['double-fire','double-fire+tex','double-fire+et',
  ...['','mike-fire+','will-fire+','double-fire+'].flatMap(rush=>
    ['tex','et'].flatMap(game=>['tex','et'].map(second=>rush+game+'+opp-'+second)))];

describe.each(['43-over','nickel-425','34-base'])('Inside Zone · %s',front=>{
  const seed=setDefensiveFront(base,front),odd=front==='34-base';
  it.each(calls)('%s · fits all five, leaves one named threat and mirrors through the whistle',id=>{
    const copy=setDefensiveCall(seed,id);
    const both=id.startsWith('double-fire'),will=both||id.startsWith('will-fire');
    const two=id.includes('opp-'),stunt=id!=='double-fire';
    const free=odd?(stunt?'DE-W':'JACK'):two?(will?'NT':'WILL'):'DE-W';
    // Count from the play-side tackle across to the backside tackle.
    // A firing WILL takes priority over a widening nose on a four-down look.
    const expected=odd?[two?'NT':'DE-S','MIKE',two?'DE-S':'NT','WILL',stunt?'JACK':'DE-W']:
      [stunt?'DT-S':'DE-S',stunt?'DE-S':'DT-S','MIKE',two?'DE-W':'NT',two&&!will?'NT':'WILL'];
    const pressure=both?['MIKE','WILL']:will?['WILL']:id.startsWith('mike-fire')?['MIKE']:[];
    const games:{first:string;loop:string}[]=[];
    if(stunt){
      const inside=odd?'DE-W':'DT-S',outside=odd?'JACK':'DE-S';
      games.push(/(^|\+)tex/.test(id)?{first:inside,loop:outside}:{first:outside,loop:inside});
    }
    if(two){
      const end=odd?'DE-S':'DE-W';
      games.push(id.endsWith('opp-et')?{first:end,loop:'NT'}:{first:'NT',loop:end});
    }
    for(const hash of ['left','middle','right'] as const)for(const delta of [-1,0,1]){
      let normal=setBall(copy,hash);
      for(const role of ['H','Y']){
        const slot=player(normal,role);
        normal=setAlignmentAxis(normal,slot.id,'x',slot.at.x+delta*Math.sign(slot.at.x));
      }
      const mirrored=flipPlay(normal);
      expect(flipPlay(mirrored)).toStrictEqual(normal);
      const [a,b]=[normal,mirrored].map(p=>{
        const saved=JSON.stringify(p);
        expect(p.defense?.packageId).toBe(id);
        expect(validatePlayDocV4(p)).toEqual([]);
        expect(isPaused(installCheck(p),'3d')).toBe(false);
        expect(p.defense!.pressureIds??[]).toEqual(pressure.map(role=>defender(p,role).id));
        const fit=zonePackage(p)!;
        expect(new Set(fit.pickups.map(b=>b.blocker)).size).toBe(fit.pickups.length);
        const run=resolveInsideZone(formationOf(p),'strong',p.defense!.defenders,front,fit);
        if(run.status!=='ok')throw Error(run.reason);
        const box=['DE-S','DT-S','NT','DE-W','JACK','MIKE','WILL'];
        expect(run.value.unblocked.filter(d=>box.includes(d.defender)).map(d=>d.defender)).toEqual([free]);
        expect(fit.threat).toContain(free+' is ');
        const model=resolveLivePlay(p),jobs=allFilmJobs(p,model);
        expect(model.finish?.kind).toBe('run');
        expect(model.finish?.reason).toContain(fit.threat);
        expect(model.sample(.79).carrier).toBe(player(p,'QB').id);
        expect(model.sample(.81).carrier).toBe(player(p,'RB').id);
        expect(jobs).toHaveLength(22);
        expect(jobs.every(j=>j.job&&j.first&&j.key&&j.trigger&&j.next&&j.finish)).toBe(true);
        expect(JSON.stringify(jobs)).not.toMatch(/Coach Choice Needed|give or keep|NaN|undefined/i);
        const label=(role:string)=>jobs.find(j=>j.label===role)!;
        const blockers=p.formation.strength==='right'?['RT','RG','C','LG','LT']:['LT','LG','C','RG','RT'];
        const atPress=model.liveMotion!(ZONE_CLOCK.landmark);
        for(const [i,role] of blockers.entries()){
          const lineman=player(p,role),job=model.jobs[lineman.id];
          expect(job.secondTarget??job.target).toBe(expected[i]);
          const contact=atPress.contacts.find(c=>c.offenseId===lineman.id&&c.weight>.1);
          expect(contact?.defenseId).toBe(defender(p,expected[i]).id);
        }
        expect(atPress.contacts.some(c=>c.defenseId===defender(p,free).id)).toBe(false);
        for(const lb of pressure){
          expect(label(lb).key).toBe(blockers[expected.indexOf(lb)]);
          expect(model.events.find(e=>e.label==='Pressure')?.detail).toContain(lb);
        }
        for(const {first,loop} of games){
          expect(label(first).job).toMatch(/^Penetrate/);
          expect(label(loop).key).toBe(first);
          expect(model.events.find(e=>e.label==='Exchange')?.detail).toContain(first+' goes first');
          const footprints=model.liveMotion!(.61).defense;
          expect(footprints[defender(p,loop).id].y-footprints[defender(p,first).id].y).toBeGreaterThan(.7);
        }
        expect(JSON.stringify(p)).toBe(saved);
        return model;
      });
      expect(a.duration).toBeCloseTo(b.duration,5);
      const positions=(m:typeof a,t:number)=>({...m.sample(t).positions,...m.liveMotion!(t).defense});
      const initial=positions(a,0),ids=Object.keys(initial),moved=new Set<string>();
      let nearest=Infinity,error=0;
      for(let n=0;n<=Math.ceil(a.duration*30);n++){
        const t=n/30,first=positions(a,t),flip=positions(b,t);
        for(const [i,key] of ids.entries()){
          const {x,y}=first[key];
          error=Math.max(error,Math.abs(x+flip[key].x),Math.abs(y-flip[key].y));
          if(t>ZONE_CLOCK.landmark)continue;
          if(Math.hypot(initial[key].x-x,initial[key].y-y)>.05)moved.add(key);
          for(let j=0;j<i;j++){
            const other=first[ids[j]];
            nearest=Math.min(nearest,Math.hypot(x-other.x,y-other.y));
          }
        }
      }
      expect(moved.size).toBe(22);
      expect(nearest).toBeGreaterThan(.81);
      expect(error).toBeLessThan(1e-4);
    }
  });
});

it('pauses mismatched double pressure and holds on a removed blocker',()=>{
  const p=setDefensiveCall(base,'double-fire+tex+opp-et'),d=p.defense!;
  for(const bad of [
    {...p,defense:{...d,pressureIds:[defender(p,'MIKE').id]}},
    {...p,defense:{...d,pressureIds:[defender(p,'WILL').id,defender(p,'WILL').id]}},
    {...p,assignments:p.assignments.filter(a=>a.playerId!==player(p,'LG').id)},
  ]){
    expect(zoneReview(bad)?.paused).toBe(true);
    expect(resolveLivePlay(bad).finish).toBeUndefined();
  }
});
