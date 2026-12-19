import React from 'react';
import {cleanup,render,screen} from '@testing-library/react';
import {afterEach,expect,it} from 'vitest';
import {GameFilm,filmAvailable} from './GameFilm';

afterEach(cleanup);

it('keeps the learner prompt visible when film is unavailable and reports availability',()=>{
  render(<GameFilm rep="handoff" learner={{prompt:<p>Prior coach feedback</p>,retry:{current:null}}}/>);
  expect(screen.getByText('Prior coach feedback')).toBeInTheDocument();
  expect(screen.getByText(/Sample film is unavailable/)).toBeInTheDocument();
  expect(filmAvailable('handoff')).toBe(false);
});
