import React from 'react';
import {cleanup,render,screen} from '@testing-library/react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {CoachHome} from './CoachHome';
import {freshDay} from './practice';

afterEach(cleanup);
const base={replies:2,practice:vi.fn(),roster:vi.fn(),review:vi.fn()};
const order=(a:Element,b:Element)=>!!(a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING);

describe('management-first Team home',()=>{
  it('keeps practice, attendance, follow-up and schedule as the primary content (working control)',()=>{
    render(<CoachHome day={freshDay()} {...base}/>);
    const practice=screen.getByRole('heading',{name:'Team practice'});
    const notice=screen.getByText(/Keep real player details out/);
    expect(order(notice,practice)).toBe(true);
    const attendance=screen.getByRole('heading',{name:'Attendance'});
    const follow=screen.getByRole('region',{name:'Team follow-up'});
    const schedule=screen.getByRole('region',{name:'Practice schedule'});
    expect(order(practice,attendance)&&order(attendance,follow)&&order(follow,schedule)).toBe(true);
    expect(screen.getByRole('button',{name:/Open practice plan/})).toBeInTheDocument();
    expect(screen.getByRole('button',{name:/Player replies/})).toHaveTextContent('2');
  });
  it('omits the Teach a play entry until a destination is wired',()=>{
    render(<CoachHome day={freshDay()} {...base}/>);
    expect(screen.queryByRole('region',{name:'Teach a play'})).toBeNull();
  });
  it('adds one Teach a play entry after the management sections',()=>{
    const teach=vi.fn();
    render(<CoachHome day={freshDay()} {...base} teach={teach}/>);
    const entries=screen.getAllByRole('region',{name:'Teach a play'});
    expect(entries).toHaveLength(1);
    expect(order(screen.getByRole('region',{name:'Practice schedule'}),entries[0])).toBe(true);
  });
});
