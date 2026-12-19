import React from 'react';
import {cleanup,render} from '@testing-library/react';
import {afterEach,describe,expect,it} from 'vitest';
import {frontName} from '../../../../football-core/defense';
import {resolveLivePlay} from '../../../../football-core/livePlay';
import {withPerimeter} from '../../../../football-core/perimeter';
import {flipPlay,setBall,setDefensiveFront} from '../../../../football-core/playEditsV4';
import {newZoneRehearsal} from '../../../../football-core/zoneRehearsal';
import {PrintOutput} from '../OutputCards';

afterEach(cleanup);

describe('Inside Zone print card mirrors the live assignments',()=>{
  it.each([
    ['nickel-425','DE-W is unblocked'],['34-base','JACK is unblocked'],
    ['youth-53','MIKE is free inside'],['goal-line-62','DE-W is unblocked'],
  ])('prints all eleven jobs and the free threat against %s', (front,threat)=>{
    const base=withPerimeter(newZoneRehearsal('print-test'));
    const play=flipPlay(setBall(setDefensiveFront(base,front),'left'));
    const model=resolveLivePlay(play);
    const {container}=render(<PrintOutput play={play} format="play" teamName="Demo"/>);
    const card=container.querySelector('.pb4-card')!;
    expect(card).toHaveTextContent(frontName(front));
    expect(card).toHaveTextContent(threat);
    expect(card).toHaveTextContent('Staff example · Draft — Coach Verify');
    expect(card).not.toHaveTextContent(/No primary assignment|Confirm combo releases|4-3 Over/);
    const rows=Array.from(card.querySelectorAll('tbody tr'));
    expect(rows).toHaveLength(11);
    for(const p of play.players){
      const row=rows.find(r=>r.querySelector('th')!.textContent!.split(' · ')[0]===p.role);
      expect(row?.querySelector('td')).toHaveTextContent(model.jobs[p.id].title);
    }
  });
});
