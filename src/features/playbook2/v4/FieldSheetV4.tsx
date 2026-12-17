import { installedRead } from '../../../football-core/passInstall';
import { slantJobs, slantTimeline } from '../../../football-core/slantPolicy';
import { buildTimeline } from '../../../football-core/timelineV4';
import { useInstall } from './useInstall';
import { terminologyFor } from '../../../football-core/terminology';
// Use the stored drawing in edit mode and the active rehearsal on display surfaces.
// Interaction is by player id.
//
// Touch: a press selects; a drag only starts after the finger has moved a few pixels, so a tap never nudges a
// player. Skill players and route handles have large invisible hit areas. Arrow keys move the focused player or
// handle by half a yard.
import React, { useId, useMemo, useRef, useState } from 'react';
import { FIELD_PROFILES, jobOf, movePlayer, moveRoutePoint, resolveGeometry, routeOf } from '../../../football-core';
import { describeJob } from '../../../football-core/playEditsV4';
import type { PlayDocV4, PlayerId, Yards } from '../../../football-core';
import type { ZoneReview } from '../../../football-core/zoneRehearsal';
import { protectionReview } from '../../../football-core/protection';
import { hotAnswer } from '../../../football-core/pressure';
import { SHEET_H, SHEET_W, defenderShort, fromSvg, isLineman, pathD, playerName, sx, sy } from '../field/geometry';

export type FieldSheetV4Props = {
  play: PlayDocV4;
  readOrder?: PlayerId[];
  zone?: ZoneReview;
  selected?: PlayerId;
  onSelect?(id?: PlayerId): void;
  onMovePlayer?(id: PlayerId, at: Yards): void;
  /** `offset` is in yards from the player's alignment. */
  onMoveRoutePoint?(id: PlayerId, index: number, offset: Yards): void;
  /** Playback: where moving players are drawn right now. Routes stay where they were saved. */
  positions?: Record<PlayerId, Yards>;
  ball?: Yards;
  /** Static rendering for thumbnails and the print card. */
  readOnly?: boolean;
};

const NUDGE = 0.5;
const KEY_MOVES: Record<string, Yards> = {
  ArrowLeft: { x: -NUDGE, y: 0 },
  ArrowRight: { x: NUDGE, y: 0 },
  ArrowUp: { x: 0, y: NUDGE },
  ArrowDown: { x: 0, y: -NUDGE },
};
/** Screen pixels a pointer must travel before a press becomes a drag. */
const DRAG_THRESHOLD_PX = 6;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

type DragStart = { kind: 'player'; id: PlayerId; at: Yards } | { kind: 'point'; id: PlayerId; index: number; at: Yards };
type Drag = DragStart & { startX: number; startY: number; moved: boolean };

// Keep every player, route and drag coordinate relative to the ball. Move the field
// and viewBox together. Draw the resolved splits without altering stored route offsets.
function sheetFor(play: PlayDocV4, geometry: ReturnType<typeof resolveGeometry>) {
  const { widthYd, hashFromCenterYd: hash } = FIELD_PROFILES[play.fieldProfileId];
  const center = hash * (play.ball.hash === 'left' ? 1 : play.ball.hash === 'right' ? -1 : 0);
  const left = center - widthYd / 2, right = center + widthYd / 2;
  const points = [...geometry.players.map(p => p.at), ...geometry.defenders.map(d => d.at), ...geometry.routes.flatMap(r => r.path)];
  const top = Math.min(0, ...points.map(p => sy(p.y) - 24));
  const bottom = Math.max(SHEET_H, ...points.map(p => sy(p.y) + 30));
  const scale = Math.max(1, (bottom - top) / SHEET_H, ...points.map(p => (Math.abs(sx(p.x) - sx(center)) + 11) * 2 / SHEET_W));
  const width = SHEET_W * scale, height = SHEET_H * scale;
  const x = sx(center) - width / 2, y = bottom - height;
  const firstYard = Math.ceil(fromSvg(0, bottom).y);
  const yards = Array.from({ length: Math.floor(fromSvg(0, y).y) - firstYard + 1 }, (_, index) => firstYard + index);
  return {
    x, y, width, height, bottom, yards, left, right,
    leftHash: sx(center - hash), rightHash: sx(center + hash),
    outside: (at: Yards) => at.x < left || at.x > right,
  };
}

