import React from 'react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {cleanup,render,screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {CallPicker} from '../playbook2/v4/CallPicker';
import {scenarios} from '../playbook2/v4/executionStudy';
import {plays} from './catalog';
import {practicePlay} from './rehearsal';
import {importDraft,readDraft,saveDraft} from './coachDraftStore';
import {draftCallId,draftInstallIssue,installDraft,resolveInstalledDraft} from './installedDrafts';
import {freshDay} from './practice';
import {approve,card,pinLesson,refreshLesson} from './studioLesson';
import {setPlayVariation,installCheck,isPaused} from '../../football-core/installCheck';
import {allCalls,callFocus,callParts,composeCall,defensiveCallIssue,isCall,setDefensiveCall,supportsCall} from '../../football-core/defensiveCalls';
import {assignRoute,flipPlay,setBall,setDefensiveFront} from '../../football-core/playEditsV4';
import {liveFronts} from '../../football-core/defense';
import {allFilmJobs} from '../../football-core/filmJobs';
import {resolveLivePlay} from '../../football-core/livePlay';
import {confirmProgression} from '../../football-core/checksV4';
import type {PlayDocV4} from '../../football-core/playDocumentV4';

afterEach(()=>{cleanup();sessionStorage.clear();localStorage.clear();});
const sample=(id:string)=>practicePlay(plays.find(p=>p.id===id)!)!;
const pass=sample('slant-flat'),zone=sample('inside-zone@1');
const mix='mike-fire+tex+roll-3';
const nickel=setDefensiveFront(pass,'nickel-425');
const installed=setDefensiveCall(nickel,mix);
const qb=(p:PlayDocV4,role:string)=>p.players.find(x=>x.role===role)!.id;

