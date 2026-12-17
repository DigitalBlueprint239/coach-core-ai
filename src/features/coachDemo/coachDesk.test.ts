// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {freshDay} from './practice';
import {changedAnswer,cleanDesk,draftFor,freshDesk,setDraft,type Desk} from './coachDesk';
import {decode} from './session';
import {answer,chooseAthlete,coach,issue,lesson,markedPlayers} from './training';

describe('resume coaching without sending unfinished work',()=>{
  const alex=chooseAthlete(freshDay(),12);
  const draft=draftFor(alex,'Track the ball',true,0);
  const desk:Desk={film:'handoff',drafts:{12:draft},resume:'Review'};
  it('restores a matching draft including cue zero and keeps it separate from the player',()=>{
    const snapshot=decode(JSON.stringify({day:alex,role:'Coach',desk}));
    expect(snapshot?.desk).toEqual(desk);
    expect(JSON.stringify(snapshot?.day)).not.toContain('Track the ball');
    expect(lesson(alex).shared).toBeUndefined();
    expect(markedPlayers(alex)).toHaveLength(0);
  });
  it('keeps drafts for different players and never resumes one under another name',()=>{
    const avery=chooseAthlete(alex,18);
    const switched=cleanDesk(avery,desk);
    expect(switched.resume).toBeUndefined();
    expect(switched.drafts[12]).toEqual(draft);
    const both=setDraft(switched.drafts,18,draftFor(avery,'Show me',false,2));
    expect(setDraft(both,18)).toEqual(switched.drafts);
    expect(both[18].note).toBe('Show me');
    expect(both[12].note).toBe('Track the ball');
  });
  it('flags a changed answer even if the player later chooses the original answer again',()=>{
    const one=answer(alex,1,1);
    expect(changedAnswer(alex,draft)).toBe(false);
    expect(changedAnswer(one,draft)).toBe(true);
    expect(changedAnswer(answer(one,1,0),draft)).toBe(true);
    expect(changedAnswer(one,draftFor(one,draft.note,false,0))).toBe(false);
  });
  it('retires drafts after a review or a new assignment and ignores invalid markers',()=>{
    expect(cleanDesk(coach(alex,1,'sent',false),desk).drafts).toEqual({});
    expect(cleanDesk(issue(alex,'handoff','Advanced','individual'),desk)).toEqual(freshDesk());
    expect(cleanDesk(alex,{...desk,drafts:{12:{...draft,cue:3}}})).toEqual(freshDesk());
    expect(cleanDesk(alex,{...desk,drafts:{12:{...draft,note:'x'.repeat(221)}}})).toEqual(freshDesk());
  });
  it('restores choices without persisting the final group confirmation',()=>{
    const plan:Desk={film:'block',drafts:{},resume:'Assign',plan:{rep:'block',number:12,edition:1,level:'Advanced',audience:'team',cue:1}};
    expect(cleanDesk(alex,plan)).toEqual(plan);
    expect(cleanDesk(chooseAthlete(alex,18),plan).plan).toBeUndefined();
    expect(cleanDesk(alex,{...plan,film:'catch'}).plan).toBeUndefined();
    expect(decode(JSON.stringify({role:'Coach',day:alex,desk:{film:'unknown'}}))?.day).toEqual(alex);
  });
  it('passes a selected replay to only the intended recipients and waits for review to create field checks',()=>{
    const day=freshDay();
    const next=issue(day,'block','Advanced','position',0);
    for(const n of [28,34])expect(lesson(next,n).startAt).toBe(0);
    expect(lesson(next,12).startAt).toBeUndefined();
    expect(markedPlayers(next)).toHaveLength(0);
    expect(issue(day,'catch','Varsity','team',5)).toBe(day);
    expect(lesson(issue(next,'catch','Varsity','individual')).startAt).toBeUndefined();
  });
});
