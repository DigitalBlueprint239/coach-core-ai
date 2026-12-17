// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DEFAULT_RULE_PROFILE, RULE_PROFILES } from '../../football-core/rules';
import studyCards from '../../football-core/knowledge/cards.json';
import { ruleCards } from './rules';

const hosts = new Map([
  ['NCAA', ['ncaapublications.com', 'ncaaorg.s3.amazonaws.com']],
  ['NFL', ['static.www.nfl.com']],
  ['NFHS', ['www.nfhs.org', 'nfhs.org', 'assets.nfhs.org']],
  ['Rookie Tackle', ['assets.usafootball.com']],
  ['USA FLAG 5s', ['resources.usafootball.com']],
  ['NFL FLAG Regionals', ['nflflag.com']],
]);
function card(level: string, topic: string) {
  const matches = ruleCards.filter(r => r.level === level && r.topic === topic);
  expect(matches).toHaveLength(1);
  return matches[0];
}

describe('edition-specific rules study', () => {
  it('keeps stable IDs and unique entries across editions and the existing coaching library', () => {
    const ids = [...studyCards, ...ruleCards].map(r => r.id);
    expect(new Set(ids).size).toEqual(ids.length);
    const topics = ruleCards.map(r => [r.level, r.edition, r.topic.toLowerCase().trim()].join('/'));
    expect(new Set(topics).size).toEqual(ruleCards.length);
    expect(new Set(ruleCards.map(r => r.summary)).size).toEqual(ruleCards.length);
    expect(new Set(ruleCards.map(r => r.level))).toEqual(new Set(hosts.keys()));
  });
  it('includes a governing publisher, an edition and a locator on every card', () => {
    for (const rule of ruleCards) {
      const url = new URL(rule.source);
      expect(url.protocol).toBe('https:');
      expect(hosts.get(rule.level)).toContain(url.host);
      expect(rule.id).toMatch(/^[a-z0-9-]+$/);
      for (const field of Object.values(rule)) expect(field.trim()).not.toBe('');
    }
    expect(card('NFHS', 'Formation').edition).toContain('2019');
    expect(card('Rookie Tackle', 'Formation').edition).toContain('undated');
  });
  it('distinguishes rule codes at the same decision point', () => {
    expect(card('NCAA', 'Ineligible downfield').summary).toContain('three yards');
    expect(card('NFL', 'Ineligible downfield').summary).toContain('one yard');
    expect(card('NCAA', 'Catch').summary).toContain('One foot');
    expect(card('NFL', 'Catch').summary).toContain('both feet');
    expect(card('Rookie Tackle', 'Motion').summary).toContain('guard box');
    expect(card('USA FLAG 5s', 'Motion').summary).toContain('parallel');
    expect(card('NFL FLAG Regionals', 'Roster size').summary).toContain('ten players');
  });
  it('does not register a study card as a play validation profile', () => {
    expect(DEFAULT_RULE_PROFILE.id).toBe('eleven-player@1');
    for (const c of ruleCards) expect(RULE_PROFILES[c.id]).toBeUndefined();
  });
});
