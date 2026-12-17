import React from 'react';
import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  assignRoute, createPlayDocV4, FIELD_PROFILES, flipPlay, resolveGeometry, setBall, setDefense, setLabel, type PlayDocV4,
} from '../../../../football-core';
import { withFilmChoices } from '../../../../football-core/filmInstall';
import { installPass } from '../../../../football-core/passInstall';
import { applyProtection } from '../../../../football-core/protection';
import { resolveLivePlay } from '../../../../football-core/livePlay';
import { SPREAD_FORMATIONS } from '../../../../football-core/content/formations.spread';
import { pathD, sx, sy } from '../../field/geometry';
import { FieldSheetV4 } from '../FieldSheetV4';

const doubles = () => createPlayDocV4('test', SPREAD_FORMATIONS.find(f => f.id === 'doubles')!, 'Read check');
const line = (container: HTMLElement, id: string) => container.querySelector('[data-player="' + id + '"][data-testid="offense-player"]')!;
function pointer(el: Element, type: 'pointerdown' | 'pointermove' | 'pointerup', x: number, y: number) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.defineProperty(event, 'pointerId', { value: 1 });
  fireEvent(el, event);
}
function frame(sheet: SVGSVGElement) {
  const [x, y, width, height] = sheet.getAttribute('viewBox')!.split(' ').map(Number);
  return { x, y, width, height };
}

describe('the ball-relative editor and print sheet', () => {
  for (const hash of ['left', 'middle', 'right'] as const) {
    it.each([false, true])('projects the ' + hash + ' hash and both sidelines, flipped = %s', flipped => {
      const draft = setBall(setDefense(assignRoute(doubles(), 'p8', 'go'), 'cover-2'), hash);
      const play = flipped ? flipPlay(draft) : draft;
      const { container, rerender } = render(<FieldSheetV4 play={play} onSelect={vi.fn()} />);
      const sheet = container.querySelector('svg')!;
      const field = FIELD_PROFILES[play.fieldProfileId];
      const { x, width } = frame(sheet);
      const spot = play.ball.hash;
      const center = { left: field.hashFromCenterYd, right: -field.hashFromCenterYd, middle: 0 }[spot];
      const los = sheet.querySelector('[data-testid="line-of-scrimmage"]')!;
      expect(Number(los.getAttribute('x1'))).toBeCloseTo(sx(center - field.widthYd / 2));
      expect(Number(los.getAttribute('x2'))).toBeCloseTo(sx(center + field.widthYd / 2));
      expect(x + width / 2).toBeCloseTo(sx(center));
      for (const side of [-1, 1]) {
        const mark = sheet.querySelector('[data-hash="' + (side < 0 ? 'left' : 'right') + '"]')!;
        const midpoint = (Number(mark.getAttribute('x1')) + Number(mark.getAttribute('x2'))) / 2;
        expect(midpoint).toBeCloseTo(sx(center + side * field.hashFromCenterYd));
      }
      const outside = spot === 'middle' ? 0 : 1;
      for (const type of ['offense-player', 'defender']) {
        expect(sheet.querySelectorAll('[data-testid="' + type + '"][data-outside="true"]')).toHaveLength(outside);
      }
      const expected = pathD(resolveGeometry(play).routes[0].path);
      expect(sheet.querySelector('[data-testid="route"]')).toHaveAttribute('d', expected);
      rerender(<FieldSheetV4 play={play} readOnly />);
      expect(frame(sheet)).toMatchObject({ x, width });
      expect(sheet.querySelector('[data-testid="route"]')).toHaveAttribute('d', expected);
      expect(sheet.querySelector('[data-testid="ball-spot"]')).toHaveTextContent(new RegExp(spot, 'i'));
    });
  }

  it('keeps the SAM label clear of a stacked strong safety on either side, also on paper', () => {
    const draft = setDefense(doubles(), 'cover-3');
    for (const play of [draft, flipPlay(draft)]) {
      const { container, unmount } = render(<FieldSheetV4 play={play} readOnly />);
      const sam = resolveGeometry(play).defenders.find(d => d.role === 'SAM')!;
      const text = Array.from(container.querySelectorAll('.pb2-def-label')).find(node => node.textContent === 'S')!;
      expect(text.parentElement).toHaveAttribute('transform', 'translate(' + sx(sam.at.x) + ' ' + sy(sam.at.y) + ')');
      expect(Number(text.getAttribute('x')) * Math.sign(sam.at.x)).toBeGreaterThan(12);
      expect(Number(text.getAttribute('y'))).toBeGreaterThanOrEqual(0);
      unmount();
    }
  });

  it('fits deep route points without changing the saved drawing, including on paper', () => {
    const play = assignRoute(doubles(), 'p8', 'go', 40);
    const { container } = render(<FieldSheetV4 play={play} readOnly />);
    const view = frame(container.querySelector('svg')!);
    const path = resolveGeometry(play).routes[0].path;
    expect(view.y).toBeLessThan(sy(path[path.length - 1].y) - 5);
    expect(container.querySelector('[data-testid="route"]')).toHaveAttribute('d', pathD(path));
  });

  it('explains the dashed sideline warning when just the path leaves the field', () => {
    const draft = assignRoute(doubles(), 'p8', 'flat');
    const { container, rerender } = render(<FieldSheetV4 play={draft} readOnly />);
    expect(container.querySelector('[data-testid="route"]')).toHaveAttribute('data-outside', 'true');
    expect(container.querySelector('[data-testid="offense-player"][data-outside]')).toBeNull();
    expect(container).toHaveTextContent('Check sideline');
    rerender(<FieldSheetV4 play={assignRoute(draft, 'p8', 'go')} readOnly />);
    expect(container).not.toHaveTextContent('Check sideline');
    expect(container.querySelector('[data-testid="route"]')).not.toHaveAttribute('data-outside');
  });

  it('keeps the positional role visible beside a custom line label without changing keyboard controls', () => {
    const play = setLabel(doubles(), 'p1', '71');
    const onMovePlayer = vi.fn();
    const { container } = render(<FieldSheetV4 play={play} onMovePlayer={onMovePlayer} />);
    const tackle = line(container, 'p1');
    expect(tackle).toHaveTextContent('LT');
    expect(tackle).toHaveTextContent('71');
    expect(tackle).toHaveAccessibleName(/^Left tackle, .*71/);
    fireEvent.keyDown(tackle, { key: 'ArrowRight' });
    expect(onMovePlayer).toHaveBeenCalledWith('p1', { x: play.players[0].at.x + .5, y: play.players[0].at.y });
  });

  it('inverts hash movement and letterboxing when dragging players and route handles', () => {
    const play = setBall(assignRoute(doubles(), 'p9', 'hitch'), 'left');
    const onMovePlayer = vi.fn(), onMoveRoutePoint = vi.fn();
    const { container } = render(<FieldSheetV4 play={play} selected="p9" onMovePlayer={onMovePlayer} onMoveRoutePoint={onMoveRoutePoint} />);
    const sheet = container.querySelector('svg')!;
    vi.spyOn(sheet, 'getBoundingClientRect').mockReturnValue(new DOMRect(12, 30, 720, 480));
    const handle = sheet.querySelector('[data-testid="route-handle"]')!;
    for (const target of [line(container, 'p8'), handle]) {
      pointer(target, 'pointerdown', 110, 260);
      // 12 px offset + 60 px side gutter + 360 on the sheet − 88.9 from the ball spot.
      pointer(target, 'pointermove', 343, 310);
      pointer(target, 'pointerup', 343, 310);
    }
    expect(onMovePlayer.mock.calls[0][1].x).toBeCloseTo(6, 1);
    expect(onMovePlayer.mock.calls[0][1].y).toBeCloseTo(4);
    const h = play.players.find(p => p.id === 'p9')!;
    expect(onMoveRoutePoint.mock.calls[0][2].x).toBeCloseTo(6 - h.at.x, 1);
    expect(onMoveRoutePoint.mock.calls[0][2].y).toBeCloseTo(4 - h.at.y);
  });

  it.each(['left', 'right'] as const)('keeps a drop inside the actual boundary on the %s hash', hash => {
    const play: PlayDocV4 = setBall(doubles(), hash);
    const onMovePlayer = vi.fn();
    const { container } = render(<FieldSheetV4 play={play} onMovePlayer={onMovePlayer} />);
    const sheet = container.querySelector('svg')!;
    vi.spyOn(sheet, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 600, 480));
    const player = line(container, 'p8');
    for (const x of [0, 600]) {
      pointer(player, 'pointerdown', 160, 230);
      pointer(player, 'pointermove', x, 240);
      pointer(player, 'pointerup', x, 240);
    }
    expect(onMovePlayer.mock.calls.map(([, pt]) => pt.x)).toEqual(hash === 'left' ? [-17.5, 35.5] : [-35.5, 17.5]);
  });
});

