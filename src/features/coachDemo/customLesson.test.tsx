// @vitest-environment jsdom
import React from 'react';
import {cleanup,render,screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {confirmProgression,inspectPlayV4} from '../../football-core/checksV4';
import {assignRoute,flipPlay,setDefense,setRouteDepth,setRoutePoints} from '../../football-core/playEditsV4';
import {applyProtection} from '../../football-core/protection';
import {duplicatePlayDocV4,type PlayDocV4} from '../../football-core/playDocumentV4';
import {resolveLivePlay} from '../../football-core/livePlay';
import {plays} from './catalog';
import {practicePlay} from './rehearsal';
import {readDraft,saveDraft} from './coachDraftStore';
import {freshDay} from './practice';
import {PlayerMoment,StudioPractice} from './StudioPractice';
import {approve,card,familyCard,lessonReference,pinLesson,recordLessonAction,refreshLesson,releaseLesson,
  restoreMoments,saveMoments,statusOf} from './studioLesson';

const catalog=practicePlay(plays.find(c=>c.id==='slant-flat')!)!;
const role=(name:string)=>catalog.players.find(p=>p.role===name)!.id;
const x=role('X'),z=role('Z'),qb=role('QB');
const pause={selected:x,time:1.06,camera:'end' as const,three:true,teaching:false,
  clean:false,tactical:true,hidden:false,wide:true};
function hitch(mirror=true){
  const copy=duplicatePlayDocV4({...catalog,notes:'staff only'},'slant-flat','Copper 7');
  const drawn=assignRoute(copy,x,'hitch',7);
  return confirmProgression(mirror?flipPlay(drawn):drawn,[x,z]);
}
function store(play:PlayDocV4){
  const ref=saveDraft(play,{kind:'new'});
  return readDraft(ref.id,ref.revision)!;
}
afterEach(()=>{cleanup();sessionStorage.clear();localStorage.clear();});

describe('Custom lesson wording stays with the football it describes',()=>{
  const custom={period:1,question:'When should you turn on your 7-yard hitch on the right?',objective:'Run the 7-yard hitch on the right.'};
  function original(){
    const m={...pinLesson(store(hitch()),pause,18),...custom};
    const [live]=releaseLesson([m],m,'Coach',false);
    expect(card(live,'Player',18)).toMatchObject({question:custom.question,objective:custom.objective});
    return live;
  }
  it('keeps the old prompt on Rev 1, then replaces it with the reviewed Rev 2 after a depth change and flip',()=>{
    const live=original();
    const changed=confirmProgression(flipPlay(setRouteDepth(live.play,x,8)),[x,z]);
    saveDraft(changed,{kind:'stored',...live.source!});
    const draft=refreshLesson(live);
    expect(draft).toMatchObject({period:1,approved:false,recipient:18,question:'At this pause, what is your job as X?'});
    expect(draft.objective).not.toBe(custom.objective);
    expect(card(draft,'Player',18)).toBeUndefined();
    expect(live).toMatchObject(custom);
    expect(card(live,'Player',18)?.job).toContain('Hitch at 7 yd');
    const pending=[draft,live];
    expect(releaseLesson(pending,draft,'Coach',false)).toBe(pending);
    saveMoments(releaseLesson(pending,draft,'Coach',true));
    const [updated,history]=restoreMoments();
    const delivered=card(updated,'Player',18);
    expect(history).toMatchObject({...custom,archived:true});
    expect(delivered).toMatchObject({revision:2,question:draft.question,objective:draft.objective});
    expect(delivered?.job).toContain('Hitch at 8 yd');
    expect(delivered?.job).toContain('on the left');
  });
  it.each([
    ['mirror alone',flipPlay],
    ['route depth',(p:PlayDocV4)=>confirmProgression(setRouteDepth(p,x,8),[x,z])],
    ['same-front coverage',(p:PlayDocV4)=>confirmProgression(setDefense(p,'cover-2'),[x,z])],
    ['protection',(p:PlayDocV4)=>confirmProgression(applyProtection(p,{kind:'full-slide',side:'right'}),[x,z])],
    ['QB order',(p:PlayDocV4)=>confirmProgression(p,[z,x])],
  ] as const)('starts a neutral question and objective after changing %s',(_,edit)=>{
    const live=original();
    const changed=edit(live.play);
    expect(changed).not.toEqual(live.play);
    expect(changed.defense?.frontId).toBe(live.play.defense?.frontId);
    saveDraft(changed,{kind:'stored',...live.source!});
    const draft=refreshLesson(live);
    expect(draft.question).not.toBe(custom.question);
    expect(draft.objective).not.toBe(custom.objective);
    expect(draft.approved).toBe(false);
    expect(live).toMatchObject(custom);
  });
  it('retains coach wording but requires new approval for a metadata-only revision',()=>{
    const live=original();
    saveDraft({...live.play,name:'New name',notes:'Staff memo',tags:['week two']},{kind:'stored',...live.source!});
    const draft=refreshLesson(live);
    expect(draft).toMatchObject({...custom,approved:false,play:{revision:2}});
    expect(card(draft,'Player',18)).toBeUndefined();
  });
});

describe('Saved coach progression',()=>{
  it.each([false,true])('binds the checked order, alignment and sampled X to the approved revision, mirrored %s',mirror=>{
    const play=store(hitch(mirror));
    expect(inspectPlayV4(play).qb.kind).toBe('coach');
    const m=pinLesson(play,pause,18);
    expect(card(m,'Player',18)).toBeUndefined();
    expect(approve(m,'Assistant').approved).toBe(false);
    const approved=releaseLesson([m],m,'Coach',false)[0];
    saveMoments([approved]);
    const [restored]=restoreMoments();
    const lesson=card(restored,'Player',18)!;
    expect(lesson).toMatchObject({nodeId:'coach-progression',badge:'Draft — Coach Verify',position:'X',revision:1,event:'Read'});
    expect(lesson.job).toContain('Hitch at 7 yd');
    expect(lesson.job).toContain(mirror?'on the right':'on the left');
    expect(lesson.job).toContain('QB read 1');
    const position=resolveLivePlay(play).sample(pause.time).positions[x];
    expect(lesson.still.players.filter(p=>p.selected)).toEqual([{x:position.x,y:position.y,defense:false,selected:true}]);
    expect(lesson.still.players).toHaveLength(22);
    expect(card(restored,'Player',11)).toBeUndefined();
    expect(card(restored,'Parent',18)).toBeUndefined();
    expect(JSON.stringify(familyCard(restored,'Parent',18))).not.toMatch(/Hitch|staff only|read 1|job/);
    const order=approve(pinLesson(play,{...pause,selected:qb},12),'Coach');
    expect(card(order,'Player',12)?.job).toContain(mirror?'1. X · Hitch at 7 yd · right → 2. Z · Slant · left':'1. X · Hitch at 7 yd · left → 2. Z · Slant · right');
    expect(card(order,'Player',12)?.job).not.toContain('Confirm the read for the current routes');
    const other=approve(pinLesson(play,{...pause,selected:z},11),'Coach');
    expect(card(other,'Player',11)?.job).toContain('QB read 2');
  });
  it('prevents free-text reads, catalog fallbacks, altered jobs, unsupported custom routes and pressure',()=>{
    const raw=hitch(),saved=store(raw),m=pinLesson(saved,pause,18);
    expect(lessonReference(pinLesson(raw,pause,18))).toBeUndefined();
    expect(approve({...m,job:'Injected'},'Coach').approved).toBe(false);
    expect(approve({...m,source:{...m.source!,revision:5}},'Coach').approved).toBe(false);
    const wrong={...m,play:{...m.play,read:[...m.play.read].reverse()}};
    expect(lessonReference(wrong)).toBeUndefined();
    expect(lessonReference({...m,play:{...m.play,read:[{focus:'Target X',text:'Throw it'}]}})).toBeUndefined();
    const custom=confirmProgression(setRoutePoints(raw,x,[{x:0,y:7},{x:0,y:6}]),[x,z]);
    expect(lessonReference(pinLesson(store(custom),pause,18))).toBeUndefined();
    expect(lessonReference({...m,play:{...m.play,defense:{...m.play.defense!,pressureIds:['d5']}}})).toBeUndefined();
  });
  it('holds the new drawing until refresh and named replacement, then archives the older answer',()=>{
    const first=pinLesson(store(hitch()),pause,18);
    const [live]=releaseLesson([first],first,'Coach',false);
    const [answered]=recordLessonAction([live],live,'Player',18,{kind:'answer',answer:'Seven'});
    const next=confirmProgression(setRouteDepth(first.play,x,8),[x,z]);
    saveDraft({...next,name:'New eight'},{kind:'stored',...first.source!});
    expect(statusOf(first)).toContain('revision 2');
    expect(approve(first,'Coach').approved).toBe(false);
    expect(card(answered,'Player',18)?.job).toContain('Hitch at 7 yd');
    const fresh=refreshLesson(answered);
    expect(card(fresh,'Player',18)).toBeUndefined();
    expect(fresh.response).toBeUndefined();
    const pending=[fresh,answered];
    expect(releaseLesson(pending,fresh,'Coach',false)).toBe(pending);
    const [newer,old]=releaseLesson(pending,fresh,'Coach',true);
    expect(card(newer,'Player',18)?.job).toContain('Hitch at 8 yd');
    expect(card(newer,'Player',18)?.response).toBeUndefined();
    expect(old.archived).toBe(true);
    expect(card(old,'Player',18)).toBeUndefined();
  });
  it('retains the prior neutral QB cue only as an unapproved draft that requires explicit refresh',()=>{
    const play=store(hitch());
    const wr=pinLesson(play,pause,18);
    const m=pinLesson(play,{...pause,selected:qb},12);
    const old={...m,job:'Catch and set · Set the back foot and get ready to throw. Confirm the read for the current routes.'};
    expect(m.job).toContain('Coach order · X · Hitch at 7 yd · right → Z · Slant · left');
    saveMoments([old,wr]);
    const [prior,other]=restoreMoments();
    expect(prior.job).toBe(old.job);
    expect(other.job).toBe(wr.job);
    expect(statusOf(prior)).toMatch(/Refresh/);
    expect(lessonReference(prior)).toBeUndefined();
    expect(approve(prior,'Coach').approved).toBe(false);
    const refreshed=refreshLesson(prior);
    expect(refreshed.approved).toBe(false);
    expect(approve(refreshed,'Coach').approved).toBe(true);
    for(const altered of [{...old,job:old.job+' extra'},{...old,lessonVersion:1},{...old,approved:true},{...old,approvalRef:'claim'}]){
      saveMoments([altered]);
      expect(restoreMoments).toThrow();
    }
  });
  it('shows the same answer to the coach and only reveals it to the named learner after an attempt',async()=>{
    const m=pinLesson(store(hitch()),pause,18),user=userEvent.setup(),save=vi.fn();
    const {unmount}=render(<StudioPractice day={freshDay()} rows={[m]} save={save} review={vi.fn()} preview={vi.fn()}/>);
    expect(screen.getByText(/Hitch at 7 yd/)).toHaveTextContent(/on the right.*QB read 1/);
    await user.click(screen.getByRole('button',{name:'Approve lesson for Avery Hall'}));
    const approved=save.mock.calls[0][0][0];
    unmount();
    const lesson=card(approved,'Player',18)!;
    render(<PlayerMoment lesson={lesson}/>);
    expect(screen.queryByText(/Hitch at 7 yd/)).toBeNull();
    await user.type(screen.getByRole('textbox',{name:'Your answer'}),'Hitch{Enter}');
    expect(screen.getByRole('status')).toHaveTextContent(lesson.job);
  });
});