export const FieldSheetV4: React.FC<FieldSheetV4Props> = ({ play, readOrder = [], zone, selected, onSelect, onMovePlayer, onMoveRoutePoint, positions, ball, readOnly }) => {
  const uid = useId().replace(/:/g, '');
  const { staff, jurisdiction, projected } = useInstall(play);
  const offense = terminologyFor(staff, jurisdiction.season, 'offense');
  const defense = terminologyFor(staff, jurisdiction.season, 'defense');
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const interactive = !readOnly && Boolean(onSelect || onMovePlayer || onMoveRoutePoint);

  // Lock the viewport to the committed play during a drag. Rescaling on every
  // pointermove would send a moving route handle away from the pointer.
  const playback=!!positions;
  const original = useMemo(() => {
    // Only a display surface may substitute rehearsal paths. Editing handles
    // must always refer to vertices on the original stored drawing.
    if (!(readOnly || playback) || projected.installPolicy?.kind!=='slant-flat') return resolveGeometry(play);
    const base=resolveGeometry(projected);
    const {tracks}=slantTimeline(projected,buildTimeline(projected));
    const routes=tracks.map(({playerId,path})=>({
      playerId,path,role:projected.players.find(p=>p.id===playerId)!.role,
    }));
    return {...base,routes};
  }, [play, projected, readOnly, playback]);
  const sheet = useMemo(() => sheetFor(play, original), [play, original]);

  // While dragging, show the play as it would be after the drop, using the same pure edits the drop will commit.
  const shown = useMemo(() => {
    if (!drag || !drag.moved) return play;
    if (drag.kind === 'player') return movePlayer(play, drag.id, drag.at);
    const player = play.players.find(p => p.id === drag.id);
    return player ? moveRoutePoint(play, drag.id, drag.index, { x: drag.at.x - player.at.x, y: drag.at.y - player.at.y }) : play;
  }, [play, drag]);
  const geometry = useMemo(() => shown === play ? original : resolveGeometry(shown), [shown, play, original]);
  const target = shown === play && selected ? zone?.jobs[selected]?.target : undefined;
  const secondTarget = shown === play && selected ? zone?.jobs[selected]?.secondTarget : undefined;
  const display=readOnly||playback ? projected : play;
  const filmJobs = useMemo(() => display.installPolicy?.kind==='slant-flat' && installedRead(display) ?
    slantJobs(display,new Set(original.routes.map(route=>route.playerId))) : undefined,[display,original]);
  const protection = useMemo(() => protectionReview(display), [display]);
  const point = shown === play && selected ? protection?.jobs[selected]?.targetId : undefined;
  const hot = useMemo(() => hotAnswer(play) ? play.hot : undefined, [play]);

  const toYards = (clientX: number, clientY: number): Yards | null => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return null;
    // SVG's default xMidYMid meet can leave gutters on either axis.
    const scale = Math.min(rect.width / sheet.width, rect.height / sheet.height);
    const p = fromSvg(
      sheet.x + sheet.width / 2 + (clientX - rect.left - rect.width / 2) / scale,
      sheet.y + sheet.height / 2 + (clientY - rect.top - rect.height / 2) / scale,
    );
    // Snap inward at the sideline. Handles snap to their player's half-yard grid.
    const base = drag?.kind === 'point' ? play.players.find(pl => pl.id === drag.id)?.at.x ?? 0 : 0;
    const left = base + Math.ceil((sheet.left - base) * 2) / 2;
    const right = base + Math.floor((sheet.right - base) * 2) / 2;
    return { x: clamp(p.x, left, right), y: clamp(p.y, fromSvg(0, sheet.bottom - 10).y, fromSvg(0, sheet.y + 20).y) };
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < DRAG_THRESHOLD_PX) return;
    const at = toYards(e.clientX, e.clientY);
    if (at) setDrag({ ...drag, at, moved: true });
  };
  const endDrag = () => {
    if (drag?.moved) {
      if (drag.kind === 'player') onMovePlayer?.(drag.id, drag.at);
      else {
        const player = play.players.find(p => p.id === drag.id);
        if (player) onMoveRoutePoint?.(drag.id, drag.index, { x: drag.at.x - player.at.x, y: drag.at.y - player.at.y });
      }
    }
    setDrag(null);
  };
  const press = (e: React.PointerEvent, start: DragStart) => {
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    setDrag({ ...start, startX: e.clientX, startY: e.clientY, moved: false });
  };

  // In a rolled-down look the safety can be directly above the linebacker.
  // Move just the label to the perimeter, preserving both alignment marks.
  const defenderLabel = (at: Yards) => {
    const stacked = geometry.defenders.some(other =>
      other.at.y > at.y && sy(at.y) - sy(other.at.y) < 29 && Math.abs(sx(at.x) - sx(other.at.x)) < 14);
    return stacked ? { x: at.x < 0 ? -17 : 17, y: 4 } : { x: 0, y: -11 };
  };
  const selectedRoute = selected ? geometry.routes.find(r => r.playerId === selected) : undefined;
  const selectedStored = selected ? routeOf(shown, selected) : undefined;
  const checkSideline = geometry.players.some(p => sheet.outside(p.at)) ||
    geometry.defenders.some(d => sheet.outside(d.at)) || geometry.routes.some(r => r.path.some(sheet.outside));

  return (
    <svg
      ref={svgRef}
      className={`pb2-sheet pb4-sheet${readOnly ? ' pb4-static' : ''}`}
      viewBox={`${sheet.x} ${sheet.y} ${sheet.width} ${sheet.height}`}
      role="group"
      aria-label={`${play.name} from ${play.formation.name}`}
      onPointerMove={interactive ? onPointerMove : undefined}
      onPointerUp={interactive ? endDrag : undefined}
      onPointerCancel={interactive ? () => setDrag(null) : undefined}
    >
      <defs>
        <marker id={`${uid}-arrow`} viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" fill="var(--pb-line-solid)" />
        </marker>
        <marker id={`${uid}-arrow-sel`} viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" fill="var(--pb-signal)" />
        </marker>
        <pattern id={`${uid}-grid`} width="10" height="10" patternUnits="userSpaceOnUse">
          <path d="M10 0 L0 0 0 10" fill="none" stroke="var(--pb-line-soft)" strokeWidth="0.5" />
        </pattern>
      </defs>

      <rect x={sheet.x} y={sheet.y} width={sheet.width} height={sheet.height} rx="6" fill="var(--pb-sheet)" onClick={interactive ? () => onSelect?.(undefined) : undefined} />
      <rect x={sx(sheet.left)} y={sheet.y} width={sx(sheet.right) - sx(sheet.left)} height={sheet.height} fill={`url(#${uid}-grid)`} opacity="0.6" pointerEvents="none" />
      <g stroke="var(--pb-line)" aria-hidden="true" pointerEvents="none">
        <line x1={sx(sheet.left)} y1={sheet.y} x2={sx(sheet.left)} y2={sheet.bottom} strokeWidth="2" />
        <line x1={sx(sheet.right)} y1={sheet.y} x2={sx(sheet.right)} y2={sheet.bottom} strokeWidth="2" />
        {sheet.yards.filter(y => y % 5 === 0).map(y => (
          <line key={y} x1={sx(sheet.left)} x2={sx(sheet.right)} y1={sy(y)} y2={sy(y)} strokeWidth={y % 10 === 0 ? 1.4 : 0.8} />
        ))}
        {sheet.yards.map(y => (
          <g key={`h${y}`} strokeWidth="1">
            <line data-hash="left" x1={sheet.leftHash - 4} x2={sheet.leftHash + 4} y1={sy(y)} y2={sy(y)} />
            <line data-hash="right" x1={sheet.rightHash - 4} x2={sheet.rightHash + 4} y1={sy(y)} y2={sy(y)} />
          </g>
        ))}
      </g>
      <line data-testid="line-of-scrimmage" x1={sx(sheet.left)} x2={sx(sheet.right)} y1={sy(0)} y2={sy(0)} stroke="var(--pb-signal)" strokeWidth="2" opacity="0.9" aria-hidden="true" pointerEvents="none" />

      {/* Defense: the stored look, exactly as saved */}
      {geometry.defenders.map(d => (
        <g key={d.id} data-testid="defender" data-outside={sheet.outside(d.at) || undefined}
          transform={`translate(${sx(d.at.x)} ${sy(d.at.y)})`} aria-hidden="true" pointerEvents="none">
          {sheet.outside(d.at) && <circle r="10" stroke="var(--pb-signal)" strokeWidth="2" fill="none" strokeDasharray="4 2" />}
          <path d="M-6 -6 L6 6 M6 -6 L-6 6" stroke="var(--pb-line-solid)" strokeWidth="2.4" strokeLinecap="round" />
          {(target === d.role || point === d.id) && <circle data-target={d.role} r="9.5" fill="none" stroke="var(--pb-signal)" strokeWidth="2.5" />}
          {secondTarget === d.role && <circle data-second-target={d.role} r="10.5" fill="none" stroke="var(--pb-signal)" strokeWidth="2.5" strokeDasharray="5 2" />}
          {play.defense?.pressureIds?.includes(d.id) &&
            <path data-rusher={d.role} d="M-5 11 L0 16 L5 11 M-5 17 L0 22 L5 17" stroke="var(--pb-signal)" strokeWidth="2.6" fill="none"/>}
          {protection?.freeIds.includes(d.id) && <circle data-free={d.role} r="9.5" fill="none" stroke="var(--pb-signal)" strokeWidth="2" strokeDasharray="3 2"/>}
          {shown === play && zone?.issues.some(i => i.defenderIds?.includes(d.id)) ?
            <g data-unblocked={d.role}>
              <circle r="9.5" fill="none" stroke="var(--pb-signal)" strokeWidth="2" strokeDasharray="4 2" />
              <text x="0" y="-13" fontSize="10" textAnchor="middle" fill="var(--pb-signal)" fontWeight="800">{d.role}</text>
            </g> : <text className="pb2-def-label" {...defenderLabel(d.at)}>{defense[d.role]?.slice(0,5) || defenderShort(d.role)}</text>}
        </g>
      ))}

      {/* Routes */}
      <g fill="none" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none">
        {geometry.routes.map(r => {
          const isSelected = r.playerId === selected;
          const outside = r.path.some(sheet.outside);
          return (
            <path
              key={r.playerId}
              data-testid="route"
              data-player={r.playerId}
              data-outside={outside || undefined}
              strokeDasharray={outside ? '8 3' : undefined}
              data-selected={isSelected ? 'true' : undefined}
              d={pathD(r.path)}
              stroke={isSelected ? 'var(--pb-signal)' : 'var(--pb-line-solid)'}
              strokeWidth={isSelected ? 3.5 : 2.5}
              markerEnd={`url(#${uid}-${isSelected ? 'arrow-sel' : 'arrow'})`}
            />
          );
        })}
      </g>

      {/* Offense */}
      {geometry.players.map(p => {
        const stored = shown.players.find(sp => sp.id === p.id);
        const label = stored?.label || offense[p.role] || p.role;
        const drawnAt = positions?.[p.id] ?? p.at;
        const job = jobOf(shown, p.id);
        const isSelected = selected === p.id;
        const lineman = isLineman(p.role);
        const order = shown === play ? readOrder.indexOf(p.id) + 1 : 0;
        const open = shown === play && zone?.issues.some(i => i.code === 'run.unresolved-block' && i.playerIds.includes(p.id));
        const partner = target && !isSelected && zone?.jobs[p.id]?.target === target;
        const custom = lineman && label !== p.role;
        const outside = sheet.outside(drawnAt);
        const name = [playerName(p.role, label, p.at, p.onLine), custom && label,
          zone?.openJobs[p.id]?.title ?? zone?.jobs[p.id]?.title ?? filmJobs?.[p.id]?.title ?? protection?.jobs[p.id]?.title ?? (job ? describeJob(shown, job) : 'no assignment'),
          order && 'QB target ' + order, outside && 'out of bounds'].filter(Boolean).join(', ');
        const handlers = interactive
          ? {
              role: 'button' as const,
              tabIndex: 0,
              'aria-pressed': isSelected,
              onClick: () => onSelect?.(p.id),
              onKeyDown: (e: React.KeyboardEvent) => {
                const step = KEY_MOVES[e.key];
                if (step && onMovePlayer) {
                  e.preventDefault();
                  onMovePlayer(p.id, { x: p.at.x + step.x, y: p.at.y + step.y });
                } else if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect?.(p.id);
                }
              },
              onPointerDown: (e: React.PointerEvent) => {
                if (onMovePlayer) press(e, { kind: 'player', id: p.id, at: p.at });
              },
            }
          : { role: 'img' as const };
        return (
          <g
            key={p.id}
            data-testid="offense-player"
            data-player={p.id}
            data-outside={outside || undefined}
            className={`pb2-player pb4-touch${onMovePlayer && interactive ? ' pb2-movable' : ''}`}
            transform={`translate(${sx(drawnAt.x)} ${sy(drawnAt.y)})`}
            aria-label={name}
            {...handlers}
          >
            {custom && <title>{`${p.role} · ${label}`}</title>}
            {/* Invisible hit area: as large as neighbours allow (linemen stand 2.3 yd apart). */}
            <circle r={lineman ? 11.5 : 22} fill="transparent" />
            <circle className="pb2-ring" r="13" fill="none" stroke="var(--pb-signal)" strokeWidth="2.5" opacity={isSelected ? 1 : 0} />
            <circle r="8" fill="var(--pb-sheet)" stroke="var(--pb-line-solid)" strokeWidth="2.4" />
              {shown === play && hot?.playerId === p.id && <g data-hot={p.id} pointerEvents="none">
                <path d="M-13 8 L-13 -5 Q0 -21 13 -5 L13 8" stroke="var(--pb-signal)" strokeWidth="2.5" fill="none"/>
                <text x={p.at.x < 0 ? -16 : 16} y="5" fontSize="10" fontWeight="800" textAnchor={p.at.x < 0 ? 'end' : 'start'} fill="var(--pb-signal)">HOT</text>
              </g>}
            {(open || partner) && <circle data-open-block={open || undefined} r="10.5" fill="none" stroke="var(--pb-signal)"
              strokeWidth="2.2" strokeDasharray={open ? '4 2' : undefined} />}
            {order > 0 && <g data-read-order={order} transform={`translate(${drawnAt.x > 0 ? -14 : 14} -11)`} pointerEvents="none">
              <circle r="8" fill="var(--pb-signal)" stroke="var(--pb-sheet)" strokeWidth="1.5"/>
              <text y="3.5" fill="var(--pb-on-signal)" textAnchor="middle" fontWeight="800" fontSize="10">{order}</text>
            </g>}
            {outside && <circle r="10.5" stroke="var(--pb-signal)" strokeWidth="1.8" fill="none" strokeDasharray="4 2" />}
            {lineman && <text fill="var(--pb-line-solid)" fontSize="8.5" fontWeight="700" textAnchor="middle" y="3" pointerEvents="none">{p.role}</text>}
            {(!lineman || custom) && (
              <text data-testid="player-label" className="pb2-player-label" y={p.at.y > 0 ? -14 : 22}
                textLength={custom && label.length >= 3 ? 19 : undefined} lengthAdjust="spacingAndGlyphs">
                {custom && label.length > 4 ? label.slice(0, 2) + '…' : label}
              </text>
            )}
          </g>
        );
      })}

      {/* Handles on the selected player's route: drag to reshape */}
      {interactive && onMoveRoutePoint && selected && selectedRoute && selectedStored &&
        selectedRoute.path.slice(1).map((pt, index) => {
          const offset = selectedStored.points[index];
          return (
            <g
              key={index}
              data-testid="route-handle"
              data-index={index}
              className="pb4-handle pb4-touch"
              transform={`translate(${sx(pt.x)} ${sy(pt.y)})`}
              role="button"
              tabIndex={0}
              aria-label={`Route point ${index + 1} of ${selectedRoute.path.length - 1}: ${Math.abs(offset.x)} yards ${offset.x < 0 ? 'left' : 'right'}, ${offset.y} yards ${offset.y < 0 ? 'back' : 'downfield'}`}
              onKeyDown={e => {
                const step = KEY_MOVES[e.key];
                if (!step) return;
                e.preventDefault();
                onMoveRoutePoint(selected, index, { x: offset.x + step.x, y: offset.y + step.y });
              }}
              onPointerDown={e => press(e, { kind: 'point', id: selected, index, at: pt })}
            >
              <circle r="16" fill="transparent" />
              <rect x="-5" y="-5" width="10" height="10" fill="var(--pb-sheet)" stroke="var(--pb-signal)" strokeWidth="2" />
            </g>
          );
        })}

      {ball && <g data-football="true" aria-hidden="true" pointerEvents="none" transform={`translate(${sx(ball.x)} ${sy(ball.y)})`}>
        <ellipse rx="4" ry="6.5" transform="rotate(36)" fill="#a2471f" stroke="#fff" strokeWidth="1.5"/>
        <path d="M-1 1.6L1 -1.6" stroke="white" strokeWidth="1.25"/>
      </g>}
      {/* Title block */}
      <g transform={`translate(${sheet.x + 16} ${sheet.bottom - (checkSideline ? 66 : 44)})`} pointerEvents="none">
        <rect width="128" height={checkSideline ? 52 : 30} fill="var(--pb-sheet)" stroke="var(--pb-line)" />
        <text data-testid="ball-spot" x="10" y="20" fill="var(--pb-line-solid)" fontSize="12" fontWeight="600">
          {play.ball.hash === 'middle' ? 'Ball · Middle' : play.ball.hash === 'left' ? 'Ball · Left hash' : 'Ball · Right hash'}
        </text>
        {checkSideline && <>
          <circle cx="16" cy="37" r="6" stroke="var(--pb-signal)" fill="none" strokeWidth="1.8" strokeDasharray="4 2" />
          <text x="30" y="41" fill="var(--pb-line-solid)" fontSize="12" fontWeight="600">Check sideline</text>
        </>}
      </g>
      <g data-testid="title-block" transform={`translate(${sheet.x + sheet.width - 196} ${sheet.bottom - 66})`} pointerEvents="none">
        <rect width="180" height="52" fill="var(--pb-sheet)" stroke="var(--pb-line)" strokeWidth="1.2" />
        <line x1="0" x2="180" y1="32" y2="32" stroke="var(--pb-line)" />
        <text className="pb2-title" x="10" y="23" textLength={play.name.length > 11 ? 158 : undefined} lengthAdjust="spacingAndGlyphs">
          {play.name.length > 19 ? play.name.toUpperCase().slice(0, 18) + '…' : play.name.toUpperCase()}
        </text>
        <text className="pb2-title-sub" x="10" y="45">
          {play.formation.name.slice(0, 15)} · {play.level === 'jv' ? 'JV' : play.level[0].toUpperCase() + play.level.slice(1)}
        </text>
      </g>
    </svg>
  );
};
