// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {adjust,approve,freshDay} from './practice';
import {plays} from './catalog';
import {practicePlay} from './rehearsal';
import {
  callPlan,draft,elapsed,markRep,objectives,periodClock,periodKey,prompts,proposals,removeCall,
  replyToStation,reportStation,responses,reviewCall,revisions,submitCall,togglePeriod,totals,validStaff,
} from './staffState';

describe('coordinator and staff practice',()=>{
  it('validates a restored staff session and rejects broken queues, logs, timers or reports',()=>{
    const original=freshDay();
    expect(validStaff(original)).toBe(true);
    const installed=submitCall(original,'mesh',draft(),false);
    const running=periodClock(markRep(installed,'mesh','Met'),2,'Start',1200);
    const report=reportStation(running,'mesh','WR',prompts[0]);
    const next=submitCall(submitCall(report,'flood',draft(),true),'smash',draft(),true);
    const restored=JSON.parse(JSON.stringify(next));
    expect(validStaff(restored)).toBe(true);
    expect(elapsed(restored,2,3500)).toBe(2300);
    expect(validStaff(reviewCall(restored,'smash',revisions[0]))).toBe(true);
    expect(validStaff(removeCall(markRep(restored,'mesh','Undo'),'mesh'))).toBe(true);
    for (const part of [
      {timer:{index:6,elapsed:0}}, {timer:{index:0,elapsed:-1}}, {timer:null},
      {calls:{}}, {queue:['mesh']}, {queue:['missing']}, {queue:false},
      {logs:{mesh:['win']}}, {logs:{'period-10':[]}}, {report:{...report.staff.report,met:2}},
      {report:{...report.staff.report,activity:'unknown'}},{report:null},
      {calls:{...next.staff.calls,mesh:{...draft(),target:400}}}, {actor:'unexpected'},
    ]) expect(validStaff({...restored,staff:{...restored.staff,...part}})).toBe(false);
    expect(validStaff({...restored,staff:null})).toBe(false);
    expect(validStaff({...restored,staffCue:'unrecognized'})).toBe(false);
    expect(validStaff({...restored,proposed:undefined})).toBe(false);
  });
  it('retains multiple suggestions in order, skips duplicate calls and advances the coach queue',()=>{
    const first=submitCall(freshDay(),'mesh',draft(),true);
    const next=submitCall(first,'flood',draft(),true);
    expect(proposals(next).map(p=>p.id)).toEqual(['mesh','flood']);
    expect(submitCall(next,'mesh',draft(),true)).toBe(next);
    expect(submitCall(next,'mesh',draft(),false)).toBe(next);
    const approved=approve(next);
    expect(next.installed).toHaveLength(0);
    expect(approved.installed).toEqual(['mesh']);
    expect(approved.proposed).toBe('flood');
    expect(approve(approved).installed).toEqual(['mesh','flood']);
    expect(removeCall(next,'flood').proposed).toBe('mesh');
    expect(removeCall(next,'mesh').proposed).toBe('flood');
  });

  it('carries a mirrored 3D assignment and success criterion through revision and approval',()=>{
    const ask={mirror:true,goal:objectives[2],target:2};
    const day=submitCall(freshDay(),'mesh',ask,true);
    ask.mirror=false;
    const returned=reviewCall(day,'mesh',revisions[2]);
    expect(returned.proposed).toBeUndefined();
    expect(returned.installed).toEqual([]);
    expect(callPlan(returned,'mesh').revision).toBe(revisions[2]);
    const changed=submitCall(returned,'mesh',{...callPlan(returned,'mesh'),target:5},true);
    const next=reviewCall(changed,'mesh');
    const call=callPlan(next,'mesh');
    expect(call).toEqual({mirror:true,goal:objectives[2],target:5});
    const mesh=plays.find(p=>p.id==='mesh')!;
    const initial=practicePlay(mesh)!;
    const approved=practicePlay(mesh,call.mirror)!;
    for(const player of initial.players) {
      expect(approved.players.find(p=>p.id===player.id)!.at.x).toBeCloseTo(-player.at.x);
    }
    expect(reviewCall(next,'mesh')).toBe(next);
    expect(submitCall(next,'mesh',draft(),true)).toBe(next);
  });

  it('keeps teaching diagrams separate from live calls and rejects malformed inputs',()=>{
    const d=freshDay();
    const diagram=plays.find(p=>!practicePlay(p))!;
    const prepared=submitCall(d,diagram.id,draft(),false);
    expect(prepared.installed).toEqual([diagram.id]);
    expect(practicePlay(diagram,callPlan(prepared,diagram.id).mirror)).toBeUndefined();
    expect(submitCall(d,'missing',draft(),true)).toBe(d);
    expect(submitCall(d,'mesh',{...draft(),target:0},false)).toBe(d);
    expect(submitCall(d,'mesh',{...draft(),goal:'unrecognized'},false)).toBe(d);
    expect(reviewCall(d,'missing')).toBe(d);
    expect(removeCall(d,'mesh')).toBe(d);
  });

  it('isolates period and call reps, supports undo and keeps completed work in the plan',()=>{
    const day=submitCall(freshDay(),'mesh',draft(),false);
    const skill=periodKey(1);
    const next=markRep(markRep(markRep(day,'mesh','Met'),'mesh','Repeat'),skill,'Met');
    expect(totals(next,skill)).toEqual({count:1,met:1,repeat:0});
    expect(totals(next,'mesh')).toEqual({count:2,met:1,repeat:1});
    expect(markRep(next,'unscheduled','Met')).toBe(next);
    expect(markRep(day,'mesh','Undo')).toBe(day);
    expect(removeCall(next,'mesh')).toBe(next);
    const corrected=markRep(next,'mesh','Undo');
    expect(totals(corrected,'mesh')).toEqual({count:1,met:1,repeat:0});
    expect(removeCall(markRep(corrected,'mesh','Undo'),'mesh').installed).toEqual([]);
    expect(day.staff.logs).toEqual({});
  });

  it('sends a count snapshot and only shows a coach response for the matching report',()=>{
    const skill=periodKey(1);
    const d=markRep(freshDay(),skill,'Met');
    const current=reportStation(d,skill,'WR',prompts[0]);
    const answer=replyToStation(current,responses[1]);
    const after=markRep(answer,skill,'Repeat');
    expect(after.staff.report).toEqual({activity:skill,group:'WR',count:1,met:1,response:responses[1]});
    expect(after.attendanceNote).toBe(prompts[0]);
    expect(replyToStation(d,responses[0])).toBe(d);
    expect(reportStation(d,'unknown','WR',prompts[0])).toBe(d);
    expect(reportStation(d,skill,'missing',prompts[0])).toBe(d);
    const next=reportStation(after,skill,'Team',prompts[1]);
    expect(next.staff.report?.count).toBe(2);
    expect(next.staff.report?.response).toBeUndefined();
    expect(next.attendanceNote).toBe(prompts[1]);
  });

  it('holds one timer across role changes, pauses, resets and never silently marks a period done',()=>{
    const d=freshDay();
    const running=periodClock(d,1,'Start',100);
    expect(elapsed(running,1,850)).toBe(750);
    expect(periodClock(running,2,'Start',2000)).toBe(running);
    const paused=periodClock(running,1,'Pause',1100);
    expect(elapsed(paused,1,10000)).toBe(1000);
    const resumed=periodClock(paused,1,'Start',10000);
    expect(elapsed(resumed,1,12000)).toBe(3000);
    expect(elapsed(resumed,1,2000000)).toBeGreaterThan(15*60000);
    expect(resumed.done[1]).toBe(false);
    expect(periodClock(resumed,1,'Reset',100000).staff.timer).toBeUndefined();
    const changed=adjust(resumed,1,5);
    expect(changed.mins[1]).toBe(20);
    expect(elapsed(changed,1,12000)).toBe(3000);
    expect(togglePeriod(changed,2).staff.timer).toEqual(resumed.staff.timer);
    const complete=togglePeriod(changed,1);
    expect(complete.staff.timer).toBeUndefined();
    expect(periodClock(complete,1,'Start',12000)).toBe(complete);
    expect(adjust(complete,1,5)).toBe(complete);
    expect(togglePeriod(complete,1).done[1]).toBe(false);
  });
});
