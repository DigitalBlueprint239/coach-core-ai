// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { confirmProgression, inspectPlayV4 } from '../../football-core/checksV4';
import { duplicatePlayDocV4, resolveGeometry, type PlayDocV4 } from '../../football-core/playDocumentV4';
import { ROUTES } from '../../football-core/routes';
import { assignRoute, flipPlay, setAlignmentAxis, setDefense, setLabel } from '../../football-core/playEditsV4';
import { resolveLivePlay } from '../../football-core/livePlay';
import { plays } from './catalog';
import { practicePlay } from './rehearsal';
import { clearDrafts, draftRef, importDraft, listDrafts, readDraft, saveDraft } from './coachDraftStore';

const installed = practicePlay(plays.find(c => c.id === 'slant-flat')!)!;
const copy = (): PlayDocV4 => duplicatePlayDocV4(installed, 'slant-flat', 'Copper 17 · Switch');
const save = (p: PlayDocV4) => saveDraft(p, { kind: 'new' });
afterEach(() => {
  vi.restoreAllMocks();
  clearDrafts();
});

describe('coach-owned V4 revisions in a tab', () => {
  it('preserves exact revisions across edits, identical copies and reloads, rejecting stale writes', () => {
    const a = save(copy()), b = save(copy());
    expect(a.id).not.toEqual(b.id);
    expect(draftRef(installed)).toBeUndefined();
    expect(draftRef(readDraft(a.id)!)).toEqual(a);
    const first = readDraft(a.id)!;
    const next = saveDraft({ ...first, name: 'Next' }, { kind: 'stored', ...a });
    expect(next).toEqual({ id: a.id, revision: 2 });
    expect(draftRef(readDraft(a.id)!)).toEqual(next);
    expect(readDraft(a.id, 1)).toEqual(copy());
    expect(readDraft(a.id, 3)).toBeUndefined();
    expect(readDraft(b.id)).toEqual(copy());
    expect(() => saveDraft(first, { kind: 'stored', ...a })).toThrow(/newer/);
    expect(readDraft(a.id)!.name).toEqual('Next');
    clearDrafts();
    expect(listDrafts()).toEqual([]);
    expect(() => saveDraft(first, { kind: 'stored', ...a })).toThrow(/missing/);
  });

  it('rehearses 22 players from stored geometry after a new coach progression without changing the example', () => {
    const original = JSON.stringify(installed);
    const play = copy();
    const x = play.players.find(p => p.role === 'X')!, z = play.players.find(p => p.role === 'Z')!;
    let drawing = setLabel(play, x.id, 'Copper');
    drawing = setAlignmentAxis(drawing, x.id, 'x', x.at.x + 1);
    drawing = setAlignmentAxis(drawing, z.id, 'x', z.at.x - 1);
    drawing = setDefense(flipPlay(assignRoute(drawing, x.id, 'hitch', 7)), 'cover-2');
    expect(drawing.install).toBeUndefined();
    expect(inspectPlayV4(drawing).qb.kind).toBe('review');
    const edited = confirmProgression(drawing, [x.id, z.id]);
    const restored = readDraft(save(edited).id)!;
    expect(inspectPlayV4(restored).qb).toMatchObject({ kind: 'coach', orderedIds: [x.id, z.id] });
    const run = resolveLivePlay(restored);
    expect(run.finish?.primaryId).toBe(x.id);
    expect(Object.keys(run.jobs)).toHaveLength(11);
    const all = [...restored.players, ...restored.defense!.defenders];
    const moved = new Set<string>();
    for (let i = 0; i <= Math.ceil(30 * run.duration); i++) {
      const t = Math.min(i / 30, run.duration);
      const locations = { ...run.sample(t).positions, ...run.liveMotion!(t).defense };
      expect(Object.keys(locations)).toHaveLength(22);
      for (const a of all) {
        const point = locations[a.id];
        if (Math.hypot(point.x - a.at.x, point.y - a.at.y) > .1) moved.add(a.id);
      }
    }
    expect(moved.size).toBe(22);
    expect(JSON.stringify(installed)).toEqual(original);
  });

  it('only imports validated local drawings, always with a separate identity and revision one', () => {
    const play = copy();
    const imported = importDraft(JSON.stringify({ ...play, revision: 8 }));
    expect(imported.revision).toEqual(1);
    expect(imported.provenance).toMatchObject({ origin: 'duplicated', sourceRevision: 8 });
    expect(draftRef(imported)).toBeUndefined();
    for (const invalid of [
      '{', '{}', '{"__proto__":{}}', ' '.repeat(65537),
      ...[{ schemaVersion: 3 }, { teamId: 'private' }, { createdBy: 'adult' }, { name: ' ' },
        { players: play.players.map(p => ({ ...p, rosterRef: 'player' })) },
        { fieldProfileId: 'constructor' }, { defense: { ...play.defense, coverageId: 'cover-9' } },
        { concept: null }, { players: [] }, { assignments: [] }, { assignments: [...play.assignments, play.assignments[0]] },
        { assignments: [{ kind: 'route', playerId: 'missing', points: [] }] },
      ].map(data => JSON.stringify({ ...play, ...data })),
    ]) expect(() => importDraft(invalid)).toThrow();
    expect(listDrafts()).toEqual([]);
  });

  it('round-trips every live example and draws stored points independently of later route definitions', () => {
    const drawings = plays.flatMap(call => practicePlay(call) ?? []);
    expect(drawings.length).toBeGreaterThanOrEqual(8);
    const refs = drawings.map(p => save(importDraft(JSON.stringify(p))));
    const changed = vi.spyOn(ROUTES.slant, 'shape').mockReturnValue([{ o: 4, d: 1 }]);
    refs.forEach(({ id }, i) => expect(resolveGeometry(readDraft(id)!)).toEqual(resolveGeometry(drawings[i])));
    expect(changed).not.toHaveBeenCalled();
  });

  it('leaves prior revisions intact if a save fails and never overwrites unreadable storage', () => {
    const first = save(copy());
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new Error('quota'); });
    expect(() => saveDraft(copy(), { kind: 'stored', ...first })).toThrow(/Export/);
    expect(readDraft(first.id)).toEqual(copy());
    const key = set.mock.calls[0][0];
    sessionStorage.setItem(key, 'damaged');
    expect(() => save(copy())).toThrow(/left intact/);
    expect(sessionStorage.getItem(key)).toBe('damaged');
  });
});
