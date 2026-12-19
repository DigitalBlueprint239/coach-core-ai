import type {Yards} from './types';

// Immutable outcome and landmarks of one illustrative rep. All times use the
// same seconds-from-snap clock, including during playback and reverse scrubs.
export type Ground = {
  down: number;
  heading: number;
  side: number;
  closingSpeed: number;
  sharedVelocity: Yards;
};

// A window observation, not a coach-installed key. Omit later reads once the
// QB commits or the protection clock expires.
export type ReadStep = {
  at: number;
  playerId: string;
  keyId?: string;
  // The player to check on an open lane is not necessarily a closing key.
  watchId?: string;
  open: boolean;
  reason: string;
};
export type Finish = {
  readSteps?: ReadStep[];
  ground?: Ground;
  // One upright defender may join after first contact and peel off before down.
  assist?: { defenderId: string; arrived: number; released: number; upright?: boolean };
  kind: 'pass' | 'run';
  qbId: string;
  primaryId: string;
  targetId: string;
  keyId?: string;
  readAt: number;
  release: number;
  arrival: number;
  contact: number;
  whistle: number;
  tacklerId?: string;
  result: 'tackle' | 'out' | 'incomplete' | 'touchdown';
  spot: Yards;
  side: number;
  reason: string;
};
