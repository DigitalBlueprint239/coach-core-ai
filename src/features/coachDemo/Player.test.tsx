import React from 'react';
import {cleanup, render, screen, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {Player} from './Player';
import {freshDay,type Day} from './practice';
import {checkFor, topics} from './lessonTopics';
import {answer,coach,issue,lesson} from './training';

// Exercise the licensed-clip UI without embedding any film or making network requests.
vi.mock('./filmAssets', () => ({
  handoff: 'fixture-handoff.mp4', block: 'fixture-block.mp4',
  tackle: 'fixture-tackle.mp4', pick: 'fixture-catch.mp4',
  meshPoster: 'mesh.jpg', blockPoster: 'block.jpg', tacklePoster: 'tackle.jpg', pickPoster: 'catch.jpg',
}));

const show=(day:Day)=>render(<Player day={day} change={vi.fn()} moveOn={vi.fn()}/>);
function PracticePlayer({initial}: {initial:Day}){
  const [day,change]=React.useState(initial);
  return <Player day={day} change={change} moveOn={vi.fn()}/>;
}
afterEach(cleanup);

describe('player film room',()=>{
  it.each(['handoff','block','tackle','catch'] as const)('keeps the %s explanation out of the initial view while offering a description',rep=>{
    const day=issue(freshDay(),rep,'Varsity','individual',0);
    const q=checkFor(rep,'Varsity');
    const {container}=show(day);
    const video=container.querySelector('video')!;
    const heading=screen.getByRole('heading',{name:q.question});
    expect(heading.compareDocumentPosition(video)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(video).not.toHaveAttribute('poster');
    expect(video).toHaveAccessibleDescription('Read clip description');
    const alternative=screen.getByText('Read clip description').closest('details')!;
    expect(alternative).not.toHaveAttribute('open');
    expect(alternative.querySelector('p')!.textContent).toBeTruthy();
    expect(container.textContent).not.toContain(topics[rep].why);
    expect(within(screen.getByRole('group',{name:q.question})).getAllByRole('button')).toHaveLength(3);
    expect(screen.getByRole('link',{name:'DVIDS footage'})).toHaveAttribute('href',expect.stringContaining('https://www.dvidshub.net/'));
  });
  it('offers a slow retry on a missed read, followed by the explanation after correction',()=>{
    const miss=answer(freshDay(),1,0);
    const {unmount}=show(miss);
    expect(screen.getByRole('button',{name:'Watch again at half speed'})).toBeEnabled();
    expect(screen.queryByText(topics.handoff.why)).toBeNull();
    expect(screen.getByText('Answer saved for Coach Rivera.')).toBeVisible();
    unmount();
    show(answer(miss,1,1));
    expect(screen.queryByRole('button',{name:'Watch again at half speed'})).toBeNull();
    expect(screen.getByText(topics.handoff.why)).toBeVisible();
    expect(screen.getByText('Answer saved for Coach Rivera.').closest('[role="status"]')).toHaveTextContent('Correct · Attempt 2');
  });
  it('offers three direct help choices even before answering and lets the player withdraw a request',async()=>{
    const user=userEvent.setup();
    render(<PracticePlayer initial={freshDay()}/>);
    const help=within(screen.getByRole('group',{name:'Ask for help'}));
    expect(help.getAllByRole('button',{pressed:false})).toHaveLength(3);
    expect(screen.queryByText('Answer saved for Coach Rivera.')).toBeNull();
    const slow=help.getByRole('button',{name:'Can we slow it down?'});
    await user.click(slow);
    expect(slow).toHaveAttribute('aria-pressed','true');
    expect(help.getByRole('status')).toHaveTextContent('Coach Rivera can see your question.');
    await user.keyboard('{Enter}');
    expect(slow).toHaveAttribute('aria-pressed','false');
    expect(screen.queryByRole('button',{name:'See the coach’s review queue'})).toBeNull();
  });
  it('puts help before optional confidence and keeps the answer when changing or undoing a question',async()=>{
    const user=userEvent.setup();
    render(<PracticePlayer initial={answer(freshDay(),1,1)}/>);
    const group=screen.getByRole('group',{name:'Ask for help'});
    const confidence=screen.getByRole('group',{name:/How does it feel.*optional/i});
    expect(group.compareDocumentPosition(confidence)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const help=within(group);
    await user.click(help.getByRole('button',{name:'Can we slow it down?'}));
    const practice=help.getByRole('button',{name:'Can you show me at practice?'});
    await user.click(practice);
    expect(help.getAllByRole('button',{pressed:true})).toEqual([practice]);
    await user.click(help.getByRole('button',{name:'Undo question'}));
    expect(practice).toHaveFocus();
    expect(help.queryByRole('button',{pressed:true})).toBeNull();
    expect(screen.queryByText('Coach Rivera can see your question.')).toBeNull();
    expect(screen.getByRole('button',{name:'The running back',pressed:true})).toBeVisible();
    expect(screen.getByText('Answer saved for Coach Rivera.')).toBeVisible();
    expect(within(confidence).queryByRole('button',{pressed:true})).toBeNull();
  });
  it('uses the marked feedback moment in preference to the original assignment moment',()=>{
    const first=issue(freshDay(),'handoff','Varsity','individual',0);
    const {unmount}=show(first);
    expect(screen.getByRole('button',{name:/Coach’s replay · Present/})).toBeEnabled();
    unmount();
    const n=lesson(first).edition;
    const reviewed=coach(answer(first,n,0),n,'Look at the separation.',false,2);
    show(reviewed);
    expect(screen.queryByRole('button',{name:/Coach’s replay · Present/})).toBeNull();
    expect(screen.getByRole('button',{name:/Coach’s replay · Exit/})).toBeEnabled();
    expect(screen.getByRole('button',{name:'I’ve read this'})).toBeEnabled();
    expect(screen.queryByRole('group',{name:'Ask for help'})).toBeNull();
  });
});
