import React,{useState} from 'react';
import {afterEach,describe,it,expect} from 'vitest';
import {cleanup,render,screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {designCustomRun} from '../../football-core/customRun';
import {newGapPlay} from '../../football-core/gapPlays';
import {flipPlay} from '../../football-core/playEditsV4';
import {CustomRunJobs} from './CustomRunJobs';

function Editor(){
  const [play,edit]=useState(()=>designCustomRun(newGapPlay('power'),'power'));
  return <>
    <button onClick={()=>edit(flipPlay)}>Flip</button>
    <CustomRunJobs play={play} edit={edit}/>
  </>;
}

afterEach(cleanup);
describe('Run assignments',()=>{
  it('keeps the climber and landmark tied to the active call on a flip',async()=>{
    const user=userEvent.setup();
    render(<Editor/>);
    const field=(name:string)=>screen.getByRole('combobox',{name});
    await user.selectOptions(field('Blocking call'),'counter');
    expect(screen.getByRole('status')).toHaveTextContent('LG kicks DE-S. FB wraps to MIKE.');
    await user.selectOptions(field('Climb to WILL'),'RG');
    await user.selectOptions(field('RB landmark'),'hip');
    await user.selectOptions(field('RB depth'),'7');
    await user.click(screen.getByRole('button',{name:'Flip'}));
    expect(screen.getByRole('status')).toHaveTextContent('RG kicks DE-S. FB wraps to MIKE.');
    expect(screen.getByRole('status')).toHaveTextContent('LT takes over as LG climbs to WILL.');
    expect(field('Climb to WILL')).toHaveValue('LG');
    expect(field('RB landmark')).toHaveValue('hip');
    expect(field('RB depth')).toHaveValue('7');
    await user.selectOptions(field('Blocking call'),'iso');
    expect(screen.getByRole('status')).toHaveTextContent('RG takes over as C climbs to WILL.');
  });
});
