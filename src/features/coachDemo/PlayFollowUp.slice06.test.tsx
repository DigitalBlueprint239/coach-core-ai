// @vitest-environment jsdom
import React from 'react';
import {cleanup,render,screen,within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {starter} from '../../football-core/filmInstall';
import {plays} from './catalog';
import {practicePlay} from './rehearsal';
import {freshDay} from './practice';
import {CoachHome} from './CoachHome';
import {Demo} from './Demo';
import {StudioPractice} from './StudioPractice';
import {eligible,evaluateLesson,pinLesson,recordLessonAction,releaseLesson,restoreMoments,saveMoments,type Moment} from './studioLesson';
import {momentKey,pausedFilmHelpCount,pendingPlayFollowUps,pendingPlaySummary} from './playFollowUp';

const slant={...practicePlay(plays.find(c=>c.id==='slant-flat')!)!,installPolicy:starter('slant-flat',0)};
const qbId=slant.players.find(p=>p.role==='QB')!.id;
const rbId=slant.players.find(p=>p.role==='RB')!.id;
const qbNum=eligible('QB')[0][0];
const rbNum=eligible('RB')[0][0];
const pauseQB={selected:qbId,time:1.06,camera:'end' as const,three:true,teaching:false,clean:false,tactical:true,hidden:false,wide:true};
const pauseRB={selected:rbId,time:1.06,camera:'end' as const,three:true,teaching:false,clean:false,tactical:true,hidden:false,wide:true};

function approvedMoment(pause:typeof pauseQB,recipient:number){
  const draft=pinLesson(slant,pause,recipient);
  return releaseLesson([draft],draft,'Coach',false)[0];
}

function openDemo(){
  vi.stubGlobal('matchMedia',()=>({matches:false,addEventListener:vi.fn(),removeEventListener:vi.fn()}));
  vi.stubGlobal('scrollTo',vi.fn());
  render(<Demo/>);
}
afterEach(()=>{cleanup();vi.unstubAllGlobals();sessionStorage.clear();localStorage.clear();});

describe('Slice 06 · Home vs Practice pending play answers & help requests',()=>{
  it('opens the named paused film request without exposing the question on Home or enabling a reply',async()=>{
    const user=userEvent.setup();
    openDemo();
    expect(screen.queryByText('Can we slow it down?')).toBeNull();
    await user.click(screen.getByRole('button',{name:/Saved film help.*#12 Alex Price/}));
    expect(screen.getByRole('heading',{name:/Alex.s answer/})).toBeVisible();
    expect(screen.getByText('Can we slow it down?',{selector:'blockquote'})).toBeVisible();
    expect(screen.getByText(/Film review paused/)).toBeVisible();
    expect(screen.queryByRole('textbox',{name:/Feedback for/})).toBeNull();
  });

  it('cycles through three pending lessons and stays on the coach’s choice across reviews, edits and refresh',async()=>{
    const user=userEvent.setup();
    const help=(pause:typeof pauseQB,n:number)=>{
      const live=approvedMoment(pause,n);
      return recordLessonAction([live],live,'Player',n,{kind:'help'})[0];
    };
    const draft=pinLesson(slant,pauseQB,qbNum);
    saveMoments([draft,help(pauseQB,qbNum),help(pauseRB,rbNum),help(pauseQB,eligible('QB')[1][0]),{...draft,engine:'previous'}]);
    openDemo();
    await user.click(screen.getByRole('button',{name:/Review Walkthrough help request.*#12 Alex Price/}));
    const panel=within(screen.getByRole('region',{name:'Practice moments'}));
    const selector=panel.getByLabelText('Saved moments');
    expect(selector).toHaveValue('1');
    for(const i of ['2','3','1','2']){
      await user.click(panel.getByRole('button',{name:/Next unresolved/}));
      expect(selector).toHaveValue(i);
    }
    await user.click(panel.getByRole('button',{name:'Confirm walkthrough for practice'}));
    expect(selector).toHaveValue('2');
    expect(restoreMoments().map(m=>m.response?.walkthrough)).toEqual([undefined,undefined,true,undefined,undefined]);
    await user.selectOptions(selector,'0');
    const objective=panel.getByLabelText('Teaching objective');
    await user.clear(objective);
    await user.type(objective,'Key the flat defender');
    expect(selector).toHaveValue('0');
    expect(restoreMoments()[0].objective).toBe('Key the flat defender');
    await user.selectOptions(selector,'4');
    await user.click(panel.getByRole('button',{name:'Refresh from playbook'}));
    expect(screen.getByLabelText('Saved moments')).toHaveValue('0');
    const refreshed=restoreMoments();
    expect(refreshed).toHaveLength(6);
    expect(refreshed[0].approved).toBe(false);
    expect(refreshed[1].objective).toBe('Key the flat defender');
  });

  it('labels a held response as paused and keeps it out of the live queue',()=>{
    const live=approvedMoment(pauseQB,qbNum);
    const withHelp=recordLessonAction([live],live,'Player',qbNum,{kind:'help'})[0];
    const rows=[pinLesson(slant,pauseRB,rbNum),{...withHelp,engine:'previous'}];
    expect(pendingPlayFollowUps(rows)).toEqual([]);
    render(<StudioPractice rows={rows} save={vi.fn()} day={freshDay()} review={vi.fn()} preview={vi.fn()}/>);
    expect(screen.getByRole('option',{name:/Paused · Check lesson/})).not.toHaveTextContent('Reviewed');
  });

  it('never double-counts a single moment with both an answer and a walkthrough help request, and excludes drafts/completed replies',()=>{
    const draft=pinLesson(slant,pauseQB,qbNum);
    const live=approvedMoment(pauseQB,qbNum);
    const withAnswer=recordLessonAction([live],live,'Player',qbNum,{kind:'answer',answer:'Read flat defender'})[0];
    const withBoth=recordLessonAction([withAnswer],withAnswer,'Player',qbNum,{kind:'help'})[0];
    const items=pendingPlayFollowUps([draft,withBoth]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({index:1,recipient:qbNum,needsAnswer:true,needsHelp:true,lessonVersion:1});
    expect(pendingPlaySummary(items)).toEqual({total:1,answers:1,help:1});
    const reviewed=evaluateLesson(evaluateLesson(withBoth,'Coach','walkthrough'),'Coach',{job:true,key:true});
    expect(pendingPlayFollowUps([draft,reviewed])).toHaveLength(0);
  });

  it('distinguishes film queue, paused film help, pending play answers and help requests on Home and routes directly by key',async()=>{
    const user=userEvent.setup();
    const m1Base=approvedMoment(pauseQB,qbNum);
    const m1=recordLessonAction([m1Base],m1Base,'Player',qbNum,{kind:'answer',answer:'Flat defender'})[0];
    const m2Base=approvedMoment(pauseRB,rbNum);
    const m2=recordLessonAction([m2Base],m2Base,'Player',rbNum,{kind:'help'})[0];
    const draft=pinLesson(slant,pauseQB,qbNum);
    const pending=pendingPlayFollowUps([draft,m1,m2]);
    const openPendingPlay=vi.fn();
    render(<CoachHome day={freshDay()} replies={0} pendingPlays={pending} openPendingPlay={openPendingPlay} practice={vi.fn()} roster={vi.fn()} review={vi.fn()}/>);
    const follow=screen.getByRole('region',{name:'Team follow-up'});
    expect(within(follow).getByRole('status')).toHaveTextContent(/Play lessons waiting \(2\): 1 play answer · 1 help request · Local demo only/);
    expect(within(follow).getByRole('button',{name:/Player replies · Film queue/})).toHaveTextContent('0');
    expect(pausedFilmHelpCount(freshDay())).toBeGreaterThanOrEqual(1);
    expect(within(follow).getByRole('button',{name:/Saved film help \(film paused\)/})).toBeInTheDocument();
    const directBtn=within(follow).getByRole('button',{name:new RegExp('Review Play answer.*Slant-flat.*#'+qbNum+'.*Lesson 1','i')});
    await user.click(directBtn);
    expect(openPendingPlay).toHaveBeenCalledWith(momentKey(m1,1));
    expect(follow.textContent).not.toContain(m1.job);
  });

  it('opens the exact pending lesson, position, player and version in StudioPractice even when another saved moment is first, and offers Next unresolved',async()=>{
    const user=userEvent.setup();
    const draft=pinLesson(slant,pauseQB,qbNum);
    const a1Base=approvedMoment(pauseQB,qbNum);
    const a1=recordLessonAction([a1Base],a1Base,'Player',qbNum,{kind:'answer',answer:'Read flat defender'})[0];
    const a2Base=approvedMoment(pauseRB,rbNum);
    const a2=recordLessonAction([a2Base],a2Base,'Player',rbNum,{kind:'help'})[0];
    const rows:Moment[]=[draft,a1,a2];
    render(<StudioPractice rows={rows} save={vi.fn()} day={freshDay()} review={vi.fn()} preview={vi.fn()} focusMomentKey={momentKey(a1,1)}/>);
    const section=screen.getByRole('region',{name:'Practice moments'});
    expect(within(section).getByText(/Read flat defender/)).toBeVisible();
    const nextBtn=within(section).getByRole('button',{name:new RegExp('Next unresolved.*Walkthrough help request.*Slant-flat.*#'+rbNum+'.*Lesson 1','i')});
    await user.click(nextBtn);
    expect(within(section).getByText(/Asked for a walkthrough at practice/)).toBeVisible();
  });
});
