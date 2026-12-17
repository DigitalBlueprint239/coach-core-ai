// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {freshDay,attendance} from './practice';
import {answer,ask,coach,issue,chooseAthlete,lesson,markedPlayers,observePlayer} from './training';
import {decode} from './session';
import {topics} from './lessonTopics';

describe('review a marked moment at practice',()=>{
  const reviewed=coach(answer(freshDay(),1,0),1,'Track the runner',false,2);
  it('keeps the actual cue and athlete across a reload',()=>{
    const restored=decode(JSON.stringify({day:reviewed,role:'Coach'}))!.day;
    expect(markedPlayers(restored).map(p=>p.number)).toEqual([28]);
    const a=lesson(restored);
    expect(topics[a.rep].moments[a.moment!][1]).toBe('Exit');
    expect(a.shared).toBe(false);
    expect(lesson(restored,34).moment).toBeUndefined();
    expect(markedPlayers(coach(answer(freshDay(),1,0),1,'Watch',false))).toHaveLength(0);
  });
  it('allows an early replay hint but waits for reviewed work before a field check',()=>{
    const d=coach(ask(freshDay(),1,'Help'),1,'Look at the QB',false,0);
    expect(lesson(d).moment).toBe(0);
    expect(markedPlayers(d)).toHaveLength(0);
    expect(observePlayer(d,28,1,'Independent')).toBe(d);
    expect(lesson(coach(answer(d,1,1),1,'Good',false)).moment).toBeUndefined();
  });
  it('keeps repeated reps and supports undo without moving the focused family',()=>{
    const initial=chooseAthlete(reviewed,34);
    const first=observePlayer(initial,28,1,'With a cue');
    const last=observePlayer(first,28,1,'Independent');
    expect(last.selected).toBe(34);
    expect(lesson(last).field).toBeUndefined();
    expect(lesson(last,28).fieldHistory).toEqual(['With a cue','Independent']);
    expect(lesson(observePlayer(last,28,1,'Undo'),28).field).toBe('With a cue');
    expect(observePlayer(first,28,0,'Undo')).toBe(first);
    expect(observePlayer(first,999,1,'Independent')).toBe(first);
    const update=issue(chooseAthlete(last,28),'block','Foundations','individual');
    expect(markedPlayers(update)).toHaveLength(0);
    expect(update.journal[28][1].fieldHistory).toEqual(['With a cue','Independent']);
    expect(observePlayer(update,28,1,'Independent')).toBe(update);
    expect(observePlayer(attendance(reviewed,28,'Out'),28,1,'Independent').journal[28][0].field).toBeUndefined();
  });
  it('rejects invalid stored cues or contradictory histories',()=>{
    const raw={day:reviewed,role:'Coach'};
    for(const patch of [{moment:-1},{moment:3},{moment:null},{moment:'1'},{fieldHistory:['Unknown']},{fieldHistory:['Independent']}]){
      const sample=structuredClone(raw);
      Object.assign(lesson(sample.day),patch);
      expect(decode(JSON.stringify(sample))).toBeUndefined();
    }
    const d=answer(freshDay(),1,1);
    expect(coach(d,1,'test',false,3)).toBe(d);
  });
});
