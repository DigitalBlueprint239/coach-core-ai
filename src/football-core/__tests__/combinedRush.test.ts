// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {plays} from '../../features/coachDemo/catalog';
import {practicePlay} from '../../features/coachDemo/rehearsal';
import {confirmProgression} from '../checksV4';
import {setDefensiveCall} from '../defensiveCalls';
import {resolveLivePlay} from '../livePlay';
import {isPassRusher,passFrontIssue} from '../passFront';
import type {PlayDocV4} from '../playDocumentV4';
import {assignRoute,flipPlay,setAlignmentAxis,setBall,setDefensiveFront} from '../playEditsV4';
import {applyProtection,protectionReview} from '../protection';
import {teachingMotion} from '../teachingMotion';
import {resolveRehearsal} from '../zoneRehearsal';

const example=practicePlay(plays.find(p=>p.id==='slant-flat')!)!;
const fronts=['43-over','nickel-425','34-base','youth-53'];
const receiver=(p:PlayDocV4,role:string)=>p.players.find(q=>q.role===role)!.id;
const target=(p:PlayDocV4,role:string)=>p.defense!.defenders.find(q=>q.role===role)!.id;

describe.each(fronts)('%s pressure plus line game',front=>{
  const odd=front==='34-base',five=front==='youth-53';
  const seed=setDefensiveFront(example,front);
  const gamePair=odd?['DE-W','JACK']:['DT-S','DE-S'];
  const blitzers=five?['MIKE']:['MIKE','WILL'];

  it('counts the added rusher, then exchanges exactly two pickups for both slide calls',()=>{
    for(const side of ['left','right'] as const)for(const kind of ['half-slide','full-slide'] as const){
      const base=applyProtection(seed,{kind,side});
      for(const role of blitzers){
        const fire=role.toLowerCase()+'-fire';
        const straight=protectionReview(setDefensiveCall(base,fire))!.jobs;
        const [inner,outer]=gamePair.map(r=>target(base,r));
        for(const game of ['tex','et'])for(const roll of five?['']:['','+roll-3','+roll-2','+man-free']){
          const id=fire+'+'+game+roll;
          const p=setDefensiveCall(base,id),d=p.defense!;
          const diagnostic=[id,side,kind].join(' / ');
          expect(d.packageId,diagnostic).toBe(id);
          const review=protectionReview(p)!;
          expect(review,diagnostic).toMatchObject({valid:true,freeIds:[]});
          const jobs=review.jobs;
          const rush=d.defenders.filter(q=>isPassRusher(d,q));
          expect(rush,diagnostic).toHaveLength(five?6:5);
          expect(Object.keys(jobs),diagnostic).toHaveLength(6);
          expect(Object.values(jobs).map(j=>j.targetId).filter(Boolean).sort(),diagnostic).toEqual(rush.map(r=>r.id).sort());
          for(const [owner,before] of Object.entries(straight)){
            const t=before.targetId;
            expect(jobs[owner].targetId,diagnostic).toBe(t===inner?outer:t===outer?inner:t);
          }
          const blitzer=d.defenders.find(r=>r.role===role)!;
          const pickup=Object.values(jobs).find(j=>j.targetId===blitzer.id)!;
          const gap=role==='MIKE'?'strong A':odd?'weak A':'weak B';
          expect(pickup.title,diagnostic).toContain('Pick up '+gap);
        }
      }
    }
  });

  it('rehearses the exchange and the pressure together on an edited boundary and its mirror',()=>{
    for(const role of blitzers)for(const game of ['tex','et']){
      const id=role.toLowerCase()+'-fire+'+game+(five?'':'+roll-3');
      const called=setDefensiveCall(setBall(seed,'left'),id);
      const x=receiver(called,'X');
      const slot=called.players.find(r=>r.role==='H')!;
      const tight=setAlignmentAxis(called,slot.id,'x',slot.at.x+1);
      const p=confirmProgression(assignRoute(tight,x,'hitch',7),[x,receiver(called,'Z')]);
      const q=flipPlay(p);
      const left=resolveLivePlay(p),right=resolveLivePlay(q);
      const [pen,loop]=(game==='tex'?gamePair:[...gamePair].reverse()).map(r=>target(p,r));
      const blitzer=target(p,role);
      expect(left.finish?.kind).toBe('pass');
      expect(right.finish?.kind).toBe('pass');
      const d=p.defense!,rush=d.defenders.filter(r=>isPassRusher(d,r));
      for(const r of rush){
        const fit=left.pass!.fits[r.id];
        expect(fit.task).toBe('rush');
        expect(right.pass!.fits[r.id].key!.id).toBe(fit.key!.id);
      }
      const pocket=resolveRehearsal(p);
      const at=(t:number)=>teachingMotion(p,pocket,t,true).defense;
      expect(at(.56)[pen].y).toBeLessThan(at(.56)[loop].y);
      expect((at(0)[pen].x-at(0)[loop].x)*(at(1.25)[pen].x-at(1.25)[loop].x)).toBeLessThan(0);
      expect(at(1)[blitzer].y).toBeLessThan(at(0)[blitzer].y-2);
      let min=Infinity,peak=0,prev=at(0);
      for(let i=1;i<=66;i++){
        const now=at(i/30),offense=pocket.sample(i/30).positions;
        const tackle=offense[receiver(p,'LT')],release=offense[slot.id];
        min=Math.min(min,Math.hypot(tackle.x-release.x,tackle.y-release.y));
        for(const r of rush){
          const point=now[r.id];
          peak=Math.max(peak,30*Math.hypot(point.x-prev[r.id].x,point.y-prev[r.id].y));
          for(const player of [...Object.values(now),...Object.values(offense)]){
            if(player!==point)min=Math.min(min,Math.hypot(point.x-player.x,point.y-player.y));
          }
        }
        prev=now;
      }
      expect(peak).toBeLessThanOrEqual(6.600001);
      expect(min).toBeGreaterThan(.9);
      for(const t of [.2,.55,.88,1.05]){
        const a=left.liveMotion!(t).defense,b=right.liveMotion!(t).defense;
        for(const r of rush){
          expect(a[r.id].x).toBeCloseTo(-b[r.id].x,6);
          expect(a[r.id].y).toBeCloseTo(b[r.id].y,6);
        }
      }
    }
  });

  it('rejects stale pressure ids and impossible double counts',()=>{
    const p=setDefensiveCall(seed,'mike-fire+et');
    expect(p.defense!.packageId).toBe('mike-fire+et');
    for(const pressureIds of [[],[target(p,'WILL')],[target(p,'MIKE'),target(p,gamePair[0])]]){
      const stale={...p,defense:{...p.defense!,pressureIds}};
      expect(passFrontIssue(stale)).toBeTruthy();
      expect(protectionReview(stale)?.valid).toBe(false);
    }
  });
});

it('warns when the back actually crosses the formation for the combined pickup',()=>{
  for(const [front,call,side] of [['34-base','will-fire+tex','left'],['youth-53','mike-fire+et','right']] as const){
    const seed=applyProtection(setDefensiveFront(example,front),{kind:'half-slide',side});
    const p=setDefensiveCall(seed,call);
    for(const play of [p,flipPlay(p)]){
      const rb=play.players.find(r=>r.role==='RB')!;
      const meet=resolveRehearsal(play).sample(2.4).positions[rb.id];
      const crossed=rb.at.x*meet.x<0;
      expect(crossed).toBe(front==='youth-53');
      expect(protectionReview(play)!.warnings.some(w=>w.includes('cross the formation'))).toBe(crossed);
    }
  }
});

it('does not put a seventh rusher into the 6-2 six-man staff protection',()=>{
  const seed=setDefensiveFront(example,'goal-line-62');
  const twist=setDefensiveCall(seed,'tex');
  expect(twist.defense!.packageId).toBe('tex');
  expect(setDefensiveCall(twist,'mike-fire+tex')).toBe(twist);
  expect(protectionReview(twist)).toMatchObject({valid:true,freeIds:[]});
});
