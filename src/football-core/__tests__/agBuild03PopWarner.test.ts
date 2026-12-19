// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { puntRushPermission, resolveJurisdiction } from '../jurisdiction';

const OFFICIAL_2026_27_PDF = 'https://dt5602vnjxv0c.cloudfront.net/portals/21799/docs/2026-2027%20official%20rules_%20football.pdf';
const OFFICIAL_PORTAL = 'https://www.popwarner.com/Default.aspx?tabid=1579496';

describe('Build 01 · Slice 03 · Pop Warner 2026–27 official source links & draft/unverified safeguards', () => {
  it('replaces outdated 25-pw-005 2025–26 URLs with official 2026–27 Pop Warner links while preserving draft status and unverified local exceptions', () => {
    for (const id of ['pw-11@2026', 'pw-8u@2026', 'pw-9u@2026'] as const) {
      const profile = resolveJurisdiction(id);
      expect(profile.verification.status).toBe('draft');
      expect(profile.verification.evidence.length).toBeGreaterThan(0);
      for (const ev of profile.verification.evidence) {
        expect(ev.evidenceId).not.toContain('25-pw-005');
      }
      expect(profile.verification.evidence.some(ev => ev.evidenceId === OFFICIAL_2026_27_PDF)).toBe(true);
    }

    const genericPw = resolveJurisdiction('pw-11@2026');
    expect(genericPw.verification.evidence.some(ev => ev.evidenceId === OFFICIAL_PORTAL)).toBe(true);
    expect(genericPw.verification.status).toBe('draft');
    if (genericPw.verification.status === 'draft') {
      expect(genericPw.verification.note).toMatch(/unverified/i);
    }
    expect(puntRushPermission('pw-11@2026').status).toBe('unverified');

    for (const youthId of ['pw-8u@2026', 'pw-9u@2026'] as const) {
      const perm = puntRushPermission(youthId);
      expect(perm.status).toBe('prohibited');
      if (perm.status === 'prohibited') {
        expect(perm.season).toBe('2026–27');
        expect(perm.locator).toContain('Part V Rule 1 §3 A.2');
      }
    }
  });

  it('removes outdated 25-pw-005 references from docs/football-profile-evidence.md and links official 2026–27 sources', () => {
    const docPath = resolve(process.cwd(), 'docs/football-profile-evidence.md');
    const doc = readFileSync(docPath, 'utf-8');
    expect(doc).not.toContain('25-pw-005');
    expect(doc).toContain(OFFICIAL_2026_27_PDF);
    expect(doc).toContain(OFFICIAL_PORTAL);
    expect(doc).toMatch(/Part V Rule 1 §3 A\.2/);
    expect(doc).toMatch(/unverified/i);
  });
});
