import React from 'react';
import {cleanup, fireEvent, render, screen} from '@testing-library/react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {buildFiveStudy} from '../../../../football-core/fiveBuilder';
import {resolveLivePlay} from '../../../../football-core/livePlay';
import {prepareFive} from '../../../coachDemo/FiveSetup';
import {RehearsalDialog} from '../RehearsalDialog';
import {checks,readPrompt} from '../scene/fiveGaze';
import type {FieldSceneProps} from '../scene/FieldScene';

vi.mock('../scene/FieldScene',()=>({
  default:(props:FieldSceneProps)=><button data-time={props.time} data-selected={props.selected} onClick={props.onReady}>Field ready</button>,
}));
afterEach(()=>{cleanup();localStorage.clear();sessionStorage.clear();});
const order=['TE','Z','H','X','RB'];
const config={id:'hank',profile:'hs-11@1',look:'cover-2',hash:'middle'} as const;
const button=(name:string)=>screen.getByRole('button',{name});
const click=(name:string)=>fireEvent.click(button(name));
const call=()=>screen.getByTestId('live-call').textContent;

describe('timed QB checks in the same rehearsal',()=>{
  it('cycles only the observed reads across 2D and 3D and leaves selection and approval alone',async()=>{
    const {play}=buildFiveStudy({...config,approveHankRelease:true,approveBoundary:true,order});
    const model=resolveLivePlay(play);
    const steps=checks(model)!;
    expect(steps.length).toBeGreaterThan(1);
    const selected=play.players.find(p=>p.role==='LG')!.id;
    const onPin=vi.fn(),initial=JSON.stringify(play);
    const {container}=render(<RehearsalDialog context="Staff" simple play={play} initialPlayer={selected}
      onClose={vi.fn()} onPin={onPin}/>);
    const stage=container.querySelector('.ccr-stage')!;
    const check=(i:number)=>{
      expect(Number(stage.getAttribute('data-time'))).toBeCloseTo(steps[i].at,6);
      expect(stage.getAttribute('data-selected')).toBe(selected);
      expect(call()).toBe(readPrompt(play,model,steps[i].at)?.label);
    };
    click('Next QB read');check(0);
    click('3D');
    const field=await screen.findByRole('button',{name:'Field ready'});
    fireEvent.click(field);check(0);
    click('Next QB read');check(1);
    expect(field.getAttribute('data-selected')).toBe(selected);
    expect(Number(field.getAttribute('data-time'))).toBeCloseTo(steps[1].at,6);
    click('2D');check(1);
    for(let i=2;i<steps.length;i++){click('Next QB read');check(i);}
    click('First QB read');check(0);
    expect(JSON.stringify(play)).toEqual(initial);
    expect(onPin).not.toHaveBeenCalled();
  });
  it('keeps a confirmed pressure exercise staff only after a change of mode',()=>{
    const p=prepareFive({...config,look:'cover-3'},'SAM',order,true);
    expect(p.holds).toEqual([]);
    render(<RehearsalDialog context="Staff" simple play={p.play!} onClose={vi.fn()} onPin={vi.fn()}/>);
    for(const mode of ['Explore','Teach','Explore']){
      click(mode);
      expect(screen.queryByRole('button',{name:'Prepare lesson'})).toBeNull();
      expect(screen.getByText(/Blitz example · Staff only/)).toBeVisible();
    }
  });
});