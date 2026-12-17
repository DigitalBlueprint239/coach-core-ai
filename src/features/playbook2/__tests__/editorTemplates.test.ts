import { describe, expect, it } from 'vitest';
import { applyDecisions, fullLibrary, publishedLibrary } from '../../../football-core';
import { editorTemplates, isDraftTemplate } from '../editorTemplates';

describe('editor templates', () => {
  it('keeps only the starter drawings and leaves the reviewed library empty', () => {
    const lib = fullLibrary();
    const templates = editorTemplates(lib);
    expect(templates.formations.map(f => f.id)).toEqual(['doubles', 'trips-right']);
    expect(templates.concepts.map(c => c.id)).toEqual(['smash']);
    expect(isDraftTemplate(templates, 'doubles')).toBe(true);
    expect(isDraftTemplate(templates, 'custom', 'smash')).toBe(true);
    expect(isDraftTemplate(templates, 'custom')).toBe(false);
    expect(publishedLibrary(lib)).toEqual({ formations: [], concepts: [], coverages: [], fronts: [], matchups: [] });
  });

  it('never reintroduces a rejected starter as a fallback', () => {
    const rejection = { decision: 'reject', reviewer: 'Test fixture', date: '2026-10-30' } as const;
    const lib = applyDecisions(fullLibrary(), [
      { kind: 'formation', id: 'doubles', ...rejection },
      { kind: 'formation', id: 'trips-right', ...rejection },
      { kind: 'concept', id: 'smash', ...rejection },
    ]);
    const templates = editorTemplates(lib);
    expect(templates.formations.map(f => f.id)).toEqual(['blank']);
    expect(templates.formations[0].verification.status).toBe('draft');
    expect(templates.concepts).toHaveLength(0);
  });
});
