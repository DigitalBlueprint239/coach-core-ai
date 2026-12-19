// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {allFilmJobs} from '../filmJobs';
import {installCheck,isPaused} from '../installCheck';
import {resolveLivePlay} from '../livePlay';
import {withPerimeter} from '../perimeter';
import {flipPlay,movePlayer,setAlignmentAxis,setBall,setDefense,setDefensiveFront,setOnLine} from '../playEditsV4';
import {resolveInsideZone,ZONE_CLOCK} from '../runGame';
import {formationOf,validatePlayDocV4} from '../playDocumentV4';
import type {ExampleFront} from '../zoneFronts';
import {newZoneRehearsal,zoneReview} from '../zoneRehearsal';

const base=withPerimeter(newZoneRehearsal('test'));
const fronts={
  'nickel-425':{line:['DE-S','DT-S','DT-S','NT','NT'],threat:'DE-W',slots:['NICKEL','SS']},
  '34-base':{line:['DE-S','MIKE','NT','NT','DE-W'],threat:'JACK',slots:['SAM','SS']},
  'youth-53':{line:['DE-S','DT-S','NT','DT-W','DE-W'],threat:'MIKE',slots:['SAM','WILL']},
  'goal-line-62':{line:['DE-S','DT-S','NG-S','NG-W','DT-W'],threat:'DE-W',slots:['MIKE','WILL']},
};
describe('Doubles Inside Zone front-specific staff examples',()=>{
  for(const front of Object.keys(fronts) as ExampleFront[]){
    const example=fronts[front];
    const shells=front==='nickel-425'||front==='34-base'?['cover-2','cover-3','cover-4'] as const:['cover-3'] as const;
    for(const shell of shells)it(front+' '+shell+' runs both directions at each hash with all 22',()=>{
      for(const hash of ['middle','left','right'] as const){
        const right=setDefense(setDefensiveFront(setBall(base,hash),front),shell);
        const reference=resolveLivePlay(right);
        for(const play of [right,flipPlay(right)]){
          const original=JSON.stringify(play);
          expect(validatePlayDocV4(play)).toEqual([]);
          const review=zoneReview(play);
          expect(review?.paused,JSON.stringify(review?.issues)).toBe(false);
          const check=installCheck(play);
          expect(isPaused(check,'3d'),JSON.stringify(check.findings)).toBe(false);
          const model=play===right?reference:resolveLivePlay(play);
          expect(model.duration).toBeCloseTo(reference.duration);
          expect(model.finish?.tacklerId).toBe(reference.finish?.tacklerId);
          expect(model.finish?.kind,model.warnings.join(' ')).toBe('run');
          expect(model.events.at(-1)?.label).toBe('Whistle');
          expect(model.warnings.join(' ')).toContain('Staff example · Draft — Coach Verify');
          expect(model.jobs.p6.detail).toContain(example.threat);
          expect(model.jobs.p7.detail).toContain(example.threat);
          expect(model.jobs.p6.detail).not.toMatch(/give or keep|zone read/i);
          expect(['p5','p4','p3','p2','p1'].map(id=>model.jobs[id].target)).toEqual(example.line);
          if(front==='nickel-425'){
            expect(model.jobs.p3.secondTarget).toBe('MIKE');
            expect(model.jobs.p1.secondTarget).toBe('WILL');
          }
          if(front==='34-base')expect(model.jobs.p2.secondTarget).toBe('WILL');
          if(shell==='cover-3'){
            const slots=['Y','H'].map(role=>play.players.find(p=>p.role===role)!.id);
            expect(slots.map(id=>play.defense!.defenders.find(d=>d.id===model.perimeter!.blockTargets.get(id))?.role)).toEqual(example.slots);
          }
          const film=allFilmJobs(play,model);
          expect(film).toHaveLength(22);
          const assignment=(role:string)=>film.find(job=>job.label===role)!;
          expect(assignment(example.threat).job).toBe(front==='youth-53'?'Free inside fit':'Unblocked backside edge');
          const force=shell==='cover-2'?'CB-S':front==='goal-line-62'?'DE-S':example.slots[0];
          expect(assignment(force).job).toMatch(/force/);
          for(const id of ['p5','p4','p3','p2','p1']){
            const job=model.jobs[id],role=job.secondTarget??job.target;
            const target=play.defense!.defenders.find(d=>d.role===role)!;
            expect(model.liveMotion!(1.7).contacts.some(c=>c.offenseId===id&&c.defenseId===target.id&&c.weight>.1),
              front+' '+id+' -> '+role).toBe(true);
          }
          expect(film.every(j=>j.job!=='Coach Choice Needed'&&j.first&&j.finish)).toBe(true);
          expect([-.1,.4,.8,model.duration].map(t=>model.sample(t).carrier)).toEqual(['p3','p6','p7','p7']);
          const times=[0,.35,.8,1.7,model.duration];
          const frames=times.map(t=>({o:model.sample(t).positions,d:model.liveMotion!(t).defense}));
          if(play!==right)times.forEach((t,i)=>{
            const normal={o:reference.sample(t).positions,d:reference.liveMotion!(t).defense};
            for(const group of ['o','d'] as const)for(const [id,at] of Object.entries(normal[group])){
              expect(frames[i][group][id].x,front+' '+id+' '+t).toBeCloseTo(-at.x,4);
              expect(frames[i][group][id].y,front+' '+id+' '+t).toBeCloseTo(at.y,4);
            }
          });
          for(const group of ['o','d'] as const){
            expect(Object.keys(frames[0][group])).toHaveLength(11);
            for(const [id,at] of Object.entries(frames[0][group])){
              const steps=frames.map(f=>Math.hypot(f[group][id].x-at.x,f[group][id].y-at.y));
              expect(Math.max(...steps),id+' '+hash).toBeGreaterThan(.05);
            }
          }
          expect(JSON.stringify(play)).toBe(original);
        }
      }
    });
  }
  it.each(Object.keys(fronts) as ExampleFront[])('refits %s to adjusted splits, retaining the offset on hash changes and mirrors',front=>{
    const start=setDefensiveFront(base,front);
    for(const role of ['X','H','Y','Z'])for(const dx of [-1,-.5,.5,1]){
      const receiver=start.players.find(p=>p.role===role)!;
      const shifted=movePlayer(start,receiver.id,{x:receiver.at.x+dx,y:receiver.at.y});
      for(const hash of ['middle','left','right'] as const){
        const refit=setBall(shifted,hash);
        const at=setBall(start,hash).players.find(p=>p.id===receiver.id)!.at;
        expect(refit.players.find(p=>p.id===receiver.id)!.at.x).toBe(at.x+dx);
        const other=flipPlay(refit);
        expect(other.players.find(p=>p.id===receiver.id)!.at.x).toBe(-(at.x+dx));
        for(const play of [refit,other]){
          const review=zoneReview(play);
          expect(review?.paused,review?.warnings.join(' ')).toBe(false);
          expect(Object.keys(review!.jobs)).toHaveLength(11);
          expect(isPaused(installCheck(play),'3d')).toBe(false);
          const perimeter=resolveLivePlay(play);
          expect(perimeter.finish?.kind).toBe('run');
          expect(perimeter.jobs[receiver.id].title).toMatch(/Stalk|Track/);
        }
      }
    }
  });
  it.each(Object.keys(fronts) as ExampleFront[])('keeps slots clear of the %s edge before the press',front=>{
    for(const hash of ['middle','left','right'] as const)for(const offset of [-1,0,1]){
      let drawing=setDefensiveFront(setBall(base,hash),front);
      for(const slot of drawing.players.filter(p=>p.role==='H'||p.role==='Y')){
        drawing=setAlignmentAxis(drawing,slot.id,'x',slot.at.x+Math.sign(slot.at.x)*offset);
      }
      const model=resolveLivePlay(drawing);
      const slots=drawing.players.filter(p=>p.role==='H'||p.role==='Y');
      let previous=model.sample(0).positions;
      let nearest=Infinity,fastest=0;
      const dt=ZONE_CLOCK.landmark/60;
      for(let frame=1;frame<=60;frame++){
        const points=model.sample(frame*dt).positions;
        const defenders=Object.values(model.liveMotion!(frame*dt).defense);
        for(const {id} of slots){
          const {x,y}=points[id];
          fastest=Math.max(fastest,Math.hypot(x-previous[id].x,y-previous[id].y)/dt);
          for(const at of [...Object.values(points),...defenders]){
            if(at!==points[id])nearest=Math.min(nearest,Math.hypot(x-at.x,y-at.y));
          }
        }
        previous=points;
      }
      expect(nearest,front+' '+hash+' '+offset).toBeGreaterThan(.92);
      expect(fastest).toBeLessThan(6);
    }
  });
  it('keeps the correct line status, pauses unsupported splits, and does not broaden the original 4-3 contract',()=>{
    const nickel=setDefensiveFront(base,'nickel-425');
    const outside=nickel.players.find(p=>p.role==='X')!,slot=nickel.players.find(p=>p.role==='H')!;
    expect(zoneReview(setAlignmentAxis(nickel,slot.id,'y',-2.5))?.paused).toBe(false);
    for(const invalid of [
      setAlignmentAxis(nickel,outside.id,'x',outside.at.x-1.5),
      setAlignmentAxis(nickel,outside.id,'x',-39),
      setAlignmentAxis(nickel,outside.id,'y',-2),
      setAlignmentAxis(nickel,slot.id,'y',0),
      setOnLine(nickel,slot.id,true),
    ]){
      expect(zoneReview(invalid)?.warnings[0]).toMatch(/receiver splits within one yard/);
      expect(isPaused(installCheck(invalid),'3d')).toBe(true);
      expect(resolveLivePlay(invalid).finish).toBeUndefined();
    }
    expect(resolveLivePlay(setAlignmentAxis(base,slot.id,'x',slot.at.x+.5)).finish).toBeUndefined();
  });
  it('pauses edited alignments and keeps the base template reversible',()=>{
    const nickel=setDefensiveFront(base,'nickel-425');
    expect(resolveInsideZone(formationOf(nickel),'strong',nickel.defense?.defenders).status).toBe('unsupported');
    const restored=setDefensiveFront(nickel,'43-over');
    expect(restored.assignments).toEqual(base.assignments);
    expect(zoneReview(restored)?.paused).toBe(false);
    const changed=structuredClone(nickel);
    changed.defense!.defenders[0].at.x+=1;
    expect(zoneReview(changed)?.paused).toBe(true);
    expect(resolveLivePlay(changed).finish).toBeUndefined();
  });
});
