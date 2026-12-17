import React, { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { flipPlay } from '../../../../football-core/playEditsV4';
import { newZoneRehearsal, setZoneRelease } from '../../../../football-core/zoneRehearsal';
import { ClimbPanel } from '../ClimbPanel';

const choose = (name:string,value:string) => fireEvent.change(screen.getByLabelText(name),{target:{value}});
function Host() {
  const [play,setPlay] = useState(()=>newZoneRehearsal('local-demo'));
  return <>
    <button onClick={()=>setPlay(flipPlay(play))}>Mirror</button>
    <ClimbPanel play={play} onChange={setPlay}/>
  </>;
}
describe('coach-selected climbs', () => {
  it('requires both choices, persists only on apply, mirrors the pair and allows clearing it', () => {
    render(<Host/>);
    const apply = () => screen.getByRole('button',{name:'Set climb for DT-S'});
    expect(apply()).toBeDisabled();
    choose('Release from DT-S','p3');
    expect(apply()).toBeDisabled();
    choose('Linebacker for DT-S','d6');
    expect(apply()).toBeEnabled();
    fireEvent.click(apply());
    expect(screen.getByText('C → MIKE · RG stays on DT-S')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Mirror'));
    expect(screen.getByText('C → MIKE · LG stays on DT-S')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Clear climb for DT-S'}));
    expect(apply()).toBeDisabled();
    expect(screen.getByLabelText('Release from DT-S')).toHaveValue('');
  });
  it('drops unfinished choices across revisions', () => {
    render(<Host/>);
    choose('Release from DT-S','p3');
    choose('Linebacker for DT-S','d6');
    fireEvent.click(screen.getByText('Mirror'));
    expect(screen.getByLabelText('Release from DT-S')).toHaveValue('');
    expect(screen.getByLabelText('Linebacker for DT-S')).toHaveValue('');
  });
  it('offers recovery from a stale assignment without replaying it', () => {
    const next = vi.fn();
    const play = setZoneRelease(newZoneRehearsal('local-demo'),'d2','p3','d6');
    play.releases![0].partnerId = 'p2';
    render(<ClimbPanel play={play} onChange={next}/>);
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Clear saved climbs'));
    expect(next.mock.calls[0][0].releases).toBeUndefined();
  });
});
