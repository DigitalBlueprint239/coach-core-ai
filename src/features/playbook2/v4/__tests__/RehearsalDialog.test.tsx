import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { vi } from 'vitest';
import { clearPlayer, movePlayer, setRoutePoints, type PlayDocV4 } from '../../../../football-core';
import { newZoneRehearsal, resolveRehearsal } from '../../../../football-core/zoneRehearsal';
import { teachingMotion } from '../../../../football-core/teachingMotion';
import { sx, sy } from '../../field/geometry';
import { RehearsalDialog } from '../RehearsalDialog';
import type { FieldSceneProps } from '../scene/FieldScene';

// jsdom has no GPU. Only the lazy renderer is substituted. Feed back the same selection,
// loading and context-loss events as the real scene, leaving projection and 2D rendering intact.
vi.mock('../scene/FieldScene', () => ({
  default: (props: FieldSceneProps) => (
    <div data-testid="scene" data-selected={props.selected} data-camera={props.camera} data-time={props.time}
      data-motion={JSON.stringify(props.motion)} data-clean={props.clean}
      data-ball={JSON.stringify(props.ball)} data-positions={JSON.stringify(props.positions)}>
      <button onClick={props.onReady}>Scene ready</button>
      <button onClick={() => props.onSelect(props.play.players.find(p => p.role === 'QB')!.id)}>Pick QB in 3D</button>
      <button onClick={props.onFailure}>Lose context</button>
    </div>
  ),
}));

const draft = () => newZoneRehearsal('team');
const id = (p: PlayDocV4, role: string) => p.players.find(player => player.role === role)!.id;
const button = (name: string) => screen.getByRole('button', { name });
const click = (name: string) => fireEvent.click(button(name));
const cursor = () => screen.getByLabelText('Rehearsal time') as HTMLInputElement;
const scrub = (t: number) => fireEvent.change(cursor(), { target: { value: String(t) } });
const field = () => screen.getByRole('group', { name: 'Rehearsal field' });
function open(play: PlayDocV4, props: Partial<React.ComponentProps<typeof RehearsalDialog>> = {}) {
  const onClose = vi.fn();
  const view = render(<RehearsalDialog context="Practice · Rev 1" play={play} onClose={onClose} {...props} />);
  return { ...view, onClose };
}

describe('private rehearsal, selection and transport', () => {
  it('steps the stored exchange, selects from the field, and returns the exact cursor without editing', () => {
    const play = draft();
    const before = structuredClone(play);
    const priorOverflow = document.body.style.overflow;
    const { onClose, unmount } = open(play);
    expect(screen.getByRole('dialog', { name: 'Play rehearsal' })).toHaveAttribute('open');
    expect(document.body.style.overflow).toBe('hidden');
    expect(screen.getByText(/Research draft.*Unreviewed/)).toBeVisible();
    expect(button('Focus RB')).toHaveAttribute('aria-pressed', 'true');
    click('Previous checkpoint');
    expect(cursor().valueAsNumber).toBe(-1);
    expect(screen.getByText('Ball · C')).toBeVisible();
    click('Next checkpoint');
    expect(cursor().valueAsNumber).toBe(0);
    click('Mesh');
    expect(screen.getByText('Ball · QB')).toBeVisible();
    click('Handoff');
    expect(cursor().valueAsNumber).toBe(0.8);
    expect(screen.getByText('Ball · RB')).toBeVisible();
    fireEvent.keyDown(button('Focus RG'), { key: 'Enter' });
    expect(button('RG')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/Work with C on DT-S/)).toBeVisible();
    scrub(0.817625);
    click('Presentation mode');
    expect(screen.queryByText('Position focus')).not.toBeInTheDocument();
    click('Show coaching panel');
    click('Close rehearsal');
    expect(onClose).toHaveBeenCalledExactlyOnceWith(id(play, 'RG'), 0.817625);
    unmount();
    expect(document.body.style.overflow).toBe(priorOverflow);
    expect(play).toEqual(before);
  });

  it('clamps a stale opening cursor, restarts and pauses playback on a manual seek', () => {
    const play = draft();
    const { onClose } = open(play, { initialPlayer: id(play, 'C'), initialTime: 99 });
    expect(cursor().valueAsNumber).toBe(1.7);
    expect(button('Landmark')).toHaveAttribute('aria-pressed', 'true');
    expect(button('Next checkpoint')).toBeDisabled();
    click('Restart at snap');
    expect(cursor().valueAsNumber).toBe(0);
    fireEvent.change(screen.getByLabelText('Rehearsal speed'), { target: { value: '0.25' } });
    click('Loop rehearsal');
    expect(button('Loop rehearsal')).toHaveAttribute('aria-pressed', 'true');
    click('Play rehearsal');
    expect(screen.getByLabelText('Pause rehearsal')).toBeEnabled();
    scrub(0.742);
    expect(button('Play rehearsal')).toBeEnabled();
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    expect(onClose).toHaveBeenCalledWith(id(play, 'C'), 0.742);
  });

  it('retains time and selection through camera changes and a lost 3D context', async () => {
    const play = draft();
    const rb = id(play, 'RB'), qb = id(play, 'QB');
    const t = 0.648121;
    const frame = resolveRehearsal(play).sample(t);
    const { onClose } = open(play, { initialPlayer: rb, initialTime: t });
    click('3D');
    const scene = await screen.findByTestId('scene');
    expect(button('Play rehearsal')).toBeDisabled();
    expect(scene).toHaveAttribute('data-selected', rb);
    expect(scene).toHaveAttribute('data-time', String(t));
    expect(scene).toHaveAttribute('data-ball', JSON.stringify(frame.ball));
    expect(scene).toHaveAttribute('data-positions', JSON.stringify(frame.positions));
    click('Scene ready');
    expect(button('Play rehearsal')).toBeEnabled();
    fireEvent.change(screen.getByLabelText('Camera angle'), { target: { value: 'follow' } });
    expect(scene).toHaveAttribute('data-camera', 'follow');
    click('Pick QB in 3D');
    expect(scene).toHaveAttribute('data-selected', qb);
    click('2D');
    expect(button('Focus QB')).toHaveAttribute('aria-pressed', 'true');
    expect(cursor().valueAsNumber).toBe(t);
    click('3D');
    click('Scene ready');
    click('Lose context');
    expect(screen.getByRole('alert')).toHaveTextContent('3D is unavailable');
    expect(button('2D')).toHaveAttribute('aria-pressed', 'true');
    expect(field()).toBeVisible();
    click('Close rehearsal');
    expect(onClose).toHaveBeenCalledWith(qb, t);
  });

  it('shows an actionable pause and disables invented playback when the exchange is missing', () => {
    const play = draft();
    open(clearPlayer(play, id(play, 'RB')));
    expect(screen.getByRole('alert')).toHaveTextContent(/Run paused.*RB/);
    expect(button('Play rehearsal')).toBeDisabled();
    expect(cursor()).toBeDisabled();
    expect(screen.queryByTestId('ball')).not.toBeInTheDocument();
    expect(screen.queryByText('Check a blocker')).not.toBeInTheDocument();
    expect(field()).toBeVisible();
  });
});

