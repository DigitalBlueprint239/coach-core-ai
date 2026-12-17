import { applyDecisions, fullLibrary, type ContentDecision } from '../../../football-core';

import { reviewedFixture as evidence } from '../../../football-core/__tests__/reviewFixture';

// Exercise the reviewed-content path without changing any real decision or source.
export function reviewedFixture() {
  const approved = (kind: ContentDecision['kind'], id: string): ContentDecision => ({
    kind, id, decision: 'approve', reviewer: 'Test fixture', date: '2026-10-30',
  });
  const base = structuredClone(fullLibrary());
  for (const { verification } of [...base.formations, ...base.concepts, ...base.coverages, ...base.matchups]) {
    if (verification.status === 'draft') verification.sources = evidence().sources;
  }
  return applyDecisions(base, [
    approved('formation', 'doubles'), approved('formation', 'trips-right'),
    approved('concept', 'smash'), approved('coverage', 'cover-2'), approved('coverage', 'cover-3'),
    approved('matchup', 'smash:cover-2'),
  ]);
}
