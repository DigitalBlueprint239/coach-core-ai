// Read-only staff study material. Editor links describe related examples only.
// These observations never publish a play, change a protection or certify a rule.
import cards from './cards.json';
import sources from './sources.json';

export interface CoachingCard {
  id: string;
  title: string;
  topic: string;
  /** The context of the example, not a claim about age suitability. */
  level: string;
  context: string;
  pre: string;
  post: string;
  cue: string;
  question: string;
  caution: string;
  tags: string[];
  links: string[];
  sourceIds: string[];
}

export interface CoachingSource {
  id: string;
  title: string;
  publisher: string;
  url: string;
  checked: string;
  published?: string;
  byline?: string;
}

export const coachingCards: CoachingCard[] = cards;
export const coachingSources: CoachingSource[] = sources;
export const topics: string[] = Array.from(new Set(cards.map(card => card.topic)));

const bySource = new Map(coachingSources.map(source => [source.id, source]));

export function sourcesFor(card: CoachingCard): CoachingSource[] {
  return card.sourceIds.flatMap(id => bySource.get(id) ?? []);
}

function normalize(value: string): string {
  return value.toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\bcover\s*([0-9])\b/g, 'cover$1')
    .replace(/\b(?:4|four) vert(?:s|icals)\b/g, 'four verticals')
    .replace(/\bquarterbacks?\b/g, 'qb')
    .replace(/\brunning backs?\b/g, 'rb')
    .replace(/\blinebackers?\b/g, 'lb')
    .replace(/\brun pass options?\b/g, 'rpo')
    .trim();
}

const index = coachingCards.map(card => ({
  card,
  title: normalize(card.title),
  subject: normalize([card.title, card.topic, ...card.tags, ...card.links].join(' ')),
  detail: normalize([
    card.level, card.context, card.pre, card.post, card.cue, card.question, card.caution,
    ...sourcesFor(card).flatMap(source => [source.publisher, source.title, source.byline]),
  ].join(' ')),
}));

/** Prefer subject matches to incidental mentions. Preserve teaching order within each group. */
export function searchCoaching(query = '', topic = ''): CoachingCard[] {
  const filter = normalize(topic);
  const phrase = normalize(query);
  const words = phrase.split(' ');
  const titles: CoachingCard[] = [];
  const direct: CoachingCard[] = [];
  const related: CoachingCard[] = [];
  for (const { card, title, subject, detail } of index) {
    if (filter && filter !== 'all' && filter !== normalize(card.topic)) continue;
    if (title.includes(phrase)) titles.push(card);
    else if (subject.includes(phrase)) direct.push(card);
    else if (words.every(word => subject.includes(word) || detail.includes(word))) related.push(card);
  }
  return titles.concat(direct, related);
}
