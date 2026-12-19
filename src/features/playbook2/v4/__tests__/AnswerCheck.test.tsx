import React from 'react';
import {cleanup,render,screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {AnswerCheck} from '../AnswerCheck';

afterEach(cleanup);

describe('AnswerCheck guards',()=>{
  it('works normally and keeps a retry (working control)',async()=>{
    const user=userEvent.setup();
    const onFocus=vi.fn();
    render(<AnswerCheck nodeId="n1" question="Who does the RB read?" answer="The backside end" onFocus={onFocus}/>);
    await user.type(screen.getByRole('textbox',{name:'Your answer'}),'end');
    await user.click(screen.getByRole('button',{name:'Check'}));
    expect(screen.getByRole('status')).toHaveTextContent('Compare your answer · The backside end');
    await user.click(screen.getByRole('button',{name:'Try again'}));
    expect(screen.getByRole('textbox',{name:'Your answer'})).toHaveValue('');
  });
  it('does not accept an answer when the question is missing',()=>{
    const onFocus=vi.fn();
    render(<AnswerCheck nodeId="n1" question="  " answer="The backside end" onFocus={onFocus}/>);
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button',{name:'Check'})).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(/No question is attached/);
    expect(onFocus).not.toHaveBeenCalled();
  });
  it('does not reveal an empty comparison when the coach answer is missing',async()=>{
    const user=userEvent.setup();
    render(<AnswerCheck nodeId="n1" question="Who does the RB read?" answer=""/>);
    expect(screen.queryByRole('button',{name:'Check'})).toBeNull();
    expect(screen.queryByText(/Compare your answer/)).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(/coach has not added the answer/i);
    expect(screen.queryByRole('textbox')).toBeNull();
    await user.keyboard('{Enter}');
    expect(screen.queryByText(/Compare your answer/)).toBeNull();
  });
});
