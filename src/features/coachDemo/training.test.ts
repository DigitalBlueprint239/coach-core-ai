// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {attendance,checkIn,freshDay,getFamily,movePractice,students} from './practice';
import {answer,acknowledge,ask,chooseAthlete,coach,discuss,issue,lesson,levels,needsReview,observe,reflect,targets,undoIssue} from './training';
import {durations,topics,checkFor} from './lessonTopics';
import {decode} from './session';
import {acknowledge as familyAck,requestRide,notices} from './logistics';
import {periodClock} from './staffState';

describe('practice journeys',()=>{
  it('keeps all 24 learners distinct across position and team editions',()=>{
    const d=freshDay();
    const rbs=targets(d,'position').map(s=>s.number);
    expect(rbs).toEqual([28,34]);
    const n=issue(d,'catch','Foundations','position');
    expect(lesson(n,12)).toBe(lesson(d,12));
    expect(lesson(n,34)).toMatchObject({rep:'catch',level:'Foundations',edition:2});
    const all=issue(n,'block','Advanced','team');
    expect(students.every(([i])=>lesson(all,i).level==='Advanced')).toBe(true);
    expect(lesson(all,28).edition).toBe(3);
    expect(lesson(all,73).edition).toBe(2);
    expect(all.journal[73][1]).toBe(lesson(d,73));
    expect(undoIssue(n,n,rbs)).toEqual(d);
    const replied=answer(n,2,0);
    expect(undoIssue(replied,n,rbs)).toBe(replied);
  });
  it('offers a distinct read at each teaching level, with valid answers and ordered frames',()=>{
    for(const rep of Object.keys(topics) as (keyof typeof topics)[]){
      const checks=levels.map(level=>checkFor(rep,level));
      expect(new Set(checks.map(q=>q.question)).size).toBe(3);
      for(const check of checks){
        expect(new Set(check.answers).size).toBe(3);
        expect(check.answers[check.correct]).toBeTruthy();
      }
      const times=topics[rep].moments.map(m=>m[0]);
      expect(times.every((n,i)=>n>0&&n<durations[rep]&&(!i||times[i-1]<n))).toBe(true);
    }
  });
  it('lets a learner ask for a hint before answering, then retry and reflect',()=>{
    const waiting=ask(freshDay(),1,'Which player should I watch?');
    expect(needsReview(lesson(waiting))).toBe(true);
    const helped=coach(waiting,1,'Look for the runner',false);
    expect(lesson(helped).feedback).toBeUndefined();
    expect(needsReview(lesson(helped))).toBe(false);
    const tried=answer(helped,1,0);
    expect(answer(tried,1,0)).toBe(tried);
    const corrected=reflect(answer(tried,1,1),1,'I can explain it');
    expect(lesson(corrected)).toMatchObject({reply:1,attempts:[0,1],reflection:'I can explain it'});
    const reviewed=coach(corrected,1,'Nice correction',true);
    expect(answer(reviewed,1,0)).toBe(reviewed);
    expect(lesson(reviewed).field).toBeUndefined();
    const done=observe(acknowledge(discuss(reviewed,1),1),1,'With a cue');
    expect(lesson(done)).toMatchObject({shared:true,read:true,discussed:true,field:'With a cue'});
    expect(lesson(chooseAthlete(done,34)).feedback).toBeUndefined();
    const again=issue(done,'handoff','Advanced','individual');
    expect(lesson(again).discussed).toBeUndefined();
    expect(lesson(again).field).toBeUndefined();
    expect(again.journal[28][1].feedback).toBe('Nice correction');
    expect(answer(again,1,0)).toBe(again);
  });
  it('does not accept invalid, unassigned or out-of-order responses',()=>{
    const d=freshDay();
    expect(chooseAthlete(d,999)).toBe(d);
    expect(answer(d,1,3)).toBe(d);
    expect(answer(d,1,1.5)).toBe(d);
    expect(coach(d,1,'No review yet',true)).toBe(d);
    expect(observe(d,1,'Independent')).toBe(d);
    expect(discuss(d,1)).toBe(d);
    expect(acknowledge(d,1)).toBe(d);
  });
  it('only shows the selected household and invalidates reconciliation on changes',()=>{
    const d={...freshDay(),tasks:[true,true,true,true]};
    const n=chooseAthlete(familyAck(requestRide(d,34),34),34);
    expect(getFamily(n)).toMatchObject({name:'Charlie Moore',ack:true});
    expect(getFamily(chooseAthlete(n,28))).toMatchObject({ack:false,ride:false});
    expect(attendance(n,34,'Going').tasks[3]).toBe(false);
    expect(checkIn(n,34).tasks[3]).toBe(false);
    expect(n.tasks[3]).toBe(true);
  });
  it('restores a real mixed-role session and rejects damaged versions',()=>{
    const started=periodClock(freshDay(),0,'Start',360);
    const edited=movePractice(started,1,notices[1][1]);
    const day=coach(answer(edited,1,1),1,'Walk us through it',true);
    const serialized=JSON.stringify({day,role:'Parent'});
    expect(decode(serialized)).toEqual({day,role:'Parent'});
    expect(decode(serialized.replace('Jordan Ellis','Someone else'))).toBeUndefined();
    expect(decode(serialized.replace('"Parent"','"BadRole"'))).toBeUndefined();
    expect(decode(serialized.replace('"handoff"','"unknown"'))).toBeUndefined();
    expect(decode(serialized.slice(0,100))).toBeUndefined();
  });
});
