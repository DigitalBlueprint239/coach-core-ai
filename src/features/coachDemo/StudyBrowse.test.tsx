import React from 'react';
import {cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {plays} from './catalog';
import {freshDay} from './practice';
import {Study} from './Study';

afterEach(()=>{cleanup();vi.unstubAllGlobals();sessionStorage.clear();localStorage.clear();});

const button=(name:string|RegExp)=>screen.getByRole('button',{name});
const click=(name:string|RegExp)=>fireEvent.click(button(name));
const search=(value:string)=>fireEvent.change(screen.getByRole('searchbox',{name:'Search library'}),{target:{value}});
function open(canEdit=true){
  const change=vi.fn(),onInstall=vi.fn();
  render(<Study initial="Plays" day={freshDay()} change={change} onInstall={onInstall}
    canEdit={canEdit} coordinator={!canEdit} rehearse={vi.fn()}/>);
  return {change,onInstall};
}

describe('Playbook browsing',()=>{
  it('explains a held Inside Zone rep and restores keyboard focus after each explicit choice',async()=>{
    const {change,onInstall}=open();
    click(/^Inside Zone/i);
    const run=button('Run in 3D');
    expect(run).toBeDisabled();
    expect(run).toHaveAccessibleDescription(/who climbs to MIKE/);
    click('Review calls (3)');
    expect(document.activeElement).toHaveTextContent(/who climbs to MIKE/);
    click('C to MIKE');
    await waitFor(()=>expect(document.activeElement?.tagName).toBe('B'));
    expect(document.activeElement).toHaveTextContent(/who climbs to WILL/);
    expect(run).toBeDisabled();
    click('LT to WILL');
    await waitFor(()=>expect(document.activeElement?.textContent).toMatch(/^How do you account for DE-W/));
    click('Leave DE-W unblocked by design');
    await waitFor(()=>expect(run).toHaveFocus());
    expect(run).toBeEnabled();
    expect(run).not.toHaveAttribute('aria-describedby');
    expect(onInstall).not.toHaveBeenCalled();
    expect(change).not.toHaveBeenCalled();
  });
  it('does not offer staff choices to a coordinator with read-only play access',()=>{
    open(false);
    click(/^Inside Zone/i);
    expect(button('Run in 3D')).toHaveAccessibleDescription(/head coach needs to review/);
    expect(screen.queryByRole('button',{name:/Review call/})).toBeNull();
    expect(screen.queryByRole('button',{name:'C to MIKE'})).toBeNull();
  });
  it('moves keyboard focus to the chosen play with edit one Tab away, before the drawing and defense',async()=>{
    const user=userEvent.setup();
    const {change,onInstall}=open();
    button(/^Slant-flat/i).focus();
    await user.keyboard('{Enter}');
    await waitFor(()=>expect(screen.getByRole('heading',{name:/^Slant-flat$/i})).toHaveFocus());
    await user.tab();
    const edit=button('Edit a copy');
    expect(edit).toHaveFocus();
    const drawing=screen.getByRole('img',{name:/Doubles · Slant-flat/i});
    expect(edit.compareDocumentPosition(drawing)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(drawing.compareDocumentPosition(screen.getByLabelText('Ball hash'))&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    click('Mirror drawing');
    expect(button('Add to team install')).toHaveAccessibleDescription(/mirrored base call for Slant-flat/);
    expect(change).not.toHaveBeenCalled();
    expect(onInstall).not.toHaveBeenCalled();
  });

  it('links an alignment to exact plays, then recovers the full catalog from a dead end',()=>{
    open();
    click('Formations');search('2x2');click(/^Doubles/);
    click(/^See \d+ Doubles plays/);
    const shelf=within(screen.getByRole('region',{name:'Plays'}));
    expect(shelf.getAllByRole('button')).toHaveLength(plays.filter(p=>p.formationId==='doubles').length);
    expect(shelf.queryByRole('button',{name:/^Flood/})).toBeNull();
    search('Slant Flat');expect(shelf.getByRole('button',{name:/^Slant-flat/i})).toBeVisible();
    search('impossible play');click('Clear filters');
    expect(button(/^Flood/)).toBeVisible();
    click('Formations');search('4-3 Over');click(/^4-3 Over/);
    expect(screen.getByText(/Alignment only/)).toBeVisible();
    expect(screen.queryByRole('button',{name:'Edit a copy'})).toBeNull();
    expect(screen.queryByRole('button',{name:'Run in 3D'})).toBeNull();
  });

  it('retains the 2D-only path and coach permissions',()=>{
    open(false);
    expect(screen.queryByRole('button',{name:'Edit a copy'})).toBeNull();
    search('Power Pass');click(/^Power Pass/);
    expect(screen.getByText(/2D only/)).toBeVisible();
    expect(screen.queryByRole('button',{name:'Run in 3D'})).toBeNull();
    expect(button('Mirror drawing')).toBeEnabled();
  });
});
