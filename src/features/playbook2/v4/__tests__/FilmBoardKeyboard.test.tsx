import React from 'react';
import {cleanup,fireEvent,render,screen,within} from '@testing-library/react';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {plays} from '../../../coachDemo/catalog';
import {practicePlay} from '../../../coachDemo/rehearsal';
import {ClassroomBoard,FilmBoard} from '../FilmBoard';

const slant=practicePlay(plays.find(play=>play.id==='slant-flat')!)!;
const zone=practicePlay(plays.find(play=>play.id==='inside-zone@1')!)!;
const dialog=HTMLDialogElement.prototype;
const original={showModal:dialog.showModal,close:dialog.close};
beforeEach(()=>{
  dialog.showModal=function(){this.open=true;};
  dialog.close=function(){this.open=false;};
});
afterEach(()=>{
  cleanup();
  vi.restoreAllMocks();
  Object.assign(dialog,original);
  localStorage.clear();
});

describe('Coach all 22 keyboard and classroom boundaries',()=>{
  it('closes the modal before removal so native focus restoration can run',()=>{
    const connected:boolean[]=[];
    dialog.close=function(){connected.push(this.isConnected);this.open=false;};
    render(<FilmBoard play={slant} alternate={zone}/>);
    fireEvent.click(screen.getByRole('button',{name:'Coach all 22'}));
    const board=screen.getByRole('dialog',{name:'Coach all 22'});
    fireEvent(board,new Event('cancel',{cancelable:true}));
    expect(board).not.toBeInTheDocument();
    expect(connected).toEqual([true]);
  });

  it('wraps both directions at the visible summary, then includes links when notes open',()=>{
    render(<ClassroomBoard kind="slant-flat" slant={slant} zone={zone} close={vi.fn()}/>);
    const board=screen.getByRole('dialog');
    const first=within(board).getByRole('button',{name:'Back to home'});
    const notes=board.querySelector<HTMLDetailsElement>('details.fi-evidence')!;
    const summary=notes.querySelector<HTMLElement>('summary')!;
    const links=notes.querySelectorAll<HTMLAnchorElement>('a[href]');
    expect(links.length).toBeGreaterThan(0);
    const last=links[links.length-1];
    // Reproduce Chrome returning nonempty rectangles even inside collapsed details.
    vi.spyOn(HTMLElement.prototype,'getClientRects').mockReturnValue({length:1} as DOMRectList);
    for(const open of [false,true]){
      notes.open=open;
      const end=open?last:summary;
      end.focus();
      expect(fireEvent.keyDown(end,{key:'Tab'})).toBe(false);
      expect(first).toHaveFocus();
      expect(fireEvent.keyDown(first,{key:'Tab',shiftKey:true})).toBe(false);
      expect(end).toHaveFocus();
    }
  });

  it('keeps the staff walkthrough read-only after a language and teaching example change',()=>{
    const writes=vi.spyOn(Storage.prototype,'setItem');
    render(<ClassroomBoard readOnly kind="slant-flat" slant={slant} zone={zone} close={vi.fn()}/>);
    const board=within(screen.getByRole('dialog'));
    fireEvent.change(board.getByLabelText('Lesson language'),{target:{value:'es'}});
    fireEvent.change(board.getByLabelText('Teaching example'),{target:{value:'punt-coverage'}});
    expect(board.getByRole('region',{name:'Current teaching rules'})).toHaveTextContent(/Only the head coach/);
    expect(board.queryByLabelText('Punt example competition')).toBeNull();
    expect(board.queryByRole('button',{name:/approve|publish|send|share/i})).toBeNull();
    expect(board.queryByLabelText(/^Call ·/)).toBeNull();
    expect(writes).not.toHaveBeenCalled();
  });
});
