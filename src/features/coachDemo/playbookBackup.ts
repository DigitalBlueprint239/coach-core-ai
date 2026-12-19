import { JURISDICTIONS } from '../../football-core/jurisdiction';
import { importStaffRulebook } from '../../football-core/staffRulebook';
import { bookKey, defaultKey, lessonLanguageKey } from '../playbook2/v4/staffStorage';
import { DRAFTS_KEY, listDrafts, parseDrafts } from './coachDraftStore';
import {
  CONCEPTS_KEY, FORMATIONS_KEY, listCoachConcepts, listCoachFormations, validCoachConcepts, validCoachFormations,
} from './coachFormations';
import { MOMENTS_KEY, parseMoments, restoreMoments, type Moment } from './studioLesson';

const team = 'local-example';
const legacyFormat = 'coach-core/demo-playbook@1';
const libraryFormat = 'coach-core/demo-playbook@2';
export const backupLimit = 4_000_000;
const profiles = Object.keys(JURISDICTIONS);
const profileKey = defaultKey(null, team);
const languageKey = lessonLanguageKey(null, team);
const keyFor = (id: string) => bookKey(null, team, id);
const invalid = 'Choose a valid Coach Core demo playbook backup. Check the version, plays, formations, concepts and Staff Rulebooks.';

// Keep only the coach's current teaching material. A transfer can never
// publish an assignment, carry a player's answer or reinstate a withdrawal.
function unpublished(m: Moment): Moment {
  return {
    play: m.play, source: m.source, original: m.original, pause: m.pause,
    engine: m.engine, staffVersion: m.staffVersion, period: m.period,
    position: m.position, recipient: m.recipient, event: m.event, job: m.job,
    question: m.question, objective: m.objective, observation: '', approved: false,
  };
}

export function exportPlaybook() {
  const books = profiles.flatMap(id => {
    const raw = localStorage.getItem(keyFor(id));
    return raw === null ? [] : [importStaffRulebook(raw, {teamId: team, jurisdictionId: id})];
  });
  // Keep files compatible with older pilots when no reusable material was saved.
  const formations = listCoachFormations(), concepts = listCoachConcepts();
  const library = formations.length || concepts.length
    ? {format: libraryFormat, formations, concepts}
    : {format: legacyFormat};
  const text = JSON.stringify({
    ...library, team, plays: listDrafts(), lessons: restoreMoments().filter(m => !m.archived).map(unpublished),
    books, profile: localStorage.getItem(profileKey), language: localStorage.getItem(languageKey),
  });
  decode(text); // Never offer a backup this version cannot read back.
  return text;
}

function decode(text: string) {
  if (text.length > backupLimit || new TextEncoder().encode(text).length > backupLimit)
    throw Error('Choose a playbook backup under 4 MB.');
  try {
    const file = JSON.parse(text, (name, value: unknown) => {
      if (['__proto__', 'constructor', 'prototype'].includes(name)) throw Error();
      return value;
    });
    const { profile, language } = file;
    const fields = ['format','team','plays','lessons','books','profile','language'];
    const withLibrary = file.format === libraryFormat;
    if (withLibrary) fields.push('formations','concepts');
    const formations: unknown = withLibrary ? file.formations : [];
    const concepts: unknown = withLibrary ? file.concepts : [];
    if ((!withLibrary && file.format !== legacyFormat) || file.team !== team ||
        Object.keys(file).some(k => !fields.includes(k)) ||
        !validCoachFormations(formations) || !validCoachConcepts(concepts) ||
        !Array.isArray(file.books) || file.books.length > profiles.length ||
        !Array.isArray(file.plays) || !Array.isArray(file.lessons) ||
        (profile !== null && (!profiles.includes(profile) || JURISDICTIONS[profile].playersPerSide !== 11)) ||
        ![null,'es','en'].includes(language)) throw Error();
    const plays = parseDrafts(JSON.stringify(file.plays));
    const lessons = parseMoments(JSON.stringify(file.lessons)).map(m => {
      if (m.archived || (m.source
        ? !plays.some(row => row.id === m.source!.id && row.revisions[m.source!.revision - 1])
        : !m.original)) throw Error();
      return unpublished(m);
    });
    const books = new Map<string,string>();
    for (const item of file.books) {
      const id = item.jurisdictionId;
      if (!profiles.includes(id) || books.has(id)) throw Error();
      const book = importStaffRulebook(JSON.stringify(item), {teamId: team, jurisdictionId: id});
      books.set(id, JSON.stringify(book, null, 2));
    }
    return { plays, lessons, books, formations, concepts, profile: profile as string|null, language: language as string|null };
  } catch { throw Error(invalid); }
}

// Keys are derived from the known demo scope, never supplied by the file.
// Only fill empty slots. A failed restore can roll back its own writes
// without deleting a concurrent edit or overwriting a local approval.
export function previewPlaybook(text: string) {
  const { plays, lessons, books, formations, concepts, profile, language } = decode(text);
  const slots: [Storage,string,string|null][] = [
    [sessionStorage, DRAFTS_KEY, plays.length ? JSON.stringify(plays) : null],
    [sessionStorage, MOMENTS_KEY, lessons.length ? JSON.stringify(lessons) : null],
    [localStorage, profileKey, profile], [localStorage, languageKey, language],
    ...profiles.map((id): [Storage,string,string|null] => [localStorage, keyFor(id), books.get(id) ?? null]),
  ];
  // A legacy file has no library slots. Leave existing templates alone. A
  // library we do restore follows the same snapshot and rollback as its plays.
  if (formations.length) slots.push([sessionStorage, FORMATIONS_KEY, JSON.stringify(formations)]);
  if (concepts.length) slots.push([sessionStorage, CONCEPTS_KEY, JSON.stringify(concepts)]);
  const snapshot = slots.map(([store,key]) => store.getItem(key));
  const writes = slots.filter(([store,,value], i) => {
    const current = snapshot[i];
    if (current !== null && current !== value && (store === sessionStorage || value !== null || plays.length || lessons.length))
      throw Error('This demo already has different work. Use a fresh browser profile to restore without replacing it.');
    return current === null && value !== null;
  });
  return {
    plays: plays.length, revisions: plays.reduce((n, p) => n + p.revisions.length, 0),
    formations: formations.length, concepts: concepts.length,
    lessons: lessons.length, books: books.size, profile, language, changed: writes.length > 0,
    restore() {
      if (slots.some(([store,key], i) => store.getItem(key) !== snapshot[i]))
        throw Error('Your work changed. Choose the file again to review the latest state.');
      const done: typeof slots = [];
      try {
        for (const slot of writes) {
          const [store,key,value] = slot;
          if (store.getItem(key) !== null) throw Error();
          store.setItem(key, value!);
          done.push(slot);
          if (store.getItem(key) !== value) throw Error();
        }
      } catch {
        let partial = false;
        for (const [store,key,value] of done.reverse()) {
          try { if (store.getItem(key) === value) store.removeItem(key); }
          catch { partial = true; }
        }
        throw Error(partial ? 'Storage failed during recovery. Check this browser before trying again.' :
          'Restore stopped. No work was replaced. Check available browser storage.');
      }
      if (done.length) window.dispatchEvent(new Event('coachcore:staff-change'));
    },
  };
}
