import { describe, expect, it } from 'vitest';
import { COVERAGES, FRONT_43_OVER } from '../content/defense.43';
import { SPREAD_FORMATIONS } from '../content/formations.spread';
import { PASS_INSTALLS } from '../passInstall';
import type { PlayDocV4 } from '../playDocumentV4';
import { coachingCards, coachingSources, searchCoaching, sourcesFor, topics } from './index';

const ids = (values: { id: string }[]) => values.map(value => value.id);

describe('Coaching study material', () => {
  it('has distinct, complete study questions in each requested topic', () => {
    expect(topics).toEqual(expect.arrayContaining([
      'Passing', 'QB reads', 'Fronts', 'Coverage', 'Protection',
      'Run game', 'Second level', 'Practice', 'Film study', 'Special teams',
    ]));
    for (const field of ['id', 'title', 'question', 'context', 'pre', 'post', 'cue', 'caution'] as const) {
      const values = coachingCards.map(card => card[field].trim());
      expect(values).not.toContain('');
      expect(new Set(values).size).toBe(values.length);
    }
    for (const card of coachingCards) {
      expect(card.id).toMatch(/^[a-z0-9-]+$/);
      expect(card.question.endsWith('?')).toBe(true);
      expect(card.tags.length).toBeGreaterThan(0);
      expect(card.level.trim()).not.toBe('');
    }
  });

  it('resolves every citation in order, with no duplicates or orphan URLs', () => {
    const referenced = new Set<string>();
    for (const card of coachingCards) {
      expect(card.sourceIds.length).toBeGreaterThan(0);
      expect(new Set(card.sourceIds).size).toBe(card.sourceIds.length);
      expect(ids(sourcesFor(card))).toEqual(card.sourceIds);
      card.sourceIds.forEach(id => referenced.add(id));
    }
    expect([...referenced].sort()).toEqual(ids(coachingSources).sort());
    expect(new Set(coachingSources.map(source => source.url)).size).toBe(coachingSources.length);
    for (const source of coachingSources) {
      const url = new URL(source.url);
      expect(url.protocol).toBe('https:');
      expect(url.pathname).not.toBe('/');
      expect(url.username + url.password).toBe('');
      expect(source.title.trim()).not.toBe('');
      expect(source.publisher.trim()).not.toBe('');
      expect(new Date(source.checked).toISOString().slice(0, 10)).toBe(source.checked);
      if (source.published) {
        expect(new Date(source.published).toISOString().slice(0, 10)).toBe(source.published);
        expect(source.published <= source.checked).toBe(true);
      }
    }
  });

  it('links to real editor identifiers and covers all pass and protection examples', () => {
    const protections: NonNullable<PlayDocV4['protection']>['kind'][] = ['half-slide', 'full-slide', 'big-on-big'];
    const valid = new Set([
      ...PASS_INSTALLS.map(p => p.id), ...protections, 'inside-zone@1', FRONT_43_OVER.id,
      ...ids(COVERAGES), ...ids(SPREAD_FORMATIONS),
    ]);
    expect(new Set(coachingCards.flatMap(card => card.links))).toEqual(valid);
  });

  it('prioritizes a title over related editor links and normalizes football terms', () => {
    expect(searchCoaching('Cover-3')[0].id).toBe('three-rotate');
    expect(searchCoaching('cover 3')).toEqual(searchCoaching('Cover3'));
    expect(searchCoaching(' 4 VERTS ')).toEqual(searchCoaching('four-verticals'));
    expect(searchCoaching('RPO')).toEqual(searchCoaching('run-pass option'));
    expect(searchCoaching('QB')).toEqual(searchCoaching('quarterback'));
    expect(searchCoaching('slant flat')[0].id).toBe('slant-flat-window');
  });

  it('combines source and topic searches while preserving the original teaching order', () => {
    expect(ids(searchCoaching('jake brown', 'passing'))).toContain('mesh-cross');
    expect(ids(searchCoaching('terry shea'))).toContain('shell-confirm');
    expect(searchCoaching('jake brown', 'Fronts')).toEqual([]);
    expect(searchCoaching('missing-topic-xyz')).toEqual([]);
    expect(searchCoaching(' ', 'All')).toEqual(coachingCards);
    for (const topic of topics) {
      expect(searchCoaching('', topic)).toEqual(coachingCards.filter(card => card.topic === topic));
    }
  });
});