describe('Combined defensive calls',()=>{
  it('preserves all 28 original combinations and seven single calls alongside the new packages',()=>{
    const original=allCalls.filter(id=>!id.includes('opp-')&&!id.includes('double-fire'));
    expect(original).toHaveLength(35);
    expect(new Set(original).size).toBe(35);
    expect(allCalls).toHaveLength(111);
    expect(new Set(allCalls).size).toBe(111);
    for(const id of allCalls)expect(composeCall(callParts(id))).toBe(id);
    for(const base of [pass,zone]){
      const counts=liveFronts.map(front=>original.filter(id=>id.includes('+')&&supportsCall(setDefensiveFront(base,front.id),id)).length);
      expect(counts).toEqual(base===pass?[28,28,28,2,0]:[4,4,4,2,0]);
    }
  });
  it('rejects reordered, repeated and unsupported components and mismatched fields on import and install',()=>{
    const d=installed.defense!;
    for(const id of ['tex+mike-fire','mike-fire+tex+et','will-fire+mike-fire','et+roll-3+roll-2','tex+','tex++roll-2','mike-fire+roll-2+et','constructor','__proto__']){
      expect(isCall(id)).toBe(false);
      expect(setDefensiveCall(installed,id)).toBe(installed);
      expect(()=>importDraft(JSON.stringify({...installed,defense:{...d,packageId:id}}))).toThrow();
    }
    for(const overrides of [{pressureIds:[]},{pressureIds:[d.defenders.find(x=>x.role==='WILL')!.id]},
      {frontId:'youth-53'},{coverageId:'cover-3'},{rotation:undefined},{rotation:'cover-1'}]){
      const bad={...installed,defense:{...d,...overrides}} as PlayDocV4;
      expect(defensiveCallIssue(bad)).toBeTruthy();
      expect(()=>importDraft(JSON.stringify(bad))).toThrow();
      for(const output of ['3d','print','player-check','wristband','belt-card'] as const)
        expect(isPaused(installCheck(bad),output)).toBe(true);
    }
    expect(setDefensiveCall(zone,mix)).toBe(zone);
  });
  it('compares one component at a time and preserves the original',()=>{
    const before=structuredClone(installed);
    const variants=scenarios(installed,undefined,true);
    const keys=variants.map(v=>v.id);
    for(const change of ['will-fire+tex+roll-3','mike-fire+et+roll-3','mike-fire+tex+man-free','tex+roll-3','mike-fire+tex','mike-fire+roll-3'])
      expect(keys).toContain('call/'+change);
    expect(new Set(keys).size).toBe(keys.length);
    expect(installed).toEqual(before);
    expect(callFocus(installed)).toEqual(['DT-S','DE-S','MIKE','FS','SS']);
  });
  for(const [base,front,id] of [
    [pass,'43-over','will-fire+et+man-free'],[pass,'nickel-425',mix],[pass,'34-base','mike-fire+tex+roll-2'],
    [zone,'youth-53','mike-fire+et'],[zone,'34-base','will-fire+tex'],
  ] as const)it(front+' · '+id+' preserves the actual approved play across a replacement',()=>{
    let play=flipPlay(setBall(setDefensiveCall(setDefensiveFront(base,front),id),'left'));
    if(id.endsWith('roll-2'))play=setPlayVariation(play,'slant-flat-cover-2@1','corner');
    if(base===pass){
      play=assignRoute(play,qb(play,'X'),'hitch',7);
      expect(draftInstallIssue(play)).toBeTruthy();
      play=confirmProgression(play,[qb(play,'X'),qb(play,'Z')]);
      expect(setDefensiveCall(play,'tex').read).toEqual([]);
    }
    const copy=importDraft(JSON.stringify(play));
    expect(copy.defense).toEqual(play.defense);
    expect(flipPlay(flipPlay(copy))).toStrictEqual(copy);
    expect(draftInstallIssue(copy)).toBeUndefined();
    const model=resolveLivePlay(copy);
    expect(model.events.filter(e=>['Pressure','Exchange','Rotation'].includes(e.label)).map(e=>e.label))
      .toEqual(base===pass?['Pressure','Rotation','Exchange']:['Pressure','Exchange']);
    expect(model.events.at(-1)?.label).toBe('Whistle');
    const jobs=allFilmJobs(copy,model);
    expect(jobs).toHaveLength(22);
    expect(jobs.every(j=>j.job!=='Coach Choice Needed'&&!!j.finish)).toBe(true);
    const ref=saveDraft(copy,{kind:'new'});
    const day=installDraft(freshDay(),ref);
    const selected=qb(copy,'QB');
    const latest=readDraft(ref.id)!;
    const moment=pinLesson(latest,{selected,time:.71,camera:'end',three:true,teaching:false,clean:false,tactical:true,hidden:false,wide:true},12);
    const approved=approve(moment,'Coach');
    expect(approved.approved).toBe(true);
    const changed=setDefensiveCall(latest,'base');
    expect(card({...approved,play:changed},'Player',moment.recipient)).toBeUndefined();
    saveDraft(changed,{kind:'stored',...ref});
    const saved=resolveInstalledDraft(day,draftCallId(ref));
    expect(saved.play?.defense).toEqual(copy.defense);
    expect(saved.newer).toBe(2);
  });
  it('refreshes the teaching question if a replacement changes the rush on the same front',()=>{
    const ref=saveDraft(installed,{kind:'new'});
    const saved=readDraft(ref.id)!;
    const pin=pinLesson(saved,{selected:qb(saved,'QB'),time:.67,camera:'end',three:true,teaching:false,clean:false,tactical:true,hidden:false,wide:true},12);
    saveDraft(setDefensiveCall(saved,'will-fire+tex+roll-3'),{kind:'stored',...ref});
    const refreshed=refreshLesson({...pin,question:'Who picks up MIKE?'});
    expect(refreshed.question).not.toContain('MIKE');
    expect(refreshed.approved).toBe(false);
    expect(refreshed.play.defense?.packageId).toBe('will-fire+tex+roll-3');
  });
  it('previews and cancels before applying, including keyboard use',async()=>{
    const user=userEvent.setup(),change=vi.fn();
    render(<CallPicker play={nickel} change={change}/>);
    const build=screen.getByRole('button',{name:'Combine calls'});
    build.focus();await user.keyboard('{Enter}');
    await user.selectOptions(screen.getByLabelText('Blitz'),'mike-fire');
    await user.selectOptions(screen.getByLabelText('Line stunt'),'tex');
    await user.selectOptions(screen.getByLabelText('Coverage rotation'),'roll-3');
    expect(screen.getByText(/Five rush, three underneath/)).toBeInTheDocument();
    await user.click(screen.getByRole('button',{name:'Cancel'}));
    expect(change).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Defensive call')).toHaveFocus();
    await user.click(build);
    expect(screen.getByLabelText('Blitz')).toHaveValue('');
    await user.selectOptions(screen.getByLabelText('Blitz'),'mike-fire');
    await user.selectOptions(screen.getByLabelText('Line stunt'),'tex');
    await user.selectOptions(screen.getByLabelText('Coverage rotation'),'roll-3');
    await user.click(screen.getByRole('button',{name:'Apply call'}));
    expect(change).toHaveBeenCalledExactlyOnceWith(mix);
  });
  it('clears a pending preview if the underlying front changes',async()=>{
    const user=userEvent.setup(),change=vi.fn();
    const ui=render(<CallPicker play={installed} change={change}/>);
    await user.click(screen.getByRole('button',{name:'Edit combination'}));
    await user.selectOptions(screen.getByLabelText('Blitz'),'will-fire');
    ui.rerender(<CallPicker play={setDefensiveFront(zone,'youth-53')} change={change}/>);
    expect(screen.queryByText('Apply call')).toBeNull();
    await user.click(screen.getByRole('button',{name:'Combine calls'}));
    expect(screen.queryByLabelText('Coverage rotation')).toBeNull();
    expect(screen.queryByRole('option',{name:/WILL fire/})).toBeNull();
    expect(change).not.toHaveBeenCalled();
  });
});
