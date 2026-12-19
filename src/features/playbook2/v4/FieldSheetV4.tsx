import { coachingRows, usesPassSheet } from './coachingSheet';
import { customRunKind } from '../../../football-core/customRunIdentity';
import { gapKind } from '../../../football-core/gapIdentity';
import { resolveRehearsal } from '../../../football-core/zoneRehearsal';
import { motionPaths, sampleMotion, type MotionPath } from '../../../football-core/preSnapPath';
import { planReaction } from '../../../football-core/reactionPlan';
import { movementCue } from './preSnapCue';
import { installedRead } from '../../../football-core/passInstall';
import { slantJobs, slantTimeline } from '../../../football-core/slantPolicy';
import { buildTimeline } from '../../../football-core/timelineV4';
import { useInstall } from './useInstall';
import type { TechniqueStyle } from '../../../football-core/dlTechniques';
import { techniqueLabels } from './techniqueLabels';
import { terminologyFor } from '../../../football-core/terminology';
// Use the stored drawing in edit mode and the active rehearsal on display surfaces.
// Interaction is by player id.
//
// Touch: a press selects; a drag only starts after the finger has moved a few pixels, so a tap never nudges a
// player. Skill players and route handles have large invisible hit areas. Arrow keys move the focused player or
// handle by half a yard.
import React, { useId, useMemo, useRef, useState } from 'react';
import {callFocus} from '../../../football-core/callRules';
import { FIELD_PROFILES, jobOf, movePlayer, moveRoutePoint, resolveGeometry, routeOf } from '../../../football-core';
import { describeJob } from '../../../football-core/playEditsV4';
import type { PlayDocV4, PlayerId, Yards } from '../../../football-core';
import type { ZoneReview } from '../../../football-core/zoneRehearsal';
import { protectionReview } from '../../../football-core/protection';
import { hotAnswer } from '../../../football-core/pressure';
import { SHEET_H, SHEET_W, defenderShort, fromSvg, isLineman, pathD, playerName, sx, sy } from '../field/geometry';

