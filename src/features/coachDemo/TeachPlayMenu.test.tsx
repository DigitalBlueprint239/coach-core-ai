import React from 'react';
import {cleanup,render,screen,within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {TeachPlayMenu} from './TeachPlayMenu';
import {PREVIEW_COPY} from './teachCopy';

afterEach(cleanup);

describe('Teach a play menu',()=>{
  it('opens a single entry with seven examples and sends only a classroom intent',async()=>{
    const user=userEvent.setup();
    const open=vi.fn();
    render(<TeachPlayMenu viewer="Coach" onOpen={open}/>);
    const region=screen.getByRole('region',{name:'Teach a play'});
    const list=within(region).getByRole('list',{name:'Teaching examples'});
    expect(within(list).getAllByRole('button')).toHaveLength(7);
    expect(within(region).getAllByText('Draft — Coach Verify')).toHaveLength(1);
    expect(within(list).getAllByText('Classroom only')).toHaveLength(2);
    expect(within(list).getAllByText('Lesson via Practice')).toHaveLength(5);
    expect(within(list).queryByText('Classroom')).toBeNull();
    for(const row of within(list).getAllByRole('button'))expect(row).toHaveAccessibleDescription('Draft — Coach Verify');
    expect(within(region).queryByRole('button',{name:/approve|send|publish/i})).toBeNull();
    await user.click(within(list).getByRole('button',{name:/Teach Inside Zone/}));
    expect(open).toHaveBeenCalledWith('inside-zone','classroom');
  });
  it('filters by search and explains a Playbook play that is not a teaching example',async()=>{
    const user=userEvent.setup();
    render(<TeachPlayMenu viewer="Coach" onOpen={vi.fn()}/>);
    const search=screen.getByRole('searchbox',{name:'Find a teaching example'});
    await user.type(search,'punt');
    expect(within(screen.getByRole('list',{name:'Teaching examples'})).getAllByRole('button')).toHaveLength(2);
    await user.clear(search);
    await user.type(search,'Power Pass');
    expect(screen.queryByRole('list',{name:'Teaching examples'})).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(/Power Pass.*not one of the seven teaching examples/);
  });
  it('states where publishing happens',()=>{
    render(<TeachPlayMenu viewer="Coach" onOpen={vi.fn()}/>);
    expect(screen.getByText(PREVIEW_COPY.publishRule)).toBeInTheDocument();
    expect(PREVIEW_COPY.previewButton('Jordan Ellis')).toBe('Preview what Jordan Ellis will see (not sent)');
    expect(PREVIEW_COPY.previewButton()).toBe('Preview (not sent)');
    expect(PREVIEW_COPY.publishButton('Jordan Ellis')).toBe('Approve lesson for Jordan Ellis');
  });
  it.each([['Coordinator','Propose Slant Flat'],['Assistant','Walk through Slant Flat']] as const)(
    'keeps %s actions in the classroom',async(viewer,title)=>{
      const open=vi.fn();
      render(<TeachPlayMenu viewer={viewer} onOpen={open}/>);
      await userEvent.setup().click(screen.getByRole('button',{name:new RegExp(title)}));
      expect(open).toHaveBeenCalledWith('slant-flat','classroom');
      expect(screen.queryByRole('button',{name:/approve|send|publish/i})).toBeNull();
    });
  it('renders nothing for players or families',()=>{
    const {container}=render(<TeachPlayMenu viewer="Player" onOpen={vi.fn()}/>);
    expect(container).toBeEmptyDOMElement();
  });
});
