import React from 'react';
import {cleanup, render, screen} from '@testing-library/react';
import {afterEach, expect, it, vi} from 'vitest';
import {GameFilm} from './GameFilm';

afterEach(cleanup);

it.each(['handoff', 'block', 'tackle', 'catch'] as const)(
  'keeps %s unavailable in the source review build and retains the credit', rep => {
    const watched = vi.fn();
    const {container} = render(<GameFilm rep={rep} onAssign={vi.fn()} onWatch={watched}/>);
    expect(screen.getByText(/Sample film is unavailable/)).toBeInTheDocument();
    expect(screen.getByRole('link', {name: 'DVIDS footage'})).toHaveAttribute('href',
      expect.stringMatching(/^https:\/\/www\.dvidshub\.net\//));
    expect(container.querySelector('video')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(watched).not.toHaveBeenCalled();
  },
);
