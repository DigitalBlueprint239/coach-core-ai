import { fullLibrary, isPublishable, type Formation, type FormationPlayer, type OffenseRole } from '../../football-core';

const p = (role: OffenseRole, x: number, y: number, onLine = false): FormationPlayer => ({ role, at: { x, y }, onLine });
/** A blank set: five linemen, a QB and five eligible players, seven on the line. */
export const BLANK_SET: Formation = {
  id: 'blank',
  name: 'New formation',
  personnel: '10',
  strength: 'right',
  levels: ['youth', 'jv', 'varsity'],
  verification: { status: 'draft', note: 'Starting alignment for editing.', sources: [] },
  players: [
    p('LT', -4.6, -0.5, true), p('LG', -2.3, -0.5, true), p('C', 0, -0.5, true), p('RG', 2.3, -0.5, true),
    p('RT', 4.6, -0.5, true), p('QB', 0, -5), p('RB', 0, -7), p('X', -19, -0.8, true), p('H', -10, -1.6),
    p('Y', 10, -1.6), p('Z', 19, -0.8, true),
  ],
};

// Only these familiar drawings remain available to edit during review. Never use
// this list for the coach library, coverage recommendations or matchup claims.
export function editorTemplates(lib = fullLibrary()) {
  const formations = lib.formations.filter(f =>
    isPublishable(f.verification, 'item') ||
    (f.verification.status === 'draft' && (f.id === 'doubles' || f.id === 'trips-right')),
  );
  const concepts = lib.concepts.filter(c =>
    isPublishable(c.verification, 'item') || (c.verification.status === 'draft' && c.id === 'smash'),
  );
  return { formations: formations.length ? formations : [BLANK_SET], concepts };
}

export function isDraftTemplate(templates: ReturnType<typeof editorTemplates>, formationId?: string, conceptId?: string) {
  return templates.formations.some(f => f.id === formationId && f.verification.status === 'draft') ||
    templates.concepts.some(c => c.id === conceptId && c.verification.status === 'draft');
}
