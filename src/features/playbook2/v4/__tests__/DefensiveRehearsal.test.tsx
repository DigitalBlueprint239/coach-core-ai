import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { plays } from '../../../coachDemo/catalog';
import { practicePlay } from '../../../coachDemo/rehearsal';
import { flipPlay } from '../../../../football-core/playEditsV4';
import type { PlayDocV4 } from '../../../../football-core/playDocumentV4';
import { setPreSnapMove } from '../../../../football-core/preSnapPath';
import { planReaction, reactionOptions } from '../../../../football-core/reactionPlan';
import { resolveRehearsal, newZoneRehearsal } from '../../../../football-core/zoneRehearsal';
import { resolveLivePlay } from '../../../../football-core/livePlay';
import { teachingMotion } from '../../../../football-core/teachingMotion';
import { buildTimeline } from '../../../../football-core/timelineV4';
import { confirmProgression } from '../../../../football-core/checksV4';
import { withPerimeter } from '../../../../football-core/perimeter';
import { sx, sy } from '../../field/geometry';
import { gaitPlan } from '../scene/gaitPlan';
import { makeTrails } from '../scene/annotations';
import type { Frame } from '../scene/space';
import { readInstall } from '../useInstall';
import { RehearsalDialog } from '../RehearsalDialog';
import { FieldSheetV4 } from '../FieldSheetV4';
import { rolePhase } from '../executionStudy';
import type { FieldSceneProps } from '../scene/FieldScene';

// Capture the actual positions and clock passed across the WebGL boundary.
vi.mock('../scene/FieldScene',()=>({
  default: ({motion,time,onReady}:FieldSceneProps) =>
    <button data-coordinates={JSON.stringify(motion?.defense)} data-clock={time} onClick={onReady}>Scene ready</button>,
}));

afterEach(()=>{cleanup();sessionStorage.clear();localStorage.clear();});

function call(zone=false,trigger='Y') {
  const base=zone?withPerimeter(newZoneRehearsal('team')):practicePlay(plays.find(c=>c.id==='slant-flat')!)!;
  if(zone)for(const id of ['center-to-mike','backside-tackle-to-will','unblocked-by-design']){
    const install=readInstall(base);
    const gate=install.check.findings.find(f=>f.optionIds?.includes(id))!;
    expect(install.answer(gate,gate.options![gate.optionIds!.indexOf(id)])).toBe(true);
  }
  const slot=(role:string)=>base.players.find(p=>p.role===role)!.id;
  const jet=setPreSnapMove(zone?readInstall(base).projected:base,slot('Y'),{kind:'jet',direction:'right',duration:3,width:18});
  const play=setPreSnapMove(jet,slot('H'),{kind:'shift',direction:'left',duration:1,width:3,settle:4});
  const reaction=reactionOptions(play,slot(trigger)).find(c=>c.kind===(trigger==='H'?'rock':'bump'));
  expect(reaction).toBeDefined();
  const active={...play,reaction};
  return zone?active:confirmProgression(active,[slot('Z'),slot('Y')]);
}

const aligned=(play:PlayDocV4)=>Object.fromEntries(play.defense!.defenders.map(p=>[p.id,p.at]));
const marker=(play:PlayDocV4,id:string,time:number)=>{
  const p=planReaction(play).sample(time)[id];
  return 'translate('+sx(p.x)+' '+sy(p.y)+')';
};

