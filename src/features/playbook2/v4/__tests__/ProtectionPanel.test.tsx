import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SPREAD_FORMATIONS } from '../../../../football-core/content/formations.spread';
import { assignRoute, flipPlay, setDefense } from '../../../../football-core/playEditsV4';
import { createPlayDocV4 } from '../../../../football-core/playDocumentV4';
import { ProtectionPanel } from '../ProtectionPanel';

const initial = createPlayDocV4('test', SPREAD_FORMATIONS.find(f => f.id === 'doubles')!, 'Doubles');
const play = setDefense(initial, 'cover-3');
const button = (name: string) => screen.getByRole('button', { name });
const choose = (name: string, value: string) =>
  fireEvent.change(screen.getByRole('combobox', { name }), { target: { value } });

describe('pass protection controls', () => {
  it('previews without changing a draft and resets any pending choice across a flip', () => {
    const onChange = vi.fn(), onSelect = vi.fn();
    const { rerender } = render(<ProtectionPanel play={play} onChange={onChange} onSelect={onSelect} />);
    choose('Protection call', 'full-slide');
    choose('Slide direction', 'left');
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(button('Apply protection'));
    const saved = onChange.mock.calls[0][0];
    expect(saved.protection).toEqual({ kind: 'full-slide', side: 'left' });
    rerender(<ProtectionPanel play={saved} onChange={onChange} onSelect={onSelect} />);
    fireEvent.click(screen.getByRole('button', { name: /^LT · Left C/ }));
    expect(onSelect).toHaveBeenCalledWith('p1');
    choose('Protection call', 'half-slide');
    rerender(<ProtectionPanel play={flipPlay(saved)} onChange={onChange} onSelect={onSelect} />);
    expect(screen.getByRole('combobox', { name: 'Slide direction' })).toHaveValue('right');
    expect(screen.getByRole('combobox', { name: 'Protection call' })).toHaveValue('full-slide');
    fireEvent.click(button('Clear protection'));
    expect(onChange.mock.calls[1][0].protection).toBeUndefined();
  });

  it('requires the look and keeps an assigned RB route during a switch to five', () => {
    const onChange = vi.fn();
    const { rerender } = render(<ProtectionPanel play={initial} onChange={onChange} />);
    expect(screen.getByText(/Add a defensive look/)).toBeInTheDocument();
    rerender(<ProtectionPanel play={assignRoute(play, 'p7', 'go')} onChange={onChange}/>);
    expect(button('Apply protection')).toBeDisabled();
    choose('Protection call', 'big-on-big');
    choose('Point linebacker', 'd7');
    fireEvent.click(button('Apply protection'));
    expect(onChange.mock.calls[0][0].protection.pointId).toBe('d7');
    expect(onChange.mock.calls[0][0].assignments).toContainEqual(expect.objectContaining({ playerId: 'p7', kind: 'route' }));
  });
});
