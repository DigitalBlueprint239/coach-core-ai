import React from 'react';
import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createPlayDocV4 } from '../../../../football-core/playDocumentV4';
import { SPREAD_FORMATIONS } from '../../../../football-core/content/formations.spread';
import { installPass } from '../../../../football-core/passInstall';
import { flipPlay, setBall } from '../../../../football-core/playEditsV4';
import { PassInstallPanel } from '../PassInstallPanel';

const source = createPlayDocV4('demo', SPREAD_FORMATIONS.find(f => f.id === 'doubles')!);

describe('Pass install preview', () => {
  it('previews all four jobs before a single atomic edit and clears pending choices on a flip', () => {
    const onChange = vi.fn();
    const view = render(<PassInstallPanel play={source} onChange={onChange} />);
    const select = view.getByRole('combobox', { name:'Pass concept' });
    expect(view.queryByRole('option',{name:'Flood'})).toBeNull();
    fireEvent.change(select, {target:{value:'mesh'}});
    expect(onChange).not.toHaveBeenCalled();
    expect(view.getByText(/7.5 yd/)).toBeVisible();
    fireEvent.click(view.getByRole('button', {name:'Apply routes'}));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(installPass(source,'mesh'));
    view.rerender(<PassInstallPanel play={flipPlay(source)} onChange={onChange} />);
    expect(select).toHaveValue('');
  });

  it('explains a blocked boundary flat while keeping the compatible pass available', () => {
    const trips = createPlayDocV4('demo', SPREAD_FORMATIONS.find(f => f.id === 'trips-right')!);
    const onChange = vi.fn();
    const view = render(<PassInstallPanel play={setBall(trips, 'right')} onChange={onChange} />);
    expect(view.getByRole('status')).toHaveTextContent(/Stick.*10-yard flat.*opposite hash/);
    expect(view.getByRole('option', { name: /Stick/ })).toBeDisabled();
    expect(view.getByRole('option', { name: 'Flood' })).toBeEnabled();
    fireEvent.change(view.getByLabelText('Pass concept'), { target: { value: 'flood' } });
    expect(view.getByRole('button', { name: 'Apply routes' })).toBeEnabled();
    const open = setBall(trips, 'left');
    view.rerender(<PassInstallPanel play={open} onChange={onChange} />);
    expect(view.queryByRole('status')).toBeNull();
    expect(view.queryByRole('button', { name: 'Apply routes' })).toBeNull();
    expect(view.getByRole('option', { name: 'Stick' })).toBeEnabled();
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(view.getByLabelText('Pass concept'), { target: { value: 'stick' } });
    fireEvent.click(view.getByRole('button', {name:'Apply routes'}));
    expect(onChange).toHaveBeenCalledWith(installPass(open,'stick'));
  });

  it('previews legacy split adjustments before the coach applies any changes', () => {
    const saved = { ...source, ball: { hash: 'left' as const } };
    const onChange = vi.fn();
    const view = render(<PassInstallPanel play={saved} onChange={onChange} />);
    fireEvent.change(view.getByLabelText('Pass concept'), { target: { value:'slant-flat' } });
    expect(view.getByText(/Adjust splits.*X 10\.5 yd.*H 6\.5 yd/)).toBeVisible();
    fireEvent.click(view.getByRole('button', { name:'Cancel' }));
    expect(onChange).not.toHaveBeenCalled();
    expect(saved.players).toEqual(source.players);
  });

  it('makes replacement explicit and prevents reapplication on unrelated edits', () => {
    const play = installPass(source,'curl-flat');
    const onChange = vi.fn();
    const view = render(<PassInstallPanel play={play} onChange={onChange} />);
    fireEvent.change(view.getByLabelText('Pass concept'), { target:{value:'slant-flat'} });
    expect(view.getByText(/replace/i)).toBeVisible();
    fireEvent.click(view.getByRole('button', {name:'Cancel'}));
    expect(onChange).not.toHaveBeenCalled();
    expect(view.getByLabelText('Pass concept')).toHaveValue('');
  });
});