describe('first-target check', () => {
  it('hides the teaching cues and the comparison answer, then gives feedback and advances by blocker', () => {
    const pin = draft();
    const newer = { ...clearPlayer(pin, id(pin, 'RB')), revision: 2 };
    const before = structuredClone([pin, newer]);
    open(pin, { initialPlayer: id(pin, 'C'), newer });
    expect(screen.getAllByText(/Target DT-S → unresolved/)).toHaveLength(2);
    click('Check a blocker');
    expect(screen.getByText('Pick the first target for C')).toBeVisible();
    expect(cursor().valueAsNumber).toBe(-1);
    expect(cursor()).toBeDisabled();
    expect(button('3D')).toBeDisabled();
    expect(button('Show paths')).toBeDisabled();
    expect(button('Mesh')).toBeDisabled();
    expect(screen.queryByText(/Work with RG on DT-S/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Target DT-S → unresolved/)).not.toBeInTheDocument();
    expect(screen.queryByTestId('other-alignment')).not.toBeInTheDocument();
    click('NT');
    expect(screen.getByText(/You picked NT.*draft calls for DT-S/)).toBeVisible();
    expect(screen.getByText(/Work with RG on DT-S/)).toBeVisible();
    click('Next blocker');
    expect(screen.getByText('Pick the first target for RG')).toBeVisible();
    fireEvent.keyDown(within(field()).getByRole('button', { name: 'Defender DT-S' }), { key: ' ' });
    expect(screen.getByText('Correct for this draft.')).toBeVisible();
    click('End check');
    expect(screen.queryByText('Correct for this draft.')).not.toBeInTheDocument();
    expect(button('Check a blocker')).toBeEnabled();
    expect([pin, newer]).toEqual(before);
  });

  it('excludes the unresolved weak-side tackle and cancels a question when switching versions', () => {
    const pin = newZoneRehearsal('team', 'weak');
    const newer = { ...pin, revision: 2, notes: 'Latest notes' };
    open(pin, { initialPlayer: id(pin, 'RG'), newer });
    click('Check a blocker');
    click('NT');
    click('Next blocker');
    expect(screen.getByText('Pick the first target for LT')).toBeVisible();
    click('Playbook · Rev 2');
    expect(screen.queryByText('Target check')).not.toBeInTheDocument();
    expect(screen.getByText('Latest notes')).toBeVisible();
    expect(cursor()).toBeEnabled();
  });
});

