import React from 'react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {newGapPlay} from '../../../../football-core/gapPlays';
import {flipPlay,setDefense} from '../../../../football-core/playEditsV4';
import {resolveLivePlay} from '../../../../football-core/livePlay';
import {RehearsalDialog} from '../RehearsalDialog';
import {possession,rolePhase,scenarios,teachingModel} from '../executionStudy';
import {breakdown,isolate} from '../studio';
import {gaitPlan} from '../scene/gaitPlan';
import {preset} from '../scene/space';

afterEach(()=>{cleanup();localStorage.clear();sessionStorage.clear();});
const button=(name:string)=>screen.getByRole('button',{name});
const click=(name:string)=>fireEvent.click(button(name));
const calls=['counter','power','iso'] as const;

describe.each(calls)('%s gap run',kind=>{
  it('keeps both coverage examples and mirrored fits on one clock through the exchange and down',()=>{
    const original=newGapPlay(kind);
    for(const play of [original,flipPlay(setDefense(original,'cover-2'))]){
      const model=resolveLivePlay(play);
      const live=model.finish!;
      expect(live.kind).toBe('run');
      const study=teachingModel(play,model);
      expect(study.finish).toBeUndefined();
      expect(study.events.at(-1)?.label).toBe(kind==='iso'?'Press':'Wrap');
      expect(study.duration).toBeLessThan(live.contact);
      expect(study.sample(live.whistle)).toEqual(model.sample(study.duration));
      const {arrival,contact,whistle,qbId,targetId,ground}=live;
      for(const m of [model,study]){
        expect(possession(m,arrival-.01).holder).toBe(qbId);
        expect(possession(m,arrival)).toEqual({phase:'Handoff',holder:targetId});
        expect(rolePhase(m,m.liveMotion!(arrival),arrival,qbId,false)).toMatch(/fake/);
        expect(m.sample(arrival)).toEqual(model.sample(arrival));
        expect(m.liveMotion!(arrival).defense).toEqual(model.liveMotion!(arrival).defense);
        const cuts=breakdown(play,m,targetId);
        expect(cuts.find(c=>c.view==='exchange')?.to).toBe(arrival);
        expect(cuts.at(-1)?.to).toBe(m.duration);
        const focus=isolate(play,m,targetId,'assignment')!;
        expect(focus.offense.has(qbId)&&focus.offense.has(targetId)).toBe(true);
        expect(focus.offense.has(play.players.find(p=>p.role==='FB')!.id)).toBe(true);
      }
      expect(possession(model,ground!.down)).toEqual({phase:'Down',holder:targetId});
      expect(possession(model,whistle)).toEqual({phase:'Dead',holder:targetId});
      const alternate=scenarios(play,undefined,true);
      expect(alternate.map(a=>a.id)).toEqual([play.defense!.coverageId==='cover-2'?'cover-3':'cover-2']);
      const gait=gaitPlan(play,true,model);
      const feet=[...gait.offense.values(),...gait.defense.values()];
      expect(feet).toHaveLength(22);
      for(const time of [0,arrival,contact,ground!.down,whistle]){
        expect(feet.every(sample=>{
          const pose=sample(time);
          return !pose.pass&&[pose.hip,pose.left.height,pose.right.height].every(Number.isFinite);
        })).toBe(true);
        const frame={play,...model.sample(time),paths:model.paths,model,time,hidePaths:false,motion:model.liveMotion!(time)};
        for(const camera of ['broadcast','contact','exchange','line'] as const){
          const shot=preset({...frame,camera,selected:play.players.find(p=>p.role==='LG')!.id},1.6);
          expect(Object.values(shot).every(Number.isFinite)).toBe(true);
          if(time===arrival&&camera==='exchange'){
            const qb=frame.positions[qbId],rb=frame.positions[targetId];
            const separation=(qb.x-rb.x)*Math.cos(shot.yaw)+(qb.y-rb.y)*Math.sin(shot.yaw);
            expect(Math.abs(separation)).toBeGreaterThan(.95);
          }
        }
      }
    }
  });

  it('pauses on the give, compares run fits, teaches the exchange and pins that frame',()=>{
    const play=flipPlay(newGapPlay(kind));
    const f=resolveLivePlay(play).finish!;
    const pin=vi.fn();
    const app=render(<RehearsalDialog simple context="My plays" play={play} onPin={pin} onClose={vi.fn()}/>);
    click('Pause at handoff');
    expect(screen.getByTestId('live-call')).toHaveTextContent('Handoff · RB');
    expect(screen.getByLabelText('Rehearsal time')).toHaveValue(String(f.arrival));
    click('Inspect');
    expect(screen.getByLabelText('Inspect a player').querySelectorAll('option')).toHaveLength(22);
    expect(screen.getByText(/Clock · .*Ball · Handoff · RB/)).toBeVisible();
    click('Compare');
    expect(screen.getByText('The run fits use the same blocking call.')).toBeVisible();
    expect(app.container.textContent).not.toMatch(/Inside Zone|throw|protection|Pause for a read/i);
    click('Compare');
    click('Whistle');
    expect(screen.getByTestId('live-call')).toHaveTextContent(/Whistle.*RB down/);
    click('Teach');
    expect(button('Teach')).toHaveAttribute('aria-pressed','true');
    expect(screen.queryByRole('button',{name:'Whistle'})).toBeNull();
    click('Pause at handoff');
    click('Prepare lesson');
    click('Add moment to practice');
    expect(pin).toHaveBeenCalledWith(expect.objectContaining({time:f.arrival,selected:f.targetId,teaching:true}));
    click('Explore');
    expect(button('Whistle')).toBeEnabled();
  });
});