export type FieldSheetV4Props = {
  play: PlayDocV4;
  techniqueStyle?: TechniqueStyle;
  readOrder?: PlayerId[];
  /** During QB selection only eligible receivers can be activated. */
  readTargets?: PlayerId[];
  zone?: ZoneReview;
  selected?: PlayerId;
  onSelect?(id?: PlayerId): void;
  onMovePlayer?(id: PlayerId, at: Yards): void;
  /** A numeric nudge can preserve an off-grid split or depth on the untouched axis. */
  onStepPlayer?(id: PlayerId, axis: keyof Yards, direction: number): void;
  /** `offset` is in yards from the player's alignment. */
  onMoveRoutePoint?(id: PlayerId, index: number, offset: Yards): void;
  /** Playback: where moving players are drawn right now. Routes stay where they were saved. */
  positions?: Record<PlayerId, Yards>;
  /** Optional same-frame defensive positions. Missing entries stay at alignment. */
  defenderPositions?: Record<string, Yards>;
  /** Hide motion trails at the snap without rescaling the field. */
  playbackTime?: number;
  ball?: Yards;
  /** Static rendering for thumbnails and the print card. */
  readOnly?: boolean;
  /** In the route sketch dialog, keep the saved sheet's scale throughout the stroke. */
  sketch?: React.ReactNode;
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
function sheetFor(play: PlayDocV4, geometry: ReturnType<typeof resolveGeometry>, response?: Record<string, Yards[]>) {
  const { widthYd, hashFromCenterYd: hash } = FIELD_PROFILES[play.fieldProfileId];
  const center = hash * (play.ball.hash === 'left' ? 1 : play.ball.hash === 'right' ? -1 : 0);
  const left = center - widthYd / 2, right = center + widthYd / 2;
  const beforeSnap = [...motionPaths(play).flatMap(move => move.path), ...Object.values(response ?? {}).flat()];
  const points = [...beforeSnap, ...geometry.players.map(p => p.at), ...geometry.defenders.map(d => d.at), ...geometry.routes.flatMap(r => r.path)];
  const top = Math.min(0, ...points.map(p => sy(p.y) - 24));
  const bottom = Math.max(SHEET_H, ...points.map(p => sy(p.y) + 30), ...beforeSnap.map(p => sy(p.y) + 78));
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

// Draw the same curved trail the rehearsal follows. A hollow circle marks
// the start. Keep the arrow clear of the solid player at the snap spot.
function MovementTrail({ move, label, selected }: { move: MotionPath; label: string; selected: boolean }) {
  const { startsAt, endsAt } = move.timing;
  const points = Array.from({ length: 51 }, (_, i) => sampleMotion(move, startsAt + (endsAt - startsAt) * i / 50));
  const start = points[0];
  // The two legs of a shallow return can retrace each other. Stagger
  // the arrowheads so the change of direction stays visible in print.
  const arrows = move.kind === 'return' ? [25, 41] : [30];
  return <g data-testid="pre-snap-path" data-player={move.playerId} data-kind={move.kind}
    role="img" aria-label={label + ' · ' + movementCue(move)} pointerEvents="none"
    fill="none" stroke="var(--pb-signal)" strokeLinecap="round" strokeLinejoin="round">
    <path d={pathD(points)} strokeWidth={selected ? 3.6 : 2.8} strokeDasharray="1 5" />
    <circle cx={sx(start.x)} cy={sy(start.y)} r="4" fill="var(--pb-sheet)" strokeWidth="2.5" />
    {arrows.map(index => {
      const from = points[index - 1], to = points[index];
      const angle = Math.atan2(from.y - to.y, to.x - from.x) * 180 / Math.PI;
      return <path key={index} d="M-4 -4 L1 0 L-4 4" strokeWidth="2.6"
        transform={`translate(${sx(to.x)} ${sy(to.y)}) rotate(${angle})`} />;
    })}
  </g>;
}

// Draw the installed track only through first contact. The static sheet uses
// the same paths as the live rep. Unsupported edits have no replacement art.
function runTracks(play:PlayDocV4,selected?:PlayerId){
  const kind=gapKind(play)??customRunKind(play);
  const gt=play.concept?.id==='counter-gt@1';
  if(!kind&&!gt)return [];
  const rep=resolveRehearsal(play);
  if(rep.finish?.kind!=='run')return [];
  const pull=play.formation.strength==='right'?'LG':'RG';
  const contact=rep.finish.contact;
  return play.players.flatMap(({role,id})=>{
    const pulling=gt?play.assignments.some(a=>a.playerId===id&&a.kind==='block'&&(a.rule==='pull-kick'||a.rule==='pull-lead')):role===pull&&kind!=='iso';
    if(role!=='RB' && role!=='FB' && !pulling && id!==selected)return [];
    const runner=role==='RB',block=!runner&&role!=='QB';
    const stop=runner?contact:rep.events.find(e=>e.label==='Wrap'||e.label==='Wrap fit'||e.label==='Press')?.t??contact;
    const path=rep.paths[id];
    if(!path?.length)return [];
    const points=path.filter((_,i)=>rep.duration*i/(path.length-1)<stop);
    points.push(rep.sample(stop).positions[id]);
    return [{id,role,block,runner,points}];
  });
}

export const FieldSheetV4: React.FC<FieldSheetV4Props> = ({ play, techniqueStyle, readOrder = [], readTargets, zone, selected, onSelect, onMovePlayer, onStepPlayer, onMoveRoutePoint, positions, defenderPositions, playbackTime, ball, readOnly, sketch }) => {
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
  const display=readOnly||playback ? projected : play;
  const response = useMemo(() => display.reaction && planReaction(display), [display]);
  const sheet = useMemo(() => sheetFor(display, original, response?.trails), [display, original, response]);

  // While dragging, show the play as it would be after the drop, using the same pure edits the drop will commit.
  const shown = useMemo(() => {
    if (!drag || !drag.moved) return play;
    if (drag.kind === 'player') return movePlayer(play, drag.id, drag.at);
    const player = play.players.find(p => p.id === drag.id);
    return player ? moveRoutePoint(play, drag.id, drag.index, { x: drag.at.x - player.at.x, y: drag.at.y - player.at.y }) : play;
  }, [play, drag]);
  const geometry = useMemo(() => shown === play ? original : resolveGeometry(shown), [shown, play, original]);
  const techniques = useMemo(() => techniqueStyle ? techniqueLabels(shown, techniqueStyle, staff, jurisdiction.season) : undefined,
    [shown, techniqueStyle, staff, jurisdiction.season]);
  const target = shown === play && selected ? zone?.jobs[selected]?.target : undefined;
  const secondTarget = shown === play && selected ? zone?.jobs[selected]?.secondTarget : undefined;
  // A called give and a confirmed QB progression live outside the route list.
  // Keep screen reader assignments aligned with the printable coaching sheet.
  const assignmentLabels=useMemo(()=>{
    if(!gapKind(shown)&&!customRunKind(shown)&&shown.concept?.id!=='counter-gt@1'&&!usesPassSheet(shown))return;
    return new Map(coachingRows(shown,zone).filter(row=>row.primary&&row.text).map(row=>[row.id,row.text]));
  },[shown,zone]);
  const tracks=useMemo(()=>playback||sketch?[]:runTracks(shown===play?display:shown,selected),
    [playback,sketch,shown,play,display,selected]);
  const moves = useMemo(() => motionPaths(shown === play ? display : shown), [shown, play, display]);
  const showMotion = moves.length > 0 && (playbackTime === undefined || playbackTime < 0);
  const showResponse = showMotion && shown === play && response?.status === 'ready';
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

  const defenseAt = defenderPositions ?? (showResponse && playbackTime !== undefined ? response.sample(playbackTime) : undefined);
  const defenders = defenseAt ? geometry.defenders.map(d => ({
    ...d, at: defenseAt[d.id] ?? d.at,
  })) : geometry.defenders;

  // In a rolled-down look the safety can be directly above the linebacker.
  // Move just the label to the perimeter, preserving both alignment marks.
  const defenderLabel = (at: Yards) => {
    const stacked = defenders.some(other =>
      other.at.y > at.y && sy(at.y) - sy(other.at.y) < 29 && Math.abs(sx(at.x) - sx(other.at.x)) < 14);
    return stacked ? { x: at.x < 0 ? -17 : 17, y: 4 } : { x: 0, y: -11 };
  };
  const selectedRoute = selected ? geometry.routes.find(r => r.playerId === selected) : undefined;
  const selectedStored = selected ? routeOf(shown, selected) : undefined;
  const checkSideline = geometry.players.some(p => sheet.outside(p.at)) ||
    defenders.some(d => sheet.outside(d.at)) || geometry.routes.some(r => r.path.some(sheet.outside)) ||
    moves.some(m => m.path.some(sheet.outside));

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
        {tracks.length>0&&<marker id={`${uid}-block`} viewBox="0 0 6 12" refX="3" refY="6" markerWidth="3" markerHeight="5" orient="auto">
          <path d="M3 0 V12" stroke="var(--pb-line-solid)" strokeWidth="2.5" />
        </marker>}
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

      {showResponse && response.ids.map(id => {
        const path = response.trails[id], start = path[0];
        const retrace = start.x === path[path.length - 1].x;
        return <g key={id} role="img" aria-label={response.message} pointerEvents="none"
          fill="none" stroke="var(--pb-line-solid)" strokeLinecap="round" strokeLinejoin="round">
          <path data-reaction-path={id} d={pathD(path)} strokeWidth="2.3" strokeDasharray="6 5" />
          <circle cx={sx(start.x)} cy={sy(start.y)} r="4" fill="var(--pb-sheet)" strokeWidth="2" />
          {(retrace ? [.32,.8] : [.48]).map(fraction => {
            const i = Math.max(1, Math.floor(fraction * path.length));
            const direction = Math.sign(path[i].x - path[i-1].x);
            return direction ? <path key={i} d="M-4 -4 L1 0 L-4 4" strokeWidth="2.6"
              transform={`translate(${sx(path[i].x)} ${sy(path[i].y)}) scale(${direction} 1)`} /> : null;
          })}
        </g>;
      })}
      {tracks.map(({id,role,block,runner,points})=>{
        const end=block?'block':id===selected?'arrow-sel':'arrow';
        return <path key={id} data-run-track={role} d={pathD(points)} fill="none" pointerEvents="none"
          role="img" aria-label={role+' · '+(block?'blocking path':runner?'ball carrier path':'fake')}
          stroke={id===selected?'var(--pb-signal)':'var(--pb-line-solid)'}
          strokeDasharray={runner?undefined:'5 3'} strokeWidth={runner?3.3:2.5}
          strokeLinejoin="round" markerEnd={'url(#'+uid+'-'+end+')'} />;
      })}
      {/* Start from the stored look. Only playback supplies sampled positions. */}
      {defenders.map(d => {
        const technique = techniques?.get(d.id);
        const unblocked = shown === play && zone?.issues.some(i => i.defenderIds?.includes(d.id));
        const name = technique && technique.name + (unblocked ? ' · Unblocked' : '');
        return <g key={d.id} data-testid="defender" data-outside={sheet.outside(d.at) || undefined}
          data-defender-id={d.id} data-front-role={techniqueStyle && d.role} data-technique={technique?.code}
          transform={`translate(${sx(d.at.x)} ${sy(d.at.y)})`} aria-hidden={name ? undefined : true}
          role={name ? 'img' : undefined} aria-label={name} pointerEvents="none">
          {callFocus(play).includes(d.role)&&<circle data-call-role={d.role} r="10" fill="none" stroke="var(--pb-signal)" strokeWidth="1.9" strokeDasharray="3 2"/>}
          {sheet.outside(d.at) && <circle r="10" stroke="var(--pb-signal)" strokeWidth="2" fill="none" strokeDasharray="4 2" />}
          <path d="M-6 -6 L6 6 M6 -6 L-6 6" stroke="var(--pb-line-solid)" strokeWidth="2.4" strokeLinecap="round" />
          {(target === d.role || point === d.id) && <circle data-target={d.role} r="9.5" fill="none" stroke="var(--pb-signal)" strokeWidth="2.5" />}
          {secondTarget === d.role && <circle data-second-target={d.role} r="10.5" fill="none" stroke="var(--pb-signal)" strokeWidth="2.5" strokeDasharray="5 2" />}
          {play.defense?.pressureIds?.includes(d.id) &&
            <path data-rusher={d.role} d="M-5 11 L0 16 L5 11 M-5 17 L0 22 L5 17" stroke="var(--pb-signal)" strokeWidth="2.6" fill="none"/>}
          {protection?.freeIds.includes(d.id) && <circle data-free={d.role} r="9.5" fill="none" stroke="var(--pb-signal)" strokeWidth="2" strokeDasharray="3 2"/>}
          {unblocked ?
            <g data-unblocked={d.role}>
              <circle r="9.5" fill="none" stroke="var(--pb-signal)" strokeWidth="2" strokeDasharray="4 2" />
              <text x="0" y="-13" fontSize={technique ? 13 : 10} textAnchor="middle" fill="var(--pb-signal)" fontWeight="800">{technique?.short ?? d.role}</text>
            </g> : technique ?
              <text {...defenderLabel(d.at)} textAnchor="middle" fontSize="13" fontWeight="800" fill="var(--pb-line-solid)">{technique.short}</text> :
              <text className="pb2-def-label" {...defenderLabel(d.at)}>{defense[d.role]?.slice(0,5) || defenderShort(d.role)}</text>}
        </g>;
      })}

      {/* Routes */}
      <g fill="none" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none">
        {geometry.routes.map(r => {
          const isSelected = r.playerId === selected;
          if (sketch && isSelected) return null;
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

      {showMotion && moves.map(move => {
        const mover = shown.players.find(p => p.id === move.playerId)!;
        return <MovementTrail key={move.playerId} move={move} selected={move.playerId === selected}
          label={mover.label || offense[mover.role] || mover.role} />;
      })}

      {/* Offense */}
      {geometry.players.map(p => {
        const stored = shown.players.find(sp => sp.id === p.id);
        const label = stored?.label || offense[p.role] || p.role;
        const drawnAt = positions?.[p.id] ?? p.at;
        const job = jobOf(shown, p.id);
        const isSelected = selected === p.id;
        const lineman = isLineman(p.role);
        // The I backfield is too close for labels below every circle.
        // Keep roles inside their own markers, preserving custom names.
        const stacked=(p.role==='QB'||p.role==='FB')&&!!(gapKind(shown)||customRunKind(shown)||shown.concept?.id==='counter-gt@1');
        const insideLabel=lineman||stacked;
        const order = shown === play ? readOrder.indexOf(p.id) + 1 : 0;
        const open = shown === play && zone?.issues.some(i => i.code === 'run.unresolved-block' && i.playerIds.includes(p.id));
        const partner = target && !isSelected && zone?.jobs[p.id]?.target === target;
        const custom = insideLabel && label !== p.role;
        const outside = sheet.outside(drawnAt);
        const name = [playerName(p.role, label, p.at, p.onLine), custom && label,
          zone?.openJobs[p.id]?.title ?? zone?.jobs[p.id]?.title ?? assignmentLabels?.get(p.id) ?? filmJobs?.[p.id]?.title ?? protection?.jobs[p.id]?.title ?? (job ? describeJob(shown, job) : 'no assignment'),
          order && 'QB target ' + order, outside && 'out of bounds'].filter(Boolean).join(', ');
        const eligible = readTargets?.includes(p.id);
        const handlers = interactive && (!readTargets || eligible)
          ? {
              role: 'button' as const,
              tabIndex: 0,
              'aria-pressed': readTargets ? order > 0 : isSelected,
              onClick: () => onSelect?.(p.id),
              onKeyDown: (e: React.KeyboardEvent) => {
                const step = KEY_MOVES[e.key];
                if (step && onMovePlayer) {
                  e.preventDefault();
                  if (onStepPlayer) onStepPlayer(p.id, step.x ? 'x' : 'y', step.x || step.y);
                  else onMovePlayer(p.id, { x: p.at.x + step.x, y: p.at.y + step.y });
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
            aria-label={eligible ? (order ? 'Remove ' + p.role + ' as QB target ' + order : 'Pick ' + p.role + ' as QB target ' + (readOrder.length + 1)) : name}
            {...handlers}
          >
            {custom && <title>{`${p.role} · ${label}`}</title>}
            {/* Invisible hit area: as large as neighbours allow (linemen stand 2.3 yd apart). */}
            <circle r={lineman ? 11.5 : 22} fill="transparent" />
            <circle className="pb2-ring" r="13" fill="none" stroke="var(--pb-signal)" strokeWidth="2.5" strokeDasharray={eligible && !order ? "5 3" : undefined} opacity={isSelected || eligible ? 1 : 0} />
            <circle r="8" fill="var(--pb-sheet)" stroke="var(--pb-line-solid)" strokeWidth="2.4" />
              {shown === play && hot?.playerId === p.id && <g data-hot={p.id} pointerEvents="none">
                <path d="M-13 8 L-13 -5 Q0 -21 13 -5 L13 8" stroke="var(--pb-signal)" strokeWidth="2.5" fill="none"/>
                <text x={p.at.x < 0 ? -16 : 16} y="5" fontSize="10" fontWeight="800" textAnchor={p.at.x < 0 ? 'end' : 'start'} fill="var(--pb-signal)">HOT</text>
              </g>}
            {(open || partner) && <circle data-open-block={open || undefined} r="10.5" fill="none" stroke="var(--pb-signal)"
              strokeWidth="2.2" strokeDasharray={open ? '4 2' : undefined} />}
            {order > 0 && <g data-read-order={order} transform={`translate(${drawnAt.x > 0 ? -14 : 14} -11)`} pointerEvents="none">
              <circle r={eligible ? 10 : 8} fill="var(--pb-signal)" stroke="var(--pb-sheet)" strokeWidth="1.5"/>
              <text y="3.5" fill="var(--pb-on-signal)" textAnchor="middle" fontWeight="800" fontSize={eligible ? 13 : 10}>{order}</text>
            </g>}
            {outside && <circle r="10.5" stroke="var(--pb-signal)" strokeWidth="1.8" fill="none" strokeDasharray="4 2" />}
            {insideLabel && <text fill="var(--pb-line-solid)" fontSize="8.5" fontWeight="700" textAnchor="middle" y="3" pointerEvents="none">{p.role}</text>}
            {(!insideLabel || custom) && (
              <text data-testid="player-label" className="pb2-player-label" x={stacked?(p.at.x<0?-24:24):0} y={stacked?4:p.at.y > 0 ? -14 : 22}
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
      {showMotion && <g transform={`translate(${sheet.x + sheet.width / 2 - 66} ${sheet.bottom - 30})`}
        pointerEvents="none" aria-hidden="true">
        <path d="M0 0 H33" stroke="var(--pb-signal)" strokeLinecap="round" strokeWidth="2.8" strokeDasharray="1 5" />
        <text x="41" y="4" fontSize="12" fontWeight="600" fill="var(--pb-line-solid)">Before snap</text>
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
      {sketch}
    </svg>
  );
};
