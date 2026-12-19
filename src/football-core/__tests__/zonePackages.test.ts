// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {gamePlayers,isGame,setDefensiveCall} from '../defensiveCalls';
import {allFilmJobs} from '../filmJobs';
import {installCheck,isPaused} from '../installCheck';
import {resolveLivePlay} from '../livePlay';
import {withPerimeter} from '../perimeter';
import {formationOf,validatePlayDocV4,type PlayDocV4} from '../playDocumentV4';
import {flipPlay,setAlignmentAxis,setBall,setDefensiveFront} from '../playEditsV4';
import {resolveInsideZone,ZONE_CLOCK} from '../runGame';
import {zonePackage} from '../zonePackages';
import {newZoneRehearsal,zoneReview} from '../zoneRehearsal';

const base=withPerimeter(newZoneRehearsal('test'));
const combinations=[
  ...['43-over','nickel-425','34-base','youth-53','goal-line-62'].flatMap(front=>[
    {front,id:'tex'},{front,id:'et'},
    ...(front!=='goal-line-62'?[{front,id:'mike-fire'}]:[]),
    ...(!['goal-line-62','youth-53'].includes(front)?[{front,id:'will-fire'}]:[]),
  ]),
];
const role=(play:PlayDocV4,name:string)=>play.players.find(p=>p.role===name)!;
const defender=(play:PlayDocV4,name:string)=>play.defense!.defenders.find(p=>p.role===name)!;
const hashes=['middle','left','right'] as const;

