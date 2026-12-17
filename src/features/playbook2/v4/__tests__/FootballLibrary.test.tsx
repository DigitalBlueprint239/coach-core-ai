import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createPlayDocV4 } from '../../../../football-core/playDocumentV4';
import { SPREAD_FORMATIONS } from '../../../../football-core/content/formations.spread';
import { flipPlay, setDefense } from '../../../../football-core/playEditsV4';
import { installPass } from '../../../../football-core/passInstall';
import { coachingCards, coachingSources } from '../../../../football-core/knowledge';
import { FootballLibrary } from '../FootballLibrary';

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const open = () => fireEvent.click(button('Football library'));
const input = () => screen.getByRole('searchbox', { name: 'Search coaching cards' });
const modal = () => screen.getByRole('dialog', { name: 'Football library' });

describe('Football library', () => {
  it('opens by keyboard and returns focus while restoring body scroll after cancel', async () => {
    const user = userEvent.setup();
    const overflow = document.body.style.overflow;
    render(<FootballLibrary />);
    const opener = button('Football library');
    expect(screen.queryByRole('dialog')).toBeNull();
    opener.focus();
    await user.keyboard('{Enter}');
    expect(input()).toHaveFocus();
    expect(modal()).toHaveAttribute('open');
    expect(screen.queryByRole('tab')).toBeNull();
    expect(document.body.style.overflow).toBe('hidden');
    fireEvent(modal(), new Event('cancel', { cancelable: true }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(opener).toHaveFocus();
    expect(document.body.style.overflow).toBe(overflow);
  });

  it('narrows by query and topic, expands the evidence and clears an empty result', () => {
    render(<FootballLibrary />);
    open();
    expect(screen.getByRole('status')).toHaveTextContent(coachingCards.length + ' cards · ' + coachingSources.length + ' sources');
    fireEvent.change(input(), { target: { value: 'mesh' } });
    const filter = screen.getByRole('combobox', { name: 'Topic' });
    fireEvent.change(filter, { target: { value: 'Passing' } });
    const row = button(/Mesh crossing order/);
    expect(row).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(row);
    expect(row).toHaveAttribute('aria-expanded', 'true');
    const selected = coachingCards.find(card => card.id === 'mesh-cross')!;
    for (const text of [selected.pre, selected.post, selected.cue, selected.question, selected.caution]) {
      expect(screen.getByText(text)).toBeVisible();
    }
    const source = screen.getByRole('link', { name: /Jake Brown/ });
    expect(source).toHaveAttribute('referrerpolicy', 'no-referrer');
    expect(source).toHaveAttribute('rel', 'noopener noreferrer');
    expect(source).toHaveAttribute('href', coachingSources.find(s => s.id === selected.sourceIds[0])!.url);
    fireEvent.click(button(/Mesh after the crossing point/));
    expect(row).toHaveAttribute('aria-expanded', 'false');
    fireEvent.change(filter, { target: { value: 'Special teams' } });
    expect(screen.getByText(/No matching cards/)).toBeVisible();
    fireEvent.click(button('Clear filters'));
    expect(input()).toHaveValue('');
    expect(filter).toHaveValue('');
    fireEvent.click(button(/Show 10 more cards/));
    expect(within(screen.getByRole('list', { name: 'Coaching cards' })).getAllByRole('listitem')).toHaveLength(20);
  });

  it('uses IDs after a flip, distinguishes rotation and leaves the edited play untouched', () => {
    const trips = SPREAD_FORMATIONS.find(f => f.id === 'trips-right')!;
    const play = flipPlay(setDefense(installPass(createPlayDocV4('demo', trips), 'flood'), 'cover-2'));
    play.defense!.rotation = 'cover-3';
    play.protection = { kind: 'half-slide', side: 'left' };
    play.name = 'Mesh Cover 0';
    const saved = JSON.stringify(play);
    render(<FootballLibrary play={play} />);
    open();
    const refs = within(screen.getByRole('group', { name: 'Play references' }));
    expect(refs.queryByText('Mesh')).toBeNull();
    expect(refs.queryByText('Cover 0')).toBeNull();
    for (const name of ['Flood', 'Trips', 'Cover 2', 'Cover 3 rotation', '4–3 Over', 'Half slide']) {
      expect(refs.getByRole('button', { name })).toBeVisible();
    }
    fireEvent.click(button('Half slide'));
    expect(button('Half slide')).toHaveAttribute('aria-pressed', 'true');
    expect(button(/Half-slide at the center/)).toBeVisible();
    expect(screen.queryByText('Flood on a compressed sideline')).toBeNull();
    fireEvent.click(button('Flood'));
    expect(button('Half slide')).toHaveAttribute('aria-pressed', 'false');
    expect(button(/Flood on a compressed sideline/)).toBeVisible();
    fireEvent.click(button('Close football library'));
    expect(JSON.stringify(play)).toBe(saved);
  });

  it('mounts optional trends on demand, with roving tab focus and retained card filters', async () => {
    const user = userEvent.setup();
    render(<FootballLibrary trends={<p>Example trend panel</p>} />);
    open();
    fireEvent.change(input(), { target: { value: 'Slant-flat' } });
    expect(screen.queryByText('Example trend panel')).toBeNull();
    const cards = screen.getByRole('tab', { name: 'Coaching cards' });
    const trends = screen.getByRole('tab', { name: 'Situational trends' });
    cards.focus();
    await user.keyboard('{ArrowRight}');
    expect(trends).toHaveFocus();
    expect(trends).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Example trend panel');
    expect(screen.queryByRole('searchbox')).toBeNull();
    await user.keyboard('{Home}');
    expect(cards).toHaveFocus();
    expect(input()).toHaveValue('Slant-flat');
  });
});
