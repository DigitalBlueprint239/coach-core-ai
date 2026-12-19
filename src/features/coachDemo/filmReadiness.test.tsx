import React from 'react';
import {cleanup,render,screen,within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {CoachLesson,History,ReviewQueue} from './Lessons';
import {Roster} from './Team';
import {canReviewFilm,filmReady} from './filmReadiness';
import {freshDay,type Day} from './practice';
import {chooseAthlete,lesson} from './training';
import {draftFor} from './coachDesk';
import * as film from './GameFilm';
import * as checks from './lessonTopics';

afterEach(()=>{cleanup();vi.restoreAllMocks();});

function coach(day:Day,review=true){
  const change=vi.fn(),reassign=vi.fn();
  render(<CoachLesson day={day} rep={lesson(day).rep} change={change} review={review} saved
    reassign={reassign} drafts={{[day.selected]:draftFor(day,'Unsent note',false)}} editDraft={vi.fn()} editPlan={vi.fn()}/>);
  return {change,reassign};
}

describe('Actionable film assignments',()=>{
  it('keeps missing clips out of player replies, group counts, the waiting list and roster filter',async()=>{
    const day=freshDay(),user=userEvent.setup(),focusOn=vi.fn();
    const before=JSON.stringify(day);
    const {unmount}=render(<ReviewQueue day={day} focusOn={focusOn} drafts={{}}/>);
    expect(screen.getByRole('button',{name:'Review 0'})).toBeVisible();
    expect(screen.getByRole('button',{name:'Awaiting reply 0'})).toBeVisible();
    expect(screen.getByRole('button',{name:'On field 1'})).toBeVisible();
    await user.click(screen.getByRole('button',{name:/Paused 23/}));
    await user.click(screen.getByRole('button',{name:/Alex Price.*Help saved/}));
    expect(focusOn).toHaveBeenCalledWith(12);
    await user.click(screen.getByText('Film groups'));
    expect(screen.queryByText(/^[1-9]\d* to review/)).toBeNull();
    unmount();
    render(<Roster day={day} focusOn={focusOn} initial="Needs review" change={vi.fn()}/>);
    expect(screen.getByRole('status')).toHaveTextContent('Showing 0 of 24');
    await user.selectOptions(screen.getByLabelText('Roster filter'),'Every player');
    expect(screen.getByRole('button',{name:/Avery Hall.*Answer saved/})).toBeVisible();
    expect(JSON.stringify(day)).toBe(before);
  });

  it('keeps an earlier help request and an unsent draft visible without inviting another assignment',()=>{
    const day=chooseAthlete(freshDay(),12);
    const {change,reassign}=coach(day);
    expect(screen.getByText('Can we slow it down?')).toBeVisible();
    expect(screen.getByText(/Unsent note/)).toBeVisible();
    expect(screen.queryByRole('button',{name:/Send feedback|Set a new assignment/})).toBeNull();
    expect(screen.queryByRole('link',{name:/Watch the clip/})).toBeNull();
    expect(change).not.toHaveBeenCalled();
    expect(reassign).not.toHaveBeenCalled();
  });

  it('holds a restored assignment draft even when the original button was bypassed',()=>{
    const {change}=coach(freshDay(),false);
    expect(screen.getByText(/Assignment paused/)).toBeVisible();
    expect(screen.queryByRole('button',{name:/assign to|confirm assignment/i})).toBeNull();
    expect(change).not.toHaveBeenCalled();
  });

  it('keeps review, help and assignment available when a complete clip is present',async()=>{
    vi.spyOn(film,'filmAvailable').mockReturnValue(true);
    const user=userEvent.setup(),day=freshDay();
    const {unmount}=render(<ReviewQueue day={day} focusOn={vi.fn()} drafts={{}}/>);
    expect(screen.getByRole('button',{name:'Review 2'})).toBeVisible();
    expect(screen.getByRole('button',{name:'Awaiting reply 21'})).toBeVisible();
    expect(screen.queryByRole('button',{name:/Paused/})).toBeNull();
    unmount();
    const help=coach(chooseAthlete(day,12));
    expect(screen.getByText('Can we slow it down?')).toBeVisible();
    await user.click(screen.getByRole('button',{name:'Set a new assignment'}));
    expect(help.reassign).toHaveBeenCalledOnce();
    cleanup();
    const assign=coach(day,false);
    await user.click(screen.getByRole('button',{name:'Reassign to Jordan'}));
    expect(lesson(assign.change.mock.calls[0][0]).edition).toBe(2);
  });

  it('retains saved feedback and legitimate field observations with no clip or question',async()=>{
    const day=chooseAthlete(freshDay(),73),user=userEvent.setup();
    vi.spyOn(checks,'checkFor').mockReturnValue({question:'',answers:[],correct:0});
    const {change}=coach(day);
    expect(screen.getByText(lesson(day).feedback!)).toBeVisible();
    expect(screen.queryByText(/Correct|Review together/)).toBeNull();
    await user.click(screen.getByRole('button',{name:'Independent'}));
    expect(lesson(change.mock.calls[0][0]).field).toBe('Independent');
  });

  it('requires a question, valid answer key and clip before counting a reply',()=>{
    const day=chooseAthlete(freshDay(),12);
    expect(canReviewFilm(lesson(day))).toBe(false);
    vi.spyOn(film,'filmAvailable').mockReturnValue(true);
    expect(canReviewFilm(lesson(day))).toBe(true);
    expect(canReviewFilm(lesson(day,28))).toBe(false);
    const q=vi.spyOn(checks,'checkFor');
    for(const value of [{question:' ',answers:['A','B'],correct:1},
      {question:'Who?',answers:['A',''],correct:0},{question:'Who?',answers:['A','B'],correct:2}]){
      q.mockReturnValue(value);
      expect(filmReady(lesson(day))).toBe(false);
      expect(canReviewFilm(lesson(day))).toBe(false);
    }
    coach(day);
    expect(screen.queryByRole('button',{name:/Send feedback|Set a new assignment/})).toBeNull();
  });

  it('preserves previous history without inventing an answer for a missing question',()=>{
    const day=chooseAthlete(freshDay(),12);
    day.journal[12].push({...lesson(day),edition:0,feedback:'Review this together.'});
    vi.spyOn(checks,'checkFor').mockReturnValue({question:'',answers:[],correct:0});
    render(<History day={day}/>);
    const history=within(screen.getByText('Earlier assignments (1)').parentElement!);
    expect(history.getByText('Review this together.')).toBeInTheDocument();
    expect(history.queryByText(/undefined/)).toBeNull();
  });
});
