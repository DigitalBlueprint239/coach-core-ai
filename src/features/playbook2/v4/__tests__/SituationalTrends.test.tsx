import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import data from '../../../../football-core/tendencies.json';
import { aggregate, formatRate } from '../../../../football-core/trends';
import { SituationalTrends } from '../SituationalTrends';

const any = { season: '', down: '', distance: '', zone: '' };

describe('NFL tendencies', () => {
  it('explains the absence of provider data in the review build', () => {
    render(<SituationalTrends />);
    fireEvent.click(screen.getByRole('button', { name: 'College games' }));
    expect(screen.getByText(/pending provider review/)).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });
  it('keeps college team outcomes separate from NFL plays and preserves the NFL selection', () => {
    // Only the values exercised by the original assertions. No provider dataset in the review build.
    const row = { games: 957, third: 10227, thirdAttempts: 26020, fourth: 1, fourthAttempts: 2,
      complete: 6, passes: 8, yards: 200, first: 4, rush: 10, excluded: 0 };
    render(<SituationalTrends college={{ rows: [{ ...row, season: 2004 }, { ...row, season: 2025 }],
      games: 1914, source: 'https://example.org', license: 'https://example.org' }} />);
    fireEvent.change(screen.getByLabelText('Season'), { target: { value: '2018' } });
    fireEvent.click(screen.getByRole('button', { name: 'College games' }));
    expect(screen.getByRole('table')).toHaveTextContent('10,22726,02039.3%');
    expect(screen.getByText(/957 games in 2025/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('College season'), { target: { value: '2004' } });
    expect(screen.getByText(/games in 2004/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'NFL plays' }));
    expect(screen.getByLabelText('Season')).toHaveValue('2018');
  });
  it('reconciles all cells and seasons without averaging rates', () => {
    const all = aggregate(data.rows, any, 2025);
    expect(all.pass + all.rush).toBe(data.totalPlays);
    expect(data.totalPlays).toBe(893484);
    expect(data.totalGames).toBe(7273);
    expect(data.seasons).toHaveLength(27);
    const recent = aggregate(data.rows, { ...any, season: 'recent' }, 2025);
    expect(recent.pass + recent.rush).toBe(35074 + 34823 + 34969 + 34367 + 33976);
    const red = aggregate(data.rows, { season: '2025', down: '1', distance: '1-2', zone: 'red-zone' }, 2025);
    expect(red).toMatchObject({ pass: 66, rush: 153, passConversions: 36, rushConversions: 75 });
    expect(formatRate(red.rushConversions, red.rush)).toBe('49.0%');
    expect(formatRate(0, 0)).toBe('—');
  });

  it('handles thin, empty and recovered comparisons', () => {
    render(<SituationalTrends />);
    const set = (name: string, value: string) => fireEvent.change(
      screen.getByRole('combobox', { name }), { target: { value } },
    );
    set('Season', '2025');
    set('Down', '4');
    set('Distance', '11+');
    set('Field position', 'own-20');
    expect(screen.getByText(/Small sample/)).toBeInTheDocument();
    set('Down', '1');
    set('Distance', '1-2');
    set('Field position', 'midfield');
    set('Season', '2024');
    expect(screen.getByText(/No matching plays/)).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
    set('Season', '2025');
    set('Field position', 'red-zone');
    expect(screen.getByText(/219 matching plays/)).toBeInTheDocument();
    expect(screen.getByRole('table')).toHaveTextContent('49.0%');
    expect(screen.queryByText(/Small sample/)).toBeNull();
  });
});
