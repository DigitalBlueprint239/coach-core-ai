import type { DefenderRole, OffenseRole } from '../../../../football-core/types';

// Display-only samples for recognizable silhouettes. These identify positions
// in a teaching diagram and never read, assign or persist roster numbers.
const offense = {
  LT: 73, LG: 68, C: 55, RG: 64, RT: 72, QB: 12, RB: 28, FB: 44,
  TE: 87, X: 18, Z: 11, H: 81, Y: 83, F: 19,
} satisfies Record<OffenseRole, number>;
const defense = {
  NICKEL: 24, JACK: 56, 'DT-W': 96, 'NG-S': 90, 'NG-W': 92,
  'DE-S': 94, 'DT-S': 97, NT: 99, 'DE-W': 91, SAM: 58, MIKE: 52, WILL: 54,
  'CB-S': 23, 'CB-W': 21, SS: 31, FS: 26,
} satisfies Record<DefenderRole, number>;

export const shirtPositions = [...Object.entries(offense), ...Object.entries(defense)];
export function syntheticNumber(role: string, attack: boolean): number | undefined {
  const numbers = attack ? offense : defense;
  if (!Object.prototype.hasOwnProperty.call(numbers, role)) return undefined;
  return (numbers as Record<string, number>)[role];
}

export function buildProfile(role: string) {
  if (/^(LT|LG|C|RG|RT|DE-S|DE-W|DT-S|DT-W|NG-S|NG-W|NT)$/.test(role)) return 'line';
  if (/^(X|Z|H|F|Y|CB-S|CB-W|SS|FS|NICKEL)$/.test(role)) return 'light';
  return 'regular';
}
