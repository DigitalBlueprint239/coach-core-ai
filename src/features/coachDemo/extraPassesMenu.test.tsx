// @vitest-environment jsdom
import React from 'react';
import {cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {resolveLivePlay} from '../../football-core/livePlay';
import {setBall} from '../../football-core/playEditsV4';
import {Study} from './Study';
import {TeachPlayMenu} from './TeachPlayMenu';
import {plays} from './catalog';
import {readDraft,saveDraft} from './coachDraftStore';
import {draftCallId,installDraft,resolveInstalledDraft} from './installedDrafts';
import {freshDay} from './practice';
import {practicePlay} from './rehearsal';
import {restore,save} from './session';
import {approve,pinLesson} from './studioLesson';

afterEach(()=>{cleanup();sessionStorage.clear();localStorage.clear();});
const button=(name:string)=>screen.getByRole('button',{name});

describe('extra pass shortcuts',()=>{
  it('keeps the seven classroom choices, opens the exact V4 pass, and searches aliases directly',async()=>{
    const user=userEvent.setup(),onOpen=vi.fn(),onOpenPass=vi.fn();
    render(<TeachPlayMenu viewer="Coach" onOpen={onOpen} onOpenPass={onOpenPass}/>);
    const classroom=within(screen.getByRole('list',{name:'Teaching examples'}));
    expect(classroom.getAllByRole('listitem')).toHaveLength(7);
    expect(classroom.getAllByRole('button',{name:/^Teach /})).toHaveLength(7);
    expect(classroom.getAllByRole('button',{name:/^Open .* in Playbook$/})).toHaveLength(5);
    const more=screen.getByText('10 more passes in 3D');
    expect(more.closest('details')).not.toHaveAttribute('open');
    await user.click(more);
    const available=within(screen.getByRole('list',{name:'3D pass plays'})).getAllByRole('button');
    expect(available).toHaveLength(10);
    for(const item of available){
      expect(item).toHaveAccessibleDescription(/Draft — Coach Verify/);
      await user.click(item);
    }
    expect(onOpenPass.mock.calls.flat()).toEqual(['smash','curl-flat','mesh','four-verticals','flood','stick','concept-dagger','scissors','double-post','dragon-over']);
    const search=screen.getByRole('searchbox',{name:'Find a teaching example'});
    await user.type(search,'4 verts');
    await user.click(button('Open Four verticals in Playbook'));
    expect(onOpenPass).toHaveBeenLastCalledWith('four-verticals');
    expect(screen.queryByText('10 more passes in 3D')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
    await user.clear(search);
    await user.type(search,'sail');
    await user.click(button('Open Flood in Playbook'));
    expect(onOpenPass).toHaveBeenLastCalledWith('flood');
    expect(onOpen).not.toHaveBeenCalled();
  });
  it.each([
    ['Counter GF','counter','counter'],['Power O','power','power'],['Lead Iso','iso','lead'],
  ])('separates %s walkthrough and editable Playbook drawing',(name,id,example)=>{
    const onOpen=vi.fn(),onOpenPass=vi.fn();
    render(<TeachPlayMenu viewer="Coach" onOpen={onOpen} onOpenPass={onOpenPass}/>);
    const search=screen.getByRole('searchbox',{name:'Find a teaching example'});
    fireEvent.change(search,{target:{value:name}});
    const direct=button('Open '+name+' in Playbook');
    expect(direct).toHaveAccessibleDescription('Draft — Coach Verify');
    fireEvent.click(direct);
    expect(onOpenPass).toHaveBeenCalledWith(id);
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button',{name:/^Teach /}));
    expect(onOpen).toHaveBeenCalledWith(example,'classroom');
    expect(onOpenPass).toHaveBeenCalledTimes(1);
    fireEvent.change(search,{target:{value:id==='power'?'Power Pass':'Counter Trey'}});
    if(id==='power')expect(screen.queryByRole('button',{name:/^Open .* in Playbook$/})).toBeNull();
    else{
      expect(screen.queryByRole('button',{name:'Open Counter GF in Playbook'})).toBeNull();
      fireEvent.click(button('Open Counter Trey in Playbook'));
      expect(onOpenPass).toHaveBeenLastCalledWith('counter-trey');
    }
  });
  it('finds the Dagger pass by name and does not duplicate its catalog row',()=>{
    const onOpenPass=vi.fn();
    render(<TeachPlayMenu viewer="Coach" onOpen={vi.fn()} onOpenPass={onOpenPass}/>);
    fireEvent.change(screen.getByRole('searchbox'),{target:{value:'dagger'}});
    fireEvent.click(button('Open Dagger in Playbook'));
    expect(onOpenPass).toHaveBeenCalledWith('concept-dagger');
    expect(plays.filter(p=>p.id==='concept-dagger')).toHaveLength(1);
  });
  it('keeps the extra editing shortcuts on Head Coach Home',()=>{
    for(const viewer of ['Player','Parent','Assistant','Coordinator'] as const){
      const view=render(<TeachPlayMenu viewer={viewer} onOpen={vi.fn()} onOpenPass={vi.fn()}/>);
      expect(screen.queryByText('10 more passes in 3D')).toBeNull();
      expect(screen.queryByText('Smash')).toBeNull();
      expect(screen.queryByRole('button',{name:/^Open .* in Playbook$/})).toBeNull();
      view.unmount();
    }
  });
  it.each([['counter','Counter GF'],['iso','Lead Iso'],['power','Power O']])(
    'keeps %s on the installed front and carries the chosen spot, hash and coverage into rehearsal',(id,name)=>{
      const rehearse=vi.fn(),change=vi.fn(),onInstall=vi.fn();
      const view=render(<Study day={freshDay()} initial="Plays" initialChoice={id} canEdit coordinator={false}
        rehearse={rehearse} change={change} onInstall={onInstall}/>);
      expect(screen.getByRole('heading',{name})).toBeInTheDocument();
      expect(screen.queryByRole('combobox',{name:'Defensive front'})).toBeNull();
      expect(screen.queryByRole('button',{name:'Combine calls'})).toBeNull();
      expect(button('Edit a copy')).toBeEnabled();
      const cov=screen.getByRole('combobox',{name:'Defense in 3D'});
      expect(within(cov).getAllByRole('option').map(o=>o.getAttribute('value'))).toEqual(['cover-2','cover-3']);
      expect(cov).toHaveValue('cover-3');
      const spot=screen.getByRole('combobox',{name:'Ball hash'});
      fireEvent.change(cov,{target:{value:'cover-2'}});
      fireEvent.change(spot,{target:{value:'left'}});
      expect(button('Run in 3D')).toBeEnabled();
      fireEvent.click(button('Mirror drawing'));
      expect(spot).toHaveValue('right');
      expect(cov).toHaveValue('cover-2');
      expect(view.container.querySelectorAll('.hub-board [data-defender-id]')).toHaveLength(11);
      expect(Array.from(view.container.querySelectorAll('.pb-jobs')).map(section=>section.querySelectorAll('dt').length)).toEqual([11,11]);
      fireEvent.click(button('Run in 3D'));
      expect(rehearse).toHaveBeenCalledWith(expect.objectContaining({
        name,formation:expect.objectContaining({strength:'left'}),
        defense:expect.objectContaining({frontId:'43-over',coverageId:'cover-2'}),ball:expect.objectContaining({hash:'right'}),
      }),0);
      expect(onInstall).not.toHaveBeenCalled();
      expect(change).not.toHaveBeenCalled();
    });
  it('keeps Stick paused on the short boundary and recovers only after an explicit spot choice',async()=>{
    const rehearse=vi.fn(),change=vi.fn(),onInstall=vi.fn();
    render(<Study day={freshDay()} initial="Plays" initialChoice="stick" canEdit coordinator={false}
      rehearse={rehearse} change={change} onInstall={onInstall}/>);
    const run=button('Run in 3D'),spot=screen.getByRole('combobox',{name:'Ball hash'});
    expect(run).toBeEnabled();
    expect(button('Edit a copy')).toBeEnabled();
    fireEvent.change(spot,{target:{value:'right'}});
    expect(run).toBeDisabled();
    expect(run).toHaveAccessibleDescription(/10-yard flat would cross the sideline/);
    fireEvent.click(button('Use left hash'));
    await waitFor(()=>expect(run).toHaveFocus());
    expect(spot).toHaveValue('left');
    fireEvent.click(run);
    expect(rehearse).toHaveBeenLastCalledWith(expect.objectContaining({
      install:expect.objectContaining({id:'stick'}),ball:expect.objectContaining({hash:'left'}),
    }),0);
    fireEvent.click(button('Mirror drawing'));
    expect(spot).toHaveValue('right');
    fireEvent.change(spot,{target:{value:'left'}});
    expect(run).toBeDisabled();
    expect(button('Use right hash')).toBeEnabled();
    fireEvent.click(button('Use middle'));
    await waitFor(()=>expect(run).toHaveFocus());
    expect(spot).toHaveValue('middle');
    expect(onInstall).not.toHaveBeenCalled();
    expect(change).not.toHaveBeenCalled();
  });
  it.each(['smash','curl-flat','mesh','four-verticals','flood','stick','concept-dagger','scissors','double-post','dragon-over'])(
    'pins the mirrored %s revision through Practice, reload and explicit coach approval',id=>{
      const raw=practicePlay(plays.find(p=>p.id===id)!,true)!;
      const ref=saveDraft(setBall(raw,'right'),{kind:'new'});
      const day=installDraft(freshDay(),ref);
      expect(save({day,role:'Coach'})).toBe(true);
      const replay=resolveInstalledDraft(restore().day,draftCallId(ref)).play!;
      expect(replay).toEqual(readDraft(ref.id,ref.revision));
      expect(replay.formation.strength).toBe('left');
      expect(replay.ball.hash).toBe('right');
      const finish=resolveLivePlay(replay).finish!;
      const lesson=pinLesson(replay,{selected:finish.qbId,time:finish.readAt,camera:'end',three:true,
        teaching:false,clean:false,tactical:true,hidden:false,wide:true},12);
      expect(lesson.source).toEqual(ref);
      expect(lesson.approved).toBe(false);
      expect(approve(lesson,'Assistant').approved).toBe(false);
      expect(approve(lesson,'Coach').approved).toBe(true);
    });
});