describe('Inside Zone pressure and games',()=>{
  for(const {front,id} of combinations){
    const play=setDefensiveCall(setDefensiveFront(base,front),id);
    const odd=front==='34-base';
    it(front+' '+id+' adjusts the five pickups and all 22 tracks on both hashes and a mirror',()=>{
      for(const hash of hashes){
        const aligned=setBall(play,hash);
        const reference=resolveLivePlay(aligned);
        const twin=flipPlay(aligned);
        const mirrored=resolveLivePlay(twin);
        expect(flipPlay(twin)).toStrictEqual(aligned);
        for(const p of [aligned,twin]){
          const before=JSON.stringify(p);
          const model=p===aligned?reference:mirrored;
          const film=allFilmJobs(p,model),line=zoneReview(p)!;
          expect(validatePlayDocV4(p)).toEqual([]);
          expect(line.paused,line.warnings.join(' ')).toBe(false);
          expect(isPaused(installCheck(p),'3d')).toBe(false);
          expect(model.finish?.kind).toBe('run');
          expect(model.finish?.targetId).toBe(role(p,'RB').id);
          expect(model.sample(.79).carrier).toBe(role(p,'QB').id);
          expect(model.sample(.81).carrier).toBe(role(p,'RB').id);
          expect(film).toHaveLength(22);
          expect(film.every(j=>j.job&&j.first&&j.key&&j.trigger&&j.next&&j.finish)).toBe(true);
          expect(JSON.stringify(film)).not.toMatch(/Coach Choice Needed|give or keep|NaN|undefined/i);
          expect(line.jobs).toEqual(model.jobs);
          const card=(r:string)=>film.find(j=>j.label===r)!;
          const pickup=(r:string)=>model.jobs[role(p,r).id];
          const motion=model.liveMotion!(ZONE_CLOCK.landmark);
          const strong=p.formation.strength==='right';
          const guard=strong?'RG':'LG',tackle=strong?'RT':'LT';
          const weakT=strong?'LT':'RT',weakG=strong?'LG':'RG';
          for(const r of ['LT','LG','C','RG','RT']){
            const {target,secondTarget}=pickup(r);
            const match=defender(p,secondTarget??target!);
            expect(motion.contacts.some(c=>c.offenseId===role(p,r).id&&c.defenseId===match.id&&c.weight>.1),r).toBe(true);
          }
          if(isGame(id)){
            const {first,loop}=gamePlayers(p);
            expect(card(first).job).toMatch(/Penetrate/);
            expect(card(loop).job).toMatch(/Loop/);
            const at=model.liveMotion!(.61).defense;
            expect(at[defender(p,first).id].y).toBeLessThan(at[defender(p,loop).id].y-.7);
            if(odd){
              expect(pickup(weakT).target).toBe('JACK');
              expect(card('RB').next).toContain('DE-W is now free');
              expect(model.finish!.reason).not.toMatch(/JACK is unblocked/);
            }else{
              expect(pickup(guard).target).toBe('DE-S');
              expect(pickup(tackle).target).toBe('DT-S');
              if(!['goal-line-62','youth-53'].includes(front))expect(pickup('C').target).toBe('MIKE');
            }
          }else{
            const mike=id==='mike-fire',lb=mike?'MIKE':'WILL';
            const key=defender(p,lb).id;
            expect(card(lb).job).toContain(lb+' fire');
            expect(model.liveMotion!(.89).defense[key].y).toBeLessThan(1.3);
            if(front==='youth-53'){
              expect(motion.defense[key].y).toBeLessThan(0);
              expect(card('RB').next).toContain('MIKE is free');
              expect(Object.values(model.jobs).some(j=>j.target===lb)).toBe(false);
            }else{
              const picker=mike?(odd?guard:'C'):(odd?weakG:weakT);
              expect(pickup(picker).target).toBe(lb);
              expect(card(lb).key).toBe(picker);
              expect(model.liveMotion!(.9).contacts.some(c=>c.defenseId===key&&c.offenseId===role(p,picker).id)).toBe(true);
            }
          }
          expect(JSON.stringify(p)).toBe(before);
        }
        expect(mirrored.finish?.whistle).toBeCloseTo(reference.finish!.whistle,5);
        for(const t of [0,.43,.8,1.17,1.7,reference.duration]){
          const normal={...reference.sample(t).positions,...reference.liveMotion!(t).defense};
          const reverse={...mirrored.sample(t).positions,...mirrored.liveMotion!(t).defense};
          expect(Object.keys(normal)).toHaveLength(22);
          for(const [key,at] of Object.entries(normal)){
            expect(reverse[key].x).toBeCloseTo(-at.x,4);
            expect(reverse[key].y).toBeCloseTo(at.y,4);
          }
        }
      }
    });
    it(front+' '+id+' keeps slot edits and the exchange clear of the two crossing paths',()=>{
      let nearest=Infinity,fastest=0;
      for(const hash of hashes)for(const offset of [-1,0,1]){
        let p=setBall(play,hash);
        for(const slot of p.players.filter(x=>x.role==='H'||x.role==='Y')){
          p=setAlignmentAxis(p,slot.id,'x',slot.at.x+Math.sign(slot.at.x)*offset);
        }
        const normal=resolveLivePlay(p);
        const mirror=resolveLivePlay(flipPlay(p));
        expect(p.defense!.packageId).toBe(id);
        expect(normal.finish?.kind).toBe('run');
        expect(mirror.finish?.whistle).toBeCloseTo(normal.finish!.whistle,5);
        const before={...normal.sample(0).positions,...normal.liveMotion!(0).defense};
        const moved=new Set<string>();
        const dt=ZONE_CLOCK.landmark/60;
        let last=before;
        for(let i=1;i<=60;i++){
          const points={...normal.sample(i*dt).positions,...normal.liveMotion!(i*dt).defense};
          const ids=Object.keys(points);
          for(const [index,k] of ids.entries()){
            const {x,y}=points[k];
            if(Math.hypot(x-before[k].x,y-before[k].y)>.05)moved.add(k);
            fastest=Math.max(fastest,Math.hypot(x-last[k].x,y-last[k].y)/dt);
            for(let j=index+1;j<ids.length;j++){
              const other=points[ids[j]];
              nearest=Math.min(nearest,Math.hypot(x-other.x,y-other.y));
            }
          }
          last=points;
        }
        expect(moved.size).toBe(22);
      }
      expect(nearest).toBeGreaterThan(.81);
      expect(fastest).toBeLessThan(6.5);
    });
  }
  it('does not report the old unblocked edge after a 3-4 exchange',()=>{
    const p=setDefensiveCall(setDefensiveFront(base,'34-base'),'tex');
    const run=resolveInsideZone(formationOf(p),'strong',p.defense!.defenders,'34-base',zonePackage(p));
    expect(run.status).toBe('ok');
    if(run.status==='ok'){
      expect(run.value.unblocked.map(f=>f.defender)).toContain('DE-W');
      expect(run.value.unblocked.map(f=>f.defender)).not.toContain('JACK');
      expect(run.value.timeline.at(-1)?.detail).toContain('DE-W is now free');
    }
  });
  it('rejects invalid line edits and conflicting pressures before issuing a player assignment',()=>{
    const p=setDefensiveCall(base,'will-fire');
    const d=p.defense!;
    const badPressure={...p,defense:{...d,pressureIds:[defender(p,'MIKE').id]}};
    const stale={...p,defense:{...d,packageId:'tex' as const}};
    const moved=setAlignmentAxis(p,role(p,'RG').id,'x',5);
    const unassigned={...p,assignments:p.assignments.filter(a=>a.playerId!==role(p,'C').id)};
    for(const invalid of [badPressure,stale,moved,unassigned]){
      expect(zoneReview(invalid)?.paused).toBe(true);
      expect(resolveLivePlay(invalid).finish).toBeUndefined();
      expect(isPaused(installCheck(invalid),'3d')).toBe(true);
    }
    expect(setDefensiveCall(p,'base')).toEqual(base);
  });
});
