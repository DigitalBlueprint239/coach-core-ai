import { describe, expect, it, vi } from 'vitest';
import { newZoneRehearsal, resolveRehearsal } from '../../../../football-core/zoneRehearsal';
import { needsFieldDraw, type FieldSceneProps } from './FieldScene';

const play = newZoneRehearsal('synthetic-team');
const model = resolveRehearsal(play);
const frame: FieldSceneProps = {
  play, model, ...model.sample(0), camera: 'broadcast', selected: 'p7',
  paths: model.paths, time: 0, hidePaths: false,
  onReady: vi.fn(), onSelect: vi.fn(), onFailure: vi.fn(),
};

describe('Demand-driven football field', () => {
  it('does not repaint just because controls enable or handlers change', () => {
    expect(needsFieldDraw(frame, {
      ...frame, onReady: vi.fn(), onSelect: vi.fn(), onFailure: vi.fn(),
    })).toBe(false);
  });
  it('repaints playback, camera, call, role, overlay, capture and recording changes in either direction', () => {
    const changes: Partial<FieldSceneProps>[] = [
      { time: .01 }, { camera: 'qb' }, { selected: 'p4' }, { cut: 1 },
      { play: { ...play } }, { positions: { ...frame.positions } },
      { paths: {} }, { hidePaths: true }, { unitLabels: { nose: '0' } },
      { capture: { id: 1, done: vi.fn() } }, { recordFrame: vi.fn() },
      { defenderFocus: 'SAM' }, { tactical: true }, { clean: true },
    ];
    for (const change of changes) {
      const next = { ...frame, ...change };
      expect(needsFieldDraw(frame, next)).toBe(true);
      expect(needsFieldDraw(next, frame)).toBe(true);
    }
  });
});
