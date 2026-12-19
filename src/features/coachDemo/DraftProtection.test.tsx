// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { confirmProgression, inspectPlayV4 } from '../../football-core/checksV4';
import { setDefensiveCall } from '../../football-core/defensiveCalls';
import { withFilmChoices } from '../../football-core/filmInstall';
import { assignRoute, flipPlay, setDefensiveFront, setProtect } from '../../football-core/playEditsV4';
import { validatePlayDocV4, type PlayDocV4 } from '../../football-core/playDocumentV4';
import { setHot, togglePressure } from '../../football-core/pressure';
import { protectionReview } from '../../football-core/protection';
import { plays } from './catalog';
import { DraftProtection } from './DraftProtection';
import { practicePlay } from './rehearsal';

afterEach(cleanup);
const base = practicePlay(plays.find(p => p.id === 'slant-flat')!)!;
const id = (role: string) => base.players.find(p => p.role === role)!.id;
const btn = (name: string) => screen.getByRole('button', {name});
const click = (name: string) => fireEvent.click(btn(name));
const summary = () => screen.getByText(/^Pass protection ·/);
const table = () => within(screen.getByRole('table', {name:'Protection assignments'}));
function open(start=base) {
  let play = start;
  const pending = vi.fn();
  const edit = vi.fn((change:(p:PlayDocV4)=>PlayDocV4) => update(change(play)));
  const pane = () => <DraftProtection play={play} edit={edit} onPending={pending}/>;
  const view = render(pane());
  function update(next:PlayDocV4) {
    play = next;
    view.rerender(pane());
  }
  fireEvent.click(summary());
  return {current:()=>play, update, edit, pending};
}

it('previews by keyboard, then returns focus on cancel or apply without a speculative edit',async () => {
  const user = userEvent.setup();
  const {current,edit,pending} = open();
  expect(summary()).toHaveTextContent('Half slide right');
  btn('Full slide left').focus();
  await user.keyboard('{Enter}');
  expect(pending).toHaveBeenLastCalledWith(true);
  expect(btn('Full slide left')).toHaveAttribute('aria-pressed','true');
  expect(current()).toBe(base);
  click('Cancel protection change');
  expect(pending).toHaveBeenLastCalledWith(false);
  expect(summary()).toHaveFocus();
  expect(edit).not.toHaveBeenCalled();
  fireEvent.click(summary());
  click('Half slide right');
  expect(screen.queryByRole('button',{name:'Apply protection'})).toBeNull();
  click('Full slide left');
  click('Apply protection');
  expect(current().protection).toEqual({kind:'full-slide',side:'left'});
  expect(summary()).toHaveFocus();
  expect(summary()).toHaveTextContent('Full slide left');
  expect(edit).toHaveBeenCalledTimes(1);
  expect(pending).toHaveBeenLastCalledWith(false);
  expect(inspectPlayV4(current()).qb.kind).toBe('install');
});

it.each(['43-over','nickel-425','34-base'])('previews and installs both twists and blitzers after a mirror on %s', front => {
  const start = setDefensiveCall(setDefensiveFront(base,front),'double-fire+tex+opp-et+roll-3');
  const {current,update} = open(start);
  const back = (value:string) => expect(table().getByRole('row',{name:/^RB /})).toHaveTextContent(value);
  back(front==='34-base'?'DE-W':'WILL');
  click('Full slide left');
  back(front==='34-base'?'NT':'DT-S');
  expect(table().getAllByRole('row')).toHaveLength(7);
  expect(screen.getByText(/after the exchange/)).toBeVisible();
  click('Apply protection');
  const installed = current();
  expect(installed.defense).toEqual(start.defense);
  expect(validatePlayDocV4(installed)).toEqual([]);
  const flipped = flipPlay(installed);
  update(flipped);
  expect(summary()).toHaveTextContent('Full slide right');
  fireEvent.click(summary());
  const preview = table().getAllByRole('row').slice(1);
  const jobs = protectionReview(flipped)!.jobs;
  expect(new Set(Object.values(jobs).map(j=>j.targetId)).size).toBe(6);
  for(const row of preview) {
    const player = flipped.players.find(p=>p.role===within(row).getByRole('rowheader').textContent)!;
    const target = flipped.defense!.defenders.find(d=>d.id===jobs[player.id].targetId)!;
    expect(within(row).getByRole('cell')).toHaveTextContent(target.role);
  }
  click('Half slide right');
  back(front==='34-base'?'WILL':'MIKE');
  click('Apply protection');
  expect(current().protection).toEqual({kind:'half-slide',side:'right'});
  expect(current().defense).toEqual(flipped.defense);
});

