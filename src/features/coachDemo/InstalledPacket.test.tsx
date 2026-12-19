import React from 'react';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {resolveGeometry} from '../../football-core';
import * as jurisdiction from '../../football-core/jurisdiction';
import {flipPlay,setDefense} from '../../football-core/playEditsV4';
import {pathD} from '../playbook2/field/geometry';
import {plays} from './catalog';
import {clearDrafts,readDraft,saveDraft} from './coachDraftStore';
import {InstalledPacket} from './InstalledPacket';
import {installDraft} from './installedDrafts';
import {freshDay} from './practice';
import {practicePlay} from './rehearsal';
import {Plan} from './Staff';

beforeEach(()=>{vi.spyOn(window,'print').mockImplementation(()=>{});});
afterEach(()=>{cleanup();vi.restoreAllMocks();clearDrafts();localStorage.clear();});
const base=practicePlay(plays.find(p=>p.id==='slant-flat')!)!;
function pair(){
  const ref=saveDraft({...flipPlay(base),name:'Cedar',notes:'Do not print this private note'},{kind:'new'});
  const one=readDraft(ref.id)!;
  const day=installDraft(freshDay(),ref);
  const next=saveDraft(flipPlay(one),{kind:'stored',...ref});
  return {day:installDraft(day,next),one,two:readDraft(ref.id)!};
}
const button=(name:string)=>screen.getByRole('button',{name});
const click=(name:string)=>fireEvent.click(button(name));
const toggle=(name:string)=>fireEvent.click(screen.getByRole('checkbox',{name}));
const layout=(value:string)=>fireEvent.change(screen.getByRole('combobox',{name:'Print layout'}),{target:{value}});
const cards=()=>Array.from(document.querySelectorAll<HTMLElement>('.installed-packet .packet-card'));
const pages=()=>Array.from(document.querySelectorAll('.installed-packet .packet-page'),p=>p.children.length);
const finish=()=>fireEvent(window,new Event('afterprint'));

