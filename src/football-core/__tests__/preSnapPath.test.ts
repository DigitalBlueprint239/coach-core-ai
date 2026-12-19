import {describe,expect,it} from 'vitest';
import {plays} from '../../features/coachDemo/catalog';
import {practiceLooks} from '../../features/coachDemo/rehearsal';
import {confirmProgression,inspectPlayV4} from '../checksV4';
import {installCheck,isPaused,resolveStaffPlay} from '../installCheck';
import {jurisdictionFindings,jurisdictionForPlay} from '../jurisdiction';
import {resolveLivePlay} from '../livePlay';
import {validatePlayDocV4,type PlayDocV4} from '../playDocumentV4';
import {flipPlay,jobOf,motionOf,setBall,setMotion} from '../playEditsV4';
import {motionIssues,motionPaths,motionPosition,motionStart,sampleMotion,setPreSnapMove} from '../preSnapPath';
import {installPass,installedRead} from '../passInstall';
import {setMotionTiming} from '../profileEdits';
import {drawingKey} from '../quarterback';
import {answerGate,createStaffRulebook} from '../staffRulebook';

const sheet=(id='slant-flat')=>practiceLooks(plays.find(p=>p.id===id)!,false,'43-over').find(l=>l.id==='cover-3')!.play;
const role=(p:PlayDocV4,name:string)=>p.players.find(q=>q.role===name)!;
const ready=(p:PlayDocV4)=>confirmProgression(p,[role(p,'Z').id,role(p,'Y').id]);
const add=(p:PlayDocV4)=>setPreSnapMove(p,role(p,'H').id,{kind:'jet'});

