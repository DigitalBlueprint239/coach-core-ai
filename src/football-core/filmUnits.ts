// Synthetic walkthroughs. R001/R006/R007 and R002/R008–R011 informed the
// assignments, not these coordinates or clocks. Unknown/off-screen work is
// filled in as a staff example, never represented as a film observation.
import { gapExample } from './filmUnitRuns';
import { puntExample } from './filmUnitPunt';

export const UNIT_SCRIPT_VERSION = 'film-script@2' as const;

export type UnitKind = 'counter'|'lead'|'power'|'punt-coverage'|'punt-block';
export type AlignmentSide = 'left'|'middle'|'right';
export type RelativeSide = 'playside'|'backside'|'center';
export type UnitRole = {
  id: string;
  side: 'offense'|'defense';
  /** Stable side-qualified identity key (`offense/<id>` or `defense/<id>`). Never silently renamed across mirrors. */
  qualifiedId?: string;
  /** Versioned script tag matching bilingual/unit contract (`film-script@2`). */
  scriptVersion?: string;
  /** Stable athlete/assignment identity key preserved across mirror flips. */
  athleteKey?: string;
  /** Actual geometric alignment side at snap (t = 0): 'left' (x < -0.25), 'middle' (|x| <= 0.25), 'right' (x > 0.25). */
  alignmentSide?: AlignmentSide;
  /** Play-relative side independent of mirror orientation ('playside', 'backside', 'center'). */
  relativeSide?: RelativeSide;
  /** Play-relative role label independent of geometric left/right suffix. */
  relativeRole?: string;
  label: string;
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
  /** Whether this synthetic walkthrough is currently mirrored horizontally. */
  mirrored?: boolean;
  /** True when competition or safety gates restrict this walkthrough to alignment-only. */
  alignmentOnly?: boolean;
};

function sideFromX(x: number): AlignmentSide {
  return x < -0.25 ? 'left' : x > 0.25 ? 'right' : 'middle';
}

function relativeSideFor(kind: UnitKind, canonicalX: number): RelativeSide {
  if (Math.abs(canonicalX) <= 0.25) return 'center';
  // On punt coverage, the canonical delayed/exchange side is negative X; on run plays, playside is positive X.
  if (kind === 'punt-coverage') return canonicalX < 0 ? 'playside' : 'backside';
  return canonicalX > 0 ? 'playside' : 'backside';
}

function relativeRoleFor(kind: UnitKind, r: UnitRole, relSide: RelativeSide, choices: Record<string, string>): string {
  const { id } = r;
  if (kind === 'punt-coverage') {
    if (id === 'K-G-L') return 'delayed-gunner';
    if (id === 'K-G-R') return 'opposite-gunner';
    if (id === 'K-LS') return 'long-snapper';
    if (id === 'K-PP') return 'personal-protector';
    if (id === 'K-P') return 'punter';
    if (id === 'R-RET') return 'punt-returner';
    if (/^K-0[123]$/.test(id)) return 'near-coverage-lane-' + id.slice(-1);
    if (/^K-0[789]$/.test(id)) return 'far-coverage-lane-' + String(Number(id.slice(-1)) - 6);
    if (id === 'R-01' || id === 'R-02') return 'near-gunner-vice-' + id.slice(-1);
    if (id === 'R-03') return 'far-gunner-jammer';
    return 'interior-return-blocker';
  }
  if (kind === 'punt-block') {
    if (id === 'K-LS') return 'long-snapper';
    if (id === 'K-P') return 'punter';
    if (id === 'K-PP-M') return 'shield-center-protector';
    if (id === 'K-PP-L') return 'shield-backside-protector';
    if (id === 'K-PP-R') return 'shield-playside-protector';
    if (id.startsWith('K-L-')) return 'backside-wing-' + id.slice(-1);
    if (id.startsWith('K-R-')) return 'playside-wing-' + id.slice(-1);
    if (id === 'R-04') return 'interior-seam-rusher';
    if (id === 'R-09' || id === 'R-10' || id === 'R-11') return 'deep-return-safety';
    return 'rush-lane-occupier';
  }
  // Run plays: Counter, Lead, Power
  if (id === 'O-C') return kind !== 'lead' && choices.backside_gap_protection_rule === 'center_pull_switch_vs_over' ? 'puller-center' : 'center';
  if (id === 'O-LG' || id === 'O-RG') {
    const isPuller = kind !== 'lead' && choices.backside_gap_protection_rule !== 'center_pull_switch_vs_over' && relSide === 'backside';
    return isPuller ? 'puller-guard' : relSide + '-guard';
  }
  if (id === 'O-LT' || id === 'O-RT') return relSide + '-tackle';
  if (id === 'O-TE-L') return 'backside-tight-end';
  if (id === 'O-TE-R') return 'playside-tight-end';
  if (id === 'O-H') return 'wrapper-h-back';
  if (id === 'O-FB') return 'lead-fullback';
  if (id === 'O-QB') return 'quarterback';
  if (id === 'O-RB') return 'running-back';
  if (id.startsWith('O-WR')) return relSide + '-receiver';
  if (id === 'D-DE-R') return 'playside-edge';
  if (id === 'D-DE-L') return 'backside-edge';
  if (id === 'D-DT-R') return 'playside-interior-dl';
  if (id === 'D-NT' || id === 'D-DT-L') return 'backside-interior-dl';
  if (id === 'D-LB-R') return 'playside-linebacker';
  if (id === 'D-LB-M') return 'middle-linebacker';
  if (id === 'D-LB-L') return 'backside-linebacker';
  if (id === 'D-S' || id === 'D-S2' || id === 'D-OVH-R') return 'playside-force-safety';
  if (id === 'D-SS' || id === 'D-OVH-L') return 'backside-support-safety';
  if (id === 'D-FS' || id === 'D-DB-02') return 'free-safety';
  if (id === 'D-CB-R' || id === 'D-DB-03') return 'playside-corner';
  if (id === 'D-CB-L' || id === 'D-DB-01') return 'backside-corner';
  return relSide + '-' + r.side;
}

