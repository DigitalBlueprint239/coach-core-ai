import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { hasHumanReview, isPublishable, weakestStatus } from '../verification';
import type { Verification } from '../types';
import { reviewedFixture } from './reviewFixture';

describe('T-9 · verified requires evidence and a named human review', () => {
  const reviewed = reviewedFixture();
  const { sources } = reviewed;
  const approved: Verification = {status: 'approved', reviewer: 'Coach Taylor (fixture)', date: '2026-10-30', sources};

  it('rejects two publishers and accepts three for both items and matchups', () => {
    for (const kind of ['item','matchup'] as const) {
      for (const record of [approved, reviewed]) {
        expect(isPublishable(record, kind)).toBe(true);
        expect(isPublishable({...record, sources: sources.slice(0, 2)}, kind)).toBe(false);
        expect(isPublishable({...record, sources: []}, kind)).toBe(false);
        for (const publisher of [' a  ', ' ']) {
          expect(isPublishable({...record, sources: [...sources.slice(0, 2), {...sources[2], publisher}]}, kind)).toBe(false);
        }
      }
    }
  });

  it('fails closed for old data, invalid dates, non-human records and false credentials', () => {
    const status = 'verified' as const;
    // @ts-expect-error Legacy reviewerless records cannot be constructed.
    const legacy: Verification = {status, sources};
    expect(hasHumanReview(legacy)).toBe(false);
    expect(isPublishable(legacy, 'item')).toBe(false);
    for (const reviewerId of ['', '   ', ' SYSTEM ', 'ai', 'Codex', 'Claude', 'AUTO']) {
      expect(hasHumanReview({...reviewed, reviewerId})).toBe(false);
      expect(isPublishable({...approved, reviewer: reviewerId}, 'item')).toBe(false);
    }
    for (const reviewedAt of ['', '2026-2-20', '2026-02-30']) {
      expect(hasHumanReview({...reviewed, reviewedAt})).toBe(false);
      expect(isPublishable({...approved, date:reviewedAt}, 'item')).toBe(false);
    }
    expect(hasHumanReview({...reviewed, reviewCredential: 'bot'} as unknown as Verification)).toBe(false);
  });

  it('T-10 · a draft front overrides a verified coverage and rejection wins', () => {
    const draft: Verification = {status:'draft', sources, note:'front under review'};
    const rejected: Verification = {status:'rejected', reviewer:'Owner', date:'2026-10-30', reason:'wrong'};
    expect(isPublishable(draft, 'item')).toBe(false);
    expect(isPublishable(rejected, 'item')).toBe(false);
    expect(weakestStatus([reviewed, draft])).toBe('draft');
    expect(weakestStatus([reviewed, approved])).toBe('approved');
    expect(weakestStatus([approved, draft, rejected, reviewed])).toBe('rejected');
    expect(weakestStatus([{...reviewed, sources: []}])).toBe('draft');
    expect(weakestStatus([])).toBe('draft');
  });
});

// Parse object literals, including nested and multiline fixtures. Type declarations are not records.
it('T-9b · no shipped source or fixture declares verified without a reviewer', () => {
  const violations: string[] = [];
  function scan(dir: string) {
    for (const item of readdirSync(dir, {withFileTypes:true})) {
      const file = join(dir, item.name);
      if (item.isDirectory()) { scan(file); continue; }
      if (!/\.(?:[mc]?[jt]sx?|json)$/.test(file)) continue;
      const text = readFileSync(file, 'utf8');
      if (!text.includes('verified')) continue;
      const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
      function visit(node: ts.Node) {
        if (ts.isObjectLiteralExpression(node)) {
          const get = (name: string) => node.properties.find(p =>
            p.name && (ts.isIdentifier(p.name) || ts.isStringLiteralLike(p.name)) && p.name.text === name);
          const status = get('status');
          if (status && ts.isPropertyAssignment(status) && ts.isStringLiteralLike(status.initializer) &&
              status.initializer.text === 'verified' && !get('reviewerId')) {
            violations.push(file + '#' + (source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1));
          }
        }
        ts.forEachChild(node, visit);
      }
      visit(source);
    }
  }
  scan('src');
  expect(violations).toEqual([]);
});
