// @vitest-environment jsdom
import React from 'react';
import {act,cleanup,fireEvent,render,screen,within} from '@testing-library/react';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {lessonLanguageKey,writeStored} from '../playbook2/v4/staffStorage';
import {Demo} from './Demo';
import {freshDay,type Role} from './practice';
import {teachExamples} from './teachPlayCatalog';

const key=lessonLanguageKey(null,'local-example');
const dialog=HTMLDialogElement.prototype;
const original={showModal:dialog.showModal,close:dialog.close};
const choose=(control:HTMLElement,value:string)=>fireEvent.change(control,{target:{value}});
const language=()=>screen.getByRole('combobox',{name:'Lesson language'});
const switchTo=(role:Role)=>choose(screen.getByLabelText('Demo role'),role);
const board=()=>within(screen.getByRole('dialog',{name:'Coach all 22'}));
const openFirst=()=>fireEvent.click(within(screen.getByRole('list',{name:'Teaching examples'})).getAllByRole('button')[0]);
beforeEach(()=>{
  dialog.showModal=function(){this.open=true;};
  dialog.close=function(){this.open=false;};
  vi.stubGlobal('matchMedia',()=>({matches:false,addEventListener:vi.fn(),removeEventListener:vi.fn()}));
  vi.stubGlobal('scrollTo',vi.fn());
});
afterEach(()=>{
  cleanup();
  Object.assign(dialog,original);
  vi.restoreAllMocks();vi.unstubAllGlobals();
  localStorage.clear();sessionStorage.clear();
});

describe('Teaching cue language in the pilot',()=>{
  it('persists an explicit choice, shows it on all seven examples and follows a change made inside the board',()=>{
    const view=render(<Demo/>);
    expect(language()).toHaveValue('en');
    expect(localStorage.getItem(key)).toBeNull();
    choose(language(),'es');
    expect(localStorage.getItem(key)).toBe('es');
    view.unmount();render(<Demo/>);
    expect(language()).toHaveValue('es');
    openFirst();
    const controls=board();
    expect(teachExamples).toHaveLength(7);
    for(const {kind} of teachExamples){
      choose(controls.getByLabelText('Teaching example'),kind);
      expect(controls.getByLabelText('Teaching example')).toHaveValue(kind);
      expect(controls.getByLabelText('Lesson language')).toHaveValue('es');
      expect(document.querySelector('.fi-active div[lang="es"]')).toBeVisible();
    }
    choose(controls.getByLabelText('Lesson language'),'en');
    fireEvent.click(controls.getByRole('button',{name:'Back to home'}));
    expect(language()).toHaveValue('en');
    expect(localStorage.getItem(key)).toBe('en');
    act(()=>{writeStored(key,'es');});
    expect(language()).toHaveValue('es');
  });

  it.each(['Assistant','Coordinator'] as const)('keeps the %s walkthrough local to that role',role=>{
    localStorage.setItem(key,'es');
    render(<Demo/>);
    switchTo(role);
    expect(language()).toHaveValue('es');
    choose(language(),'en');
    fireEvent.click(screen.getByText(role==='Assistant'?'Walk through a play':'Review teaching examples for a proposal'));
    openFirst();
    expect(board().getByLabelText('Lesson language')).toHaveValue('en');
    fireEvent.click(board().getByRole('button',{name:'Back to workspace'}));
    expect(localStorage.getItem(key)).toBe('es');
    switchTo('Coach');
    expect(language()).toHaveValue('es');
  });

  it('keeps the control off restricted roles and never reads or writes this preference in the trial',()=>{
    const view=render(<Demo/>);
    for(const role of ['Manager','Player','Parent','Operator','Owner','Reviewer'] as const){
      switchTo(role);
      expect(screen.queryByLabelText('Lesson language')).toBeNull();
    }
    view.unmount();
    const reads=vi.spyOn(Storage.prototype,'getItem'),writes=vi.spyOn(Storage.prototype,'setItem');
    render(<Demo trial={{day:freshDay(),role:'Coach',observe:vi.fn()}}/>);
    expect(screen.queryByLabelText('Lesson language')).toBeNull();
    expect(reads).not.toHaveBeenCalledWith(key);
    expect(writes).not.toHaveBeenCalledWith(key,expect.anything());
  });

  it('keeps the cue change in view when storage is blocked and makes that limitation explicit',()=>{
    render(<Demo/>);
    const put=Storage.prototype.setItem;
    vi.spyOn(Storage.prototype,'setItem').mockImplementation(function(this:Storage,k,v){
      if(k===key)throw Error('blocked');
      put.call(this,k,v);
    });
    choose(language(),'es');
    expect(screen.getByText(/Browser storage is unavailable/)).toBeVisible();
    expect(localStorage.getItem(key)).toBeNull();
    openFirst();
    expect(board().getByLabelText('Lesson language')).toHaveValue('es');
  });
});
