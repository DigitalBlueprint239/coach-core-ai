// @vitest-environment jsdom
import React from 'react';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {Demo} from './Demo';
import {draftFromDay,loadManagerDraft,publishLogisticsDraft} from './logistics';
import {freshDay,type Role} from './practice';
import {restore,save} from './session';

const role=(value:Role)=>fireEvent.change(screen.getByLabelText('Demo role'),{target:{value}});
const click=(name:string)=>fireEvent.click(screen.getByRole('button',{name}));
const publish='Publish update to families';
const dialog=HTMLDialogElement.prototype;
const original={showModal:dialog.showModal,close:dialog.close};
beforeEach(()=>{
  dialog.showModal=function(){this.open=true;};
  dialog.close=function(){this.open=false;};
  vi.stubGlobal('matchMedia',()=>({matches:false,addEventListener:vi.fn(),removeEventListener:vi.fn()}));
  vi.stubGlobal('scrollTo',vi.fn());
});
afterEach(()=>{
  cleanup();Object.assign(dialog,original);
  vi.restoreAllMocks();vi.unstubAllGlobals();
  localStorage.clear();sessionStorage.clear();
});
function openDraft(){
  render(<Demo/>);
  role('Manager');
  click('+5 min');
  expect(loadManagerDraft()?.baseRevision).toBe(0);
}
function publishElsewhere(){
  const saved=restore();
  const day=publishLogisticsDraft(saved.day,{...draftFromDay(saved.day),place:1});
  expect(save({...saved,day})).toBe(true);
}

it('clears a Rev 0 private draft even when reset is confirmed from another role',()=>{
  openDraft();
  role('Coach');click('Reset demo');click('Reset practice');
  expect(loadManagerDraft()).toBeUndefined();
  role('Manager');
  expect(screen.getByRole('button',{name:publish})).toBeDisabled();
  expect(screen.getByText(/Current family notice \(Rev 0\)/)).toBeVisible();
});

it('reloads the actual newer notice before a single publication of the next revision',()=>{
  openDraft();publishElsewhere();click(publish);
  expect(screen.getByText(/Publish blocked/)).toBeVisible();
  expect(loadManagerDraft()?.baseRevision).toBe(0);
  click('Reload latest notice');
  expect(screen.getByLabelText('Location')).toHaveValue('1');
  expect(screen.getByRole('button',{name:publish})).toBeDisabled();
  expect(loadManagerDraft()).toBeUndefined();
  click('+5 min');click(publish);
  expect(restore().day.logistics.revision).toBe(2);
  role('Parent');
  const link=screen.getByRole('link',{name:/Download calendar/});
  const body=decodeURIComponent(link.getAttribute('href')!);
  expect(body).toContain('LOCATION:Indoor turf');
  expect(body).toContain('SEQUENCE:2');
});

it('preserves a newer practice when switching roles would autosave a stale session',()=>{
  openDraft();publishElsewhere();role('Parent');
  expect(restore().day.logistics.revision).toBe(1);
  expect(restore().day.place).toBe(1);
  expect(screen.queryByText(/5:50 PM/)).toBeNull();
  role('Manager');
  expect(screen.getByText(/Publish blocked/)).toBeVisible();
  click('Reload latest notice');
  expect(screen.getByLabelText('Location')).toHaveValue('1');
});

it('keeps the private draft on failed publication and allows retry',()=>{
  openDraft();
  const setter=vi.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw Error('quota');});
  click(publish);
  expect(screen.getByText(/Could not publish/)).toBeVisible();
  expect(restore().day.logistics.revision).toBe(0);
  expect(loadManagerDraft()?.baseRevision).toBe(0);
  setter.mockRestore();
  click(publish);
  expect(restore().day.logistics.revision).toBe(1);
  expect(loadManagerDraft()).toBeUndefined();
});

it('warns when draft edits cannot be saved and isolates the separate usability study',()=>{
  openDraft();
  const setter=vi.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw Error('quota');});
  click('+5 min');
  expect(screen.getByText(/Draft changes are in memory only/)).toBeVisible();
  setter.mockRestore();
  cleanup();
  render(<Demo trial={{day:freshDay(),role:'Manager',observe:vi.fn()}}/>);
  expect(screen.getByRole('button',{name:publish})).toBeDisabled();
  click('+5 min');click(publish);
  expect(loadManagerDraft()?.baseRevision).toBe(0);
  expect(restore().day.logistics.revision).toBe(0);
});
