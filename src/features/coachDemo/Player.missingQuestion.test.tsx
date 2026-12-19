import React from 'react';
import {cleanup,render,screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {Player} from './Player';
import {freshDay,type Day} from './practice';
import {lesson,needsReview} from './training';

// Media present, question missing: isolate the question guard from the media guard.
vi.mock('./filmAssets', () => ({
  handoff: 'fixture-handoff.mp4', block: 'fixture-block.mp4',
  tackle: 'fixture-tackle.mp4', pick: 'fixture-catch.mp4',
  meshPoster: 'mesh.jpg', blockPoster: 'block.jpg', tacklePoster: 'tackle.jpg', pickPoster: 'catch.jpg',
}));
vi.mock('./lessonTopics', async original => {
  const actual = await original<typeof import('./lessonTopics')>();
  return {...actual, checkFor: () => ({question: '', answers: [], correct: 0})};
});
afterEach(cleanup);

describe('film assignment with no question attached',()=>{
  it('shows an honest notice and keeps help requests from adding to the reply count',async()=>{
    const user=userEvent.setup();
    const day=freshDay();
    const changes:Day[]=[];
    render(<Player day={day} change={d=>changes.push(d)}/>);
    expect(screen.getByRole('status',{name:'Film question paused'})).toHaveTextContent(/No question is attached/);
    const help=screen.queryAllByRole('button',{name:/Can we slow it down\?|Can you show me at practice\?|Which player should I watch\?/});
    for (const b of help) await user.click(b);
    expect(help).toHaveLength(0);
    expect(changes.every(d=>needsReview(lesson(d))===needsReview(lesson(day)))).toBe(true);
  });
});
