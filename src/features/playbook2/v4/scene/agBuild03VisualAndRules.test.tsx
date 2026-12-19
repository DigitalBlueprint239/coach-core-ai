import React from 'react';
import { render, screen } from '@testing-library/react';
import { PerspectiveCamera } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { SPREAD_FORMATIONS } from '../../../../football-core/content/formations.spread';
import { activeChoices, starter, withFilmChoices } from '../../../../football-core/filmInstall';
import { resolveLivePlay } from '../../../../football-core/livePlay';
import { installPass } from '../../../../football-core/passInstall';
import { createPlayDocV4 } from '../../../../football-core/playDocumentV4';
import { setDefense } from '../../../../football-core/playEditsV4';
import { applyProtection } from '../../../../football-core/protection';
import { projectSlantPolicy } from '../../../../football-core/slantPolicy';
import { teachingMotion } from '../../../../football-core/teachingMotion';
import { StudyPanel } from '../StudyPanel';
import { possession } from '../executionStudy';
import { annotate } from './annotations';
import { preset, type Frame } from './space';

function makeMockCtx() {
  const texts: Array<{ text: string; x: number; y: number }> = [];
  const ctx = {
    font: '', textAlign: 'center', textBaseline: 'middle',
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: 'round',
    shadowColor: '', shadowBlur: 0,
    clearRect: vi.fn(), save: vi.fn(), restore: vi.fn(),
    beginPath: vi.fn(), roundRect: vi.fn(), rect: vi.fn(), fillRect: vi.fn(),
    arc: vi.fn(), ellipse: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(),
    fill: vi.fn(), stroke: vi.fn(),
    measureText: (s: string) => ({ width: s.length * 6.5 }),
    fillText: (text: string, x: number, y: number) => { texts.push({ text, x, y }); },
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

describe('Build 01 · Slice 03 · 3D read key, offscreen labels, clock parity, ball continuity & StudyPanel holds', () => {
  const doubles = SPREAD_FORMATIONS.find(f => f.id === 'doubles')!;
  const makeSF = (cov: 'cover-2' | 'cover-3' | 'cover-4', policy: Record<string, string>) =>
    projectSlantPolicy(withFilmChoices(
      applyProtection(installPass(setDefense(createPlayDocV4('ag-b01-s3', doubles), cov), 'slant-flat'), { kind: 'half-slide', side: 'right' }),
      policy,
    ));

  it('keeps pinned target X visible (never occluded) alongside colliding WILL at Cover 4 College Spread Breakup (2.11 s)', () => {
    const play = makeSF('cover-4', activeChoices(starter('slant-flat', 1)));
    const model = resolveLivePlay(play);
    const f = model.finish!;
    const xPlayer = play.players.find(p => p.role === 'X')!;
    const frame: Frame = {
      ...model.sample(f.arrival),
      time: f.arrival,
      camera: 'coach',
      play,
      model,
      motion: model.liveMotion!(f.arrival),
      paths: model.paths,
      selected: xPlayer.id,
      hidePaths: true,
      pickDefenders: true,
    };
    const { ctx, texts } = makeMockCtx();
    annotate(ctx, frame, makeCamera(frame, 512, 324), 512, 324);

    const xLabel = texts.find(t => t.text === 'X');
    const willLabel = texts.find(t => t.text === 'WILL');
    expect(xLabel, 'Pinned X label must stay visible at congested breakup').toBeDefined();
    expect(willLabel, 'Colliding WILL label must stay visible').toBeDefined();
    expect(Math.hypot(xLabel!.x - willLabel!.x, xLabel!.y - willLabel!.y)).toBeGreaterThan(15);
  });

  it('anchors offscreen directional cues on viewport edges (including behind-camera players) at narrow 390px width', () => {
    const play = makeSF('cover-3', activeChoices(starter('slant-flat', 0)));
    const model = resolveLivePlay(play);
    const f = model.finish!;
    const qb = play.players.find(p => p.role === 'QB')!;
    const keyRole = play.defense!.defenders.find(d => d.id === f.keyId)!.role;
    const targetRole = play.players.find(p => p.id === f.targetId)!.role;

    const frame: Frame = {
      ...model.sample(f.readAt),
      time: f.readAt,
      camera: 'line',
      play,
      model,
      motion: model.liveMotion!(f.readAt),
      paths: model.paths,
      selected: qb.id,
      hidePaths: false,
      pickDefenders: true,
    };
    const W = 390, H = 420;
    const { ctx, texts } = makeMockCtx();
    annotate(ctx, frame, makeCamera(frame, W, H), W, H);

    for (const label of [keyRole, targetRole]) {
      const badge = texts.find(t => t.text.includes(label));
      expect(badge, `Expected ${label} visible or edge-cued at 390px`).toBeDefined();
      if (/[◀▶▲▼]/.test(badge!.text)) {
        const nearEdge = badge!.x <= 60 || badge!.x >= W - 60 || badge!.y <= 45 || badge!.y >= H - 45;
        expect(nearEdge, `Offscreen cue "${badge!.text}" must anchor near viewport perimeter, got (${badge!.x}, ${badge!.y})`).toBe(true);
      }
    }
  });

  it('maintains deterministic ball continuity across snap, throw, flight, arrival, and whistle, and surfaces clock + read key + intentional hold safely in StudyPanel', () => {
    // 1. Live throw (Cover 3 Slant Flat): ball continuity across phases + StudyPanel clock/read key
    const livePlay = makeSF('cover-3', activeChoices(starter('slant-flat', 0)));
    const liveModel = resolveLivePlay(livePlay);
    const f = liveModel.finish!;
    expect(possession(liveModel, 0).phase).toBe('Snap');
    expect(possession(liveModel, f.release + 0.05).phase).toBe('In flight');
    expect(possession(liveModel, f.arrival + 0.05).holder).toBe(f.targetId);

    const qb = livePlay.players.find(p => p.role === 'QB')!;
    const keyRole = livePlay.defense!.defenders.find(d => d.id === f.keyId)!.role;
    const view1 = render(
      <StudyPanel
        play={livePlay} model={liveModel} time={f.readAt} motion={liveModel.liveMotion!(f.readAt)}
        selected={qb.id} focus={() => {}} defense="" pickDefense={() => {}}
        comparing={false} variants={[]} choose={() => {}}
        events={liveModel.events} index={0} seek={() => {}}
      ><div /></StudyPanel>,
    );
    expect(screen.getByText(new RegExp(`Clock · ${f.readAt.toFixed(2)} s`))).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`Read key · ${keyRole}`))).toBeInTheDocument();
    view1.unmount();

    // 2. Intentional hold (pro_protect Cover 2): ball stays with QB, StudyPanel surfaces heldReason and safely renders compare mode without throwing
    const holdPlay = makeSF('cover-2', {
      ...activeChoices(starter('slant-flat', 2)),
      sf_mfo_and_inside_help_rule: 'throwaway_protect_ball',
    });
    const holdModel = resolveLivePlay(holdPlay);
    expect(holdModel.finish).toBeUndefined();
    expect(holdModel.pass?.heldReason).toMatch(/Protect the ball/);
    expect(possession(holdModel, holdModel.duration).holder).toBe(holdPlay.players.find(p => p.role === 'QB')!.id);

    const holdMotion = teachingMotion(holdPlay, holdModel, holdModel.duration, true);
    render(
      <StudyPanel
        play={holdPlay} model={holdModel} time={holdModel.duration} motion={holdMotion}
        selected={holdPlay.players.find(p => p.role === 'QB')!.id} focus={() => {}} defense="" pickDefense={() => {}}
        comparing={true}
        variants={[{ id: 'cover-2', play: holdPlay, model: holdModel }]}
        variant={{ id: 'cover-2', play: holdPlay, model: holdModel }}
        choose={() => {}}
        events={holdModel.events} index={holdModel.events.length - 1} seek={() => {}}
      ><div /></StudyPanel>,
    );
    expect(screen.getAllByText(/Protect the ball/).length).toBeGreaterThan(0);
    expect(screen.getByText(new RegExp(`Clock · ${holdModel.duration.toFixed(2)} s`))).toBeInTheDocument();
  });
});