describe('Print a set',()=>{
  it('is collapsed on the coach screen, absent for assistants and unavailable without saved installs',()=>{
    const {day}=pair();
    const props={rehearse:vi.fn(),library:vi.fn(),change:vi.fn()};
    const ui=render(<Plan {...props} day={freshDay()}/>);
    expect(screen.queryByRole('button',{name:'Print a set'})).toBeNull();
    ui.rerender(<Plan {...props} day={day} assistant/>);
    expect(screen.queryByRole('button',{name:'Print a set'})).toBeNull();
    ui.rerender(<Plan {...props} day={day}/>);
    expect(button('Print a set')).toHaveAttribute('aria-expanded','false');
    expect(screen.queryByRole('region',{name:'Print set'})).toBeNull();
    click('Print a set');
    expect(cards()).toHaveLength(0);
    expect(props.change).not.toHaveBeenCalled();
  });
  it('reorders exact pinned routes and excludes unchecked calls without changing practice or storage',()=>{
    const {day,one,two}=pair();
    const before=JSON.stringify([day,sessionStorage,localStorage]);
    render(<InstalledPacket day={day}/>);
    click('Print a set');
    click('Move Cedar · Rev 2 up');
    click('Print selected');
    expect(window.print).toHaveBeenCalledOnce();
    expect(pages()).toEqual([2]);
    for(const [index,play] of [two,one].entries()){
      const sheet=cards()[index];
      expect(sheet.querySelector('h2')).toHaveTextContent((index+1)+'. Cedar · Rev '+play.revision);
      expect(sheet).toHaveTextContent('Draft — Coach Verify');
      expect(sheet).not.toHaveTextContent('private note');
      expect(sheet.querySelectorAll('[data-testid="offense-player"]')).toHaveLength(11);
      expect(sheet.querySelectorAll('[data-testid="defender"]')).toHaveLength(11);
      for(const route of resolveGeometry(play).routes)
        expect(sheet.querySelector('[data-testid="route"][data-player="'+route.playerId+'"]')).toHaveAttribute('d',pathD(route.path));
    }
    expect(cards()[1]).toHaveTextContent('Rev 2 also saved');
    finish();
    expect(cards()).toHaveLength(0);
    toggle('Cedar · Rev 2');
    click('Print selected');
    expect(cards()).toHaveLength(1);
    expect(cards()[0].querySelector('h2')).toHaveTextContent('1. Cedar · Rev 1');
    finish();toggle('Cedar · Rev 1');
    expect(button('Print selected')).toBeDisabled();
    expect(JSON.stringify([day,sessionStorage,localStorage])).toBe(before);
  });
  it('paginates seven saved calls at four or six per sheet and pairs wrist copies in the same order',()=>{
    let day=freshDay();
    for(let i=1;i<=7;i++)day=installDraft(day,saveDraft({...base,name:'Call '+i},{kind:'new'}));
    render(<InstalledPacket day={day}/>);
    click('Print a set');click('Print selected');
    expect(pages()).toEqual([4,3]);
    finish();layout('6');click('Print selected');
    expect(pages()).toEqual([6,1]);
    expect(cards()[6]).toHaveTextContent('7. Call 7 · Rev 1');
    finish();layout('wristband');click('Move Call 2 · Rev 1 up');click('Print selected');
    expect(pages()).toEqual([10,4]);
    expect(cards().slice(0,4).map(c=>c.querySelector('h2')?.textContent)).toEqual([
      '1. Call 2 · Rev 1','1. Call 2 · Rev 1','2. Call 1 · Rev 1','2. Call 1 · Rev 1',
    ]);
    expect(cards()[0].querySelector('svg')).toBeNull();
  });
  it('blocks the entire requested set on an unresolved wristband call until explicitly excluded',()=>{
    const day=installDraft(pair().day,saveDraft({...setDefense(base,'cover-2'),name:'Pending read'},{kind:'new'}));
    render(<InstalledPacket day={day}/>);
    click('Print a set');
    expect(button('Print selected')).toBeEnabled();
    layout('wristband');
    expect(button('Print selected')).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('uncheck the flagged calls');
    expect(window.print).not.toHaveBeenCalled();
    toggle('Pending read · Rev 1');click('Print selected');
    expect(cards()).toHaveLength(4);
    expect(document.querySelector('.installed-packet')).not.toHaveTextContent('Pending read');
  });
  it('honors a competition with no authorized wrist output independently of print permissions',()=>{
    const {day}=pair();
    const normal=jurisdiction.sidelineOutputs;
    vi.spyOn(jurisdiction,'sidelineOutputs').mockImplementation(profile=>({...normal(profile),wristband:false}));
    render(<InstalledPacket day={day}/>);
    click('Print a set');layout('wristband');
    expect(screen.getAllByText(/selected rules do not allow wristbands/)).toHaveLength(2);
    expect(button('Print selected')).toBeDisabled();
    layout('6');expect(button('Print selected')).toBeEnabled();
  });
  it('rechecks the source immediately before printing and drops the whole set if storage disappears',()=>{
    const {day}=pair();
    render(<InstalledPacket day={day}/>);
    click('Print a set');clearDrafts();click('Print selected');
    expect(window.print).not.toHaveBeenCalled();
    expect(cards()).toHaveLength(0);
    expect(screen.getByRole('alert')).toHaveTextContent(/Saved version unavailable/);
  });
  it('removes the dedicated print surface if the browser rejects printing',()=>{
    vi.mocked(window.print).mockImplementation(()=>{throw Error('Printer unavailable');});
    render(<InstalledPacket day={pair().day}/>);
    click('Print a set');click('Print selected');
    expect(screen.getByRole('alert')).toHaveTextContent('Printing could not start');
    expect(cards()).toHaveLength(0);
  });
});
