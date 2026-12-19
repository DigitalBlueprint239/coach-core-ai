import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { plays } from '../../../coachDemo/catalog';
import { practicePlay } from '../../../coachDemo/rehearsal';
import { flipPlay } from '../../../../football-core/playEditsV4';
import { type PlayDocV4 } from '../../../../football-core/playDocumentV4';
import { motionIssues, motionPosition, setPreSnapMove } from '../../../../football-core/preSnapPath';
import { resolveRehearsal, newZoneRehearsal } from '../../../../football-core/zoneRehearsal';
import { resolveLivePlay } from '../../../../football-core/livePlay';
import { teachingMotion } from '../../../../football-core/teachingMotion';
import { buildTimeline, positionsAt } from '../../../../football-core/timelineV4';
import { gaitPlan } from '../scene/gaitPlan';
import { readInstall } from '../useInstall';
import { confirmProgression } from '../../../../football-core/checksV4';
import { withPerimeter } from '../../../../football-core/perimeter';
import { RehearsalDialog } from '../RehearsalDialog';
import type { FieldSceneProps } from '../scene/FieldScene';

// jsdom has no GPU. Assert the actual positions and clock delivered to WebGL.
vi.mock('../scene/FieldScene',()=>({
  default: ({positions,time,onReady}:FieldSceneProps) =>
    <button data-coordinates={JSON.stringify(positions)} data-clock={time} onClick={onReady}>Scene ready</button>,
}));

afterEach(()=>{sessionStorage.clear();localStorage.clear();});
const slot = (p:PlayDocV4,role:string) => p.players.find(a=>a.role===role)!;
function draft(zone:boolean) {
  if(!zone) return practicePlay(plays.find(c=>c.id==='slant-flat')!)!;
  const play=withPerimeter(newZoneRehearsal('team'));
  for(const id of ['center-to-mike','backside-tackle-to-will','unblocked-by-design']){
    const state=readInstall(play);
    const gate=state.check.findings.find(f=>f.optionIds?.includes(id))!;
    expect(state.answer(gate,gate.options![gate.optionIds!.indexOf(id)])).toBe(true);
  }
  return readInstall(play).projected;
}
// A change in timing requires an explicit staff reconfirmation of the read.
function confirm(play:PlayDocV4){
  return play.concept?.id==='inside-zone@1' ? play : confirmProgression(play,[slot(play,'Z').id,slot(play,'Y').id]);
}
function moving(play:PlayDocV4) {
  const jet=setPreSnapMove(play,slot(play,'Y').id,{kind:'jet',direction:'right',duration:3,width:18});
  return confirm(setPreSnapMove(jet,slot(play,'H').id,{kind:'shift',direction:'left',duration:1,width:3,settle:4}));
}

describe('Motion and a shift on the snap-relative rehearsal clock',()=>{
  it.each([false,true])('moves only the assigned slots, mirrored through the snap and the whistle (zone = %s)',zone=>{
    const base=draft(zone);
    const play=moving(base);
    expect(motionIssues(play)).toEqual([]);
    const h=slot(play,'H'),y=slot(play,'Y');
    const mirror=flipPlay(play);
    const mirrored=resolveLivePlay(mirror);
    const stored=buildTimeline(play);
    const live=resolveLivePlay(play);
    const board=resolveRehearsal(play);
    const ordinary=resolveLivePlay(confirm(base));
    expect(ordinary.finish,'staff install').toBeDefined();
    expect(live.finish,'staff install with motion').toBeDefined();
    expect(live.preSnap?.start).toBe(-5);
    expect(live.sample(-5).positions[h.id].x).toBeCloseTo(h.at.x+3);
    expect(live.sample(-3.5).positions[h.id]).toEqual(h.at);
    expect(live.sample(-4).positions[y.id].x).toBeCloseTo(y.at.x-18);
    for(const t of [-5,-4.5,-4,-3,-2.6,-1.75,-.001]){
      const frame=live.sample(t);
      const teaching=teachingMotion(play,live,t,true);
      expect(Object.keys(teaching.defense)).toHaveLength(11);
      expect(Object.keys(frame.positions)).toHaveLength(11);
      expect(teaching.contacts).toHaveLength(0);
      expect(teaching.football?.phase).toBe('set');
      if (zone) expect(teachingMotion(mirror,mirrored,t,true).football?.exchangeSide)
        .toBe(-teaching.football!.exchangeSide);
      expect(frame.ball).toEqual(live.sample(-5).ball);
      for(const player of play.players){
        const p=frame.positions[player.id];
        expect(p).toEqual(motionPosition(play,player.id,t)??player.at);
        expect(board.sample(t).positions[player.id]).toEqual(p);
      }
      for(const id of [y.id,h.id]){
        const p=frame.positions[id];
        expect(positionsAt(stored,t)[id]).toEqual(p);
        expect(mirrored.sample(t).positions[id].x).toBeCloseTo(-p.x);
        expect(mirrored.sample(t).positions[id].y).toBeCloseTo(p.y);
      }
    }
    expect(live.sample(-1.7).headings[y.id]).toBeCloseTo(Math.PI/2);
    expect(mirrored.sample(-1.7).headings[y.id]).toBeCloseTo(-Math.PI/2);
    expect(live.duration).toBe(ordinary.duration);
    for(const t of [0,.1,.86,1.5,live.duration])expect(live.sample(t)).toEqual(ordinary.sample(t));
    const feet=gaitPlan(play,true,live).offense.get(y.id)!;
    const strides=Array.from({length:26},(_,i)=>feet(-2.8+i*.1));
    expect(strides.some(f=>!f.left.planted)).toBe(true);
    expect(strides.some(f=>!f.right.planted)).toBe(true);
    expect(feet(-2.8)).toEqual(strides[0]);
  });

  it('scrubs, projects to 3D and restarts from the shift without changing an explicit pinned time',async()=>{
    const play=moving(draft(false));
    const slider=()=>screen.getByLabelText('Rehearsal time') as HTMLInputElement;
    const click=(name:string)=>fireEvent.click(screen.getByRole('button',{name}));
    const view=render(<RehearsalDialog context="Staff rehearsal" play={play} onClose={vi.fn()} />);
    expect(slider().valueAsNumber).toBe(-5);
    expect(slider().min).toBe('-5');
    expect(view.container.querySelectorAll('[data-motion]')).toHaveLength(2);
    click('Next checkpoint');
    expect(slider().valueAsNumber).toBe(-4);
    fireEvent.change(slider(),{target:{value:'-2.25'}});
    click('3D');
    const scene=await screen.findByText('Scene ready');
    expect(scene).toHaveAttribute('data-clock','-2.25');
    expect(JSON.parse(scene.getAttribute('data-coordinates')!)).toEqual(resolveLivePlay(play).sample(-2.25).positions);
    fireEvent.click(scene);
    click('2D');
    expect(slider().valueAsNumber).toBe(-2.25);
    click('Go to snap');
    expect(slider().valueAsNumber).toBe(0);
    expect(view.container.querySelectorAll('[data-motion]')).toHaveLength(0);
    click('Play from start');
    expect(slider().valueAsNumber).toBe(-5);
    click('Pause rehearsal');
    view.unmount();
    render(<RehearsalDialog context="Staff rehearsal" play={play} initialTime={0} onClose={vi.fn()} />);
    expect(slider().valueAsNumber).toBe(0);
  });
});
