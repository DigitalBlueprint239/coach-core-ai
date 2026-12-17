import React, { useId } from 'react';
import { FIELD_PROFILES, type PlayDocV4 } from '../../../football-core/playDocumentV4';
import type { Yards } from '../../../football-core';
import type { Rehearsal } from '../../../football-core/zoneRehearsal';
import { sheetBounds } from './scene/space';
import { pathD, sx, sy } from '../field/geometry';

import type { TeachingMotion } from '../../../football-core/teachingMotion';
type Props = {
  motion: TeachingMotion;
  isolate?: { offense: Set<string>; defense: Set<string>; showBall: boolean };
  play: PlayDocV4;
  model: Rehearsal;
  frame: ReturnType<Rehearsal['sample']>;
  selected: string;
  onSelect: (id: string) => void;
  hidePaths: boolean;
  box: boolean;
  ghost?: { path?: Yards[]; at?: Yards };
  target?: string;
  pick?: (role: string) => void;
};

// Presentation only. Use the editor's yard transform throughout, including the comparison overlay.
export function RehearsalField({ isolate, motion, play, model, frame, selected, onSelect, hidePaths, box, ghost, target, pick }: Props) {
  const id = useId().replace(/:/g, '');
  const field = FIELD_PROFILES[play.fieldProfileId];
  const offset = field.hashFromCenterYd * (play.ball.hash === 'left' ? 1 : play.ball.hash === 'right' ? -1 : 0);
  const left = sx(offset - field.widthYd / 2);
  const right = sx(offset + field.widthYd / 2);
  const bounds = sheetBounds({play, model, paths:model.paths, isolate, box, ghost});
  const x = sx(bounds.left), y = sy(bounds.top);
  const crop = [x, y, sx(bounds.right) - x, sy(bounds.bottom) - y].map(v => +v.toFixed(6)).join(' ');
  const ball = motion.football ?? frame.ball;
  const radius = bounds.close ? 5.1 : 7.4;
  const crowded = (at: Yards) => Object.values(frame.positions).some(near =>
    at !== near && Math.hypot(at.x - near.x, at.y - near.y) < 1.45);
  const enter = (e: React.KeyboardEvent, fn: () => void) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); }
  };
  return (
    <svg viewBox={crop}
      role="group" aria-label="Rehearsal field" className="ccr-sheet">
      <defs>
        <marker id={id+'arrow'} viewBox="0 0 8 8" refX="6" refY="4" markerWidth="4" markerHeight="4" orient="auto" markerUnits="strokeWidth">
          <path d="M0 0L8 4L0 8L2 4Z" fill="#ffb35c" />
        </marker>
        <marker id={id+'bar'} viewBox="0 0 8 8" refX="4" refY="4" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M4 0V8" stroke="#a7deff" strokeWidth="1.5" />
        </marker>
        <pattern width="10" height="10" patternUnits="userSpaceOnUse" id={id + 'grid'}>
          <path d="M10 0H0V10" fill="none" stroke="#9fcee5" strokeOpacity=".13" strokeWidth=".65" />
        </pattern>
      </defs>
      <rect x={left} y="-1500" width={right - left} height="3400" fill={'url(#' + id + 'grid)'} />
      <g stroke="#88bad2" strokeWidth=".7" opacity=".56">
        {[left, right].map(px => <path key={px} d={'M' + px + ' -1500v3400'} strokeWidth="2" />)}
        {Array.from({ length: 25 }, (_, i) => (i - 8) * 5).map(d =>
          <path key={d} d={'M' + left + ' ' + sy(d) + 'H' + right} strokeWidth={d % 10 === 0 ? 1.1 : .55} />)}
        {[-1, 1].map(side => <path key={side} strokeWidth="1"
          d={Array.from({ length: 120 }, (_, i) => 'M' + (sx(offset + side * field.hashFromCenterYd) - 2.5) + ' ' + sy(i - 40) + 'h5').join(' ')} />)}
      </g>
      <path d={'M' + left + ' 320H' + right} stroke="#ffaf63" strokeWidth="1" />
      {!hidePaths && ghost && <g fill="none" stroke="#6eefea" strokeWidth="1.7" strokeDasharray="4 3">
        {ghost.path && <path d={pathD(ghost.path)} />}
        {ghost.at && <circle data-testid="other-alignment" cx={sx(ghost.at.x)} cy={sy(ghost.at.y)} r={radius + 2} />}
      </g>}
      {!hidePaths && Object.entries(model.paths).map(([key, path]) => {
        if (isolate && !isolate.offense.has(key)) return null;
        const block = play.assignments.some(a => a.kind === 'block' && a.playerId === key);
        const focus = selected === key;
        const marker = block ? 'bar' : focus ? 'arrow' : undefined;
        return <path key={key} d={pathD(path)} fill="none" stroke={focus ? '#ffad54' : block ? '#a7deff' : '#d6f2ff'}
          markerEnd={marker ? 'url(#'+id+marker+')' : undefined}
          strokeDasharray={block ? '3.2 2' : undefined} strokeWidth={focus ? 2.3 : 1.35}
          strokeLinecap="round" strokeLinejoin="round" opacity={focus ? 1 : .74} />;
      })}
      {play.defense?.defenders.map(d => {
        if (isolate && !isolate.defense.has(d.id)) return null;
        const hit = () => pick?.(d.role);
        const at = motion.defense[d.id] ?? d.at;
        const stacked = play.defense?.defenders.some(above => {
          if (isolate && !isolate.defense.has(above.id)) return false;
          const higher = motion.defense[above.id] ?? above.at;
          return higher.y > at.y && higher.y - at.y < 2.4 && Math.abs(higher.x - at.x) < 1.8;
        });
        return <g key={d.id} transform={'translate(' + sx(at.x) + ' ' + sy(at.y) + ')'}
          role={pick ? 'button' : 'img'} aria-label={'Defender ' + d.role} tabIndex={pick ? 0 : undefined}
          onClick={hit} onKeyDown={e => enter(e, hit)}>
          {motion.enabled && !hidePaths && <circle cx={sx(d.at.x)-sx(at.x)} cy={sy(d.at.y)-sy(at.y)}
            r="3.2" stroke="#ff9282" opacity=".5" strokeDasharray="1.4 1.4" fill="none" />}
          <circle r={radius + 3} fill="transparent" stroke={target === d.role ? '#ffb454' : 'none'} strokeWidth="1.6" />
          <path d="M-3.6 -3.6L3.6 3.6M-3.6 3.6L3.6 -3.6" stroke="#ff9282" strokeWidth="2.5" strokeLinecap="round" />
          <text y={stacked ? 2 : target === d.role ? -10.4 : -8.4} x={stacked ? (d.at.x > 0 ? 15 : -15) : 0} fill="#ffbcaf" fontSize={bounds.close ? 5.4 : 8}>{d.role}</text>
        </g>;
      })}
      {play.players.map(p => {
        if (isolate && !isolate.offense.has(p.id)) return null;
        const at = frame.positions[p.id];
        const active = selected === p.id;
        const size = crowded(at) ? 4.4 : radius;
        return <g key={p.id} data-id={p.id} role={pick ? 'img' : 'button'} aria-label={'Focus ' + (p.label || p.role)}
          aria-pressed={pick ? undefined : active} tabIndex={pick ? undefined : 0}
          transform={'translate(' + sx(at.x) + ' ' + sy(at.y) + ')'}
          onClick={() => !pick && onSelect(p.id)} onKeyDown={e => !pick && enter(e, () => onSelect(p.id))}>
          <circle r={size + 2.1} fill="transparent" stroke={active ? '#ffb150' : 'none'} strokeWidth="1" />
          <circle r={size} fill={active ? '#ffb150' : '#edfcff'} stroke="#09243c" strokeWidth=".8" />
          <text y={size * .32} fontSize={size * .91} fill="#102c43">{p.role}</text>
        </g>;
      })}
      {ball && (!isolate || isolate.showBall) && <g pointerEvents="none" transform={'translate(' + sx(ball.x) + ' ' + sy(ball.y) + ')'}>
        <ellipse data-testid="ball" rx="2.6" ry="1.7" fill="#9f4818" stroke="white" strokeWidth=".6" />
        <path d="M-1.3 0h2.6" stroke="white" strokeWidth=".6" />
      </g>}
    </svg>
  );
}
