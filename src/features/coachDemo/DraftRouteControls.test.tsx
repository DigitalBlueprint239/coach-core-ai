// @vitest-environment jsdom
import React from 'react';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach,expect,it} from 'vitest';
import {confirmProgression,inspectPlayV4} from '../../football-core/checksV4';
import {flipPlay,routeOf,setRoutePoints} from '../../football-core/playEditsV4';
import {LIMITS} from '../../football-core/playDocumentV4';
import {plays} from './catalog';
import {practicePlay} from './rehearsal';
import {DraftRouteControls} from './DraftRouteControls';

afterEach(cleanup);
const base=practicePlay(plays.find(c=>c.id==='slant-flat')!)!;
const x=base.players.find(p=>p.role==='X')!.id;
function open(start=base){
  let play=start;
  const controls=()=> <DraftRouteControls play={play} id={x} edit={change=>{
    play=change(play);
    view.rerender(controls());
  }}/>;
  const view=render(controls());
  fireEvent.click(screen.getByText(/^Custom route/));
  return ()=>play;
}
const button=(name:string)=>screen.getByRole('button',{name});

it('adds and moves a custom point by keyboard, requests a new read and restores a standard route',async()=>{
  const user=userEvent.setup();
  const current=open(confirmProgression(base,[x]));
  button('Add route point').focus();
  await user.keyboard('{Enter}');
  expect(routeOf(current(),x)?.points).toHaveLength(3);
  expect(current().read).toEqual([]);
  expect(inspectPlayV4(current()).qb.kind).toBe('review');
  expect(routeOf(current(),x)?.template).toBeUndefined();
  expect(screen.getByLabelText('Route point')).toHaveValue('2');
  fireEvent.change(screen.getByLabelText('Route point'),{target:{value:'0'}});
  fireEvent.click(button('Move point left half a yard'));
  expect(routeOf(current(),x)?.points[0].x).toBe(-.5);
  expect(routeOf(flipPlay(current()),x)?.points[0].x).toBe(.5);
  expect(routeOf(flipPlay(flipPlay(current())),x)).toEqual(routeOf(current(),x));
  fireEvent.click(button('Remove last point'));
  expect(routeOf(current(),x)?.points).toHaveLength(2);
  fireEvent.click(button('Slant 6 yd'));
  expect(routeOf(current(),x)?.template?.routeId).toBe('slant');
  expect(current().read).toEqual([]);
});

it('leaves the drawing untouched at the sideline and explains a blocked extension',()=>{
  const start=setRoutePoints(base,x,[{x:-7,y:1}]);
  const current=open(start);
  fireEvent.click(button('Add route point'));
  expect(current()).toBe(start);
  expect(screen.getByText(/cross the sideline/)).toBeVisible();
  expect(button('Remove last point')).toBeDisabled();
  fireEvent.click(button('Slant 6 yd'));
  expect(screen.queryByText(/cross the sideline/)).toBeNull();
});

it('blocks a zero-length segment and caps extensions at the document limit',()=>{
  const start=setRoutePoints(base,x,Array.from({length:LIMITS.routePoints},(_,i)=>({x:0,y:(i+1)/2})));
  const current=open(start);
  expect(button('Add route point')).toBeDisabled();
  fireEvent.click(button('Move point back half a yard'));
  expect(current()).toBe(start);
  expect(screen.getByText(/Leave space/)).toBeVisible();
});
