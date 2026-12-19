import React from 'react';
import {cleanup,render,screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {Player} from './Player';
import {freshDay,type Day} from './practice';
import {coach,lesson,needsReview} from './training';
import {checkFor} from './lessonTopics';

// No filmAssets mock: the review build ships empty sources, which is the missing-media case.
afterEach(cleanup);
function Live({initial,spy}:{initial:Day;spy?:(d:Day)=>void}){
  const [day,set]=React.useState(initial);
  return <Player day={day} change={d=>{spy?.(d);set(d);}}/>;
}

describe('film question with missing media',()=>{
  it('puts the one available practice request before the single source credit',async()=>{
    const user=userEvent.setup();
    render(<Live initial={freshDay()}/>);
    const help=screen.getByRole('button',{name:'Ask coach for a walkthrough at practice'});
    const source=screen.getByRole('link',{name:'DVIDS footage'});
    expect(help.compareDocumentPosition(source)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await user.click(help);
    expect(screen.getByText(/Coach Rivera can see your question/)).toHaveTextContent('Can you show me at practice?');
    expect(screen.queryByRole('button',{name:'Ask coach for a walkthrough at practice'})).toBeNull();
  });
  it('does not accept a film-only answer or add to the reply count',async()=>{
    const user=userEvent.setup();
    const spy=vi.fn();
    const day=freshDay();
    render(<Live initial={day} spy={spy}/>);
    expect(screen.getByText(/Sample film is unavailable/)).toBeInTheDocument();
    const q=checkFor(lesson(day).rep,lesson(day).level);
    const choices=q.answers.flatMap(text=>screen.queryAllByRole('button',{name:text}));
    for (const b of choices) await user.click(b);
    const changed=spy.mock.calls.map(([d])=>d as Day);
    expect(changed.every(d=>lesson(d).attempts.length===lesson(day).attempts.length)).toBe(true);
    expect(changed.every(d=>needsReview(lesson(d))===needsReview(lesson(day)))).toBe(true);
    expect(screen.queryByText('Answer saved for Coach Rivera.')).toBeNull();
    expect(choices).toHaveLength(0);
    expect(screen.getByRole('status',{name:'Film question paused'})).toHaveTextContent(/film is unavailable/i);
  });
  it('keeps prior coach feedback and the acknowledgment visible and usable',async()=>{
    const user=userEvent.setup();
    const asked={...freshDay()};
    const withReply=coach({...asked,journal:{...asked.journal,[asked.selected]:[{...lesson(asked),reply:1,attempts:[1],opened:true}]}},
      lesson(asked).edition,'Watch the near linebacker first.',false);
    render(<Live initial={withReply}/>);
    expect(screen.getByRole('heading',{name:'From Coach Rivera'})).toBeInTheDocument();
    expect(screen.getByText('Watch the near linebacker first.')).toBeInTheDocument();
    await user.click(screen.getByRole('button',{name:'I’ve read this'}));
    expect(screen.getByText('Coach knows you’ve read this.')).toBeInTheDocument();
  });
});