function enrichUnit(kind: UnitKind, rep: UnitModel, mirror: boolean, choices: Record<string, string>): UnitModel {
  const snap = rep.sample(0).positions;
  const alignmentOnly = rep.moments.length === 1 && rep.moments[0].label === 'Alignment only';
  const roles = rep.roles.map((r): UnitRole => {
    const x = snap[r.id]?.x ?? 0;
    const canonicalX = mirror ? -x : x;
    const alignmentSide = sideFromX(x);
    const relativeSide = relativeSideFor(kind, canonicalX);
    const qualifiedId = `${r.side}/${r.id}`;
    return {
      ...r,
      qualifiedId,
      scriptVersion: UNIT_SCRIPT_VERSION,
      athleteKey: qualifiedId,
      alignmentSide,
      relativeSide,
      relativeRole: relativeRoleFor(kind, r, relativeSide, choices),
    };
  });
  return { ...rep, roles, mirrored: mirror, alignmentOnly };
}

/**
 * Resolve a pinned role across mirror flips without dropping selection or
 * silently renaming saved lesson keys.
 */
export function resolveUnitSelection(
  unit: UnitModel,
  selectedQualifiedId?: string,
  preferredAthleteKey?: string,
  kind?: UnitKind,
): UnitRole {
  const byQualified = selectedQualifiedId
    ? unit.roles.find(r => (r.qualifiedId ?? `${r.side}/${r.id}`) === selectedQualifiedId)
    : undefined;
  if (byQualified) return byQualified;
  const byAthlete = preferredAthleteKey
    ? unit.roles.find(r => r.athleteKey === preferredAthleteKey)
    : undefined;
  if (byAthlete) return byAthlete;
  const anchor = kind === 'punt-coverage' ? 'K-02' : 'O-LG';
  return unit.roles.find(r => r.id === anchor) ?? unit.roles[0];
}

/**
 * Deterministic structural audit for any scripted unit walkthrough:
 * verifies 11v11 counts, unique keys, replacement targets, alignment/relative metadata,
 * moment completeness, and alignment-only stationarity.
 */
export function verifyUnitIntegrity(unit: UnitModel): { valid: boolean; issues: string[] } {
  const issues: string[] = [];
  const off = unit.roles.filter(r => r.side === 'offense');
  const def = unit.roles.filter(r => r.side === 'defense');
  if (off.length !== 11) issues.push(`Expected 11 offense roles, got ${off.length}`);
  if (def.length !== 11) issues.push(`Expected 11 defense roles, got ${def.length}`);

  const ids = new Set(unit.roles.map(r => r.id));
  const qIds = new Set(unit.roles.map(r => r.qualifiedId ?? `${r.side}/${r.id}`));
  if (ids.size !== 22) issues.push(`Expected 22 unique role IDs, got ${ids.size}`);
  if (qIds.size !== 22) issues.push(`Expected 22 unique qualifiedIds, got ${qIds.size}`);

  const snap = unit.sample(0).positions;
  for (const r of unit.roles) {
    if (!r.qualifiedId || !r.athleteKey || !r.alignmentSide || !r.relativeSide || !r.relativeRole) {
      issues.push(`Role ${r.id} missing identity/side metadata`);
    }
    const pos = snap[r.id];
    if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) {
      issues.push(`Role ${r.id} missing finite snap coordinates`);
    } else if (r.alignmentSide !== sideFromX(pos.x)) {
      issues.push(`Role ${r.id} alignmentSide=${r.alignmentSide} disagrees with snap x=${pos.x}`);
    }
    if (r.replacement) {
      if (r.replacement === r.id) issues.push(`Role ${r.id} self-references replacement`);
      if (!ids.has(r.replacement)) issues.push(`Role ${r.id} replacement ${r.replacement} does not exist`);
    }
  }

  for (const m of unit.moments) {
    const f = unit.sample(m.time);
    for (const r of unit.roles) {
      const p = f.positions[r.id];
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) {
        issues.push(`Moment ${m.label} (${m.time}s) missing finite position for ${r.id}`);
      }
    }
    if (!Number.isFinite(f.ball.x) || !Number.isFinite(f.ball.y) || !Number.isFinite(f.ball.z)) {
      issues.push(`Moment ${m.label} (${m.time}s) has non-finite ball coordinates`);
    }
  }

  if (unit.alignmentOnly) {
    const end = unit.sample(unit.duration).positions;
    for (const r of unit.roles) {
      if (r.job !== 'Alignment only') issues.push(`Alignment-only role ${r.id} has job "${r.job}"`);
      if (snap[r.id].x !== end[r.id].x || snap[r.id].y !== end[r.id].y) {
        issues.push(`Alignment-only role ${r.id} moved during rep`);
      }
    }
  }

  return { valid: issues.length === 0, issues };
}

export function filmUnit(kind:UnitKind, choices:Record<string,string>, mirror:boolean, delayed:boolean):UnitModel {
  const rep = kind === 'punt-coverage' || kind === 'punt-block'
    ? puntExample(kind, choices, mirror, delayed)
    : gapExample(kind, choices, mirror);
  return enrichUnit(kind, rep, mirror, choices);
}
