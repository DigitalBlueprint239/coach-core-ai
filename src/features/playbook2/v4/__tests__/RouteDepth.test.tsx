import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { RouteDepth } from '../RouteDepth';

function setup() {
  const change = vi.fn();
  function Editor() {
    const [depth, setDepth] = useState(12);
    return <RouteDepth id="test-depth" routeId="corner" depth={depth} onChange={next => {
      change(next);
      setDepth(next);
    }} />;
  }
  render(<Editor />);
  return { field: screen.getByRole('spinbutton', { name: 'Depth (yards)' }), change };
}

describe('Route depth entry', () => {
  it('retains the first digit of a two-digit Corner without committing a backward stem', async () => {
    const { field, change } = setup();
    await userEvent.clear(field);
    await userEvent.type(field, '1');
    expect(field).toHaveValue(1);
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription(/5\.5.*40/);
    expect(change).not.toHaveBeenCalled();
    await userEvent.type(field, '6');
    expect(field).toHaveValue(16);
    expect(change.mock.calls).toEqual([[16]]);
    expect(field).not.toHaveAttribute('aria-invalid', 'true');
    await userEvent.keyboard('{Enter}');
    expect(change).toHaveBeenCalledTimes(1);
  });

  it('accepts the exact half-yard limit and updates the diagram immediately', async () => {
    const { field, change } = setup();
    await userEvent.clear(field);
    await userEvent.type(field, '5.5');
    expect(field).toHaveValue(5.5);
    expect(change.mock.calls).toEqual([[5.5]]);
    fireEvent.change(field, { target: { value: '16' } });
    expect(change.mock.calls).toEqual([[5.5], [16]]);
  });

  it.each(['', '2', '7.25', '41'])('restores the previous route on blur after entering "%s"', value => {
    const { field, change } = setup();
    fireEvent.change(field, { target: { value } });
    fireEvent.blur(field);
    expect(field).toHaveValue(12);
    expect(change).not.toHaveBeenCalled();
    expect(field).toHaveAccessibleDescription(/unchanged/i);
  });

  it('uses Enter to reject an invalid draft and Escape to dismiss it without another edit', async () => {
    const { field, change } = setup();
    await userEvent.clear(field);
    await userEvent.type(field, '2{Enter}');
    expect(field).toHaveValue(12);
    expect(field).toHaveAccessibleDescription(/unchanged/i);
    await userEvent.clear(field);
    await userEvent.type(field, '1{Escape}');
    expect(field).toHaveValue(12);
    expect(field).not.toHaveAttribute('aria-invalid', 'true');
    expect(field).not.toHaveAccessibleDescription(/unchanged/i);
    expect(change).not.toHaveBeenCalled();
  });

  it('updates the depth and minimum on external edits without applying the previous draft', () => {
    const change = vi.fn();
    const { rerender } = render(<RouteDepth id="depth" routeId="corner" depth={12} onChange={change} />);
    const field = screen.getByLabelText('Depth (yards)');
    fireEvent.change(field, { target: { value: '1' } });
    rerender(<RouteDepth id="depth" routeId="corner" depth={14} onChange={change} />);
    expect(field).toHaveValue(14);
    rerender(<RouteDepth id="depth" routeId="swing" depth={1} onChange={change} />);
    expect(field).toHaveAttribute('min', '0');
    fireEvent.change(field, { target: { value: '0' } });
    expect(change.mock.calls).toEqual([[0]]);
  });
});
