import { duplicatePlayDocV4, FIELD_PROFILES, LIMITS, validatePlayDocV4, type PlayDocV4 } from '../../football-core/playDocumentV4';
import { fieldCenterX } from '../../football-core/receiverSplits';
import { RULE_PROFILES } from '../../football-core/rules';
import { ROUTES } from '../../football-core/routes';
import { COVERAGES } from '../../football-core/content/defense.43';
import type { EditorSource } from '../playbook2/v4/editorReducerV4';

const KEY = 'coach-core.demo.coach-drafts.v1';
export { KEY as DRAFTS_KEY };
export type DraftRef = { id: string; revision: number };
export type DraftHistory = { id: string; revisions: PlayDocV4[] };
// V4 intentionally keeps storage identity outside the football document.
// A rehearsal must pin the actual saved snapshot, even with identical names and drawings.
const identities = new WeakMap<PlayDocV4, DraftRef>();

export function checkLocal(raw: unknown): PlayDocV4 {
  const issue = validatePlayDocV4(raw)[0];
  if (issue) throw new Error(issue);
  const p = raw as PlayDocV4;
  if (p.teamId !== 'local-example' || p.createdBy !== undefined || p.players.some(x => x.rosterRef !== undefined))
    throw new Error('Use a demo play without team or roster links.');
  if (!p.name.trim()) throw new Error('Give this play a name.');
  if (p.players.length !== 11 || p.defense?.defenders.length !== 11 ||
    !COVERAGES.some(c => c.id === p.defense?.coverageId) || p.unresolved.length)
    throw new Error('Choose a complete 11-on-11 demo drawing with a known coverage.');
  const defenders = p.defense.defenders;
  if (new Set(defenders.map(d => d.role)).size !== 11 ||
      defenders.some(d => typeof d.role !== 'string' || !/^d[1-9]\d{0,3}$/.test(d.id)) ||
      p.players.some(x => typeof x.role !== 'string') || p.players.filter(x => x.role === 'QB').length !== 1)
    throw new Error('Check player identities and all eleven defensive positions.');
  const primary = p.assignments.filter(a => a.kind !== 'motion' && a.kind !== 'read');
  if (!primary.length || new Set(primary.map(a => a.playerId)).size !== primary.length)
    throw new Error('Give each player one primary job before importing this drawing.');
  if (!Object.hasOwn(FIELD_PROFILES, p.fieldProfileId) || !Object.hasOwn(RULE_PROFILES, p.ruleProfileId) ||
      (p.concept !== undefined && (typeof p.concept?.id !== 'string' || typeof p.concept.family !== 'string')) ||
      typeof p.formation.personnel !== 'string' || typeof p.ball.hash !== 'string' ||
      p.assignments.some(a => ('rule' in a && typeof a.rule !== 'string') ||
        (a.kind === 'run-track' && typeof a.track.aimingPoint !== 'string') ||
        (a.kind === 'motion' && typeof a.motion !== 'string')) ||
      p.assignments.some(a => a.kind === 'route' && a.template && !Object.hasOwn(ROUTES, a.template.routeId)))
    throw new Error('This file uses an unsupported profile, concept or route.');
  return p;
}

export function importDraft(text: string): PlayDocV4 {
  if (text.length > LIMITS.bytes) throw new Error('Choose a V4 play smaller than 64 KB.');
  let raw: unknown;
  try {
    raw = JSON.parse(text, (key, value: unknown) => {
      if (['__proto__', 'constructor', 'prototype'].includes(key)) throw new Error();
      return value;
    });
  } catch { throw new Error('Choose a valid V4 JSON play.'); }
  if (raw && typeof raw === 'object' && 'format' in raw &&
      typeof raw.format === 'string' && raw.format.startsWith('coach-core/demo-playbook@'))
    throw new Error('This is a whole playbook. Go to Home → Back up or restore.');
  if (!raw || typeof raw !== 'object' || !('schemaVersion' in raw) || raw.schemaVersion !== 4)
    throw new Error('Choose a single play saved with Export V4 JSON.');
  if (validatePlayDocV4(raw).length)
    throw new Error('This play is incomplete or damaged. Export a fresh copy and try again.');
  const play = checkLocal(raw);
  return duplicatePlayDocV4(play, 'demo-import', play.name);
}

export function listDrafts(): DraftHistory[] {
  return parseDrafts(sessionStorage.getItem(KEY));
}

export function parseDrafts(text: string | null): DraftHistory[] {
  if (text === null) return [];
  try {
    const entries = JSON.parse(text) as DraftHistory[];
    const ids = new Set<string>();
    if (!Array.isArray(entries)) throw new Error();
    for (const entry of entries) {
      if (!/^draft-[a-f0-9]{32}$/.test(entry.id) || ids.has(entry.id) ||
          !Array.isArray(entry.revisions) || !entry.revisions.length) throw new Error();
      ids.add(entry.id);
      entry.revisions.forEach((p, i) => {
        if (checkLocal(p).revision !== i + 1) throw new Error();
        identities.set(p, { id: entry.id, revision: i + 1 });
      });
    }
    return entries;
  } catch { throw new Error('Saved plays could not be read. Your stored data was left intact.'); }
}

function notifyDrafts() {
  // sessionStorage never raises a storage event in the document that wrote it.
  if (typeof window !== 'undefined') window.dispatchEvent(new window.Event('coachcore:drafts-change'));
}

// Reject physically impossible starts on write, not when reading an older
// revision. A coach must still be able to reopen it and repair the alignment.
export function offFieldStarter(play: PlayDocV4) {
  const field = FIELD_PROFILES[play.fieldProfileId];
  if (!field) return;
  const center = fieldCenterX(field, play.ball.hash);
  const outside = ({at}:{at:{x:number}}) => Math.abs(at.x - center) > field.widthYd / 2;
  return play.players.find(outside) ?? play.defense?.defenders.find(outside);
}

export function saveDraft(play: PlayDocV4, source: EditorSource, expected?: PlayDocV4): DraftRef {
  const outside = offFieldStarter(play);
  if (outside) throw new Error(outside.role + ' is out of bounds. Check the split or ball spot.');
  const rows = listDrafts();
  let row: DraftHistory;
  if (source.kind === 'stored') {
    const match = rows.find(r => r.id === source.id);
    if (!match || match.revisions.length !== source.revision || play.revision !== source.revision)
      throw new Error('A newer save exists or the play is missing. Duplicate your changes or open the latest version.');
    // A restore can replace the drawing without changing its ID or revision number.
    if (expected && JSON.stringify(match.revisions[source.revision - 1]) !== JSON.stringify(expected))
      throw new Error('This saved play changed while you were editing. Duplicate your changes or reopen the latest version in My plays.');
    row = match;
  } else {
    const token = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
    row = { id: 'draft-' + token, revisions: [] };
    rows.unshift(row);
  }
  const revision = row.revisions.length + 1;
  row.revisions.push(checkLocal({ ...play, revision }));
  try { sessionStorage.setItem(KEY, JSON.stringify(rows)); }
  catch { throw new Error('This tab could not save. Export your play to keep a copy.'); }
  notifyDrafts();
  return { id: row.id, revision };
}

export function readDraft(id: string, revision?: number): PlayDocV4 | undefined {
  try {
    const row = listDrafts().find(r => r.id === id);
    return row?.revisions[(revision ?? row.revisions.length) - 1];
  } catch { return undefined; }
}

export function draftRef(play: PlayDocV4): DraftRef | undefined {
  return identities.get(play);
}

export function clearDrafts(): void {
  try { sessionStorage.removeItem(KEY); } catch { return; }
  notifyDrafts();
}
