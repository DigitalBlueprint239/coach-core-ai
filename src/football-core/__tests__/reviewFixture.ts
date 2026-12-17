import type { Source, Verification } from '../types';

// Synthetic review metadata confined to unit tests. Never attached to shipped content.
export function reviewedFixture(): Extract<Verification, { status: 'verified' }> {
  const sources = ['A', 'B', 'C'].map((publisher): Source => ({
    title: publisher + ' clinic', publisher, url: 'https://example.org/' + publisher,
    accessed: '2026-11-01', kind: 'coaching-education',
  }));
  return {
    status: 'verified', sources, reviewerId: 'Coach Taylor (synthetic fixture)',
    reviewedAt: '2026-11-02', reviewCredential: 'hs-coordinator',
  };
}