describe('V4 pre-snap movement',()=>{
  it.each(['jet','orbit','across','return','shift'] as const)('mirrors %s against snap position without changing the job',kind=>{
    for(const hash of ['left','middle','right'] as const)for(const r of ['H','Y']){
      const stock=setBall(sheet(),hash),p=role(stock,r);
      const next=setPreSnapMove(stock,p.id,{kind}),mirror=flipPlay(next);
      expect(validatePlayDocV4(next)).toEqual([]);
      expect(motionIssues(next),hash+' '+r).toEqual([]);
      expect(motionIssues(mirror)).toEqual([]);
      expect(next.players).toEqual(stock.players);
      expect(jobOf(next,p.id)).toEqual(jobOf(stock,p.id));
      expect(drawingKey(mirror)).toBe(drawingKey(next));
      const move=motionPaths(next)[0];
      expect(move.kind).toBe(kind);
      expect(sampleMotion(move,0)).toEqual(p.at);
      expect(sampleMotion(move,motionStart(next))).toEqual(move.path[0]);
      expect(motionPosition(next,p.id,.01)).toBeUndefined();
      for(let t=motionStart(next);t<0;t+=.17){
        const pos=sampleMotion(move,t),mirrorPos=motionPosition(mirror,p.id,t)!;
        expect(mirrorPos.x).toBeCloseTo(-pos.x,8);
        expect(mirrorPos.y).toBeCloseTo(pos.y,8);
      }
    }
  });

  it('keeps protection and requires a fresh receiver order for each change of path or spot',()=>{
    const moved=add(sheet()),h=role(moved,'H').id;
    expect(inspectPlayV4(moved).qb.kind).toBe('review');
    const confirmed=ready(moved);
    for(const hash of ['left','right'] as const){
      const other=setBall(confirmed,hash);
      expect(inspectPlayV4(other).qb.kind).toBe('review');
      for(const called of [ready(other),flipPlay(ready(other))]){
        const check=installCheck(called);
        expect(motionIssues(called)).toEqual([]);
        expect(inspectPlayV4(called).qb.kind).toBe('coach');
        expect(check.findings.filter(f=>f.pauses.includes('3d'))).toEqual([]);
        expect(isPaused(check,'player-check')).toBe(false);
        expect(resolveLivePlay(called).finish?.kind).toBe('pass');
      }
    }
    const changed=setPreSnapMove(confirmed,h,{kind:'jet',width:14,duration:3});
    expect(changed.read).toEqual([]);
    expect(inspectPlayV4({...changed,read:confirmed.read}).qb.kind).toBe('review');
    const detached=setPreSnapMove(confirmed,h,null);
    expect(detached.read).toEqual([]);
    expect(motionPaths(detached)).toHaveLength(0);
    expect(jobOf(detached,h)).toEqual(jobOf(confirmed,h));
    for(const bad of [{width:NaN},{duration:0},{duration:40},{path:[{x:0,y:-1}]},{path:[{x:Infinity,y:0},{x:0,y:0}]}]){
      expect(setPreSnapMove(confirmed,h,{kind:'jet',...bad})).toBe(confirmed);
    }
  });

  it('rejects stale reads even on imported timing, side or shape edits and a newly applied concept',()=>{
    const before=sheet(),id=role(before,'H').id;
    const original=ready(setPreSnapMove(before,id,{kind:'jet',direction:'left',width:3,duration:1}));
    expect(inspectPlayV4(original).qb.kind).toBe('coach');
    const retimed=setMotionTiming(original,id,{startsAt:-2,endsAt:0,inMotionAtSnap:true,forwardAtSnap:false});
    const otherSide=setPreSnapMove(original,id,{kind:'jet',direction:'right',width:3,duration:1});
    const curved=setPreSnapMove(original,id,{kind:'jet',duration:1,path:[{x:3,y:-1},{x:2,y:0},{x:0,y:0}]});
    const reinstall=installPass(original,'mesh');
    expect(reinstall.install?.id).toBe('mesh');
    expect(installedRead(reinstall)).toBeUndefined();
    expect(motionPaths(reinstall)).toEqual(motionPaths(original));
    for(const next of [retimed,otherSide,curved,reinstall]){
      expect(motionIssues(next)).toEqual([]);
      expect(next.read).toEqual([]);
      expect(drawingKey(next)).not.toBe(drawingKey(original));
      const stale={...next,read:original.read};
      expect(inspectPlayV4(stale).qb.kind).toBe('review');
      expect(isPaused(installCheck(stale),'player-check')).toBe(true);
      expect(resolveLivePlay(stale).finish).toBeUndefined();
      expect(inspectPlayV4(ready(next)).qb.kind).toBe('coach');
    }
    const unchanged=setMotionTiming(original,id,{startsAt:-34,endsAt:0,inMotionAtSnap:true,forwardAtSnap:false});
    expect(unchanged).toBe(original);
    expect(setPreSnapMove(original,id,{kind:'jet',direction:'left',width:3,duration:1})).toBe(original);
  });

  it('keeps the Inside Zone handoff and blocking decisions through a shift then motion',()=>{
    const play=sheet('inside-zone@1'),jurisdiction=jurisdictionForPlay(play);
    let staff=createStaffRulebook(play.teamId,jurisdiction.id);
    for(let i=0;i<3;i++){
      const choice=installCheck(play,{staff,jurisdiction}).findings.find(f=>f.nodeId&&f.options?.length)!;
      staff=answerGate(staff,choice,choice.options![0]);
    }
    const shifted=setPreSnapMove(add(play),role(play,'RB').id,{kind:'shift'});
    const next=setPreSnapMove(shifted,role(play,'Y').id,{kind:'shift'});
    expect(motionPaths(next)).toHaveLength(3);
    expect(motionIssues(next)).toEqual([]);
    expect(installCheck(next,{staff,jurisdiction}).findings.filter(f=>f.pauses.includes('3d'))).toEqual([]);
    expect(resolveLivePlay(resolveStaffPlay(next,staff,jurisdiction)).finish?.kind).toBe('run');
  });

  it('holds on count, line status, forward step, collision, sideline and reset errors',()=>{
    const play=sheet(),h=role(play,'H').id,y=role(play,'Y').id,x=role(play,'X').id;
    const jet=add(play);
    for(const [bad,reason] of [
      [setPreSnapMove(jet,y,{kind:'jet'}),/one moving/],
      [setPreSnapMove(play,role(play,'QB').id,{kind:'shift'}),/demo keeps QB/],
      [setPreSnapMove(jet,y,{kind:'shift',settle:1}),/Set for/],
      [setPreSnapMove(play,x,{kind:'jet'}),/on the line/],
      [setPreSnapMove(play,h,{kind:'jet',direction:'right'}),/sideline/],
      [setPreSnapMove(play,h,{kind:'jet',width:27,duration:5}),/overlap/],
      [setPreSnapMove(play,h,{kind:'jet',path:[{x:4,y:1.5},{x:0,y:0}]}),/backfield/],
      [setPreSnapMove(play,h,{kind:'jet',path:[{x:4,y:-1},{x:0,y:0}]}),/laterally/],
      [setPreSnapMove(play,h,{kind:'jet',duration:.1}),/more time/],
    ] as const){
      expect(motionIssues(bad).map(i=>i.message).join(' ')).toMatch(reason);
      expect(isPaused(installCheck(bad),'3d')).toBe(true);
    }
  });

  it('checks the actual final segment and holds a false imported direction',()=>{
    const play=sheet(),h=role(play,'H').id;
    const next=setPreSnapMove(play,h,{kind:'jet',path:[{x:3,y:-1},{x:0,y:0}]});
    motionOf(next,h)!.timing!.forwardAtSnap=false;
    expect(motionIssues(next)[0].message).toMatch(/laterally/);
    expect(jurisdictionFindings(next,jurisdictionForPlay(next)).some(f=>f.ruleLocator==='motion-not-forward')).toBe(true);
    expect(inspectPlayV4(next).qb.options).toEqual([]);
  });

  it('keeps labels and timing-only annotations held and rejects malformed imports',()=>{
    const p=sheet(),id=role(p,'H').id;
    const label=setMotion(p,id,'jet');
    const timed=setMotionTiming(label,id,{startsAt:-3,endsAt:0,inMotionAtSnap:true,forwardAtSnap:false});
    for(const old of [label,timed]){
      expect(motionPaths(old)).toEqual([]);
      expect(isPaused(installCheck(old),'3d')).toBe(true);
      expect(inspectPlayV4(old).qb.kind).toBe('review');
    }
    const next=add(p);
    const job=motionOf(next,id)!;
    job.path![1].y=1;
    expect(validatePlayDocV4(next).length).toBeGreaterThan(0);
  });
});