describe('read-only revision comparison', () => {
  it('overlays the other revision at the exact sampled time in both directions', () => {
    const pin = draft();
    const rb = id(pin, 'RB');
    const newer = { ...movePlayer(pin, rb, { x: -3, y: -5.5 }), revision: 2 };
    const originals = structuredClone([pin, newer]);
    open(pin, { newer });
    expect(screen.getByText('1 position changed')).toBeVisible();
    expect(button('Practice · Rev 1')).toHaveAttribute('aria-pressed', 'true');
    expect(button('Focus RB')).toHaveAttribute('aria-pressed', 'true');
    const t = 0.2125;
    const assertGhost = (other: PlayDocV4) => {
      const p = resolveRehearsal(other).sample(t).positions[rb];
      const ghost = screen.getByTestId('other-alignment');
      expect(ghost).toHaveAttribute('cx', String(sx(p.x)));
      expect(ghost).toHaveAttribute('cy', String(sy(p.y)));
    };
    scrub(t);
    assertGhost(newer);
    click('Playbook · Rev 2');
    expect(cursor().valueAsNumber).toBe(t);
    assertGhost(pin);
    click('Hide paths');
    expect(screen.queryByTestId('other-alignment')).not.toBeInTheDocument();
    click('Show paths');
    assertGhost(pin);
    click('Focus QB');
    expect(screen.queryByTestId('other-alignment')).not.toBeInTheDocument();
    click('Practice · Rev 1');
    expect(button('Focus QB')).toHaveAttribute('aria-pressed', 'true');
    expect([pin, newer]).toEqual(originals);
  });

  it('holds the shorter revision at its endpoint while comparing a longer route', () => {
    const pin = draft();
    const x = id(pin, 'X');
    const newer = { ...setRoutePoints(pin, x, [{ x: 0, y: 18 }]), revision: 2 };
    open(pin, { newer });
    expect(cursor().max).toBe('3');
    scrub(2.25);
    expect(button('Landmark')).toHaveAttribute('aria-pressed', 'true');
    const pt = resolveRehearsal(newer).sample(2.25).positions[x];
    expect(screen.getByTestId('other-alignment')).toHaveAttribute('cy', String(sy(pt.y)));
    click('Playbook · Rev 2');
    expect(cursor().valueAsNumber).toBe(2.25);
    expect(button('Focus X')).toHaveAttribute('transform', `translate(${sx(pt.x)} ${sy(pt.y)})`);
    expect(screen.getByText(/Practice stays on revision 1/)).toBeVisible();
  });
});

describe('motion inspection', () => {
  it('opens the line and exchange at the correct instants and projects the same ball and MIKE in both views', async () => {
    const play = draft(), model = resolveRehearsal(play);
    const before = structuredClone(play);
    open(play);
    expect(button('Illustrative fit')).toHaveAttribute('aria-pressed', 'false');
    click('Illustrative fit');
    click('Inspect line');
    const scene = await screen.findByTestId('scene');
    expect(scene).toHaveAttribute('data-clean','true');
    expect(scene).toHaveAttribute('data-camera','line');
    expect(scene).toHaveAttribute('data-time','0.6');
    expect(scene).toHaveAttribute('data-selected',id(play,'C'));
    click('Inspect handoff');
    expect(scene).toHaveAttribute('data-camera','exchange');
    const frame = teachingMotion(play,model,.8,true);
    expect(scene).toHaveAttribute('data-motion', JSON.stringify(frame));
    click('2D');
    const mike = play.defense!.defenders.find(d => d.role === 'MIKE')!;
    const at = frame.defense[mike.id], ball = frame.football!;
    expect(screen.getByRole('img', { name: 'Defender MIKE' })).toHaveAttribute('transform', 'translate(' + sx(at.x) + ' ' + sy(at.y) + ')');
    expect(screen.getByTestId('ball').parentElement).toHaveAttribute('transform', 'translate(' + sx(ball.x) + ' ' + sy(ball.y) + ')');
    click('Check a blocker');
    expect(screen.queryByText('Illustrative fit')).toBeNull();
    expect(screen.queryByText('Inspect handoff')).toBeNull();
    click('End check');
    expect(button('Illustrative fit')).toHaveAttribute('aria-pressed', 'false');
    expect(play).toEqual(before);
  });

  it('steps exactly onto release, pauses, reverses, and clamps at both ends', () => {
    open(draft());
    click('Play rehearsal');
    const forward = button('Step forward one frame');
    for (let n = 0; n < 24; n++) fireEvent.click(forward);
    expect(button('Play rehearsal')).toBeEnabled();
    expect(cursor().valueAsNumber).toBe(.8);
    expect(screen.getByText('Ball · RB')).toBeVisible();
    click('Step back one frame');
    expect(screen.getByText('Ball · QB')).toBeVisible();
    click('QB catch');
    expect(cursor().valueAsNumber).toBe(.25);
    scrub(-.993);
    click('Step back one frame');
    expect(cursor().valueAsNumber).toBe(-1);
    expect(button('Step back one frame')).toBeDisabled();
    scrub(1.699);
    fireEvent.click(forward);
    expect(cursor().valueAsNumber).toBe(1.7);
    expect(forward).toBeDisabled();
  });

  it('keeps the cursor but resets illustrative motion when changing revisions', () => {
    const play = draft();
    open(play,{ newer: { ...play, revision: 2 } });
    click('Combo');
    click('Illustrative fit');
    click('Playbook · Rev 2');
    expect(button('Illustrative fit')).toHaveAttribute('aria-pressed','false');
    expect(cursor().valueAsNumber).toBe(.6);
  });
});
