import {
  BoxGeometry, Color, InstancedMesh, MeshBasicMaterial, Object3D, PerspectiveCamera, Vector3,
} from 'three';
import {checkIndex,checks} from './fiveGaze';
import {groundPhase} from '../../../../football-core/groundContact';
import {local} from '../../../../football-core/throwFlight';
import { balanceCue, type FootPose } from './footwork';
import { eyePlayer, type Frame, world } from './space';
import type { Yards } from '../../../../football-core';

// Draw on the field, behind the players, with the same yard-space starts and
// stops as the sheet. Blocks have end bars and dashes. Runs/routes have arrows.
export function makeTrails() {
  const mesh = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 22 * 12 * 10 + 44 + 12 * 36 + 4);
  mesh.frustumCulled = false;
  const stroke = new Object3D();
  const color = new Color();
  function update(frame: Frame) {
    mesh.visible = !(frame.hidePaths || frame.clean);
    if (!mesh.visible) return;
    let index = 0;
    const approach = frame.time < 0 ? frame.model?.preSnap?.trails : undefined;
    const response=approach && frame.model?.preSnap?.reaction;
    const trails = [
      ...Object.entries(approach ?? frame.paths).map(([id,points])=>({id,points,defensive:false})),
      ...Object.entries(response?.status==='ready' ? response.trails : {}).map(([id,points])=>({id,points,defensive:true})),
    ];
    for (const {id,points,defensive} of trails) {
      if (frame.isolate && !(defensive ? frame.isolate.defense : frame.isolate.offense).has(id)) continue;
      const block = !approach && frame.play.assignments.some(a => a.playerId === id && a.kind === 'block');
      const selected = defensive ? id===frame.defenderFocus : id===frame.selected;
      color.setHex(defensive ? 0xff9ba9 : selected ? 0xffd653 : approach ? 0xffad54 : block ? 0x79ebff : 0xf0fbff);
      const line = (x: number, y: number, angle: number, length: number) => {
        if (index >= mesh.instanceMatrix.count) return;
        stroke.position.set(x, selected ? .056 : .038, -y);
        stroke.rotation.y = angle;
        stroke.scale.set(length, .015, selected ? .185 : .116);
        stroke.updateMatrix();
        mesh.setMatrixAt(index, stroke.matrix);
        mesh.setColorAt(index++, color);
      };
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i];
        const dx = b.x - a.x, dy = b.y - a.y;
        const length = Math.hypot(dx, dy);
        if (!length) continue;
        const angle = Math.atan2(dy, dx);
        const count = block ? Math.min(10, Math.ceil(length / .65)) : 1;
        for (let n = 0; n < count; n++) {
          const k = (n + .5) / count;
          line(a.x + dx * k, a.y + dy * k, angle, length / count * (block ? .68 : 1));
        }
        if (i !== points.length - 1) continue;
        if (block) {
          line(b.x, b.y, angle + Math.PI / 2, .85);
        } else {
          for (const s of [-1, 1]) {
            const theta = angle + s * .55;
            line(b.x - .4 * Math.cos(theta), b.y - .4 * Math.sin(theta), theta, .8);
          }
        }
      }
    }
    // Show the other revision as a dashed trace, in the same world
    // coordinates as the solid route. The square is its current position.
    const ghost = frame.ghost;
    if (ghost) {
      const marks = ghost.path ?? [];
      const draw = (x: number,y: number,angle: number,w: number) => {
        if (index >= mesh.instanceMatrix.count) return;
        stroke.position.set(x,.085,-y);
        stroke.rotation.y = angle;
        stroke.scale.set(w,.025,.14);
        stroke.updateMatrix();
        mesh.setMatrixAt(index,stroke.matrix);
        mesh.setColorAt(index++,color.setHex(0x43ffe7));
      };
      for (let i = 1; i < marks.length; i++) {
        const a = marks[i-1], dx = marks[i].x-a.x, dy = marks[i].y-a.y;
        const length = Math.hypot(dx,dy);
        const n = Math.min(36, Math.ceil(length / .72));
        for (let j = 0; j < n; j++) {
          const t = (j+.5)/n;
          draw(a.x + t*dx,a.y + t*dy,Math.atan2(dy,dx),.6*length/n);
        }
      }
      if (ghost.at) for (const sign of [-1,1]) {
        draw(ghost.at.x, ghost.at.y + sign*.52,0,1.08);
        draw(ghost.at.x + sign*.52, ghost.at.y,Math.PI/2,1.08);
      }
    }
    mesh.count = index;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
  return { mesh, update };
}

