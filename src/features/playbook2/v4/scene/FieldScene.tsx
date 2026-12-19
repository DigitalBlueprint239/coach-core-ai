import { useLayoutEffect, useRef } from 'react';
import {
  DirectionalLight, InstancedMesh, Mesh, PerspectiveCamera,
  Scene, SkinnedMesh, WebGLRenderer, PCFShadowMap,
} from 'three';
import { annotate, makeTrails, pickHit } from './annotations';
import { makeField, lightField } from './field';
import { resetDetailSelection } from './playerDetail';
import { closeLens } from './lens';
import { plantTimes, strideWindow, type SwingWindow } from './plants';
import { balanceCue } from './footwork';
import { makeFigures } from './figures';
import { loadAthletes, loadDetail } from './athlete';
import { blend, clamp, eyePlayer, opening, preset, radians, type Frame, type Shot } from './space';

export type FieldSceneProps = Frame & {
  onSelect(id: string, defender?: boolean): void;
  onFailure(): void;
  onReady(): void;
  onPlants?: (times:number[], swing?:SwingWindow)=>void;
  cut?: number;
  /** On mount only. False opens at the chosen angle. System reduced motion always wins. */
  lift?: boolean;
  tactical?: boolean;
  recordFrame?: (canvas: HTMLCanvasElement, overlay: HTMLCanvasElement) => void;
  capture?: { id: number; done: (image: HTMLCanvasElement) => void };
};

function disposeScene(scene: Scene) {
  const disposed = new Set<{ dispose(): void }>();
  scene.traverse(object => {
    if (object instanceof SkinnedMesh) disposed.add(object.skeleton);
    if (object instanceof DirectionalLight) disposed.add(object.shadow);
    if (object instanceof InstancedMesh) disposed.add(object);
    if (!(object instanceof Mesh)) return;
    disposed.add(object.geometry);
    if (object.customDepthMaterial) disposed.add(object.customDepthMaterial);
    for (const m of [object.material].flat()) {
      if (m.map) disposed.add(m.map);
      disposed.add(m);
    }
  });
  for (const item of disposed) item.dispose();
  scene.clear();
}

