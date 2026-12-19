// @vitest-environment jsdom
import {afterEach,describe,expect,it} from 'vitest';
import {newGapPlay} from '../../football-core/gapPlays';
import {flipPlay} from '../../football-core/playEditsV4';
import type {PlayDocV4} from '../../football-core/playDocumentV4';
import {draftRef,readDraft,saveDraft} from './coachDraftStore';
import {card,familyLessons,pinLesson,recordLessonAction,releaseLesson,releasePlan,
  restoreMoments,saveMoments,type Moment} from './studioLesson';

afterEach(()=>{sessionStorage.clear();localStorage.clear();});

function save(original?:PlayDocV4){
  const ref=original?saveDraft(flipPlay(original),{kind:'stored',...draftRef(original)!}):
    saveDraft(newGapPlay('power'),{kind:'new'});
  return readDraft(ref.id)!;
}
function pin(play:PlayDocV4,position:string,recipient=73,time=.8){
  const selected=play.players.find(p=>p.role===position)!.id;
  return pinLesson(play,{selected,time,camera:'end',three:true,teaching:false,
    clean:false,tactical:true,hidden:false,wide:true},recipient);
}
function publish(m:Moment,rows:Moment[]=[]){
  const next=releaseLesson([m,...rows],m,'Coach',false);
  expect(next[0].approved).toBe(true);
  return next;
}

describe('Mirrored saved lessons for the offensive line',()=>{
  it.each([['LG','RG'],['LG','LG'],['RT','LT'],['RT','RT']])(
    'requires replacement from %s to %s whether the coach follows the player or the position',(before,after)=>{
      const play=save();
      const first=publish(pin(play,before));
      const answered=recordLessonAction(first,first[0],'Player',73,{kind:'answer',answer:'My first job'});
      const old=publish(pin(play,before,73,.2),answered);
      const next=pin(save(play),after);
      expect(next.pause.selected===old[0].pause.selected).toBe(before!==after);
      const pending=[next,...old];
      const plan=releasePlan(pending,next);
      expect(plan.version).toBe(3);
      expect(plan.replace).toEqual(old);
      expect(releaseLesson(pending,next,'Coach',false)).toBe(pending);
      expect(releaseLesson(pending,next,'Coordinator',true)).toBe(pending);
      expect(familyLessons(pending,'Parent',73)).toMatchObject([{revision:1,pauses:2,position:before}]);
      expect(card(old[1],'Player',73)?.response?.answer).toBe('My first job');
      saveMoments(releaseLesson(pending,next,'Coach',true));
      const restored=restoreMoments();
      expect(restored.slice(1).every(m=>m.archived&&!m.approved&&!card(m,'Player',73))).toBe(true);
      expect(card(restored[0],'Player',73)).toMatchObject({position:after,revision:2,version:3});
      expect(card(restored[0],'Player',73)?.response).toBeUndefined();
      expect(card(restored[0],'Player',68)).toBeUndefined();
      expect(familyLessons(restored,'Parent',73)).toMatchObject([{revision:2,version:3,pauses:1,position:after}]);
      expect(familyLessons(restored,'Parent',68)).toEqual([]);
    });

  it('keeps current guards distinct and never replaces another recipient, tackle, play or catalog example',()=>{
    const play=save();
    let rows=publish(pin(play,'LG'));
    rows=publish(pin(play,'RG'),rows);
    const guards=rows;
    rows=publish(pin(play,'LG',68),rows);
    rows=publish(pin(play,'LT'),rows);
    rows=publish(pin(save(),'LG'),rows);
    rows=publish(pin(newGapPlay('power'),'LG'),rows);
    const flipped=save(play),left=pin(flipped,'LG');
    expect(releasePlan(rows,left).replace).toEqual(guards);
    const released=releaseLesson([left,...rows],left,'Coach',true);
    expect(released.slice(1,5)).toEqual(rows.slice(0,4));
    const right=pin(flipped,'RG');
    expect(releasePlan(released,right).replace).toEqual([]);
    const both=publish(right,released);
    expect(familyLessons(both,'Parent',73).filter(m=>m.revision===2).map(m=>m.position)).toEqual(['RG','LG']);
    expect(familyLessons(both,'Parent',68)).toMatchObject([{position:'LG',revision:1,pauses:1}]);
    const third=pin(save(flipped),'LG');
    expect(releasePlan(both,third).replace).toEqual(both.slice(0,2));
  });
});
