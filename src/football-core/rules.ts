// Compatibility projection for existing library and drawing validators. The
// jurisdiction owns the current numbers, dimensions and motion restrictions.
import { JURISDICTIONS, type JurisdictionProfile } from './jurisdiction';
import type { Verification } from './types';

export type RuleProfile = {
  id: string;
  name: string;
  playersPerSide: number;
  minOnLine: number;
  eligibility: JurisdictionProfile['eligibility']['model'];
  verification: Verification;
  numbering?: JurisdictionProfile['eligibility'];
};

function project(profile: JurisdictionProfile): RuleProfile {
  const { id, playersPerSide, line, eligibility } = profile;
  return Object.freeze<RuleProfile>({
    id, playersPerSide, name: id === 'eleven-player@1' ? '11-player' : id,
    // Legacy validateFormation always requires a complete unit.
    minOnLine: line.exactlyOnLine ?? Math.max(line.minOnLine, playersPerSide - (line.maxBacks ?? playersPerSide)),
    eligibility: eligibility.model, numbering: eligibility,
    verification: { status: 'draft', sources: [], note: 'Pending jurisdiction review. Draft — Coach Verify.' },
  });
}

const projections: Record<string, RuleProfile> = Object.create(null);
for (const profile of Object.values(JURISDICTIONS)) projections[profile.id] = project(profile);
export const RULE_PROFILES: Readonly<Record<string, RuleProfile>> = Object.freeze(projections);
export const DEFAULT_RULE_PROFILE = RULE_PROFILES['eleven-player@1'];

export function ruleProfile(id: string): RuleProfile {
  const profile = RULE_PROFILES[id];
  if (!profile) throw new Error(`Unknown rule profile: ${id}`);
  return profile;
}
