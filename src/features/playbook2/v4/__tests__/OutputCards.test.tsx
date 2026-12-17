import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { plays } from '../../../coachDemo/catalog';
import { practicePlay } from '../../../coachDemo/rehearsal';
import { newZoneRehearsal } from '../../../../football-core/zoneRehearsal';
import { setDefense } from '../../../../football-core/playEditsV4';
import { DemoPrintCards, PrintOutput, type PrintFormat } from '../OutputCards';

const play = practicePlay(plays.find(c=>c.id==='slant-flat')!)!;
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});

describe('T-10 · revision-stamped staff outputs', () => {
  it.each<PrintFormat>(['play','scout','wristband','belt-card'])('prints one weakest badge for %s', format=>{
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026,11,16,23,30));
    const {container}=render(<PrintOutput play={play} teamName="Harbor" format={format} latestRevision={play.revision+1}/>);
    const stamp=container.querySelector('footer');
    expect(stamp).toHaveTextContent(play.name+' · rev '+play.revision+' · '+play.fieldProfileId+'/'+play.ruleProfileId+
      ' · Draft — Coach Verify · printed 2026-12-16 · Superseded — reprint');
    expect(container.textContent?.match(/Draft — Coach Verify/g)).toHaveLength(1);
    vi.setSystemTime(new Date(2026,11,17,0,30));
    fireEvent(window,new Event('beforeprint'));
    expect(stamp).toHaveTextContent('printed 2026-12-17');
    expect(stamp).toHaveTextContent('Staff v1');
  });
  it('does not leak a paused play to browser print shortcuts or a disabled button',()=>{
    const zone=newZoneRehearsal('t1');
    const {container}=render(<><DemoPrintCards play={zone}/><PrintOutput play={zone} teamName="A" format="scout"/></>);
    expect(screen.getByRole('button',{name:'Print play card'})).toBeDisabled();
    expect(container.querySelector('.pb4-print')).toHaveTextContent('Printing paused.');
    expect(container.querySelector('.pb4-print article')).toBeNull();
  });
  it('allows an undecided coverage to print a staff scout card but withholds both wearable formats',()=>{
    const pending=setDefense(play,'cover-2');
    render(<DemoPrintCards play={pending}/>);
    const choose=(value:string)=>fireEvent.change(screen.getByLabelText('Card format'),{target:{value}});
    choose('scout');
    expect(screen.getByRole('button',{name:'Print scout card'})).toBeEnabled();
    choose('wristband');
    expect(screen.getByRole('button',{name:'Print wristband'})).toBeDisabled();
    choose('belt-card');
    expect(screen.getByRole('button',{name:'Print belt card'})).toBeDisabled();
  });
  it('renders only the chosen offline output while printing and removes it after printing',()=>{
    const print=vi.fn(()=>expect(document.querySelector('.pb4-print .pb4-wristband')).toHaveTextContent(play.name));
    vi.stubGlobal('print',print);
    render(<DemoPrintCards play={play}/>);
    fireEvent.change(screen.getByLabelText('Card format'),{target:{value:'wristband'}});
    fireEvent.click(screen.getByRole('button',{name:'Print wristband'}));
    expect(print).toHaveBeenCalledOnce();
    fireEvent(window,new Event('afterprint'));
    expect(document.querySelector('.pb4-print')).toBeNull();
  });
});
