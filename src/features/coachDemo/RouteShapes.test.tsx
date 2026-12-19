// @vitest-environment jsdom
import React from 'react';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach,expect,it} from 'vitest';
import {confirmProgression} from '../../football-core/checksV4';
import {
  assignRoute,flipPlay,routeOf,setAlignmentAxis,templatePoints,wrongRouteSide,
} from '../../football-core/playEditsV4';
import {ROUTES} from '../../football-core/routes';
import type {RouteId} from '../../football-core/types';
import {plays} from './catalog';
import {practicePlay} from './rehearsal';
import {DraftRouteControls} from './DraftRouteControls';

afterEach(cleanup);
const base=practicePlay(plays.find(c=>c.id==='slant-flat')!)!;
const x=base.players.find(p=>p.role==='X')!.id;
const button=(name:string)=>screen.getByRole('button',{name});
function show(initial=base){
  let play=initial;
  const controls=()=> <DraftRouteControls play={play} id={x} edit={change=>{
    play=change(play);
    view.rerender(controls());
  }}/>;
  const view=render(controls());
  return ()=>play;
}

it.each(['left','right'] as const)('draws the actual route angles for a receiver on the %s',side=>{
  const play=side==='left'?base:flipPlay(base);
  const view=show(play);
  fireEvent.click(screen.getByText('More route shapes'));
  for(const id of Object.keys(ROUTES) as RouteId[]){
    const depth=id==='hitch'?7:ROUTES[id].defaultDepth;
    const choice=button(ROUTES[id].name+' '+depth+' yd');
    const image=choice.querySelector('svg')!;
    expect(image).toHaveAttribute('aria-hidden','true');
    const [origin,...vertices]=image.querySelector('polyline')!.getAttribute('points')!
      .split(' ').map(pair=>pair.split(',').map(Number));
    fireEvent.click(choice);
    const points=routeOf(view(),x)!.points;
    expect(points).toEqual(templatePoints(id,side,depth));
    expect(vertices).toHaveLength(points.length);
    const scale=(origin[1]-vertices[0][1])/points[0].y;
    expect(scale).toBeGreaterThan(0);
    points.forEach((pt,i)=>{
      expect(vertices[i][0]-origin[0]).toBeCloseTo(pt.x*scale);
      expect(origin[1]-vertices[i][1]).toBeCloseTo(pt.y*scale);
    });
    expect(choice).toHaveAttribute('aria-pressed','true');
  }
});

it('keeps unchanged reads, then rechecks depth edits made by keyboard or half-yard control',async()=>{
  const user=userEvent.setup();
  const called=confirmProgression(assignRoute(base,x,'post',10),[x]);
  const current=show(called);
  expect(button('Set depth to 5 yd')).toBeDisabled();
  fireEvent.click(button('Set depth to 10 yd'));
  expect(current()).toBe(called);
  button('Set depth to 12 yd').focus();
  await user.keyboard('{Enter}');
  expect(routeOf(current(),x)?.template).toMatchObject({routeId:'post',depth:12});
  expect(current().read).toEqual([]);
  expect(screen.getByLabelText('Depth (yd)')).toHaveValue(12);
  fireEvent.click(button('Deepen route half a yard'));
  expect(routeOf(current(),x)?.template?.depth).toBe(12.5);
  expect(button('Set depth to 12 yd')).toHaveAttribute('aria-pressed','false');
});

it.each(['Reapply on this side','Slant 6 yd'])('repairs only the stale route after a player crosses the ball using %s',name=>{
  const moved=setAlignmentAxis(base,x,'x',10);
  const current=show(moved);
  expect(wrongRouteSide(moved,routeOf(moved,x)!)).toBe(true);
  expect(button('Slant 6 yd')).toHaveAttribute('aria-pressed','false');
  fireEvent.click(button(name));
  expect(routeOf(current(),x)?.points).toEqual(templatePoints('slant','right',6));
  expect(screen.queryByRole('button',{name:'Reapply on this side'})).toBeNull();
  expect(current().assignments.filter(a=>a.playerId!==x)).toEqual(moved.assignments.filter(a=>a.playerId!==x));
  expect(current().read).toEqual([]);
});