// Rendering is on demand. Only an active camera move requests its own next
// frame. Playback, scrubbing and selection changes come from the shared cursor.
function mount(container: HTMLElement, current: () => FieldSceneProps) {
  const mounted = performance.now();
  const scene = new Scene();
  const camera = new PerspectiveCamera(41, 1, .09, 1200);
  const setHaze = lightField(scene);
  const canvas = document.createElement('canvas');
  const overlay = document.createElement('canvas');
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'group');
  const controls='3D field. Drag or use arrow keys to orbit. Plus and minus zoom. Home resets.';
  canvas.setAttribute('aria-label',current().pair ? controls : controls+' Tab to the position controls to select a player.');
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;cursor:grab;outline-offset:-3px';
  overlay.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
  overlay.setAttribute('aria-hidden', 'true');
  const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let lens: ReturnType<typeof closeLens> | undefined;
  let renderer: WebGLRenderer | undefined;
  let content: ReturnType<typeof setup> | undefined;
  let hits: ReturnType<typeof annotate> = [];
  let failed = false, disposed = false, initialized = false;
  let frameId = 0, width = 0, height = 0;
  let source: Shot | null = null, start = 0;
  let liftStart: number | undefined;
  let shot: Shot | null = null, view = current().camera;
  let yaw = 0, tilt = 0, zoom = 1;
  let drag: { x: number; y: number; id: number; moved: boolean } | undefined;

  let kit: Awaited<ReturnType<typeof loadAthletes>> | undefined;
  let prepared = false;
  let detailAttempts = 0;
  let pendingDetail: Awaited<ReturnType<typeof loadDetail>> | undefined;
  let retryView: Frame['camera'] | undefined;
  let capture = -1;
  let cut = current().cut;
  let indexed: ReturnType<ReturnType<typeof makeFigures>['gait']>;
  function setup() {
    if (current().pair && !kit) throw new Error('Paired motion requires the player rig');
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
    const context = overlay.getContext('2d');
    if (!gl || !context) throw new Error('The browser could not create the field canvases');
    renderer = new WebGLRenderer({ canvas, context: gl, antialias: true, alpha: false });
    renderer.info.autoReset = false;
    renderer.shadowMap.enabled = !!kit;
    renderer.shadowMap.type = PCFShadowMap;
    container.append(canvas, overlay);
    const field = makeField(current().play);
    scene.add(field.field, field.venue);
    const figures = makeFigures(kit), trails = makeTrails();
    canvas.dataset.figures = kit ? 'blender' : 'basic';
    canvas.dataset.joints = String(kit?.layout.length ?? 0);
    scene.add(figures.group, trails.mesh);
    return { figures, trails, context, field };
  }
  function fail() {
    if (failed || disposed) return;
    failed = true;
    cancelAnimationFrame(frameId);
    current().onFailure();
  }
  function request() {
    if (prepared && !frameId && !failed && !disposed) frameId = requestAnimationFrame(draw);
  }
  function reset() {
    yaw = tilt = 0;
    zoom = 1;
    source = null;
    request();
  }
  function draw(now: number) {
    frameId = 0;
    if (disposed || failed || !container.clientWidth || !container.clientHeight) return;
    try {
      content ??= setup();
      if (!renderer) return;
      const frame = current();
      if (width !== container.clientWidth || height !== container.clientHeight) {
        width = container.clientWidth;
        height = container.clientHeight;
        // Cap render target area on large and high-DPI screens. Retain sharp
        // labels independently of the GPU budget for the 3D scene.
        const ratio = Math.min(window.devicePixelRatio || 1, 1.75, Math.sqrt(1_440_000 / (width * height)));
        const labelRatio = Math.min(window.devicePixelRatio || 1, 2);
        renderer.setSize(Math.round(width * ratio), Math.round(height * ratio), false);
        overlay.width = Math.round(width * labelRatio);
        overlay.height = Math.round(height * labelRatio);
        content.context.setTransform(labelRatio, 0, 0, labelRatio, 0, 0);
        camera.aspect = width / height;
      }
      const target = preset(frame, camera.aspect);
      const moving = !!source || view !== frame.camera || cut !== frame.cut;
      const lift = !initialized && frame.lift && !frame.pair;
      const instant = cut !== frame.cut || (!initialized && (frame.lift === false || !!frame.cut));
      cut = frame.cut;
      if (instant || !initialized || view !== frame.camera) {
        yaw = tilt = 0;
        zoom = 1;
        source = lift ? opening(frame, camera.aspect)
          : instant || frame.camera === 'broadcast' || frame.camera === 'contact' || view === 'qb' || frame.camera === 'qb' ? null : shot ?? opening(frame, camera.aspect);
        view = frame.camera;
        start = now;
      }
      const k = clamp((now - start) / 680, 0, 1);
      if (motion?.matches || k === 1 || frame.capture || frame.recordFrame) source = null;
      if (!source && (moving || frame.capture)) resetDetailSelection(camera);
      shot = source ? blend(source, target, k) : target;
      const angle = shot.yaw + yaw;
      const eye = view === 'qb' && eyePlayer(frame.play);
      const pitch = clamp(shot.elevation + tilt, radians(eye ? -28 : 8), radians(eye && !source ? 38 : 89.999));
      const distance = shot.radius * (eye ? 1 : zoom);
      const dx = distance * Math.cos(pitch) * Math.sin(angle);
      const dy = distance * Math.sin(pitch);
      const dz = distance * Math.cos(pitch) * Math.cos(angle);
      if (eye) {
        // The QB preset describes an eye position, while the sheet describes
        // a look target. Decay the boom to zero as we descend into the pocket.
        const boom = source ? (1-k)*(1-k)*(1+2*k) : 0;
        camera.position.set(shot.x + dx*boom, shot.y + dy*boom, shot.z + dz*boom);
        camera.lookAt(camera.position.x-dx, camera.position.y-dy, camera.position.z-dz);
      } else {
        camera.position.set(shot.x + dx, shot.y + dy, shot.z + dz);
        camera.lookAt(shot.x, shot.y, shot.z);
      }
      camera.fov = eye ? clamp(shot.fov * zoom, 38, 104) : shot.fov;
      camera.far = Math.max(1200, shot.radius * 3);
      camera.updateProjectionMatrix();
      const tactical = !!frame.tactical;
      content.field.setTactical(tactical);
      setHaze(distance, frame, tactical);
      // Never change the mesh resolution halfway through a recorded walkthrough.
      if (pendingDetail && !frame.recordFrame) {
        canvas.dataset.fingerControls = String(content.figures.setDetail(pendingDetail));
        pendingDetail = undefined;
        canvas.dataset.detail = 'ready';
      }
      const figuresFrame = source && eye && camera.position.y > 2.6 ? {...frame, camera:'coach' as const} : frame;
      const support = content.figures.update(figuresFrame,camera);
      if (!content.figures.nearCount) retryView = undefined;
      if (kit && content.figures.nearCount && detailAttempts < 2 && !frame.recordFrame &&
          (!canvas.dataset.detail || (canvas.dataset.detail==='fallback' && retryView!==view))) {
        detailAttempts++;
        canvas.dataset.detail = 'loading';
        loadDetail().then(data => {
          if (disposed || failed || !content) return;
          pendingDetail = data;
          request();
        }).catch(() => {
          // Keep full play functionality on the wide rig if the optional file is unavailable.
          if (!disposed) {
            retryView = view;
            canvas.dataset.detail = 'fallback';
            request();
          }
        });
      }
      canvas.dataset.closePlayers = String(content.figures.detailedCount);
      const gait = support && frame.selected ? content.figures.gait(frame.selected) : undefined;
      if (indexed !== gait) {
        indexed = gait;
        if (frame.onPlants) {
          const times=gait && frame.model ? plantTimes(gait,frame.model.duration) : [];
          const route=frame.model?.routes.some(r=>r.playerId===frame.selected);
          frame.onPlants(times,gait && route ? strideWindow(gait,times) : undefined);
        }
      }
      if (support) {
        const state = (down:boolean) => down ? 'planted' : 'moving';
        canvas.setAttribute('aria-description', 'Left foot '+state(support.left.planted)+', right foot '+state(support.right.planted)+'. Simulated weight shift. '+balanceCue(support).label+'.');
      } else if (canvas.hasAttribute('aria-description')) canvas.removeAttribute('aria-description');
      content.trails.update(frame);
      const tight = view === 'contact' || view === 'exchange' || view === 'line' || view === 'follow' || view === 'receiver' || view === 'feet' || view === 'player';
      renderer.info.reset();
      if (!tactical && frame.clean && tight && kit && width >= 720 && !source) {
        lens ??= closeLens(renderer);
        lens.draw(scene, camera, distance, view==='player' ? 1.15 : view==='exchange' || view==='contact' ? 1 : .58);
      } else renderer.render(scene, camera);
      canvas.dataset.draws = String(renderer.info.render.calls);
      canvas.dataset.triangles = String(renderer.info.render.triangles);
      canvas.dataset.surface = tactical ? 'tactical' : 'grass';
      canvas.dataset.lifting = String(!!source);
      hits = annotate(content.context, frame, camera, width, height, support);
      if (frame.pair) canvas.dataset.rep=frame.pair.kind;
      canvas.dataset.time=frame.time.toFixed(3);
      canvas.dataset.view=frame.camera;
      // Record the positions from this draw, never a requested future frame.
      const response=frame.model?.preSnap?.reaction;
      if (frame.time<0 && response?.status==='ready' && frame.motion) {
        const spots=frame.motion.defense;
        canvas.dataset.reaction=JSON.stringify(Object.fromEntries(
          response.ids.filter(id=>!frame.isolate||frame.isolate.defense.has(id)).map(id=>[id,spots[id]]),
        ));
      } else if (canvas.dataset.reaction!==undefined) delete canvas.dataset.reaction;
      frame.recordFrame?.(canvas,overlay);
      // Compose during the actual WebGL draw. Keeping every drawing buffer
      // alive for the occasional coaching stop would cost memory on phones.
      const waitingForSkin = content.figures.nearCount > 0 && canvas.dataset.detail === 'loading';
      if (frame.capture && capture !== frame.capture.id && !waitingForSkin) {
        capture = frame.capture.id;
        const still = document.createElement('canvas');
        still.width = canvas.width;
        still.height = canvas.height;
        const pen = still.getContext('2d');
        if (!pen) throw new Error('Frame capture unavailable');
        pen.drawImage(canvas,0,0);
        pen.drawImage(overlay,0,0,still.width,still.height);
        frame.capture.done(still);
      }
      if (!initialized) {
        initialized = true;
        // Exclude shader compilation and first paint from the lift duration.
        start = performance.now();
        canvas.dataset.readyMs = (start - mounted).toFixed(1);
        if (source) liftStart = start;
        canvas.dataset.liftMs = source ? 'pending' : '0';
        frame.onReady();
      }
      if (source) request();
      if (liftStart !== undefined && (!source || start !== liftStart)) {
        canvas.dataset.liftMs = (performance.now() - liftStart).toFixed(1);
        liftStart = undefined;
      }
    } catch {
      fail();
    }
  }

  function orbit(dx: number, dy: number) {
    source = null;
    yaw -= dx;
    const target = preset(current(), camera.aspect);
    const eye = current().camera === 'qb';
    tilt = clamp(target.elevation + tilt + dy, radians(eye ? -28 : 8), radians(eye ? 38 : 89.999)) - target.elevation;
    request();
  }
  function dolly(scale: number) {
    source = null;
    zoom = clamp(zoom * scale, .5, current().camera === 'qb' ? 1.35 : 1.85);
    request();
  }
  function down(e: PointerEvent) {
    if (e.button !== 0 || drag) return;
    canvas.setPointerCapture(e.pointerId);
    canvas.style.cursor = 'grabbing';
    drag = { x: e.clientX, y: e.clientY, moved: false, id: e.pointerId };
  }
  function move(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag = { x: e.clientX, y: e.clientY, moved: true, id: e.pointerId };
    orbit(dx * .009, dy * .008);
  }
  function release(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved && e.type === 'pointerup') {
      const r = canvas.getBoundingClientRect();
      const hit = pickHit(hits, { x: e.clientX - r.left, y: e.clientY - r.top });
      if (hit) current().onSelect(hit.id,hit.defender);
    }
    drag = undefined;
    canvas.style.cursor = 'grab';
  }
  function wheel(e: WheelEvent) {
    if (e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    dolly(e.deltaY < 0 ? .90 : 1 / .90);
  }
  function keydown(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    switch (e.key) {
      case 'ArrowLeft': orbit(-.18, 0); break;
      case 'ArrowRight': orbit(.18, 0); break;
      case 'ArrowUp': orbit(0, .13); break;
      case 'ArrowDown': orbit(0, -.13); break;
      case 'Home': reset(); break;
      case '=': case '+': dolly(.9); break;
      case '-': dolly(1 / .9); break;
      default: return;
    }
    e.preventDefault();
    e.stopPropagation();
  }
  const events = new AbortController();
  const options = { signal: events.signal };
  canvas.addEventListener('webglcontextlost', fail, options);
  canvas.addEventListener('pointerdown', down, options);
  canvas.addEventListener('pointermove', move, options);
  canvas.addEventListener('pointerup', release, options);
  canvas.addEventListener('pointercancel', release, options);
  canvas.addEventListener('lostpointercapture', release, options);
  canvas.addEventListener('dblclick', reset, options);
  canvas.addEventListener('wheel', wheel, { ...options, passive: false });
  canvas.addEventListener('keydown', keydown, options);
  const observer = new ResizeObserver(() => {
    // The observer also fires on first subscription, often after the first draw.
    if (width !== container.clientWidth || height !== container.clientHeight) request();
  });
  loadAthletes().catch(() => undefined).then(asset => {
    if (disposed) return;
    kit = asset;
    prepared = true;
    observer.observe(container);
    request();
  });
  return {
    request,
    dispose() {
      disposed = true;
      events.abort();
      observer.disconnect();
      cancelAnimationFrame(frameId);
      lens?.dispose();
      disposeScene(scene);
      if (renderer) {
        const gl = renderer.getContext();
        renderer.dispose();
        if (!gl.isContextLost()) renderer.forceContextLoss();
      }
      canvas.remove();
      overlay.remove();
    },
  };
}

// Changing the button state after onReady should not draw the entire field
// a second time. Keep event handlers current even when the image is unchanged.
export function needsFieldDraw(previous: FieldSceneProps, next: FieldSceneProps) {
  if (previous.time !== next.time) return true;
  const keys = Object.keys({ ...previous, ...next }) as (keyof FieldSceneProps)[];
  return keys.some(key => key !== 'onSelect' && key !== 'onReady' && key !== 'onFailure' &&
    previous[key] !== next[key]);
}

export default function FieldScene(props: FieldSceneProps) {
  const container = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  const instance = useRef<ReturnType<typeof mount> | null>(null);
  useLayoutEffect(() => {
    const previous = latest.current;
    latest.current = props;
    if (previous !== props && needsFieldDraw(previous, props)) instance.current?.request();
  });
  useLayoutEffect(() => {
    if (!container.current) return;
    try {
      instance.current = mount(container.current, () => latest.current);
    } catch {
      latest.current.onFailure();
    }
    return () => {
      instance.current?.dispose();
      instance.current = null;
    };
  }, [props.play.fieldProfileId, props.play.ball.hash]);
  return <div ref={container} data-testid="field-scene" style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }} />;
}
