// An install finding can withhold derived outputs. A coach can always edit the sheet.
export type GateId = 'G-unowned-defender' | 'G-climb-unassigned' | 'G-variation-undecided' | 'G-read-cleared' | 'G-jurisdiction';
export type Output = '2d' | '3d' | 'player-check' | 'print' | 'wristband' | 'belt-card';
export type GateFinding = { gate: GateId; message: string; question: string; options?: string[];
  optionIds?: string[]; teamId?: string; jurisdictionId?: string;
  playerIds: string[]; defenderIds?: string[]; nodeId?: string; ruleLocator?: string; pauses: Exclude<Output, '2d'>[] };
