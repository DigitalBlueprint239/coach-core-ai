import { REVIEW_CREDENTIALS, type ReviewRecord, type Verification } from './types';

const REQUIRED_PUBLISHERS = { item: 3, matchup: 3 } as const;
const BLOCKED_REVIEWERS = new Set(['', 'system', 'ai', 'auto', 'codex', 'claude', 'gemini', 'chatgpt', 'bot']);
const normalize = (s: unknown) => typeof s === 'string' ? s.trim().replace(/\s+/g, ' ').toLowerCase() : '';
const named = (s: unknown) => !BLOCKED_REVIEWERS.has(normalize(s));
const dated = (s: unknown) => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const date = new Date(s);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === s;
};

// Validate the evidence record. Identity and professional credentials still require human checks.
export function validReview(review: ReviewRecord): boolean {
  return named(review?.reviewerId) && dated(review.reviewedAt) &&
    REVIEW_CREDENTIALS.includes(review.reviewCredential);
}

export function hasHumanReview(v: Verification): boolean {
  return v.status === 'verified' && validReview(v);
}

export function isPublishable(v: Verification, kind: 'item' | 'matchup'): boolean {
  if (v.status !== 'verified' && v.status !== 'approved') return false;
  if (v.status === 'approved' ? !named(v.reviewer) || !dated(v.date) : !hasHumanReview(v)) return false;
  if (!Array.isArray(v.sources)) return false;
  const publishers = new Set(v.sources.map(s => normalize(s?.publisher)).filter(Boolean));
  return publishers.size >= REQUIRED_PUBLISHERS[kind];
}

const rank = { rejected: 0, draft: 1, approved: 2, verified: 3 } as const;
export function weakestStatus(parts: readonly Verification[]): Verification['status'] {
  if (!parts.length) return 'draft';
  return parts.reduce<Verification['status']>((weakest, part) => {
    const status = part?.status === 'rejected' ? 'rejected' :
      part && isPublishable(part, 'item') ? part.status : 'draft';
    return rank[status] < rank[weakest] ? status : weakest;
  }, 'verified');
}

export const STATUS_BADGE = Object.freeze({
  draft: 'Draft — Coach Verify', approved: 'Coach approved', verified: 'Verified', rejected: 'Unavailable',
});
