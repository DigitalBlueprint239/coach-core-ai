// @vitest-environment jsdom
import React from 'react';
import {cleanup,render,screen,within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {starter} from '../../football-core/filmInstall';
import {resolveLivePlay} from '../../football-core/livePlay';
import {plays} from './catalog';
import {practicePlay} from './rehearsal';
import {freshDay,type Day} from './practice';
import {lesson} from './training';
import {canReviewFilm} from './filmReadiness';
import {Player} from './Player';
import {PlayerMoment,StudioPractice} from './StudioPractice';
import {approve,card,evaluateLesson,familyCard,pinLesson,recordLessonAction,releaseLesson,responseFor,restoreMoments,saveMoments,type LessonAction,type Moment} from './studioLesson';

const play={...practicePlay(plays.find(c=>c.id==='slant-flat')!)!,installPolicy:starter('slant-flat',0)};
const pause={selected:'p7',time:1.06,camera:'end' as const,three:true,teaching:false,clean:false,tactical:true,hidden:false,wide:true};
function makeLesson(){
  const m=pinLesson(play,pause,28);
  return releaseLesson([m],m,'Coach',false)[0];
}
afterEach(()=>{cleanup();sessionStorage.clear();localStorage.clear();});
describe('approved learner loop',()=>{
  it('samples the pinned instant without answers, routes or staff details on the still',()=>{
    const row=makeLesson();
    const still=card(row,'Player',28)!.still;
    expect(still.players).toHaveLength(22);
    const rb=resolveLivePlay(row.play).sample(pause.time).positions.p7;
    expect(still.players.filter(p=>p.selected)).toEqual([{x:rb.x,y:rb.y,selected:true,defense:false}]);
    expect(JSON.stringify(still)).not.toMatch(/role|route|target|job|staff|install|cue|assignment/i);
    const defenderId=play.defense!.defenders.find(p=>p.role==='SAM')!.id;
    const defense=approve(pinLesson(play,{...pause,defenderId},58),'Coach');
    const def=card(defense,'Player',defense.recipient)!.still.players.filter(p=>p.selected);
    expect(def).toHaveLength(1);
    expect(def[0].defense).toBe(true);
  });
  it('protects identity and pauses, refuses blank or duplicate submissions, keeps family view private',()=>{
    const m=makeLesson(),rows=[m];
    const action:LessonAction={kind:'answer',answer:'Check inside'};
    expect(recordLessonAction(rows,m,'Player',34,action)).toBe(rows);
    expect(recordLessonAction(rows,m,'Coach',28,action)).toBe(rows);
    expect(recordLessonAction(rows,m,'Player',28,{kind:'answer',answer:' '})).toBe(rows);
    const draft={...m,approved:false};
    expect(recordLessonAction([draft],draft,'Player',28,action)[0].response).toBeUndefined();
    const sent=recordLessonAction(rows,m,'Player',28,action);
    expect(recordLessonAction(sent,sent[0],'Player',28,action)).toBe(sent);
    expect(evaluateLesson(sent[0],'Assistant',{job:true,key:true})).toEqual(sent[0]);
    expect(familyCard(sent[0],'Parent',28)).toEqual(familyCard(m,'Parent',28));
    const replacement=pinLesson(play,pause,28);
    const next=releaseLesson([replacement,...sent],replacement,'Coach',true);
    expect(card(next[0],'Player',28)?.response).toBeUndefined();
    expect(card(next[1],'Player',28)).toBeUndefined();
    saveMoments([{...next[0],response:sent[0].response}]);
    expect(restoreMoments()[0].response).toBeUndefined();
  });
  it('does not share a private check or Enter and binds a deliberate send, help and coach rubric across reloads',async()=>{
    const user=userEvent.setup();
    const row=makeLesson();
    let rows=[row];
    const save=(next:Moment[])=>{saveMoments(next);rows=restoreMoments();};
    const respond=vi.fn((action:LessonAction)=>{save(recordLessonAction(rows,rows[0],'Player',28,action));return true;});
    const student=()=><PlayerMoment lesson={card(rows[0],'Player',28)!} respond={respond}/>;
    const view=render(student());
    expect(screen.queryByText(/Check and release/)).toBeNull();
    await user.type(screen.getByRole('textbox'),'Private thought{Enter}');
    expect(screen.getByText('Compare your answer')).toBeVisible();
    expect(respond).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button',{name:'Try again'}));
    await user.type(screen.getByRole('textbox'),'Read the inside threat');
    await user.click(screen.getByRole('button',{name:'Send answer to coach'}));
    view.rerender(student());
    expect(screen.queryByRole('button',{name:'Send answer to coach'})).toBeNull();
    await user.click(screen.getByRole('button',{name:'Ask coach to walk through this play'}));
    expect(responseFor(rows[0])).toMatchObject({answer:'Read the inside threat',help:true});
    expect(JSON.stringify(rows)).not.toContain('Private thought');
    const teacher=()=><StudioPractice rows={rows} save={save} day={freshDay()} review={vi.fn()} preview={vi.fn()}/>;
    view.rerender(teacher());
    const panel=within(screen.getByRole('region',{name:'Player response'}));
    expect(panel.getByText(/Read the inside threat/)).toBeVisible();
    await user.click(panel.getByRole('button',{name:'Confirm walkthrough for practice'}));
    view.rerender(teacher());
    await user.selectOptions(panel.getByLabelText('Assignment'),'yes');
    await user.selectOptions(panel.getByLabelText('First key or landmark'),'no');
    await user.click(panel.getByRole('button',{name:/Share review with Jordan/}));
    view.rerender(student());
    expect(screen.getByRole('status')).toHaveTextContent('Coach review · 1 of 2');
    expect(screen.getByRole('status')).toHaveTextContent('Coach will walk through');
  });
  it('does not confirm a rejected write',async()=>{
    const user=userEvent.setup();
    render(<PlayerMoment lesson={card(makeLesson(),'Player',28)!} respond={()=>false}/>);
    await user.type(screen.getByRole('textbox'),'Read inside');
    await user.click(screen.getByRole('button',{name:'Send answer to coach'}));
    expect(screen.getByRole('alert')).toHaveTextContent('Could not save');
    expect(screen.queryByText('Sent to coach')).toBeNull();
  });
  it('permits a paused film walkthrough request without an answer, retry or actionable film reply',async()=>{
    const user=userEvent.setup();
    const before=freshDay();
    let updated:Day|undefined;
    render(<Player day={before} change={d=>{updated=d;}}/>);
    await user.click(screen.getByRole('button',{name:'Ask coach for a walkthrough at practice'}));
    expect(lesson(updated!).question).toBe('Can you show me at practice?');
    expect(lesson(updated!).attempts).toEqual(lesson(before).attempts);
    expect(lesson(updated!).reply).toBe(lesson(before).reply);
    expect(canReviewFilm(lesson(updated!))).toBe(false);
  });
});
