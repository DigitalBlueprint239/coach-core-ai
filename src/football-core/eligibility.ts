// Determine structural eligibility by player before reducing to the legacy role map.
import type { JurisdictionProfile } from './jurisdiction';
import type { RuleProfile } from './rules';
import type { Formation, FormationPlayer, OffenseRole } from './types';

export type Eligibility = 'eligible' | 'ineligible' | 'unsupported';
export const ELIGIBILITY_RULE_TEXT =
  'Ends and backs may receive a forward pass, subject to the installed jersey-number rules. Interior linemen may not.';

type Numbering = JurisdictionProfile['eligibility'];
export function restrictedNumber(number: number | undefined, policy?: Numbering) {
  return !!policy?.numberingEnforced && number !== undefined &&
    !!policy.ineligibleRanges?.some(([low, high]) => number >= low && number <= high);
}

export function playerEligibility(player: FormationPlayer, players: FormationPlayer[], policy: Numbering): Eligibility {
  if (player.role === 'QB') return 'unsupported';
  if (policy.model === 'ends-and-backs') {
    const xs = players.filter(p => p.onLine).map(p => p.at.x);
    if (!xs.length) return 'unsupported';
    if (player.onLine) {
      if (player.at.x !== Math.min(...xs) && player.at.x !== Math.max(...xs)) return 'ineligible';
      if (xs.filter(x => x === player.at.x).length !== 1) return 'unsupported';
    }
  } else if (policy.model !== 'all-eligible') return 'unsupported';
  const num = player.jerseyNumber;
  if (policy.numberingEnforced && (num === undefined || !Number.isInteger(num) || num < 0 || num > 99 ||
      !policy.ineligibleRanges?.length)) return 'unsupported';
  return restrictedNumber(num, policy) ? 'ineligible' : 'eligible';
}

export function receiverEligibility(f: Formation, profile: RuleProfile): Map<OffenseRole, Eligibility> {
  const result = new Map<OffenseRole, Eligibility>();
  const policy = { numberingEnforced: false, ...profile.numbering, model: profile.eligibility };
  for (const p of f.players) {
    result.set(p.role, result.has(p.role) ? 'unsupported' : playerEligibility(p, f.players, policy));
  }
  return result;
}
