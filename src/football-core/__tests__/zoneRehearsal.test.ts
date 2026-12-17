import { SPREAD_FORMATIONS } from '../content/formations.spread';
import { createPlayDocV4, duplicatePlayDocV4, validatePlayDocV4, type PlayDocV4 } from '../playDocumentV4';
import { clearPlayer, flipPlay, movePlayer, setBlock, setDefense, setLabel, setMotion, setRole, setRoutePoints } from '../playEditsV4';
import { buildTimeline, positionsAt } from '../timelineV4';
import { newZoneRehearsal, resolveRehearsal, zoneReview } from '../zoneRehearsal';

const strong = () => newZoneRehearsal('local-team', 'strong');
const player = (play: PlayDocV4, role: string) => play.players.find(p => p.role === role)!;
const id = (play: PlayDocV4, role: string) => player(play, role).id;

describe('private Inside Zone rehearsal', () => {
  it.each(['strong', 'weak'] as const)('stores a valid, private %s draft with a durable exchange, run track and actual front', side => {
    const play = newZoneRehearsal('local-team', side);
    expect(validatePlayDocV4(play)).toEqual([]);
    expect(play.name).toBe(`Inside Zone · ${side === 'strong' ? 'Strong' : 'Weak'}`);
    expect(play.tags).toContain('unreviewed');
    expect(play.concept).toEqual({ id: 'inside-zone@1', family: 'run' });
    expect(play.defense).toMatchObject({ coverageId: 'cover-3', frontId: '43-over' });
    expect(play.defense?.defenders.length).toBe(11);
    expect(play.assignments).toContainEqual({ kind: 'run-track', playerId: id(play, 'RB'), track: { aimingPoint: 'guard-outside-hip', read: 'press-and-cut', side } });
    expect(play.assignments).toContainEqual(expect.objectContaining({ kind: 'read', playerId: id(play, 'QB') }));
    expect(play.assignments.filter(a => a.kind === 'block')).toHaveLength(side === 'strong' ? 5 : 4);
    const original = JSON.stringify(play);
    const live = resolveRehearsal(play);
    const copy = resolveRehearsal(JSON.parse(original));
    for (const t of [-1, 0, 0.4, 0.6, 0.8, 1.1, 1.7]) expect(live.sample(t)).toEqual(copy.sample(t));
    expect(JSON.stringify(play)).toBe(original);
    expect(copy.paths).toEqual(live.paths);
    expect(copy.events).toEqual(live.events);
    expect(copy.jobs).toEqual(live.jobs);
    expect(copy.warnings).toEqual(live.warnings);
    expect(copy.zone).toBe(true);
  });

  it('starts at the saved alignment and maintains a continuous snap and handoff', () => {
    const play = strong();
    const r = resolveRehearsal(play);
    const [center, qb, rb] = ['C', 'QB', 'RB'].map(role => id(play, role));
    expect(r.events.map(e => [e.t, e.label])).toEqual([
      [0, 'Snap'], [0.1, 'First step'], [0.25, 'QB catch'], [0.4, 'Mesh'], [0.6, 'Combo'], [0.8, 'Handoff'], [1.1, 'Press'], [1.7, 'Landmark'],
    ]);
    expect(r.duration).toBe(1.7);
    for (const p of play.players) {
      expect(r.sample(-1).positions[p.id]).toEqual(p.at);
      expect(r.sample(0).positions[p.id]).toEqual(p.at);
      if (r.paths[p.id]) expect(r.paths[p.id][0]).toEqual(p.at);
    }
    expect(r.sample(-1)).toMatchObject({ ball: { x: 0, y: 0 }, carrier: center });
    expect(r.sample(0.1).carrier).toBeUndefined();
    expect(r.sample(0.1).ball).toEqual({ x: 0, y: -2 });
    expect(r.sample(0.25)).toMatchObject({ ball: player(play, 'QB').at, carrier: qb });
    expect(r.sample(0.4).carrier).toBe(qb);
    expect(r.sample(0.4).headings[qb]).toBeLessThan(0);
    expect(r.sample(0.8).headings[qb]).toBeGreaterThan(0);
    expect(r.sample(0.79).carrier).toBe(qb);
    expect(r.sample(0.8).carrier).toBe(rb);
    expect(r.sample(0.8).ball).toEqual(r.sample(0.8).positions[rb]);
    expect(r.sample(1.7).ball).toEqual({ x: 2.75, y: -0.85 });
    expect(r.sample(100)).toEqual(r.sample(1.7));
    for (let i = 0; i < 170; i++) {
      const a = r.sample(i / 100).ball!, b = r.sample((i + 1) / 100).ball!;
      expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThan(0.21);
    }
  });

  it('shows the stored rules and paired targets without deciding who climbs or who handles the edge', () => {
    const play = strong();
    const r = resolveRehearsal(play);
    expect(r.jobs[id(play, 'C')]).toMatchObject({ title: 'Combo DT-S with RG', target: 'DT-S' });
    expect(r.jobs[id(play, 'RG')].detail).toContain('MIKE');
    expect(r.jobs[id(play, 'LG')].detail).toContain('WILL');
    expect(r.jobs[id(play, 'RT')].target).toBe('DE-S');
    expect(r.warnings.join(' ')).toMatch(/DE-W.+unblocked/);
    expect(r.warnings.join(' ')).toContain('SAM');
    expect(r.warnings.join(' ')).toContain('who climbs');
    expect(r.jobs[id(play, 'X')]).toBeUndefined();
    for (const role of ['LT', 'LG', 'C', 'RG', 'RT']) {
      const key = id(play, role);
      expect(r.sample(0.6).positions[key]).toEqual(r.sample(1.7).positions[key]);
    }
  });

  it('leaves an uncovered weak-side lineman unmoved and calls out the free box defender', () => {
    const play = newZoneRehearsal('local-team', 'weak');
    const r = resolveRehearsal(play);
    const rt = player(play, 'RT');
    expect(r.warnings.join(' ')).toContain('RT');
    expect(r.warnings.join(' ')).toContain('DT-S');
    expect(r.jobs[rt.id]).toBeUndefined();
    expect(r.paths[rt.id]).toBeUndefined();
    expect(r.sample(1.7).positions[rt.id]).toEqual(rt.at);
    expect(r.sample(1.7).ball!.x).toBeLessThan(0);
    expect(r.sample(1.7).carrier).toBe(id(play, 'RB'));
  });

  it.each(['strong', 'weak'] as const)('preserves identities and mirrors every sampled %s position, heading and ball', side => {
    const play = newZoneRehearsal('local-team', side);
    const r = resolveRehearsal(play);
    const mirrored = resolveRehearsal(flipPlay(play));
    for (const t of [-1, 0, 0.1, 0.4, 0.7, 0.8, 1.1, 1.7]) {
      const left = mirrored.sample(t), right = r.sample(t);
      expect(left.carrier).toBe(right.carrier);
      expect(left.ball!.x).toBeCloseTo(-right.ball!.x, 9);
      expect(left.ball!.y).toBeCloseTo(right.ball!.y, 9);
      for (const p of play.players) {
        expect(left.positions[p.id].x).toBeCloseTo(-right.positions[p.id].x, 9);
        expect(left.positions[p.id].y).toBeCloseTo(right.positions[p.id].y, 9);
        expect(left.headings[p.id]).toBeCloseTo(-right.headings[p.id], 9);
      }
    }
  });

  it('survives a copy, a label edit, reordered player arrays and unrelated template changes', () => {
    const play = strong();
    const copy = duplicatePlayDocV4(setLabel(play, id(play, 'RB'), 'Ace'), 'p001', 'Backup');
    copy.players.reverse();
    copy.assignments.reverse();
    const formation = SPREAD_FORMATIONS.find(f => f.id === 'doubles')!;
    const saved = formation.players;
    const initial = resolveRehearsal(play);
    try {
      formation.players = [];
      expect(resolveRehearsal(copy).sample(0.6)).toEqual(initial.sample(0.6));
      expect(resolveRehearsal(copy).jobs).toEqual(initial.jobs);
    } finally {
      formation.players = saved;
    }
  });

  it('uses the edited alignment in supported positions and the stored defense, never a fresh alignment', () => {
    const play = strong();
    const moved = movePlayer(play, id(play, 'RB'), { x: -3, y: -5.5 });
    const target = moved.defense!.defenders.find(d => d.role === 'DE-S')!;
    target.at.x = 5.9;
    const r = resolveRehearsal(moved);
    expect(r.paths[id(moved, 'RB')][0]).toEqual({ x: -3, y: -5.5 });
    expect(r.sample(0.6).positions[id(moved, 'RT')].x).toBe(5.9);
  });

  const invalid: Record<string, (p: PlayDocV4) => PlayDocV4> = {
    'new blocking convention': p => setBlock(p, id(p, 'RT'), 'down'),
    'removed run track': p => clearPlayer(p, id(p, 'RB')),
    'repositioned guard': p => movePlayer(p, id(p, 'RG'), { x: 9, y: 0 }),
    'misaligned quarterback': p => movePlayer(p, id(p, 'QB'), { x: 0, y: -12 }),
    'back on the wrong side': p => movePlayer(p, id(p, 'RB'), { x: 2.5, y: -5 }),
    'missing exchange': p => clearPlayer(p, id(p, 'QB')),
    'motion on the QB': p => setMotion(p, id(p, 'QB'), 'jet'),
    'removed front': p => setDefense(p, null),
    'duplicate defender roles': p => { p.defense!.defenders[0].role = 'NT'; return p; },
    'duplicate defender IDs': p => { p.defense!.defenders[0].id = p.defense!.defenders[1].id; return p; },
    'duplicate offensive IDs': p => { player(p, 'X').id = id(p, 'Y'); return p; },
    'lineman behind the ball': p => { p.defense!.defenders[0].at.y = -2; return p; },
    'safety in the box': p => { p.defense!.defenders.find(d => d.role === 'FS')!.at = { x: -2, y: 5 }; return p; },
    'unresolved assignment': p => ({ ...p, unresolved: [{ source: {}, reason: 'unknown' }] }),
    'two RBs': p => setRole(p, id(p, 'X'), 'RB'),
    'swapped OL roles': p => setRole(setRole(p, id(p, 'LT'), 'LG'), id(p, 'LG'), 'LT'),
  };
  it.each(Object.entries(invalid))('pauses inferred movement for %s', (_label, edit) => {
    const play = edit(strong());
    const r = resolveRehearsal(play);
    expect(r.zone).toBe(true);
    expect(r.warnings[0]).toMatch(/^Run paused/);
    expect(r.paths).toEqual({});
    expect(r.sample(0.6).ball).toBeUndefined();
    expect(r.sample(0.8).carrier).toBeUndefined();
    expect(r.duration).toBe(0);
  });
});

