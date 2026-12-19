// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {buildFiveStudy} from '../fiveBuilder';
import {confirmProgression} from '../checksV4';
import {setRouteDepth} from '../playEditsV4';
import {installCheck,isPaused} from '../installCheck';
import {togglePressure,setHot,hotAnswer} from '../pressure';
import {resolveLivePlay} from '../livePlay';
import {FIELD_PROFILES} from '../playDocumentV4';
import {fieldCenterX} from '../receiverSplits';

const orders={hank:['TE','Z','H','X','RB'],'air-96':['RB','Z','Y','X','H']};
const scenarios=[
  ['hank','SAM','H',16],['hank','WILL','H',16],['hank','WILL','RB',0],
  ['air-96','SAM','Y',20],['air-96','WILL','Y',20],
  ['air-96','SAM','H',24],['air-96','WILL','H',24],
] as const;

// Synthetic staff choices only. No answer inferred from a pressure or a split.
describe('Five out with a named free linebacker',()=>{
  for(const [id,threat,target,count] of scenarios)it(id+' '+threat+' to '+target,()=>{
    let executed=0;
    for(const profile of ['hs-11@1','ncaa-11@1'] as const)for(const hash of ['left','middle','right'] as const)
      for(const look of ['cover-2','cover-3'] as const)for(const flip of [false,true]){
        const order=orders[id];
        const built=buildFiveStudy({id,profile,hash,look,flip,approveBoundary:true,approveHankRelease:true,order});
        expect(built.holds).toEqual([]);
        const players=built.play.players;
        const byRole=(role:string)=>players.find(p=>p.role===role)!.id;
        const r=built.play.defense!.defenders.find(p=>p.role===threat)!;
        const pressure=togglePressure(built.play,r.id);
        const named=setHot(pressure,r.id,byRole(target));
        const p=confirmProgression(named,order.map(byRole));
        const live=resolveLivePlay(p);
        if(!p.hot){
          expect(isPaused(installCheck(p),'3d')).toBe(true);
          expect(live.finish).toBeUndefined();
          continue;
        }
        executed++;
        expect(live.finish).toMatchObject({targetId:byRole(target),keyId:r.id});
        const f=live.finish!;
        expect(live.pass?.freeLaneId).toBe(r.id);
        const dir=r.at.x>0?'R':'L';
        const hold=live.sample(f.release).positions;
        const x=live.liveMotion!(f.release).defense[r.id].x;
        expect((x-hold[byRole(dir+'G')].x)*(x-hold[byRole(dir+'T')].x)).toBeLessThan(0);
        const field=FIELD_PROFILES[profile],center=fieldCenterX(field,hash);
        let gap=Infinity,margin=Infinity,peak=0,acceleration=0;
        let prior:typeof r.at|undefined,v:typeof r.at|undefined;
        const blockers=new Set<string>();
        for(let i=0;i<=Math.ceil(f.whistle*60);i++){
          const t=Math.min(i/60,f.whistle),motion=live.liveMotion!(t);
          const at=motion.defense[r.id];
          if(t<=f.release)for(const c of motion.contacts)blockers.add(c.defenseId);
          const spot=[...Object.values(live.sample(t).positions),...Object.values(motion.defense)];
          for(const [j,a] of spot.entries()){
            margin=Math.min(margin,field.widthYd/2-Math.abs(a.x-center));
            for(let k=0;k<j;k++){
              const b=spot[k];
              gap=Math.min(gap,Math.hypot(a.x-b.x,a.y-b.y));
            }
          }
          if(prior&&i/60<=f.whistle){
            const now={x:60*(at.x-prior.x),y:60*(at.y-prior.y)};
            peak=Math.max(peak,Math.hypot(now.x,now.y));
            if(v)acceleration=Math.max(acceleration,60*Math.hypot(v.x-now.x,v.y-now.y));
            v=now;
          }
          prior=at;
        }
        expect(blockers.has(r.id)).toBe(false);
        expect(blockers.size).toBe(4);
        expect(gap).toBeGreaterThanOrEqual(.84);
        expect(margin).toBeGreaterThanOrEqual(1);
        expect(peak).toBeLessThanOrEqual(11);
        expect(acceleration).toBeLessThanOrEqual(22);
        const stale={...setRouteDepth(p,byRole('X'),13),hot:p.hot};
        expect(hotAnswer(stale)).toBeUndefined();
        expect(resolveLivePlay(stale).finish).toBeUndefined();
      }
    expect(executed).toBe(count);
  },20000);
});
