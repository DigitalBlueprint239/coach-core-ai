// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {designCustomRun,editCustomRun} from '../customRun';
import {newGapPlay} from '../gapPlays';
import {flipPlay,setBall,setDefense} from '../playEditsV4';
import {resolveLivePlay} from '../livePlay';
import {GT_MAX_CONTACT_GAP_YD,GT_MIN_BLOCK_DURATION_S,GT_MIN_FINISH_DURATION_S} from '../contactTiming';
import {gap} from '../throwFlight';

describe('Named physical contacts on a gap run',()=>{
  it.each(['counter','power','iso'] as const)('%s has continuous pad contact and a smooth tackle',kind=>{
    for(const shell of ['cover-2','cover-3'] as const){
      const base=setBall(setDefense(newGapPlay(kind),shell),'left');
      const saved=designCustomRun(base,kind);
      for(const p of [base,saved,flipPlay(editCustomRun(saved,{hip:true,switchClimb:true}))]){
        const rep=resolveLivePlay(p),impact=rep.finish!.contact;
        const runner=p.players.find(q=>q.role==='RB')!.id;
        const stop=p.defense!.defenders.find(d=>d.role==='SS')!.id;
        const windows=new Map<string,{first:number;last:number;frames:number}>();
        const hz=120;
        let longest=0;
        for(let i=0;i<=Math.floor(rep.duration*hz);i++){
          const t=i/hz,motion=rep.liveMotion!(t),frame=rep.sample(t);
          for(const c of motion.contacts){
            longest=Math.max(longest,gap(frame.positions[c.offenseId],motion.defense[c.defenseId]));
            const key=c.offenseId+'/'+c.defenseId;
            const span=windows.get(key)??{first:i,last:i,frames:0};
            span.last=i;
            span.frames++;
            windows.set(key,span);
          }
        }
        expect(longest).toBeLessThanOrEqual(GT_MAX_CONTACT_GAP_YD);
        const tackle=runner+'/'+stop;
        expect(windows.get(tackle)!.first/hz).toBeCloseTo(impact,6);
        expect(windows.size).toBe(11);
        for(const [key,{first,last,frames}] of windows){
          expect(last-first+1,key).toBe(frames);
          expect((last-first)/hz,key).toBeGreaterThanOrEqual(key===tackle?GT_MIN_FINISH_DURATION_S:GT_MIN_BLOCK_DURATION_S);
        }
        for(const event of rep.events){
          const actor=event.label==='Lead'?'FB':event.label==='Kick-out'||event.label==='Wrap'?event.detail.split(' ')[0]:null;
          if(!actor)continue;
          const blocker=p.players.find(q=>q.role===actor)!;
          const hat=p.defense!.defenders.find(d=>d.role===rep.jobs[blocker.id].target)!;
          const moment=windows.get(blocker.id+'/'+hat.id)!.first/hz;
          expect(moment).toBeGreaterThanOrEqual(event.t);
          expect(moment-event.t).toBeLessThan(1/hz);
        }
        for(const rate of [60,120])for(const role of ['RB','SS']){
          const point=(t:number)=>role==='RB'?rep.sample(t).positions[runner]:rep.liveMotion!(t).defense[stop];
          let peak=0;
          for(let i=-3;i<=6;i++){
            const t=impact+i/rate;
            const a=point(t-1/rate),b=point(t),c=point(t+1/rate);
            peak=Math.max(peak,Math.hypot(a.x-2*b.x+c.x,a.y-2*b.y+c.y)*rate*rate);
          }
          expect(peak,role+' at '+rate+' Hz').toBeLessThan(20);
        }
      }
    }
  });
});
