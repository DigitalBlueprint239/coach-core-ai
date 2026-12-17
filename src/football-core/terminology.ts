import type { DefenderRole, OffenseRole } from './types';
import { resolveTerm, type SideOfBall, type StaffRulebook } from './staffRulebook';

/** Baseline term → the team's own term (e.g. { H: 'F', TE: 'Sniffer' }). */
export type Terminology = Readonly<Record<string, string>>;

/** Rendering only. Ambiguous names stay canonical. Parsing a call uses resolveTerm and its explicit gates. */
export function terminologyFor(rb: StaffRulebook, season: string, side: SideOfBall): Terminology {
  const entries = Object.entries(rb.seasons[season]?.terminology?.[side] ?? {});
  const projection: Record<string, string> = Object.create(null);
  for (const [key, entry] of entries) {
    if (entry.season !== season || entry.side !== side) continue;
    if ('gate' in resolveTerm(rb, season, side, entry.term)) continue;
    for (const label of [key, entry.canonicalId]) {
      const match = resolveTerm(rb, season, side, label);
      if (!('gate' in match) && match.canonicalId === entry.canonicalId) projection[label] = entry.term;
    }
  }
  return projection;
}

function project(source: Terminology | StaffRulebook, season?: string, side?: SideOfBall): Terminology {
  if (season !== undefined && side !== undefined) return terminologyFor(source as StaffRulebook, season, side);
  return source as Terminology;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Renames whole terms in one pass; longer terms first, and a replacement is never replaced again. */
export function applyTerminology(text: string, t: Terminology): string;
export function applyTerminology(text: string, rb: StaffRulebook, season: string, side: SideOfBall): string;
export function applyTerminology(text: string, source: Terminology | StaffRulebook, season?: string, side?: SideOfBall): string {
  const t = project(source, season, side);
  const keys = Object.keys(t).filter(k => k.length > 0).sort((a, b) => b.length - a.length);
  if (!keys.length) return text;
  // A captured leading boundary instead of lookbehind, which iOS Safari before 16.4 cannot parse.
  const pattern = new RegExp(`(^|[^A-Za-z0-9_])(${keys.map(escape).join('|')})(?![A-Za-z0-9_])`, 'g');
  return text.replace(pattern, (_m, pre: string, term: string) => pre + (t[term] ?? term));
}

export function labelFor(role: OffenseRole | DefenderRole, t: Terminology): string;
export function labelFor(role: string, rb: StaffRulebook, season: string, side: SideOfBall): string;
export function labelFor(role: string, source: Terminology | StaffRulebook, season?: string, side?: SideOfBall): string {
  const t = project(source, season, side);
  return t[role] ?? role;
}