describe('blocking review from the stored play', () => {
  it.each(['left', 'middle', 'right'] as const)('keeps both strong-side combinations tied to their blockers on the %s hash', hash => {
    const base = strong();
    for (const mirrored of [false, true]) {
      const play = mirrored ? flipPlay(base) : structuredClone(base);
      play.ball.hash = hash;
      const guard = mirrored ? 'LG' : 'RG';
      const tackle = mirrored ? 'LT' : 'RT';
      expect(id(play, guard)).toBe(id(base, 'RG'));
      expect(id(play, tackle)).toBe(id(base, 'RT'));
      const model = resolveRehearsal(play);
      expect(model.jobs[id(play, 'C')]).toMatchObject({ title: 'Combo DT-S with ' + guard, target: 'DT-S' });
      expect(model.jobs[id(play, tackle)].target).toBe('DE-S');
      expect(model.jobs[id(play, 'RB')].title).toBe(mirrored ? 'Press left guard' : 'Press right guard');
      const review = zoneReview(JSON.parse(JSON.stringify(play)))!;
      expect(review.paused).toBe(false);
      expect(review.issues).toEqual([]);
      expect(review.jobs).toEqual(model.jobs);
      expect(review.warnings).toEqual(model.warnings);
      expect(review.openJobs).toEqual({});
      expect(flipPlay(flipPlay(play))).toEqual(play);
    }
  });

  it.each(['left', 'middle', 'right'] as const)('FB-015: flags the open tackle and DT-S independently on the %s hash in either direction', hash => {
    const base = newZoneRehearsal('team', 'weak');
    const tackleId = id(base, 'RT');
    for (const mirrored of [false, true]) {
      const play = mirrored ? flipPlay(base) : structuredClone(base);
      play.ball.hash = hash;
      const tackle = mirrored ? 'LT' : 'RT';
      expect(id(play, tackle)).toBe(tackleId);
      const review = zoneReview(play)!;
      const model = resolveRehearsal(play);
      expect(review.paused).toBe(false);
      expect(review.issues).toContainEqual(expect.objectContaining({ code: 'run.unresolved-block', playerIds: [tackleId], message: expect.stringContaining(tackle) }));
      expect(review.issues).toContainEqual(expect.objectContaining({ code: 'run.unblocked-box-defender', playerIds: [], message: expect.stringContaining('DT-S') }));
      expect(review.openJobs[tackleId]?.title).toMatch(/unresolved/i);
      expect(review.openJobs[tackleId]?.target).toBeUndefined();
      expect(review.jobs[tackleId]).toBeUndefined();
      expect(Object.values(review.jobs).map(job => job.target)).not.toContain('DT-S');
      expect(model.paths[tackleId]).toBeUndefined();
      expect(model.sample(0.8).carrier).toBe(id(play, 'RB'));
      expect(model.warnings).toEqual(review.warnings);
    }
  });

  it('does not turn an edited block, removed RB job or manual assignment on the open tackle into a QB give', () => {
    const base = strong();
    const weak = newZoneRehearsal('team', 'weak');
    for (const play of [setBlock(base, id(base, 'RG'), 'down'), clearPlayer(base, id(base, 'RB')), setBlock(weak, id(weak, 'RT'), 'base')]) {
      const model = resolveRehearsal(play);
      expect(model.jobs[id(play, 'QB')]).toBeUndefined();
      expect(model.sample(0.8).carrier).toBeUndefined();
      const review = zoneReview(play)!;
      expect(review.paused).toBe(true);
      expect(review.jobs).toEqual({});
      expect(review.issues[0]).toMatchObject({ code: 'run.paused' });
      expect(review.openJobs[id(play, 'QB')].title).toMatch(/review/i);
      expect(model.warnings[0]).toBe(review.warnings[0]);
    }
  });

  it('pauses a mislabelled front even when down linemen swap spots and every saved block rule still matches', () => {
    const play = strong();
    const defenders = play.defense!.defenders;
    const nose = defenders.find(d => d.role === 'NT')!, dt = defenders.find(d => d.role === 'DT-S')!;
    [nose.at, dt.at] = [dt.at, nose.at];
    const model = resolveRehearsal(play);
    expect(model.warnings[0]).toMatch(/^Run paused/);
    expect(model.sample(0.8).ball).toBeUndefined();
    expect(model.jobs[id(play, 'C')]?.target).toBeUndefined();
  });

  it('pauses legacy mirrors with mismatched line labels without editing a saved revision', () => {
    const source = strong();
    const legacy = flipPlay(source);
    for (const p of legacy.players) p.role = source.players.find(q => q.id === p.id)!.role;
    const before = structuredClone(legacy);
    expect(resolveRehearsal(legacy).warnings[0]).toMatch(/^Run paused.*(LT|RT)/);
    expect(legacy).toEqual(before);
  });

  it('does not issue a raw read assignment on an unrelated or migrated drawing', () => {
    const play = createPlayDocV4('team', SPREAD_FORMATIONS[0]);
    play.assignments.push({ kind: 'read', playerId: id(play, 'QB'), key: 'Corner', rule: 'Throw the hitch' });
    expect(resolveRehearsal(play).jobs[id(play, 'QB')]).toBeUndefined();
    expect(zoneReview(play)).toBeUndefined();
  });

  it('preserves the free defender check when a manual rule is added to the flipped tackle', () => {
    const base = flipPlay(newZoneRehearsal('team', 'weak'));
    const tackleId = id(base, 'LT');
    const play = setBlock(base, tackleId, 'base');
    const review = zoneReview(play)!;
    expect(review.paused).toBe(true);
    expect(review.issues.find(i => i.code === 'run.unresolved-block')?.playerIds).toEqual([tackleId]);
    expect(review.issues.find(i => i.code === 'run.unblocked-box-defender')?.message).toContain('DT-S');
    expect(resolveRehearsal(play).warnings[0]).toMatch(/Run paused.+LT/);
    expect(review.jobs).toEqual({});
  });

  it('retains a mirrored combination when an outside receiver changes routes and pauses it when a guard gets a route', () => {
    const base = strong();
    const changed = flipPlay(setRoutePoints(base, id(base, 'X'), [{ x: 0, y: 15 }]));
    const center = id(changed, 'C');
    expect(zoneReview(changed)!.jobs[center].title).toBe('Combo DT-S with LG');
    expect(resolveRehearsal(changed).jobs[center].title).toBe('Combo DT-S with LG');
    const broken = setRoutePoints(changed, id(changed, 'LG'), [{ x: 0, y: 4 }]);
    expect(zoneReview(broken)!.paused).toBe(true);
    expect(resolveRehearsal(broken).sample(0.8).carrier).toBeUndefined();
    expect(resolveRehearsal(broken).jobs[center]).toBeUndefined();
  });
});

