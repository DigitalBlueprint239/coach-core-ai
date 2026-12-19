import React from 'react';
import { render, screen } from '@testing-library/react';
import { PerspectiveCamera } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { SPREAD_FORMATIONS } from '../../../../football-core/content/formations.spread';
import { withFilmChoices } from '../../../../football-core/filmInstall';
import { resolveLivePlay } from '../../../../football-core/livePlay';
import { installPass } from '../../../../football-core/passInstall';
import { withPerimeter } from '../../../../football-core/perimeter';
import { createPlayDocV4 } from '../../../../football-core/playDocumentV4';
import { setDefense } from '../../../../football-core/playEditsV4';
import { applyProtection } from '../../../../football-core/protection';
import { teachingMotion } from '../../../../football-core/teachingMotion';
import { newZoneRehearsal } from '../../../../football-core/zoneRehearsal';
import { StudyPanel } from '../StudyPanel';
import { annotate } from './annotations';
import { preset, type Frame } from './space';

function makeMockCtx() {
  const texts: Array<{ text: string; x: number; y: number }> = [];
  const ctx = {
    font: '',
    textAlign: 'center',
    textBaseline: 'middle',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'round',
    shadowColor: '',
    shadowBlur: 0,
    clearRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    roundRect: vi.fn(),
    rect: vi.fn(),
    fillRect: vi.fn(),
    arc: vi.fn(),
    ellipse: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    measureText: (s: string) => ({ width: s.length * 6.5 }),
    fillText: (text: string, x: number, y: number) => {
      texts.push({ text, x, y });
    },
  } as unknown as CanvasRenderingContext2D;
  return { ctx, texts };
}

function makeCamera(frame: Frame, width: number, height: number) {
  const aspect = width / height;
  const shot = preset(frame, aspect);
  const camera = new PerspectiveCamera(shot.fov, aspect, 0.09, 1200);
  const radius = shot.radius * Math.cos(shot.elevation);
  camera.position.set(
    shot.x + radius * Math.sin(shot.yaw),
    shot.y + shot.radius * Math.sin(shot.elevation),
    shot.z + radius * Math.cos(shot.yaw),
  );
  camera.lookAt(shot.x, shot.y, shot.z);
  camera.updateMatrixWorld();
  return camera;
}

describe('Day 2 · Scene labels (#58/SAM in Mesh, SS/SAM overlap, narrow key/target) & StudyPanel WILL clarity', () => {
  const doubles = SPREAD_FORMATIONS.find(f => f.id === 'doubles')!;

  it('renders both SAM (#58) and SS without overlap on Mesh Cover 3', () => {
    const mesh = applyProtection(
      installPass(setDefense(createPlayDocV4('ag-labels', doubles), 'cover-3'), 'mesh'),
      { kind: 'half-slide', side: 'right' },
    );
    const model = resolveLivePlay(mesh);
    const frame: Frame = {
      ...model.sample(0),
      time: 0,
      camera: 'coach',
      play: mesh,
      model,
      motion: teachingMotion(mesh, model, 0, true),
      paths: model.paths,
      hidePaths: false,
      pickDefenders: true,
    };
    const { ctx, texts } = makeMockCtx();
    const camera = makeCamera(frame, 1200, 700);
    annotate(ctx, frame, camera, 1200, 700);

    const sam = texts.find(t => t.text === 'SAM');
    const ss = texts.find(t => t.text === 'SS');
    expect(sam).toBeDefined();
    expect(ss).toBeDefined();
    expect(Math.hypot(sam!.x - ss!.x, sam!.y - ss!.y)).toBeGreaterThan(18);
  });

  it('prioritizes read key and target at narrow width (390px) and emits offscreen cue when zoomed off-frame', () => {
    const sf = applyProtection(
      installPass(setDefense(createPlayDocV4('ag-labels', doubles), 'cover-3'), 'slant-flat'),
      { kind: 'half-slide', side: 'right' },
    );
    const model = resolveLivePlay(sf);
    const keyRole = sf.defense!.defenders.find(d => d.id === model.finish!.keyId)!.role;
    const targetRole = sf.players.find(p => p.id === model.finish!.targetId)!.role;

    const narrowFrame: Frame = {
      ...model.sample(model.finish!.readAt),
      time: model.finish!.readAt,
      camera: 'coach',
      play: sf,
      model,
      motion: model.liveMotion!(model.finish!.readAt),
      paths: model.paths,
      hidePaths: false,
      pickDefenders: true,
    };
    const { ctx, texts } = makeMockCtx();
    annotate(ctx, narrowFrame, makeCamera(narrowFrame, 390, 420), 390, 420);
    expect(texts.some(t => t.text.includes(keyRole))).toBe(true);
    expect(texts.some(t => t.text.includes(targetRole))).toBe(true);

    // Zoomed-in tight camera where read key or target projects offscreen still shows an offscreen directional cue
    const tightFrame: Frame = { ...narrowFrame, camera: 'line' };
    const tight = makeMockCtx();
    annotate(tight.ctx, tightFrame, makeCamera(tightFrame, 390, 420), 390, 420);
    expect(tight.texts.some(t => t.text.includes(keyRole))).toBe(true);
    expect(tight.texts.some(t => t.text.includes(targetRole))).toBe(true);
    expect(tight.texts.some(t => /[◀▶▲▼]/.test(t.text))).toBe(true);
  });

  it('shows WILL defensive job, key, trigger and next action clearly in StudyPanel on Inside Zone', () => {
    const zone = withFilmChoices(withPerimeter(newZoneRehearsal('ag-labels')), {
      iz_combo_climber_rule: 'movement_triggered_hands_overtake',
      iz_rb_aiming_landmark: 'crack_of_center',
      iz_backside_end_rule: 'lock_emol_with_bst',
      iz_rpo_attachment_mode: 'none_called_give',
    });
    const model = resolveLivePlay(zone);
    const will = zone.defense!.defenders.find(d => d.role === 'WILL')!;
    const motion = model.liveMotion!(0.8);
    render(
      <StudyPanel
        play={zone}
        model={model}
        time={0.8}
        motion={motion}
        selected={zone.players[0].id}
        focus={() => {}}
        defense={will.id}
        pickDefense={() => {}}
        comparing={false}
        variants={[]}
        choose={() => {}}
        events={model.events}
        index={0}
        seek={() => {}}
      >
        <div />
      </StudyPanel>,
    );
    expect(screen.getAllByText(/Free run fit/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/RB \(unblocked cut key\)/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Hold backside leverage/).length).toBeGreaterThan(0);
  });
});
