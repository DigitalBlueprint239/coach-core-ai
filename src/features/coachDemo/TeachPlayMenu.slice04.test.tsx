// @vitest-environment jsdom
import React from 'react';
import {cleanup,render,screen,within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {TeachPlayMenu} from './TeachPlayMenu';
import {CoachHome} from './CoachHome';
import {freshDay} from './practice';

afterEach(cleanup);

describe('Slice 04 · Teach a play approval wording, Practice jump & search recovery',()=>{
  it('clarifies the real Practice path for both the read and the handoff',()=>{
    render(<TeachPlayMenu viewer="Coach" onOpen={vi.fn()} onOpenPractice={vi.fn()}/>);
    const region = screen.getByRole('region',{name:'Teach a play'});
    expect(region.textContent).toMatch(/Run in 3D.*read or handoff.*Prepare lesson.*Add moment to practice.*Approve lesson for/i);
    expect(region.textContent).toMatch(/Add moment to practice/i);
    expect(region.textContent).not.toMatch(/open Practice and choose .Approve lesson for. a named player/i);
  });

  it('exposes direct Open Practice jump for Coach without adding buttons inside the 7-example list or approval CTAs',async()=>{
    const user = userEvent.setup();
    const openPractice = vi.fn();
    render(<CoachHome day={freshDay()} replies={2} practice={openPractice} roster={vi.fn()} review={vi.fn()} teach={vi.fn()}/>);
    const region = screen.getByRole('region',{name:'Teach a play'});
    const list = within(region).getByRole('list',{name:'Teaching examples'});
    expect(within(list).getAllByRole('button')).toHaveLength(7);
    expect(within(region).queryByRole('button',{name:/approve|send|publish/i})).toBeNull();

    const jump = within(region).getByRole('button',{name:/Open Practice/i});
    await user.click(jump);
    expect(openPractice).toHaveBeenCalledTimes(1);
  });

  it('provides explicit Clear search recovery when search matches 0 examples',async()=>{
    const user = userEvent.setup();
    render(<TeachPlayMenu viewer="Coach" onOpen={vi.fn()} onOpenPractice={vi.fn()}/>);
    const search = screen.getByRole('searchbox',{name:'Find a teaching example'});
    await user.type(search,'zzzx');
    expect(screen.queryByRole('list',{name:'Teaching examples'})).toBeNull();
    const clearBtn = screen.getByRole('button',{name:/Clear search/i});
    await user.click(clearBtn);
    expect(search).toHaveFocus();
    expect(within(screen.getByRole('list',{name:'Teaching examples'})).getAllByRole('button')).toHaveLength(7);
  });
});