describe('one timeline for all saved paths', () => {
  it('keeps stored route motion alongside the run and after invalidating the exchange', () => {
    const play = strong();
    const x = id(play, 'X');
    const route = setRoutePoints(play, x, [{ x: 0, y: 6 }, { x: 6, y: 6 }]);
    for (const doc of [route, clearPlayer(route, id(route, 'QB'))]) {
      const r = resolveRehearsal(doc);
      expect(r.duration).toBe(2);
      expect(r.events.find(e => e.t === 1)?.label).toBe('X break');
      expect(r.events.map(e => e.t)).toEqual(r.events.map(e => e.t).sort((a, b) => a - b));
      for (const t of [0, 0.4, 0.8, 1, 1.7, 2]) expect(r.sample(t).positions[x]).toEqual(positionsAt(buildTimeline(doc), t)[x]);
      expect(r.sample(1.3).headings[x]).toBeCloseTo(Math.PI / 2, 9);
    }
  });

  it('never invents an exchange or a block path from a title, user tags or a raw assignment', () => {
    const play = createPlayDocV4('team', SPREAD_FORMATIONS[0], 'Inside Zone · Strong');
    play.tags = ['research:inside-zone@1', 'unreviewed'];
    const r = resolveRehearsal(setBlock(play, id(play, 'LG'), 'combo'));
    expect(r.zone).toBe(false);
    expect(r.duration).toBe(0);
    expect(r.sample(0.4).ball).toBeUndefined();
    expect(r.paths).toEqual({});
    expect(r.warnings.join(' ')).toContain('LG');
  });
});
