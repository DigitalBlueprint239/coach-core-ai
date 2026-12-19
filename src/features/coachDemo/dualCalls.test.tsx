import React from 'react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {cleanup,render,screen,within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {CallPicker} from '../playbook2/v4/CallPicker';
import {scenarios} from '../playbook2/v4/executionStudy';
import {plays} from './catalog';
import {practicePlay} from './rehearsal';
import {importDraft} from './coachDraftStore';
import {draftInstallIssue} from './installedDrafts';
import {installCheck,isPaused} from '../../football-core/installCheck';
import {allCalls,callFocus,callParts,composeCall,defensiveCallIssue,isCall,setDefensiveCall,supportsCall,
  gamePairs,fireRoles,trailingBlitz} from '../../football-core/defensiveCalls';
import {assignRoute,flipPlay,setBall,setDefensiveFront} from '../../football-core/playEditsV4';
import {liveFronts} from '../../football-core/defense';
import {allFilmJobs} from '../../football-core/filmJobs';
import {resolveLivePlay} from '../../football-core/livePlay';
import {confirmProgression} from '../../football-core/checksV4';
import {protectionReview} from '../../football-core/protection';
import type {PlayDocV4} from '../../football-core/playDocumentV4';

afterEach(()=>{cleanup();sessionStorage.clear();localStorage.clear();});
const sample=(id:string)=>practicePlay(plays.find(p=>p.id===id)!)!;
const pass=sample('slant-flat'),run=sample('inside-zone@1');
const id='double-fire+tex+opp-et+roll-3';
const nickel=setDefensiveFront(pass,'nickel-425');
const play=setDefensiveCall(nickel,id);