type Point = { x: number; y: number };
type Rect = Point & { w: number; h: number };
type Hit = Rect & { id: string; defender?: boolean };
type LabelItem = {
  attack: boolean; selected: boolean; isKey: boolean; isTarget: boolean; isLine: boolean;
  offscreen: boolean; id: string; role: string; text: string; ndcX: number; ndcY: number;
  feet: Point; head: Point; bodyW: number; priority: number;
};
const overlaps = (a: Rect, b: Rect) => Math.abs(a.x - b.x) * 2 < a.w + b.w + 3 && Math.abs(a.y - b.y) * 2 < a.h + b.h + 2;
export const pickHit = (hits: Hit[], point: Point) => hits.find(h =>
  Math.abs(h.x - point.x) <= h.w / 2 && Math.abs(h.y - point.y) <= h.h / 2,
);
export const pick = (hits: Hit[], point: Point) => pickHit(hits,point)?.id;

export function annotate(ctx: CanvasRenderingContext2D, frame: Frame, camera: PerspectiveCamera, width: number, height: number, support?: FootPose): Hit[] {
  const hits: Hit[] = [], occupied: Rect[] = [], placedLabels: Rect[] = [];
  const project = (at: Yards, elevation: number) => {
    const p = world(at, elevation);
    const point = new Vector3(p.x, p.y, p.z).project(camera);
    if (Math.abs(point.z) > 1 || Math.abs(point.x) > 1 || Math.abs(point.y) > 1) return;
    return { x: (.5 + point.x * .5) * width, y: (.5 - point.y * .5) * height };
  };
  ctx.clearRect(0, 0, width, height);
  const compact = width < 610;
  const eye = frame.camera === 'qb' ? eyePlayer(frame.play)?.id : undefined;
  const finish=frame.model?.finish;
  const steps=checks(frame.model);
  const scanning=steps&&(!finish||frame.time<finish.release);
  const step=scanning&&frame.time>=.3 ? steps[checkIndex(steps,frame.time)] : undefined;
  const keyId=scanning ? step?.keyId??step?.watchId : finish?.keyId;
  const targetId=scanning ? step?.playerId : finish?.targetId;
  const ground=finish?.ground;
  const fall=finish && ground ? groundPhase(finish,frame.time) : undefined;
  const labels: LabelItem[] = [...frame.play.players, ...frame.play.defense?.defenders ?? []].flatMap((p): LabelItem[] => {
    const attack = 'onLine' in p;
    if (frame.isolate && !(attack ? frame.isolate.offense : frame.isolate.defense).has(p.id)) return [];
    if (attack && p.id === eye) return [];
    const at = attack ? frame.positions[p.id] ?? p.at : frame.motion?.defense[p.id] ?? p.at;
    // Near the exchange a helmet can fill the shot while one of the player's
    // endpoints is offscreen. Reserve that area before labeling distant players.
    if (eye) {
      const depth = Math.hypot(at.x - camera.position.x, at.y + camera.position.z);
      if (depth < 2.2) {
        const size = height / Math.max(.5,depth) * .54;
        for (const h of [.45,1,1.4,1.75]) {
          const center = project(at,h);
          if (center) occupied.push({ ...center, w:size, h:size });
        }
      }
    }
    const onGround=ground && fall && (attack?p.id===finish?.targetId:p.id===finish?.tacklerId);
    const lowered=onGround?fall.drop:0;
    const feet = project(at, 0), head = project(at, 1.95-1.12*lowered);
    const selected = frame.defenderFocus ? !attack&&p.id===frame.defenderFocus : attack&&p.id===frame.selected;
    const isKey = !attack && keyId === p.id;
    const isTarget = attack && targetId === p.id;
    const isLine = attack ? /^(C|LG|RG|LT|RT)$/.test(p.role) : /^(DE-W|DE-S|DT-S|DT-W|NG-S|NG-W|NT)$/.test(p.role);
    const text = frame.unitLabels?.[p.id] ?? (attack ? p.label || p.role : p.role);
    if (!feet || !head) {
      // Track offscreen read key or target so narrow viewports still show a directional cue.
      if (isKey || isTarget || selected) {
        const raw = world(at, 1.2);
        const ndc = new Vector3(raw.x, raw.y, raw.z).project(camera);
        const behind = ndc.z > 1;
        const sx = behind ? -ndc.x : ndc.x;
        const sy = behind ? -ndc.y : ndc.y;
        // Project behind-camera NDC coordinates onto the viewport perimeter so offscreen cues stay edge-anchored.
        const edgeMag = Math.max(Math.abs(sx), Math.abs(sy), 1e-4);
        const edgeX = edgeMag < 1 ? sx / edgeMag : sx;
        const edgeY = edgeMag < 1 ? sy / edgeMag : sy;
        return [{
          attack, selected, isKey, isTarget, isLine, offscreen: true as const,
          id: p.id, role: p.role, text, ndcX: edgeX, ndcY: edgeY,
          feet: { x: 0, y: 0 }, head: { x: 0, y: 0 }, bodyW: 0,
          priority: selected ? 6 : isKey ? 5 : 4,
        }];
      }
      return [];
    }
    const body = { x: (feet.x + head.x) / 2, y: (feet.y + head.y) / 2, w: Math.max(12, Math.abs(head.y - feet.y) * .48), h: Math.max(13, Math.abs(head.y - feet.y)) };
    if(onGround && fall.lean>0){
      // Keep the labels outside the prone body's projected footprint.
      const end=project(local(at,ground.heading,0,.89*fall.lean),1.85-1.10*lowered);
      const boots=project(local(at,ground.heading,0,-.89*fall.lean),.06);
      if(end && boots){
        const top=Math.min(head.y,end.y),base=Math.max(feet.y,boots.y);
        body.x=(end.x+boots.x)/2;
        body.y=(base+top)/2;
        body.w+=Math.abs(end.x-boots.x);
        body.h=base-top;
        feet.y=base;head.y=top;
      }
    }
    occupied.push(body);
    if (attack || frame.pickDefenders) hits.push({ ...body, id: p.id, defender:!attack, w: Math.max(24, body.w), h: Math.max(24, body.h) });
    // Priority hierarchy: selected (6) > read key (5) > target (4) > skill offense (3) > coverage defense (2) > line (1).
    // In the snap overlay, place short DL numbers before the other role
    // badges. Preserve the existing selected player, key and target priorities.
    const numbered = !attack && isLine && frame.time <= 0 && frame.unitLabels?.[p.id] !== undefined;
    const priority = selected ? 6 : isKey ? 5 : isTarget ? 4 : numbered ? 3.5 : attack ? (isLine ? 1 : 3) : (isLine ? 1 : 2);
    return [{
      attack, selected, isKey, isTarget, isLine, offscreen: false as const,
      id: p.id, role: p.role, text, ndcX: 0, ndcY: 0,
      feet, head, bodyW: body.w, priority,
    }];
  });

  if (frame.clean) return hits;
  if (frame.camera === 'feet' && support) {
    // Report the same contact interval used by the ankle solver, including
    // two-foot support or flight. Keep the overlays off clean exports.
    ctx.save();
    const step=compact ? 91 : 108;
    const gap=Math.max(0,Math.min(width-step*2-16,compact ? 110 : 150));
    const track=gap>=92 ? gap : 0;
    const center=width/2;
    if (track) {
      const cue=balanceCue(support);
      const span=track*.38;
      ctx.fillStyle='rgba(8,24,39,.94)';
      ctx.beginPath();ctx.roundRect(center-track/2+2,height-45,track-4,35,7);ctx.fill();
      ctx.font='700 11px "Public Sans", sans-serif';
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#fff';
      ctx.fillText(cue.label,center,height-34,track-12);
      if (!cue.airborne) {
        ctx.fillStyle='#8596a9';
        ctx.fillRect(center-span,height-22,2*span,2);
        ctx.fillRect(center-1,height-24,2,6);
        ctx.fillStyle=cue.shift<-.12?'#86ece0':cue.shift>.12?'#ffd078':'#fff';
        ctx.beginPath();ctx.arc(center+span*cue.shift,height-21,4,0,Math.PI*2);ctx.fill();
      }
    }
    for (const [i,foot] of [support.left,support.right].entries()) {
      const x=center+(i-1)*step+3+(i-.5)*track, y=height-45;
      const ink=i===0 ? '#86ece0' : '#ffd078';
      const point=project(foot.at,.026);
      if (point && foot.planted) {
        const size=height*.064;
        ctx.lineWidth=2.4;
        ctx.strokeStyle=ink;
        ctx.beginPath();
        ctx.ellipse(point.x, point.y, size, Math.max(4,size*.22),0,0,Math.PI*2);
        ctx.stroke();
      }
      ctx.fillStyle='rgba(8,24,39,.94)';
      ctx.beginPath();ctx.roundRect(x,y,step-6,35,7);ctx.fill();
      ctx.font='700 12px "Public Sans", sans-serif';
      ctx.textBaseline='middle';
      ctx.textAlign='left';
      ctx.fillStyle=ink;
      ctx.fillText(i===0?'L':'R',x+10,y+18);
      ctx.fillStyle='#fff';
      ctx.fillText(foot.planted?'Planted':'Moving',x+26,y+18);
    }
    ctx.restore();
    return hits;
  }
  const anchor = frame.motion?.football ?? frame.ball;
  const inAir=finish?.kind==='pass' && frame.time>=finish.release && frame.time<finish.arrival;
  const receiving=finish?.kind==='pass'&&frame.time>=finish.arrival&&frame.time<finish.arrival+.18;
  const nearEye=!!eye&&!!anchor&&Math.hypot(anchor.x-camera.position.x,anchor.y+camera.position.z)<1.6;
  if (!nearEye && anchor && !(fall && fall.phase>.09 && frame.camera==='broadcast') && (!frame.isolate || frame.isolate.showBall) && (inAir||receiving||!['exchange','line','follow','qb'].includes(frame.camera))) {
    const b = project(anchor, frame.motion?.football?.height ?? (frame.time <= 0 ? .2 : 1.14));
    if (b) {
      const f=frame.model?.finish;
      if (!frame.hidePaths && f && (inAir||receiving)) {
        // Trace only the last tenth of a second already flown. Project the
        // earlier points through the current lens even when scrubbing back.
        ctx.save();
        ctx.lineCap='round';
        let previous=b;
        for(let i=1;inAir&&i<=6;i++){
          const past=frame.model?.liveMotion?.(Math.max(f.release,frame.time-i/60)).football;
          const point=past && project(past,past.height);
          if (!point) break;
          ctx.strokeStyle='rgba(255,231,165,'+(.74-.1*i)+')';
          ctx.lineWidth=4-i*.48;
          ctx.beginPath();
          ctx.moveTo(previous.x,previous.y);
          ctx.lineTo(point.x,point.y);
          ctx.stroke();
          previous=point;
        }
        ctx.strokeStyle='#ffe895';
        ctx.lineWidth=1.8;
        ctx.shadowColor='#1e1309';
        ctx.shadowBlur=3;
        ctx.beginPath();
        ctx.arc(b.x,b.y,compact?8:10,0,Math.PI*2);
        ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = '#7b3215';
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = '#ffe8be';
      ctx.beginPath();
      ctx.ellipse(b.x, b.y, 6, 3.9, -.52, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      occupied.push({ ...b, w: 15, h: 11 });
    }
  }

  ctx.font = 'bold ' + (compact ? 10 : 11) + 'px "Public Sans", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const fits = (r: Rect) => r.x >= r.w / 2 && r.x + r.w / 2 <= width && r.y >= r.h / 2 && r.y + r.h / 2 <= height;
  for (const l of labels.sort((a, b) => b.priority - a.priority)) {
    // In the pocket, leave the protection below the eyes clear. Prioritize
    // the selected job, the read key and eligible routes over all 22 names.
    const key = l.isKey;
    const target = l.isTarget;
    const line = l.isLine;
    if (l.offscreen) {
      // Offscreen directional cue for read key, target, or selected player (especially at narrow widths).
      const arrow = Math.abs(l.ndcX) >= Math.abs(l.ndcY) ? (l.ndcX < 0 ? '◀ ' : ' ▶') : (l.ndcY > 0 ? '▲ ' : ' ▼');
      const short = l.text.length > 6 ? l.text.slice(0, 5) + '…' : l.text;
      const cueText = arrow.startsWith(' ') ? short + arrow : arrow + short;
      const w = Math.ceil(ctx.measureText(cueText).width) + (compact ? 8 : 11);
      const h = compact ? 17 : 19;
      const margin = 6;
      const clampX = Math.max(w / 2 + margin, Math.min(width - w / 2 - margin, (.5 + l.ndcX * .5) * width));
      const clampY = Math.max(h / 2 + margin, Math.min(height - h / 2 - margin, (.5 - l.ndcY * .5) * height));
      const edgeCandidates: Rect[] = [
        { x: clampX, y: clampY, w, h },
        { x: clampX, y: Math.max(h / 2 + margin, clampY - (h + 4)), w, h },
        { x: clampX, y: Math.min(height - h / 2 - margin, clampY + (h + 4)), w, h },
        { x: clampX, y: Math.max(h / 2 + margin, clampY - 2 * (h + 4)), w, h },
        { x: clampX, y: Math.min(height - h / 2 - margin, clampY + 2 * (h + 4)), w, h },
        { x: Math.max(w / 2 + margin, clampX - (w + 6)), y: clampY, w, h },
        { x: Math.min(width - w / 2 - margin, clampX + (w + 6)), y: clampY, w, h },
      ];
      const box = edgeCandidates.find(r => fits(r) && occupied.every(o => !overlaps(o, r)))
        ?? edgeCandidates.find(r => fits(r) && placedLabels.every(o => !overlaps(o, r)));
      if (!box) continue;
      occupied.push(box);
      placedLabels.push(box);
      if (l.attack || frame.pickDefenders) hits.unshift({ ...box, id: l.id, defender: !l.attack });
      ctx.beginPath();
      ctx.roundRect(box.x - w / 2, box.y - h / 2, w, h, 5);
      ctx.fillStyle = l.selected ? '#ffd059' : l.attack ? '#0d2543' : '#551d2b';
      ctx.fill();
      ctx.strokeStyle = l.selected ? '#fff1c6' : key ? '#ffb4a5' : target ? '#ffd059' : l.attack ? '#94c7ff' : '#ff9389';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = l.selected ? '#152334' : '#ffffff';
      ctx.fillText(cueText, box.x, box.y + .5);
      continue;
    }
    if(!l.selected&&!key&&!target){
      if(eye&&(line||(!l.attack&&!l.role.startsWith('CB'))))continue;
      if(line&&(compact||['coach','top','broadcast'].includes(frame.camera))&&frame.time>.12)continue;
    }
    const text = l.text.length > 8 ? l.text.slice(0, 7) + '…' : l.text;
    const w = Math.ceil(ctx.measureText(text).width) + (compact ? 8 : 11);
    const h = compact ? 17 : 19;
    const pad = Math.max(0, 8 - (l.feet.y - l.head.y) / 2);
    const below = { x: l.feet.x, y: l.feet.y + h / 2 + 5 + pad, w, h };
    const above = { x: l.head.x, y: l.head.y - h / 2 - 5 - pad, w, h };
    const choices: Rect[] = l.attack && frame.camera !== 'qb' ? [below, above] : [above, below];
    // Give stacked defenders (e.g. SS over SAM, or #58/SAM near Y in Mesh), read keys,
    // targets and selected players tight side-offset options with an anchored leader line.
    const numbered = !l.attack && line && frame.time <= 0 && frame.unitLabels?.[l.id] !== undefined;
    if (l.selected || key || target || numbered || (!l.attack && !line)) {
      const sideOffset = Math.max(l.bodyW / 2 + w / 2 + 5, w * .72 + 5);
      const midY = (l.head.y + l.feet.y) / 2;
      const order = l.head.x > width / 2 ? [1, -1] : [-1, 1];
      for (const sign of order) {
        choices.push({ x: l.head.x + sign * sideOffset, y: l.head.y, w, h });
        choices.push({ x: l.head.x + sign * sideOffset, y: midY, w, h });
      }
      if (l.selected || key || target || numbered) {
        for (const sign of order) choices.push({ ...above, x: above.x + sign * (w + 6) });
        // Second ring of leader-lined offsets so congested breakups/tackles never drop selected, key, or target labels.
        choices.push({ ...above, y: above.y - (h + 6) });
        choices.push({ ...below, y: below.y + (h + 6) });
        const wideSide = sideOffset * 1.75;
        for (const sign of order) {
          choices.push({ x: l.head.x + sign * wideSide, y: l.head.y - h, w, h });
          choices.push({ x: l.head.x + sign * wideSide, y: l.head.y + h, w, h });
          choices.push({ ...below, x: below.x + sign * (w + 6) });
        }
      }
    }
    if (numbered) {
      // The short side of a phone can stack both tackles, the nose and two
      // linebackers. Find a free slot upfield before dropping a technique.
      // Respect all body/label bounds and keep the leader short.
      for (let dy = h; dy <= 3 * h; dy += h / 2) {
        for (const dx of [0, -.55, .55, -1, 1]) {
          choices.push({ ...above, x: above.x + dx * w, y: above.y - dy });
        }
      }
    }
    const priorityPin = l.selected || key || target;
    const box = choices.find(r => fits(r) && occupied.every(o => !overlaps(o, r)))
      ?? (priorityPin ? choices.find(r => fits(r) && placedLabels.every(o => !overlaps(o, r))) : undefined);
    if (!box) continue;
    occupied.push(box);
    placedLabels.push(box);
    if(box!==above&&box!==below){
      ctx.lineWidth=1.4;ctx.strokeStyle=l.selected?'#ffdf71':key?'#ffb4a5':target?'#ffd059':l.attack?'#94c7ff':'#ffb4a5';
      ctx.beginPath();ctx.moveTo(l.head.x,l.head.y);ctx.lineTo(box.x,box.y);ctx.stroke();
      ctx.fillStyle=ctx.strokeStyle;
      ctx.beginPath();ctx.arc(l.head.x,l.head.y,2.2,0,Math.PI*2);ctx.fill();
    }
    if (l.attack || frame.pickDefenders) hits.unshift({ ...box, id: l.id, defender:!l.attack });
    ctx.beginPath();
    ctx.roundRect(box.x - w / 2, box.y - h / 2, w, h, 5);
    ctx.fillStyle = l.selected ? '#ffd059' : l.attack ? '#0d2543' : '#551d2b';
    ctx.fill();
    ctx.strokeStyle = l.selected ? '#fff1c6' : key ? '#ffb4a5' : target ? '#ffd059' : l.attack ? '#94c7ff' : '#ff9389';
    ctx.lineWidth = l.selected || key || target ? 1.5 : 1;
    ctx.stroke();
    ctx.fillStyle = l.selected ? '#152334' : '#ffffff';
    ctx.fillText(text, box.x, box.y + .5);
  }
  return hits;
}