it('clears a preview on close, mirror, undo and unmount',async()=>{
  const {update,edit,pending} = open();
  click('Half slide left');
  fireEvent.click(summary());
  await waitFor(()=>expect(pending).toHaveBeenLastCalledWith(false));
  fireEvent.click(summary());
  click('Full slide left');
  update(flipPlay(base));
  expect(pending).toHaveBeenLastCalledWith(false);
  update(base);
  expect(screen.queryByRole('button',{name:'Apply protection'})).toBeNull();
  click('Full slide right');
  cleanup();
  expect(pending).toHaveBeenLastCalledWith(false);
  expect(edit).not.toHaveBeenCalled();
});

it('warns before clearing custom progression and hot answer and leaves both intact on cancel',()=>{
  const defender = base.defense!.defenders.find(d=>d.role==='MIKE')!.id;
  const rush = togglePressure(assignRoute(base,id('X'),'hitch',7),defender);
  const start = setHot(confirmProgression(rush,[id('X'),id('Z')]),defender,id('X'));
  expect(start.hot?.defenderId).toBe(defender);
  const {current} = open(start);
  click('Full slide right');
  expect(screen.getByText(/clears your QB order/)).toBeVisible();
  expect(screen.getByText(/clears your hot answer/)).toBeVisible();
  click('Cancel protection change');
  expect(current()).toEqual(start);
  fireEvent.click(summary());
  click('Full slide right');
  click('Apply protection');
  expect(current().hot).toBeUndefined();
  expect(current().read).toEqual([]);
  expect(inspectPlayV4(current()).qb.kind).toBe('review');
  expect(start.read).toHaveLength(2);
});

it('blocks an unaccounted rusher and a conflicting manual job',()=>{
  const sam = base.defense!.defenders.find(d=>d.role==='SAM')!.id;
  const {update,edit} = open(togglePressure(base,sam));
  click('Full slide right');
  expect(btn('Apply protection')).toBeDisabled();
  expect(screen.getByText(/Unaccounted for · SAM/)).toBeVisible();
  update(setProtect(base,id('RB'),'slide'));
  expect(screen.getByText(/RB has a manual protection/)).toBeVisible();
  expect(screen.queryByRole('button',{name:'Full slide right'})).toBeNull();
  expect(edit).not.toHaveBeenCalled();
});

it('honors a staff protection rule and never replaces a five-man release or a run',()=>{
  const start = withFilmChoices(base,{sf_protection_package:'full_slide_no_rb_checkdown'});
  const {update,edit} = open(start);
  expect(summary()).toHaveTextContent('Full slide right');
  click('Half slide right');
  expect(btn('Apply protection')).toBeDisabled();
  expect(screen.getByText(/staff call sets Full slide right/)).toBeVisible();
  update(withFilmChoices(base,{sf_protection_package:'five_man_free_rb_release'}));
  expect(screen.getByText(/Five-man protection is set/)).toBeVisible();
  expect(screen.queryByRole('button',{name:'Full slide right'})).toBeNull();
  update(practicePlay(plays.find(p => p.id === 'inside-zone@1')!)!);
  expect(screen.queryByText(/Pass protection/)).toBeNull();
  expect(edit).not.toHaveBeenCalled();
});
