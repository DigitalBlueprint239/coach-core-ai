import { describe, expect, it } from 'vitest';
import { plays } from '../../features/coachDemo/catalog';
import { practiceLooks } from '../../features/coachDemo/rehearsal';
import { editorReducerV4, initEditorV4 } from '../../features/playbook2/v4/editorReducerV4';
import { installCheck, isPaused, resolveStaffPlay } from '../installCheck';
import { jurisdictionForPlay } from '../jurisdiction';
import { resolveLivePlay } from '../livePlay';
import { movePlayer, setOnLine } from '../playEditsV4';
import { answerGate, createStaffRulebook } from '../staffRulebook';
import { newZoneRehearsal } from '../zoneRehearsal';

const zone = plays.find(p => p.id === 'inside-zone@1')!;

describe('Inside Zone 4–3 Over perimeter install', () => {
  it.each([false, true])('keeps line decisions but holds a broken perimeter after a Y edit (mirrored %s)', mirrored => {
    const stock = practiceLooks(zone, mirrored, '43-over').find(l => l.id === 'cover-3')!.play;
    const jurisdiction = jurisdictionForPlay(stock);
    let staff = createStaffRulebook(stock.teamId, jurisdiction.id);
    for (let i = 0; i < 3; i++) {
      const decision = installCheck(stock, { jurisdiction, staff }).findings.find(f => f.nodeId && f.options?.length)!;
      staff = answerGate(staff, decision, decision.options![0]);
    }
    const context = { jurisdiction, staff };
    expect(isPaused(installCheck(stock, context), '3d')).toBe(false);
    expect(resolveLivePlay(resolveStaffPlay(stock, staff, jurisdiction)).finish?.kind).toBe('run');

    const side = mirrored ? -1 : 1;
    const y = stock.players.find(p => p.role === 'Y')!;
    const z = stock.players.find(p => p.role === 'Z')!;
    const zOff = setOnLine(movePlayer(stock, z.id, { x: z.at.x, y: -1.5 }), z.id, false);
    const attached = setOnLine(movePlayer(zOff, y.id, { x: side * 7, y: -0.5 }), y.id, true);
    const wing = setOnLine(movePlayer(stock, y.id, { x: side * 7.5, y: -1.5 }), y.id, false);
    for (const edited of [attached, wing]) {
      const check = installCheck(edited, context);
      expect(resolveLivePlay(resolveStaffPlay(edited, staff, jurisdiction)).perimeter).toBeUndefined();
      expect(check.findings).toEqual([expect.objectContaining({
        gate: 'G-unowned-defender', playerIds: expect.arrayContaining([y.id, z.id]),
        message: expect.stringContaining('Restore the Doubles'),
      })]);
      for (const output of ['3d', 'player-check', 'print', 'wristband', 'belt-card'] as const) {
        expect(isPaused(check, output)).toBe(true);
      }
      expect(isPaused(check, '2d')).toBe(false);
    }
    // Undo restores the exact off-grid template depth, unlike a second drag.
    const edit = editorReducerV4(initEditorV4(stock, { kind: 'new' }), { type: 'edit', apply: () => wing });
    const restored = editorReducerV4(edit, { type: 'undo' }).play;
    expect(restored.players).toEqual(stock.players);
    expect(isPaused(installCheck(restored, context), 'player-check')).toBe(false);
    expect(resolveLivePlay(resolveStaffPlay(restored, staff, jurisdiction)).finish?.kind).toBe('run');
  });

  it('does not impose the example perimeter on an untagged line drill', () => {
    const drill = newZoneRehearsal('local-drill');
    const y = drill.players.find(p => p.role === 'Y')!;
    const moved = movePlayer(drill, y.id, { x: 7.5, y: -1.5 });
    expect(installCheck(moved).findings.some(f => f.playerIds.includes(y.id))).toBe(false);
  });
});