it('shows the projected Lion and conditional RB paths on the card, preserving edit handles on the drawing',()=>{
  const raw=applyProtection(installPass(setDefense(doubles(),'cover-2'),'slant-flat'),{kind:'half-slide',side:'right'});
  const play=withFilmChoices(raw,{sf_concept_variant:'dragon_lion_split',
    sf_protection_package:'six_man_half_slide_check_release',sf_mfo_and_inside_help_rule:'switch_to_lion_side_vs_2high'});
  const {container,rerender}=render(<FieldSheetV4 play={play} readOnly/>);
  const model=resolveLivePlay(play);
  const inside=play.players.find(p=>p.role==='H')!;
  const rb=play.players.find(p=>p.role==='RB')!;
  const route=(id:string)=>container.querySelector('[data-player="'+id+'"][data-testid="route"]');
  expect(route(inside.id)).toHaveAttribute('d',pathD(model.paths[inside.id]));
  expect(route(rb.id)).toHaveAttribute('d',pathD(model.paths[rb.id]));
  expect(line(container,inside.id).getAttribute('aria-label')).toContain('Lion');
  expect(line(container,rb.id).getAttribute('aria-label')).toContain('Check and release');
  rerender(<FieldSheetV4 play={play} onSelect={()=>{}}/>);
  expect(route(rb.id)).toBeNull();
  expect(route(inside.id)).toHaveAttribute('d',pathD(resolveGeometry(raw).routes.find(r=>r.playerId===inside.id)!.path));
});
