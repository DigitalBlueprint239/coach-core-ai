// @vitest-environment jsdom
import React from 'react';
import {cleanup,fireEvent,render,screen,within} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import {plays} from '../../../coachDemo/catalog';
import {practicePlay} from '../../../coachDemo/rehearsal';
import {dlTechniques} from '../../../../football-core/dlTechniques';
import {setDefensiveFront} from '../../../../football-core/playEditsV4';
import {RehearsalDialog} from '../RehearsalDialog';
import type {FieldSceneProps} from '../scene/FieldScene';

vi.mock('../scene/FieldScene',()=>({
  default:({onReady,unitLabels,defenderFocus,time}:FieldSceneProps)=>
    <button type="button" onClick={onReady} data-labels={JSON.stringify(unitLabels)}
      data-defense={defenderFocus} data-clock={time}>Scene ready</button>,
}));
afterEach(()=>{cleanup();localStorage.clear();sessionStorage.clear();});
const play=practicePlay(plays.find(p=>p.id==='slant-flat')!)!;
const line=dlTechniques(play);
const toggle='DL techniques';
const button=(name:string)=>screen.getByRole('button',{name});
const click=(name:string)=>fireEvent.click(button(name));
const time=()=>screen.getByRole('slider',{name:'Rehearsal time'});
const fields=()=>screen.getAllByRole('group',{name:'Rehearsal field'});
const codes=(field:HTMLElement)=>Array.from(field.querySelectorAll('[data-technique]'),n=>n.getAttribute('data-technique')).sort();
function open(extra:Partial<React.ComponentProps<typeof RehearsalDialog>>={}){
  const onPin=vi.fn();
  render(<RehearsalDialog simple play={play} context="Team install" initialTime={0}
    staffControls={false} onPin={onPin} onClose={vi.fn()} {...extra}/>);
  click('Inspect');
  return onPin;
}

it('shows a coach the same snap technique in both views and keeps the read separate from a draft',async()=>{
  const before=JSON.stringify(play);
  const onPin=open();
  expect(button(toggle)).toHaveAttribute('aria-pressed','false');
  expect(codes(fields()[0])).toEqual([]);
  click(toggle);
  expect(codes(fields()[0])).toEqual(line.map(t=>t.code).sort());
  const target=line.find(t=>t.code==='3')!;
  const defender=within(fields()[0]).getByRole('button',{name:'Defender '+target.role+' · 3 · '+target.description});
  fireEvent.keyDown(defender,{key:'Enter'});
  expect(screen.getByRole('combobox',{name:'Inspect a player'})).toHaveValue('d/'+target.id);
  expect(document.querySelector('[data-snap-defender]')).toHaveTextContent('At the snap · 3 · '+target.description);
  click('3D');
  const scene=await screen.findByText('Scene ready');
  fireEvent.click(scene);
  expect(JSON.parse(scene.dataset.labels!)).toEqual(Object.fromEntries(line.map(t=>[t.id,t.code])));
  expect(scene).toHaveAttribute('data-defense',target.id);
  expect(scene).toHaveAttribute('data-clock','0');
  click('Clean view');
  expect(scene).not.toHaveAttribute('data-labels');
  click('Clean view');
  fireEvent.change(time(),{target:{value:'.7'}});
  expect(scene).not.toHaveAttribute('data-labels');
  click('2D');
  expect(time()).toHaveValue('0.7');
  expect(codes(fields()[0])).toEqual([]);
  expect(document.querySelector('[data-snap-defender]')).toHaveTextContent(target.description);
  click('View snap');
  expect(time()).toHaveValue('0');
  expect(codes(fields()[0])).toHaveLength(line.length);
  expect(onPin).not.toHaveBeenCalled();
  click('Add moment to practice');
  expect(onPin).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({defenderId:target.id,time:0}));
  expect(onPin.mock.calls[0][0]).not.toHaveProperty('techniques');
  expect(JSON.stringify(play)).toBe(before);
});

it('compares independently derived fronts and keeps a coach-selected revision untouched',()=>{
  const onPin=open();
  click(toggle);
  click('Compare');
  const front='34-base';
  fireEvent.change(screen.getByRole('combobox',{name:'Alternate coverage'}),{target:{value:'front/'+front}});
  const alternate=dlTechniques(setDefensiveFront(play,front));
  expect(codes(fields()[0])).toEqual(line.map(t=>t.code).sort());
  expect(codes(fields()[1])).toEqual(alternate.map(t=>t.code).sort());
  expect(codes(fields()[1])).toContain('0');
  click(toggle);
  expect(fields().map(codes)).toEqual([[],[]]);
  expect(onPin).not.toHaveBeenCalled();
});

it('never offers a private overlay on a read-only or revision-history view',()=>{
  for(const props of [{onPin:undefined},{newer:{...play,revision:play.revision+1}}]){
    open(props);
    expect(screen.queryByRole('button',{name:toggle})).toBeNull();
    expect(codes(fields()[0])).toEqual([]);
    cleanup();
  }
});
