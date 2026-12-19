// @vitest-environment jsdom
import {describe, expect, it} from 'vitest';
import {buildFiveStudy} from '../../football-core/fiveBuilder';
import {confirmProgression} from '../../football-core/checksV4';
import {resolveLivePlay} from '../../football-core/livePlay';
import {setHot,togglePressure} from '../../football-core/pressure';
import {coachingRows} from '../playbook2/v4/coachingSheet';

describe('Named hot instruction on a five-receiver release',()=>{
  for(const id of ['hank','air-96'] as const)for(const flip of [false,true]){
    it(id+' #'+Number(flip)+' uses the staff hot in the QB job and play card only while current',()=>{
      const order=id==='hank'?['TE','Z','H','X','RB']:['RB','Z','Y','X','H'];
      const {play,holds}=buildFiveStudy({id,hash:'middle',look:'cover-3',profile:'hs-11@1',
        flip,approveHankRelease:true,order});
      expect(holds).toEqual([]);
      const receiver=id==='hank'?'H':'Y';
      const owner=(role:string)=>play.players.find(v=>v.role===role)!.id;
      const threat=play.defense!.defenders.find(v=>v.role==='SAM')!.id;
      const fired=togglePressure(play,threat);
      const h=confirmProgression(setHot(fired,threat,owner(receiver)),order.map(owner));
      const live=resolveLivePlay(h);
      expect(live.finish?.keyId).toBe(threat);
      expect(live.finish?.targetId).toBe(owner(receiver));
      const cue='If SAM comes free, check '+receiver+' · '+(id==='hank'?'Flat':'Shoot')+' · '+(flip?'left':'right');
      const row=coachingRows(h).find(r=>r.label==='QB')!;
      expect(row.text).toContain(cue);
      expect(row.text).not.toContain('hitch up');
      expect(live.jobs[owner('QB')].detail).toContain(cue);
      const stale={...h,hot:{...h.hot!,key:'expired'}};
      expect(resolveLivePlay(stale).finish).toBeUndefined();
      expect(coachingRows(stale).find(r=>r.label==='QB')?.text).not.toContain(cue);
    });
  }
});