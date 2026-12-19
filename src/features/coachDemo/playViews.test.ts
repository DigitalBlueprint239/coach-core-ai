import { createElement } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PlayDocV4 } from '../../football-core';
import { setDefense } from '../../football-core/playEditsV4';
import { resolveRehearsal } from '../../football-core/zoneRehearsal';
import { formations, plays } from './catalog';
import { freshDay } from './practice';
import { chalkboard, demoRead, practiceLooks, practicePlay, sideText } from './rehearsal';
import { Study } from './Study';

describe('demo playbook', () => {
  it('launches the chosen defense and mirror, then resets the look when the play changes',()=>{
    const previews:PlayDocV4[]=[];
    const change=vi.fn();
    render(createElement(Study,{
      day:freshDay(),change,canEdit:true,initial:'Plays',coordinator:false,rehearse:play=>previews.push(play),
    }));
    const launch=()=>{
      fireEvent.click(screen.getByText('Run in 3D'));
      return previews.at(-1)!;
    };
    const select=(value:string)=>{
      fireEvent.click(screen.getByText(/^Defense and play details/));
      fireEvent.change(screen.getByLabelText('Defense in 3D'),{target:{value}});
    };
    expect(launch().defense?.coverageId).toBe('cover-3');
    select('cover-1');
    fireEvent.click(screen.getByText('Mirror drawing'));
    expect(launch()).toMatchObject({
      concept:{id:'mesh'},formation:{strength:'left'},defense:{coverageId:'cover-1'},
    });
    fireEvent.click(screen.getByText('Inside Zone',{selector:'button'}));
    expect(screen.getByText('Run in 3D')).toBeDisabled();
    expect(screen.getByText('Mirror drawing')).toBeEnabled();
    for (const name of ['C to MIKE','LT to WILL','Leave DE-W unblocked by design']) {
      fireEvent.click(screen.getByRole('button',{name}));
    }
    expect(screen.getByText('Run in 3D')).toBeEnabled();
    expect(launch()).toMatchObject({
      concept:{id:'inside-zone@1'},formation:{strength:'right'},defense:{coverageId:'cover-3'},
    });
    select('cover-4');
    expect(screen.queryByText('Cover 0')).toBeNull();
    expect(launch().defense?.coverageId).toBe('cover-4');
    fireEvent.click(screen.getByText('Snag',{selector:'button'}));
    expect(screen.queryByText('Run in 3D')).toBeNull();
    expect(screen.queryByLabelText('Defense in 3D')).toBeNull();
    expect(change).not.toHaveBeenCalled();
  });

  it('offers the quarterback view for the sixteen examples with a preconfigured read', () => {
    const supported=plays.filter(p=>practicePlay(p));
    expect(supported.map(p=>p.id).sort()).toEqual([
      'concept-dagger','counter','counter-trey','curl-flat','double-post','dragon-over','flood','four-verticals','inside-zone@1','iso','mesh','power','scissors','slant-flat','smash','stick',
    ]);
    const schematic=plays.filter(p=>!practicePlay(p));
    expect(schematic).toHaveLength(47);
    for (const call of schematic) {
      expect(practicePlay(call,true)).toBeUndefined();
      expect(practiceLooks(call,false)).toEqual([]);
    }
  });

  it.each([false,true])('matches 2D positions and paths to the live play with mirror=%s',mirror=>{
    for (const call of plays) {
      const formation=formations.find(f=>f.id===call.formationId)!;
      const {name,field,routes}=chalkboard(formation,call,mirror);
      for (const {role,points} of routes) {
        expect(field.find(p=>p.role===role),call.name+' '+role).toMatchObject(points[0]);
      }
      const options=practiceLooks(call,mirror);
      if (!practicePlay(call)) continue;
      const gap=['counter','counter-trey','iso','power'].includes(call.id);
      expect(options.map(option=>option.id)).toEqual(gap||call.id==='dragon-over'?['cover-2','cover-3']:call.family==='Run'
        ? ['cover-1','cover-2','cover-3','cover-4']
        : ['cover-0','cover-1','cover-2','cover-3','cover-4']);
      for (const {id,play:live,read} of options) {
        expect(live.defense?.coverageId).toBe(id);
        expect(live.defense?.defenders).toHaveLength(11);
        expect(read).toEqual(demoRead(live));
        expect(read.question).toMatch(/\?$/);
        expect(live.formation.name).toBe(name);
        expect(live.players.find(p=>p.role==='QB')).toBeDefined();
        const {paths}=resolveRehearsal(live);
        for (const player of live.players) {
          const label=call.name+' '+player.role+' '+id;
          expect(field.find(p=>p.role===player.role),label).toMatchObject(player.at);
          const track=paths[player.id];
          const route=routes.find(r=>r.role===player.role);
          if(gap){
            // The legacy run drawings supplied the featured roles only.
            // The live play owns each player's path. Assert every release
            // starts at the mirrored catalog mark and follows a valid track.
            expect(track?.length,label).toBeGreaterThan(1);
            expect(track[0],label).toMatchObject(player.at);
            expect(track.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)),label).toBe(true);
            continue;
          }
          if (!route&&!track?.length) continue;
          expect(route?.points,label).toHaveLength(track.length);
          track.forEach(({x,y},i)=>{
            expect(route!.points[i].x,label).toBeCloseTo(x,6);
            expect(route!.points[i].y,label).toBeCloseTo(y,6);
          });
        }
      }
    }
  });

  it('uses the current coverage and rejects stale reads after a route changes',()=>{
    for (const call of plays) {
      for (const mirror of [false,true]) {
        const live=practicePlay(call,mirror);
        if (!live) continue;
        for (const look of ['cover-0','cover-1','cover-2','cover-3','cover-4'] as const) {
          const adjusted=setDefense(live,look);
          // Cover 0 brings the safety inside the box. V4 pauses this run
          // instead of assigning a guessed block against that front.
          if (['counter','counter-trey','iso','power','dragon-over'].includes(call.id)&&look!=='cover-2'&&look!=='cover-3') {
            expect(demoRead(adjusted)).toBeUndefined();
            expect(resolveRehearsal(adjusted).finish).toBeUndefined();
            continue;
          }
          if (live.concept?.family==='run'&&look==='cover-0') {
            expect(resolveRehearsal(adjusted).duration).toBe(0);
            expect(demoRead(adjusted)).toBeUndefined();
            continue;
          }
          expect(demoRead(adjusted)?.answer,[call.id,mirror,look].join(' ')).toBeTruthy();
        }
        if (live.concept?.family!=='pass') continue;
        expect(demoRead(setDefense(live,'cover-1'))?.answer).not.toBe(demoRead(live)?.answer);
        expect(demoRead({...live,assignments:live.assignments.slice(1)})).toBeUndefined();
      }
    }
  });

  it('mirrors the landmark, line positions and question together',()=>{
    const zone=plays.find(p=>p.id==='inside-zone@1')!;
    expect(sideText(zone.summary,true)).toContain('left guard');
    expect(demoRead(practicePlay(zone,true)!)?.question).toContain('left guard');
    expect(demoRead(practicePlay(zone)!)?.question).toContain('right guard');
    expect(sideText('Trips Right · LT LG C RG RT · X H Y Z',true)).toBe('Trips Left · RT RG C LG LT · X H Y Z');
    for (const {summary} of plays) expect(sideText(sideText(summary,true),true)).toBe(summary);
  });
});
