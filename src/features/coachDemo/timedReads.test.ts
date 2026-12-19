// @vitest-environment jsdom
import {afterEach,describe,expect,it} from 'vitest';
import {buildFiveStudy} from '../../football-core/fiveBuilder';
import {resolveLivePlay} from '../../football-core/livePlay';
import {allFilmJobs} from '../../football-core/filmJobs';
import {confirmProgression,inspectPlayV4} from '../../football-core/checksV4';
import {isPaused,installCheck} from '../../football-core/installCheck';
import {flipPlay} from '../../football-core/playEditsV4';
import {closesWindow} from '../../football-core/fiveProgression';
import {approve,card,pinLesson,restoreMoments,saveMoments,lessonReference} from './studioLesson';
import {readDraft,saveDraft} from './coachDraftStore';
import {prepareFive} from './FiveSetup';
import {ENGINE} from '../playbook2/v4/executionStudy';

afterEach(()=>{sessionStorage.clear();localStorage.clear();});
const config={id:'hank',profile:'hs-11@1',hash:'left',look:'cover-2'} as const;
const progression=['TE','Z','H','X','RB'];
const covered=['X','TE','Z','H','RB'];
const make=(order:string[])=>buildFiveStudy({...config,approveHankRelease:true,approveBoundary:true,order}).play;
const pause=(selected:string,time:number)=>({selected,time,camera:'end' as const,three:true,
  teaching:false,clean:false,tactical:true,hidden:false,wide:true});

describe('QB reads the current defense on each new step',()=>{
  it('confirms five sequential reads and the mirror on the actual release clock',()=>{
    const p=make(progression);
    for(const play of [p,flipPlay(p)]){
      const model=resolveLivePlay(play),f=model.finish!,steps=f.readSteps!;
      expect(steps.map(s=>play.players.find(r=>r.id===s.playerId)!.role)).toEqual(progression);
      expect(steps.map(s=>s.open)).toEqual([false,false,false,false,true]);
      for(const [i,step] of steps.entries()){
        expect(model.events.some(e=>e.t===step.at&&e.label===(i===4?'Read':'Check '+progression[i]))).toBe(true);
        expect(model.sample(step.at).carrier).toBe(f.qbId);
        if(i)expect(step.at-steps[i-1].at).toBeGreaterThan(.19);
      }
      expect(f.readAt).toBe(steps[4].at);
      expect(f.release-f.readAt).toBeCloseTo(.18);
      expect(f.targetId).toBe(steps[4].playerId);
      expect(f.keyId).toBeUndefined();
      expect(model.sample(f.release+.01).carrier).toBeUndefined();
    }
  });
  for(const [order,why,count] of [[covered,/all five/i,5],[['TE','Z','X','H','RB'],/release limit/i,4]] as const){
    it('keeps a staff rep playable with no target · '+count+' checks',()=>{
      const setup=prepareFive(config,'None',[...order],true);
      expect(setup.holds).toEqual([]);
      const play=setup.play!,model=resolveLivePlay(play),qb=play.players.find(p=>p.role==='QB')!;
      expect(model.pass?.heldReason).toMatch(why);
      expect(isPaused(installCheck(play),'3d')).toBe(false);
      expect(isPaused(installCheck(play),'player-check')).toBe(true);
      expect(model.pass?.readSteps).toHaveLength(count);
      expect(model.finish).toBeUndefined();
      expect(model.events.at(-1)?.label).toBe('Whistle');
      expect(model.events.some(e=>['Throw','Catch','Breakup'].includes(e.label))).toBe(false);
      expect(allFilmJobs(play,model)).toHaveLength(22);
      for(const t of [model.duration,1.1,model.pass!.decision,.3,model.duration]){
        const frame=model.sample(t),motion=model.liveMotion!(t);
        expect(frame.carrier).toBe(qb.id);
        expect(frame.ball).toMatchObject({x:motion.football!.x,y:motion.football!.y});
      }
      const draft=pinLesson(play,pause(qb.id,model.pass!.decision),12);
      expect(approve(draft,'Coach').approved).toBe(false);
    });
  }
  it('does not force the least covered option in a shortened order',()=>{
    const p=make(progression);
    const partial=confirmProgression(p,inspectPlayV4(p).qb.orderedIds.slice(0,4));
    const rep=resolveLivePlay(partial);
    expect(rep.finish).toBeUndefined();
    expect(rep.pass?.readSteps).toEqual(resolveLivePlay(p).finish!.readSteps!.slice(0,-1));
    expect(isPaused(installCheck(partial),'player-check')).toBe(true);
  });
  it('explains the picked-up rush and replacement on both halves without inventing a hot',()=>{
    for(const look of ['cover-2','cover-3'] as const)for(const flip of [true,false]){
      const p=prepareFive({...config,flip,look},'MIKE',progression,true).play!;
      const r=resolveLivePlay(p),f=r.finish!,s=f.readSteps![0];
      const jobs=allFilmJobs(p,r),qb=jobs.find(j=>j.label==='QB')!;
      expect(s.open).toBe(true);
      expect(s.watchId).toBe(p.defense!.defenders.find(d=>d.role==='SAM')!.id);
      expect(s.keyId).toBeUndefined();
      expect(f.keyId).toBeUndefined();
      expect(qb.key).toBe('SAM');
      expect(qb.next).toBe(s.reason);
      expect(s.reason).toContain('C picks up MIKE. Check SAM replacing him inside.');
      expect(jobs.find(j=>j.label==='SAM')!.key).toBe('TE');
    }
  });
  it('uses observed closing direction and does not equate a clear lane with a catch',()=>{
    const d={id:'cb',role:'CB',at:{x:1.8,y:8}};
    const from={x:0,y:-5},receiver={x:0,y:6},aim={x:0,y:9};
    expect(closesWindow([{...d,prior:{x:2.4,y:8}}],from,receiver,aim)?.keyId).toBe('cb');
    expect(closesWindow([{...d,prior:{x:1.6,y:8}}],from,receiver,aim)).toBeUndefined();
    const p=buildFiveStudy({...config,id:'air-96',approveBoundary:true,order:['RB','Y','X','Z','H']}).play;
    const rep=resolveLivePlay(p);
    expect(rep.finish?.result).toBe('incomplete');
    expect(rep.finish?.readSteps).toHaveLength(3);
    expect(rep.sample(rep.duration).carrier).toBeUndefined();
  });
  it('pins the explanation to the observed moment, coach approval and player',()=>{
    const ref=saveDraft(make(progression),{kind:'new'}),p=readDraft(ref.id,ref.revision)!;
    const f=resolveLivePlay(p).finish!;
    const draft=pinLesson(p,pause(f.qbId,f.readAt),12);
    const early=pinLesson(p,pause(f.qbId,f.readSteps![0].at),12);
    expect(early.job).not.toContain('Clear lane on read 5');
    expect(draft.job).toContain('Clear lane on read 5');
    expect(lessonReference({...draft,engine:ENGINE})).toBeUndefined();
    expect(card(draft,'Player',12)).toBeUndefined();
    const ok=approve(draft,'Coach');
    saveMoments([ok]);
    const saved=restoreMoments()[0];
    expect(card(saved,'Player',12)?.job).toContain('Clear lane on read 5');
    expect(card(saved,'Player',16)).toBeUndefined();
    expect(card({...saved,job:'changed'},'Player',12)).toBeUndefined();
  });
});
