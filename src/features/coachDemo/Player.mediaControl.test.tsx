import React from 'react';
import {cleanup,render,screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach,beforeAll,describe,expect,it,vi} from 'vitest';
import {Player} from './Player';
import {freshDay,type Day} from './practice';
import {checkFor} from './lessonTopics';
import {coach,lesson} from './training';

vi.mock('./filmAssets', () => ({
  handoff: 'fixture-handoff.mp4', block: 'fixture-block.mp4',
  tackle: 'fixture-tackle.mp4', pick: 'fixture-catch.mp4',
  meshPoster: 'mesh.jpg', blockPoster: 'block.jpg', tacklePoster: 'tackle.jpg', pickPoster: 'catch.jpg',
}));
afterEach(cleanup);
beforeAll(()=>{Element.prototype.scrollIntoView??=vi.fn();});
let latest:Day;
function Live({initial}:{initial:Day}){
  const [day,set]=React.useState(initial);
  latest=day;
  return <Player day={day} change={set}/>;
}

describe('film question with media available (working control)',()=>{
  it('records an answer, then keeps coach feedback and acknowledgment after review',async()=>{
    const user=userEvent.setup();
    const day=freshDay();
    const q=checkFor(lesson(day).rep,lesson(day).level);
    const {unmount}=render(<Live initial={day}/>);
    expect(screen.getByRole('heading',{name:q.question})).toBeInTheDocument();
    await user.click(screen.getByRole('button',{name:q.answers[1]}));
    expect(lesson(latest).attempts).toHaveLength(1);
    expect(screen.getByText('Answer saved for Coach Rivera.')).toBeVisible();
    const reviewed=coach(latest,lesson(latest).edition,'Good look. Find the linebacker first.',false);
    unmount();
    render(<Live initial={reviewed}/>);
    expect(screen.getByText('Good look. Find the linebacker first.')).toBeInTheDocument();
    await user.click(screen.getByRole('button',{name:'I’ve read this'}));
    expect(lesson(latest).read).toBe(true);
    expect(lesson(latest).feedback).toBe('Good look. Find the linebacker first.');
  });
});