describe('Two blitzers and two line games',()=>{
  it('allows one of each per side and keeps all four stunt participants distinct',()=>{
    const additions=allCalls.filter(c=>c.includes('opp-')||c.includes('double-fire'));
    expect(additions.length).toBe(76);
    for(const p of [pass,run]){
      const counts=liveFronts.map(front=>{
        const source=setDefensiveFront(p,front.id);
        const ids=additions.filter(s=>supportsCall(source,s));
        for(const call of ids){
          const look=setDefensiveCall(source,call);
          expect(composeCall(callParts(call))).toBe(call);
          const rush=fireRoles(call);
          const pairs=gamePairs(look);
          const involved=[...rush,...pairs.flatMap(pair=>[pair.first,pair.loop])];
          expect(new Set(involved).size).toBe(involved.length);
          expect(defensiveCallIssue(look)).toBeUndefined();
        }
        return ids.length;
      });
      expect(counts).toEqual(p===pass?[76,76,76,0,0]:[19,19,19,0,0]);
    }
    expect(callFocus(play)).toEqual(['DT-S','DE-S','DE-W','NT','MIKE','WILL','FS','SS']);
    expect(reactingRoles(play)).toEqual(['MIKE','WILL']);
    function reactingRoles(p:PlayDocV4){
      return p.defense?.pressureIds?.map(key=>p.defense!.defenders.find(q=>q.id===key)?.role);
    }
  });
  it('blocks partial and forged double calls through import, rehearsal, print and player checks',()=>{
    for(const malformed of ['double-fire+will-fire','opp-et','double-fire+opp-tex','tex+opp-tex+opp-et','double-fire+et+opp-et+roll-3+roll-2']){
      expect(isCall(malformed)).toBe(false);
      expect(setDefensiveCall(play,malformed)).toBe(play);
    }
    const d=play.defense!, [mike,will]=d.pressureIds!;
    for(const diff of [{pressureIds:[mike]},{pressureIds:[will,mike]},{pressureIds:[will,will]},
      {pressureIds:[mike,will,'d1']},{pressureIds:undefined},{rotation:'cover-1'},{frontId:'youth-53'},
      {packageId:'double-fire+opp-et+roll-3'},{packageId:'will-fire+tex+opp-et+roll-3'}]){
      const bad={...play,defense:{...d,...diff}} as PlayDocV4;
      expect(()=>importDraft(JSON.stringify(bad))).toThrow();
      const gate=installCheck(bad);
      for(const output of ['3d','print','player-check','wristband','belt-card'] as const)expect(isPaused(gate,output)).toBe(true);
    }
    expect(setDefensiveCall(run,id)).toBe(run);
    expect(setDefensiveFront(play,'goal-line-62').defense?.packageId).toBeUndefined();
  });
  for(const front of ['43-over','nickel-425','34-base']){
    it(front+' shows all six pickups and the trailing backer after route change, hash edit and flip',()=>{
      const original=setDefensiveCall(setDefensiveFront(pass,front),id);
      const player=(r:string)=>original.players.find(p=>p.role===r)!.id;
      const edited=assignRoute(original,player('X'),'hitch',7);
      expect(draftInstallIssue(edited)).toBeTruthy();
      const positioned=setBall(edited,'right');
      expect(positioned.assignments).toEqual(edited.assignments);
      expect(positioned.players.find(q=>q.role==='Y')!.at.x).toBeLessThan(edited.players.find(q=>q.role==='Y')!.at.x);
      expect(positioned.read).toEqual([]);
      const checked=confirmProgression(positioned,[player('X'),player('Z')]);
      for(const p of [checked,flipPlay(checked)]){
        const copy=importDraft(JSON.stringify(p));
        expect(draftInstallIssue(copy)).toBeUndefined();
        expect(copy.defense?.packageId).toBe(id);
        const live=resolveLivePlay(copy);
        expect(live.finish?.primaryId).toBe(player('X'));
        expect(live.events.at(-1)?.label).toBe('Whistle');
        const jobs=allFilmJobs(copy,live);
        expect(jobs).toHaveLength(22);
        const role=(name:string)=>jobs.find(j=>j.side==='defense'&&j.label===name)!;
        const trail=trailingBlitz(copy)!;
        expect(trail).toBe(front==='34-base'?'MIKE':'WILL');
        expect(role(trail).first).toMatch(/wrap clear/);
        expect(role('MIKE').first).toContain('strong A');
        expect(role('WILL').first).toContain(front==='34-base'?'weak A':'weak B');
        for(const pair of gamePairs(copy)){
          expect(role(pair.first).job).toMatch(/^Penetrate/);
          expect(role(pair.loop).key).toBe(pair.first);
          expect(role(pair.loop).job).toMatch(/^Loop/);
        }
        const view=render(<CallPicker play={p} change={vi.fn()}/>);
        const mapped=view.container.querySelectorAll('dl>div');
        expect(mapped.length).toBe(6);
        const coverage=protectionReview(copy)!;
        const targets=new Set<string>();
        for(const row of mapped){
          const blocker=copy.players.find(a=>a.role===row.querySelector('dt')!.textContent)!.id;
          const target=copy.defense!.defenders.find(d=>d.id===coverage.jobs[blocker].targetId)!;
          expect(row.querySelector('dd')!.textContent).toBe(target.role);
          targets.add(target.role);
        }
        expect(targets.size).toBe(6);
        view.unmount();
      }
    });
  }
  it('compares either twist and one pressure change without rewriting the original',()=>{
    const snapshot=JSON.stringify(play);
    const other=scenarios(play,undefined,true).map(s=>s.play.defense?.packageId);
    for(const alt of ['mike-fire+tex+opp-et+roll-3','will-fire+tex+opp-et+roll-3','double-fire+tex+roll-3',
      'double-fire+et+opp-et+roll-3','double-fire+tex+opp-tex+roll-3','double-fire+tex+opp-et+man-free'])
      expect(other).toContain(alt);
    expect(JSON.stringify(play)).toBe(snapshot);
  });
  it('can add and remove the second stunt from the keyboard with no orphan tag',async()=>{
    const user=userEvent.setup(),change=vi.fn();
    render(<CallPicker play={nickel} change={change}/>);
    await user.click(screen.getByRole('button',{name:'Combine calls'}));
    const opposite=screen.getByLabelText('Opposite stunt');
    expect(opposite).toBeDisabled();
    await user.selectOptions(screen.getByLabelText('Blitz'),'double-fire');
    await user.selectOptions(screen.getByLabelText('Line stunt'),'tex');
    await user.selectOptions(opposite,'et');
    await user.selectOptions(screen.getByLabelText('Coverage rotation'),'roll-3');
    expect(screen.getByText(/Six rush, two underneath/)).toBeInTheDocument();
    expect(change).not.toHaveBeenCalled();
    await user.selectOptions(screen.getByLabelText('Line stunt'),'');
    expect(opposite).toBeDisabled();
    expect(opposite).toHaveValue('');
    await user.selectOptions(screen.getByLabelText('Line stunt'),'tex');
    await user.selectOptions(opposite,'et');
    screen.getByRole('button',{name:'Apply call'}).focus();
    await user.keyboard('{Enter}');
    expect(change).toHaveBeenCalledExactlyOnceWith(id);
    expect(screen.getByLabelText('Defensive call')).toHaveFocus();
  });
  it('shows the actual free run defender and limits youth choices to the installed examples',async()=>{
    const user=userEvent.setup();
    const r=setDefensiveCall(setDefensiveFront(run,'nickel-425'),'double-fire+tex+opp-et');
    const ui=render(<CallPicker play={r} change={vi.fn()}/>);
    expect(screen.getByText('Unblocked in the box · NT')).toBeInTheDocument();
    ui.rerender(<CallPicker play={setDefensiveFront(run,'youth-53')} change={vi.fn()}/>);
    await user.click(screen.getByRole('button',{name:'Combine calls'}));
    expect(screen.queryByLabelText('Opposite stunt')).toBeNull();
    expect(within(screen.getByLabelText('Blitz')).queryByRole('option',{name:/WILL/})).toBeNull();
  });
});
