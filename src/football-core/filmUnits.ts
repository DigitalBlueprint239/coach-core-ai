// Synthetic walkthroughs. R001/R006/R007 and R002/R008–R011 informed the
// assignments, not these coordinates or clocks. Unknown/off-screen work is
// filled in as a staff example, never represented as a film observation.
import { gapExample } from './filmUnitRuns';
import { puntExample } from './filmUnitPunt';

export type UnitKind = 'counter'|'lead'|'power'|'punt-coverage'|'punt-block';
export type UnitRole = {
  id: string; side: 'offense'|'defense'; label: string;
  job: string; key: string; first: string; trigger: string; next: string; finish: string;
  replacement?: string;
};
export type UnitPositions = Record<string, {x:number; y:number}>;
export type UnitModel = {
  duration: number;
  roles: UnitRole[];
  sample: (time:number) => {positions:UnitPositions; ball:{x:number; y:number; z:number}};
  moments: {time:number;label:string}[];
  warnings: string[];
};

export function filmUnit(kind:UnitKind, choices:Record<string,string>, mirror:boolean, delayed:boolean):UnitModel {
  return kind === 'punt-coverage' || kind === 'punt-block'
    ? puntExample(kind, choices, mirror, delayed)
    : gapExample(kind, choices, mirror);
}
