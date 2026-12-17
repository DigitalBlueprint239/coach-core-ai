// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { coachingCards } from '../../football-core/knowledge';
import { approaches } from './coaching';

const normalize = (value: string) => value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');

describe('teaching approach library', () => {
  it('keeps the tactical knowledge library separate and rejects duplicate identities and lessons', () => {
    const ids = new Set(coachingCards.map(card => normalize(card.id)));
    const titles = new Set(coachingCards.map(card => normalize(card.title)));
    const lessons = new Set(coachingCards.map(card => normalize(card.cue)));
    for (const card of approaches) {
      expect(card.id).toMatch(/^[a-z]+(?:-[a-z]+)*$/);
      expect(ids.has(normalize(card.id)), card.id).toBe(false);
      expect(titles.has(normalize(card.name)), card.name).toBe(false);
      expect(lessons.has(normalize(card.example)), card.id).toBe(false);
      ids.add(normalize(card.id));
      titles.add(normalize(card.name));
      lessons.add(normalize(card.example));
    }
  });

  it('includes a field example, a distinct caution and a direct source on each card', () => {
    for (const { id, name, example, focus, pitfall, source } of approaches) {
      for (const value of [name, example, focus, pitfall]) {
        expect(value, id).toBe(value.trim());
        expect(value.length, id).toBeGreaterThan(0);
      }
      expect(new Set([example, focus, pitfall].map(normalize)).size, id).toBe(3);
      const url = new URL(source);
      expect(url.protocol, id).toBe('https:');
      expect(url.pathname, id).not.toBe('/');
      expect(url.username + url.password, id).toBe('');
    }
  });

  it('covers leadership, player decisions, practice, feedback and family support', () => {
    expect(approaches.map(a => a.id)).toEqual(expect.arrayContaining([
      'athlete-centered', 'servant-leadership', 'transformational', 'guided-discovery',
      'reciprocal-teaching', 'game-sense', 'mental-rep', 'deliberate-practice',
      'fading-feedback', 'guardian-partnership', 'delegation',
    ]));
  });
});
