import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SmartPlaybook, { localPlaybookKey } from '../../../components/SmartPlaybook/SmartPlaybook';

vi.mock('../../../components/SmartPlaybook/components/CanvasArea', () => ({ default: () => null }));
vi.mock('../../../components/SmartPlaybook/components/Onboarding', () => ({ default: () => null }));
vi.mock('../../../components/SmartPlaybook/components/SaveLoadPanel', () => ({
  default: ({ onLoad, onSave, canSave }: { onLoad(): void; onSave(): void; canSave: boolean }) => (
    <>
      <button type="button" onClick={onLoad}>Open library</button>
      <button type="button" disabled={!canSave} onClick={onSave}>Save drawing</button>
    </>
  ),
}));

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

const scope = { uid: 'coach', teamId: 't1' };
const key = localPlaybookKey(scope);
const oldPlay = { id: 'a', name: 'Old Mesh', phase: 'offense', type: 'pass', players: [], routes: [], createdAt: '2026-10-01' };
const newerPlay = { id: 'b', name: 'New Smash', schemaVersion: 2, coordinateProfile: 'cc-yards-v1', teamId: 't1' };
const click = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
async function prepareSave() {
  await click(/Shotgun/);
  await click('Save drawing');
  await userEvent.type(screen.getByLabelText('Play Name'), 'Falcons');
}

describe('the old Smart Playbook', () => {
  it('never lists a version-2 play', async () => {
    localStorage.setItem(key, JSON.stringify([oldPlay, newerPlay]));
    const writes = vi.spyOn(Storage.prototype, 'setItem');
    render(<SmartPlaybook scope={scope} />);
    await userEvent.click(screen.getByRole('button', { name: 'Open library' }));
    expect(screen.getByText('Old Mesh')).toBeInTheDocument();
    expect(screen.queryByText('New Smash')).not.toBeInTheDocument();
    expect(writes.mock.calls.some(([k]) => k === key)).toBe(false);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await userEvent.click(within(screen.getByText('Old Mesh').parentElement!).getByRole('button', { name: 'Delete' }));
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual([newerPlay]);
  });

  it('preserves unowned data without reading it and isolates actual saves across teams and accounts', async () => {
    const oldKey = 'smartPlaybook_plays';
    const original = JSON.stringify([oldPlay]);
    localStorage.setItem(oldKey, original);
    localStorage.setItem(key, JSON.stringify([newerPlay]));
    const reads = vi.spyOn(Storage.prototype, 'getItem');
    const { rerender } = render(<SmartPlaybook scope={scope} />);
    expect(screen.getByText(/without a confirmed owner/i)).toBeInTheDocument();
    await prepareSave();
    await click('Save Play');
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual([newerPlay, expect.objectContaining({ name: 'Falcons' })]);
    for (const next of [{ ...scope, teamId: 't2' }, { ...scope, uid: 'other' }]) {
      rerender(<SmartPlaybook scope={next} />);
      expect(screen.getByRole('button', { name: 'Save drawing' })).toBeDisabled();
      await click('Open library');
      expect(screen.getByText('No plays saved.')).toBeInTheDocument();
      expect(localStorage.getItem(localPlaybookKey(next))).toBeNull();
    }
    rerender(<SmartPlaybook scope={scope} />);
    await click('Open library');
    expect(screen.getByText('Falcons')).toBeInTheDocument();
    expect(screen.queryByText('Old Mesh')).not.toBeInTheDocument();
    expect(reads).not.toHaveBeenCalledWith(oldKey);
    expect(localStorage.getItem(oldKey)).toBe(original);
    expect(localPlaybookKey({ uid: 'a:b', teamId: 'c' })).not.toBe(localPlaybookKey({ uid: 'a', teamId: 'b:c' }));
  });

  it('keeps unscoped sessions temporary and never replaces damaged scoped records', async () => {
    localStorage.setItem(key, '{bad json');
    const { rerender } = render(<SmartPlaybook />);
    await click(/Shotgun/);
    expect(screen.getByRole('button', { name: 'Save drawing' })).toBeDisabled();
    rerender(<SmartPlaybook scope={scope} />);
    await click(/Shotgun/);
    expect(screen.getByText(/saving is disabled/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save drawing' })).toBeDisabled();
    expect(localStorage.getItem(key)).toBe('{bad json');
    expect(localStorage.getItem('smartPlaybook_plays')).toBeNull();
  });

  it('leaves changes open on stale or failed writes and preserves the other tab’s save on retry', async () => {
    render(<SmartPlaybook scope={scope} />);
    await prepareSave();
    const competing = JSON.stringify([oldPlay]);
    localStorage.setItem(key, competing);
    await click('Save Play');
    expect(localStorage.getItem(key)).toBe(competing);
    expect(screen.getByLabelText('Play Name')).toHaveValue('Falcons');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new Error('quota'); });
    await click('Save Play');
    expect(screen.getByLabelText('Play Name')).toHaveValue('Falcons');
    expect(localStorage.getItem(key)).toBe(competing);
    await click('Save Play');
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual([oldPlay, expect.objectContaining({ name: 'Falcons' })]);
  });
});