describe('Defensive response in rehearsal',()=>{
  it.each([false,true])('mirrors the moving defenders, preserves all 22 and rejoins the installed play at the snap (zone=%s)',zone=>{
    const play=call(zone);
    const mirror=flipPlay(play);
    const plan=planReaction(play);
    const stored=buildTimeline(play);
    expect(stored.preSnap?.reaction?.status).toBe('ready');
    expect(structuredClone(stored).preSnap?.reaction?.trails).toEqual(plan.trails);
    const live=resolveLivePlay(play);
    const board=resolveRehearsal(play);
    const flipped=resolveLivePlay(mirror);
    expect(live.finish).toBeDefined();
    expect(flipped.preSnap?.reaction?.ids).toEqual(plan.ids);
    // A changed call clears the approved progression. Reconfirm the same
    // read for the control, so both reps can run through the whistle.
    const reset={...play,reaction:undefined};
    const held=zone?reset:confirmProgression(reset,['Z','Y'].map(role=>play.players.find(p=>p.role===role)!.id));
    const ordinary=resolveLivePlay(held);
    expect(ordinary.finish).toBeDefined();
    for(const t of [-5,-4.5,-3,-2.4,-1.5,-.001]){
      const expected=plan.sample(t);
      expect(Object.keys(expected)).toHaveLength(11);
      expect(Object.keys(live.sample(t).positions)).toHaveLength(11);
      expect(live.sample(t).positions).toEqual(ordinary.sample(t).positions);
      expect(live.sample(t).ball).toEqual(ordinary.sample(t).ball);
      expect(teachingMotion(play,board,t,true).defense).toEqual(expected);
      expect(teachingMotion(play,live,t,true).defense).toEqual(expected);
      const reflected=teachingMotion(mirror,flipped,t,true);
      for(const [id,p] of Object.entries(expected)){
        expect(reflected.defense[id].x).toBeCloseTo(-p.x);
        expect(reflected.defense[id].y).toBeCloseTo(p.y);
        if(!plan.ids.includes(id))expect(p).toEqual(aligned(play)[id]);
      }
    }
    const steps=gaitPlan(play,true,live);
    for(const id of plan.ids){
      expect(plan.sample(-2)[id]).not.toEqual(aligned(play)[id]);
      const feet=steps.defense.get(id)!;
      const strides=Array.from({length:29},(_,i)=>feet(-2.9+.1*i));
      expect(strides.some(f=>!f.left.planted||!f.right.planted)).toBe(true);
      expect(plan.sample(-.0001)[id].x).toBeCloseTo(aligned(play)[id].x,2);
    }
    for(const t of [0,.1,.86,1.5,live.duration]){
      expect(live.sample(t)).toEqual(ordinary.sample(t));
      expect(teachingMotion(play,live,t,true)).toEqual(teachingMotion(held,ordinary,t,true));
    }
  });

  it('follows the named shift and holds through the later jet, suppressing stale responses',()=>{
    const play=call(false,'H');
    const live=resolveLivePlay(play);
    const moving=teachingMotion(play,live,-4.5,true);
    expect(moving.defense).not.toEqual(aligned(play));
    expect(rolePhase(live,moving,-4.5,play.reaction!.defenderId,true)).toBe(planReaction(play).message);
    expect(rolePhase(live,moving,-1.5,play.reaction!.defenderId,true)).toBe('Set · Hold alignment');
    expect(teachingMotion(play,live,-1.5,true).defense).toEqual(aligned(play));
    const stale={...play,reaction:{...play.reaction!,defenderId:'missing'}};
    const invalid=resolveRehearsal(stale);
    expect(invalid.preSnap?.reaction?.status).toBe('blocked');
    expect(invalid.preSnap?.reaction?.trails).toEqual({});
    expect(teachingMotion(stale,invalid,-4.5,true).defense).toEqual(aligned(stale));
  });

  it('keeps defensive paths, snap landmarks and live spots consistent on a printed and playing sheet',()=>{
    const play=flipPlay(call());
    const {ids}=planReaction(play);
    const view=render(<FieldSheetV4 play={play} readOnly/>);
    const paths=()=>view.container.querySelectorAll('[data-reaction-path]');
    const spot=()=>view.container.querySelector('[data-defender-id="'+ids[0]+'"]');
    expect(paths()).toHaveLength(ids.length);
    expect(spot()).toHaveAttribute('transform',marker(play,ids[0],0));
    view.rerender(<FieldSheetV4 play={play} readOnly playbackTime={-2}/>);
    expect(spot()).toHaveAttribute('transform',marker(play,ids[0],-2));
    view.rerender(<FieldSheetV4 play={play} readOnly playbackTime={0}/>);
    expect(paths()).toHaveLength(0);
    expect(spot()).toHaveAttribute('transform',marker(play,ids[0],0));
  });

  it('draws isolated defensive paths on the 3D turf only before the snap',()=>{
    const play=call();
    const model=resolveLivePlay(play);
    const defense=new Set(planReaction(play).ids);
    const {mesh,update}=makeTrails();
    const frame:Frame={play,model,...model.sample(-2),paths:model.paths,time:-2,camera:'top',hidePaths:false,
      isolate:{offense:new Set(),defense,showBall:false}};
    update(frame);
    expect(mesh.count).toBeGreaterThan(0);
    update({...frame,hidePaths:true});
    expect(mesh.visible).toBe(false);
    update({...frame,time:0,...model.sample(0)});
    expect(mesh.count).toBe(0);
    mesh.dispose();
    mesh.geometry.dispose();
    mesh.material.dispose();
  });

  it('keeps defense aligned across the 2D and 3D handoff and removes paths at the snap',async()=>{
    const play=call();
    const plan=planReaction(play);
    const click=(name:string)=>fireEvent.click(screen.getByRole('button',{name}));
    const view=render(<RehearsalDialog context="Staff rehearsal" play={play} onClose={vi.fn()} />);
    expect(screen.getByText('Defense · '+plan.message)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Rehearsal time'),{target:{value:'-2.25'}});
    const spot=()=>view.container.querySelector('[data-defender-id="'+plan.ids[0]+'"]');
    expect(view.container.querySelectorAll('[data-reaction-path]')).toHaveLength(plan.ids.length);
    expect(spot()).toHaveAttribute('transform',marker(play,plan.ids[0],-2.25));
    click('3D');
    const scene=await screen.findByText('Scene ready');
    expect(scene).toHaveAttribute('data-clock','-2.25');
    expect(JSON.parse(scene.getAttribute('data-coordinates')!)).toEqual(plan.sample(-2.25));
    fireEvent.click(scene);
    click('2D');
    expect(spot()).toHaveAttribute('transform',marker(play,plan.ids[0],-2.25));
    click('Go to snap');
    expect(view.container.querySelectorAll('[data-reaction-path]')).toHaveLength(0);
    expect(spot()).toHaveAttribute('transform',marker(play,plan.ids[0],0));
  });
});
