import {
  BackSide, BoxGeometry, CanvasTexture, Color, CylinderGeometry, DirectionalLight, DoubleSide, Fog, Group,
  HemisphereLight, InstancedMesh, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, PlaneGeometry,
  RepeatWrapping, Scene, ShaderMaterial, SphereGeometry, SRGBColorSpace,
} from 'three';
import type { Frame } from './space';

// Synthetic practice ground. Build the environment once on mount. No external
// imagery, simulation clock, per-frame texture changes or viewer data.
export function seeded(seed: number) {
  return () => {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function paint(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d');
  if (!c) throw new Error('Could not draw practice ground');
  draw(c);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// Far sky in linear light. Keep the sun and the athlete shadows aligned.
// Rendering after opaque objects lets the depth test reject hidden pixels.
function makeSky(sun: DirectionalLight) {
  const sky = new Mesh(new SphereGeometry(470, 32, 20), new ShaderMaterial({
    side: BackSide, depthWrite: false,
    uniforms: { sun: { value: sun.position.clone().normalize() } },
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        mat4 view = viewMatrix;
        view[3].xyz = vec3(0.);
        gl_Position = projectionMatrix * view * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform vec3 sun;
      varying vec3 direction;
      float noise(vec2 p) {
        vec2 q = floor(p), d = smoothstep(0., 1., fract(p));
        vec4 v = dot(q,vec2(41.,71.)) + vec4(0.,41.,71.,112.);
        vec4 n = fract(sin(v)*32768.);
        return mix(mix(n.x,n.y,d.x),mix(n.z,n.w,d.x),d.y);
      }
      void main() {
        vec3 dir = normalize(direction);
        float alt = max(.0,dir.y);
        float facing = max(.0,dot(dir,sun));
        vec3 horizon = mix(vec3(.68,.81,.9),vec3(1.,.83,.59),pow(facing,3.));
        vec3 blue = mix(horizon,vec3(.043,.248,.54),smoothstep(.0,.85,sqrt(alt)));
        vec2 p = (dir.xz / (alt+.06)) * vec2(1.6, 2.9);
        float cloud = noise(p) * .5 + noise(p*2.16) * .25 + noise(p*4.52) * .15 + noise(p*9.37) * .1;
        float cover = smoothstep(.46,.74,cloud) * smoothstep(.03,.22,alt);
        vec3 color = mix(blue,vec3(1.,.98,.93),cover*.67);
        color += vec3(.94,.76,.52) * (.65*pow(facing,32.) + .9*pow(facing,260.) + smoothstep(.99992,.99999,facing));
        gl_FragColor = vec4(color,1.);
        #include <colorspace_fragment>
      }`,
  }));
  sky.frustumCulled = false;
  sky.renderOrder = 10;
  return sky;
}

// Numbered aprons, endlines and the tree belt are scenic, never barriers.
// Keep even unusually long or off-field custom routes visible in their entirety.
export function sightlines(frame: Frame, center: number) {
  const points = [...frame.play.players.map(p => p.at),
    ...(frame.play.defense?.defenders.map(p => p.at) ?? []), ...Object.values(frame.paths).flat()];
  const x = points.map(p => p.x - center), z = points.map(p => -p.y);
  return {
    left: x.every(t => t > -27),
    right: x.every(t => t < 27),
    upfield: z.every(t => t > -58),
    downfield: z.every(t => t < 58),
    surround: points.every(p => Math.hypot(p.x - center,p.y) < 105),
  };
}

const smallScreen = () => globalThis.innerWidth < 760;

export function lightField(scene: Scene) {
  const sky = new Color(0xb7ccda);
  scene.background = sky;
  const haze = new Fog(sky, 18, 133);
  scene.fog = haze;
  const sun = new DirectionalLight(0xffebcc, 2.32);
  sun.position.set(-15, 21, -14);
  sun.castShadow = true;
  const size = smallScreen() ? 1024 : 2048;
  sun.shadow.mapSize.set(size,size);
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: .1, far: 69 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -.00022;
  sun.shadow.normalBias = .012;
  sun.shadow.radius = 1.42;
  const rim = new DirectionalLight(0xbddcff, .72);
  rim.position.set(7,3,3);
  const canopy = makeSky(sun);
  const slate = new Color(0x081d32);
  scene.add(new HemisphereLight(0xd8edff, 0xa3b8ae, 1.48), sun, rim, canopy);
  // A zoomed out sideline camera may be behind the grandstand. Cull only
  // the foreground fixtures on that side, never a participant or route.
  let ground: Object3D | undefined;
  let lastPlay: Frame['play'] | undefined;
  let lastPaths: Frame['paths'] | undefined;
  let clear = { left: true, right: true, upfield: true, downfield: true, surround: true };
  scene.onBeforeRender = (_renderer, _scene, camera) => {
    if (!ground) return;
    const x = camera.position.x - ground.position.x;
    const z = camera.position.z;
    for (const side of ground.children) {
      if (side.name === 'Sideline') side.visible = side.position.x > 0 ? clear.right && x < 27 : clear.left && x > -27;
      if (side.name === 'Endline') side.visible = side.position.z > 0 ? clear.downfield && z < 58 : clear.upfield && z > -58;
      if (side.name === 'TreeLine') side.visible = clear.surround;
    }
  };
  return (distance: number, frame?: Frame, tactical = false) => {
    // The instanced contact shadows remain. A tactical frame skips the
    // second mesh pass needed for long directional shadows on the grass.
    sun.castShadow = !tactical;
    canopy.visible = !tactical;
    scene.background = tactical ? slate : sky;
    haze.color.copy(tactical ? slate : sky);
    ground ??= scene.getObjectByName('CoachCoreVenue');
    if (ground && frame && (frame.play !== lastPlay || frame.paths !== lastPaths)) {
      clear = sightlines(frame,ground.position.x);
      lastPlay = frame.play;
      lastPaths = frame.paths;
    }
    haze.near = distance + 9;
    haze.far = distance + 175;
  };
}

// Bake a layered tree line once. Sparse evergreen silhouettes rise above
// rounded crowns and a mottled understorey, with a seamless horizontal wrap.
function trees() {
  const rng = seeded(493);
  const map = paint(2048,384,c => {
    for (let layer = 0; layer < 3; layer++) {
      const dark = ['#4d676a','#284e48','#1e4034'][layer];
      const light = ['#849790','#64864b','#527342'][layer];
      for (let i = 0; i < 83; i++) {
        const x = i * 2048 / 83;
        const y = 116 + 58 * layer + 37 * Math.cos(i * Math.PI*4 / 83 + layer) + 48 * rng();
        const size = 28 + rng() * 40;
        const offsets = x < 105 ? [0,2048] : x > 1943 ? [0,-2048] : [0];
        const fir = rng() < .25;
        const crown = c.createLinearGradient(0,y-size,0,y+size);
        crown.addColorStop(0,light);
        crown.addColorStop(1,dark);
        c.fillStyle = dark;
        for (const d of offsets) c.fillRect(x + d - size * .5, y + size, size, 384 - y);
        if (fir) {
          c.fillStyle = crown;
          for (const d of offsets) {
            c.beginPath();
            c.moveTo(x+d,y-1.47*size);
            for (const s of [-1,1]) {
              for (let j=0; j<21; j++) {
                const u = s < 0 ? j : 20-j;
                c.lineTo(x+d+s*size*(.045 + u*.024), y+size*(u*.134-1.35));
                c.lineTo(x+d+s*size*(.02 + u*.018), y+size*(u*.134-1.35-s*.07));
              }
            }
            c.fill();
          }
        } else {
          for (let j = 0; j < 12; j++) {
            const a = rng()*Math.PI*2, r = rng()*size*.68;
            const ox = Math.cos(a)*r, oy = Math.sin(a)*r + size*.26;
            const radius = size*(.27+rng()*.29);
            c.fillStyle = crown;
            for (const d of offsets) {
              c.beginPath();
              c.arc(x+ox+d,y+oy,radius,0,Math.PI*2);
              c.fill();
            }
            c.fillStyle = j%2 ? light : dark;
            for (let k=0;k<23;k++) {
              const u = k*.279, v = radius*(.9+.29*rng());
              const tx = x+ox+v*Math.cos(u), ty = y+oy+v*Math.sin(u);
              for (const d of offsets) c.fillRect(tx+d,ty,1+rng()*3,1+rng()*3);
            }
          }
        }
      }
    }
    const shade = c.createLinearGradient(0,265,0,384);
    shade.addColorStop(0,'rgba(0,8,19,0)');
    shade.addColorStop(1,'rgba(0,8,19,.58)');
    c.fillStyle = shade;
    c.fillRect(0,265,2048,119);
    const image = c.getImageData(0,0,2048,384);
    for (let i = 0; i < image.data.length; i += 4) {
      const n = rng()*43-21;
      for (let j=0;j<3;j++) image.data[i+j]+=n;
    }
    c.putImageData(image,0,0);
  });
  map.wrapS = RepeatWrapping;
  map.repeat.x = 5;
  const belt = new Mesh(new CylinderGeometry(108,108,25,80,1,true),new MeshBasicMaterial({map,side:BackSide,alphaTest:.46}));
  belt.name = 'TreeLine';
  belt.position.y = 12;
  return belt;
}

function runningTrack() {
  const scale = smallScreen() ? 6.4 : 10.4;
  const map = paint(100*scale,160*scale,c => {
    c.scale(scale,scale);
    c.translate(50,80);
    c.fillStyle = '#32634b';
    c.fillRect(-50,-80,100,160);
    function oval(r: number) {
      c.beginPath();
      c.arc(0,-39,r,Math.PI,Math.PI*2);
      c.arc(0,39,r,0,Math.PI);
      c.closePath();
    }
    c.fillStyle = '#975349';
    oval(40);
    c.fill();
    c.fillStyle = '#386b4f';
    oval(32);
    c.fill();
    c.strokeStyle = '#e5c4ab';
    c.lineWidth = .068;
    for (let i = 0; i <= 6; i++) {
      oval(32 + 8*i/6);
      c.stroke();
    }
    for (const s of [-1,1]) {
      for (let i = 0; i < 6; i++) {
        c.fillStyle = '#ebd3c5';
        c.fillRect(s*(32 + i*8/6), 33 - i*2.9, s*8/6,.15);
      }
      c.fillStyle = '#20364366';
      c.fillRect(s*39,-42,s*8,84);
    }
  });
  const track = new Mesh(new PlaneGeometry(100,160),new MeshBasicMaterial({ map }));
  track.rotation.x = -Math.PI / 2;
  track.position.y = -.038;
  return track;
}

// Merge repeated basic forms by material. All parts remain within their
// sideline or end-line group so that low cameras can see through the near side.
function fixtures(group: Group) {
  const block = new BoxGeometry();
  const tube = new CylinderGeometry(1,1,1,10);
  const transform = new Object3D();
  type Item = { color: number; x: number; y: number; z: number; w: number; h: number; d: number; pitch: number; roll: number };
  const blocks: Item[] = [], tubes: Item[] = [], lamps: Item[] = [];
  function box(color: number, x: number, y: number, z: number, w: number, h: number, d: number, roll = 0, pitch = 0, unlit = false) {
    (unlit ? lamps : blocks).push({ color,x,y,z,w,h,d,pitch,roll });
  }
  function pole(color: number, x: number, y: number, z: number, radius: number, h: number, pitch = 0) {
    tubes.push({ color,x,y,z,w:radius,h,d:radius,pitch,roll:0 });
  }
  function mount() {
    for (const list of [blocks,tubes,lamps]) {
      if (!list.length) continue;
      const material = list === lamps ? new MeshBasicMaterial() : new MeshLambertMaterial({emissive:0x060504});
      const objects = new InstancedMesh(list === tubes ? tube : block,material,list.length);
      const pigment = new Color();
      list.forEach(({ color,x,y,z,w,h,d,pitch,roll }, i) => {
        transform.position.set(x,y,z);
        transform.rotation.set(pitch,0,roll);
        transform.scale.set(w,h,d);
        transform.updateMatrix();
        objects.setMatrixAt(i,transform.matrix);
        objects.setColorAt(i,pigment.setHex(color));
      });
      group.add(objects);
    }
  }
  return { box,pole,mount };
}

function grandstand(side: number, halfWidth: number) {
  const group = new Group();
  group.name = 'Sideline';
  group.position.x = 31 * side;
  group.rotation.y = side > 0 ? 0 : Math.PI;
  const { box,pole,mount } = fixtures(group);
  const blue = 0x15334e, steel = 0x879ba7, aluminum = 0xcecfd1, dark = 0x17293b;
  const rows = side < 0 ? 15 : 11;
  const paint = side < 0 ? 0x32598a : 0x596c81;
  const top = rows * .46;
  const rear = 10 + rows * .85;
  box(blue,9.8,.72,0,.58,1.54,81);
  box(steel,9.45,1.5,0,.18,.16,81);
  for (let i = 0; i < rows; i++) {
    const h = 1.57 + i*.46;
    const x = 10.3 + i*.85;
    box(dark,x,(h-.13)/2,0,.86,h-.13,80);
    box(steel,x,h-.06,0,.86,.12,80);
    // Aisles separate the bench runs. Reflected light catches each rolled lip.
    for (let section = -3.5; section <= 3.5; section++) {
      const z = section * 10;
      box(i % 6 < 4 ? paint : blue,x,h+.18,z,.65,.34,8.6);
      box(i % 6 < 4 ? aluminum : steel,x-.22,h+.39,z,.41,.08,8.6);
      box(steel,x+.21,h+.44,z,.086,.27,8.6);
    }
  }
  for (let aisle = -4; aisle <= 4; aisle++) {
    const z = 10 * aisle;
    box(aluminum,10.05 + rows*.425,2.18 + top/2,z,Math.hypot(rows*.85,top),.063,.08, Math.atan2(.46,.85));
    for (let step = 0; step < rows; step += 3) {
      box(steel,10.05+step*.85,1.86+step*.46,z,.08,.8,.08);
    }
    box(blue,rear + .1,2 + top,z,.14,2.7,.15);
    box(steel,9.36,1.91,z,.1,.81,.1);
  }
  box(steel,9.36,2.32,0,.14,.09,80);
  box(blue,rear,3.22 + top,0,.14,.09,80);
  box(blue,rear,2.65 + top,0,.14,.09,80);

  // Home press box, tinted panes and a cantilevered sun shade.
  if (side < 0) {
    box(blue,rear+2,top+3.9,0,5,4.7,28);
    box(dark,rear-.59,top+4.32,0,.2,2.16,27.5);
    for (let pane=-6; pane <= 6; pane++) {
      box(0x466879,rear-.71,top+4.32,pane*2,.1,1.94,1.87);
      box(0x698696,rear-.78,top+4.75,pane*2,.06,.64,1.87);
    }
    box(aluminum,rear+.52,top+6.2,0,9.3,.32,29.1);
    box(dark,rear+.52,top+5.96,0,9.3,.12,29.1);
    box(0xefa155,rear-4.14,top+6.22,0,.07,.14,29.1);
    for (const z of [-12,0,12]) {
      pole(steel,rear+1,top+7.7,z,.06,3.2);
      box(paint,rear+1,top+8.65,z+.76,.06,.96,1.5);
    }
  }

  for (const s of [-1,1]) {
    // Floodlights in the corners. Box bank faces the playing surface.
    const z = 42*s;
    pole(steel,10.3,10.8,z,.19,21.6);
    box(dark,10.3,20.4,z,.38,2.35,5.8);
    for (let row = 0; row < 3; row++) {
      for (let j=-3; j<=3; j++) {
        box(aluminum,10,19.69+row*.71,z+j*.81,.35,.61,.69);
        box(0xffefd3,9.78,19.69+row*.71,z+j*.81,.12,.49,.54,0,0,true);
      }
    }
    box(dark,10,18.88,z,1,.14,6.2);
    // Open team bench plus practice equipment on the grass apron.
    const bx = halfWidth - 31 + 3.26, bz = s*12;
    box(aluminum,bx,.56,bz,.58,.14,7.4);
    box(blue,bx+.35,.91,bz,.11,.72,7.4,-.13);
    for (const k of [-3,0,3]) box(dark,bx,.26,bz+k,.58,.5,.12);
    box(0x1b364c,bx,.41,bz-5.7,1,.87,1.78);
    for (const k of [-.4,.4]) {
      pole(0xf88027,bx,1.23,bz-5.7+k,.32,.78);
      pole(0xf5f2e5,bx,1.64,bz-5.7+k,.34,.09);
    }
    for (let k = 0; k < 3; k++) {
      const zPad = s * (22 + k*1.9);
      pole(paint,bx,1.02,zPad,.29,1.46);
      pole(blue,bx,.25,zPad,.54,.45);
      pole(aluminum,bx,1.28,zPad,.296,.08);
    }
  }
  // Perimeter fence beyond the seating.
  box(blue,12.2,.84,0,.14,1.68,118);
  box(steel,12.2,1.73,0,.19,.1,118);
  for (let z=-58; z<=58; z+=4) pole(steel,12,1,z,.074,2.1);
  mount();
  return group;
}

function endline(side: number, halfWidth: number) {
  const group = new Group();
  group.name = 'Endline';
  group.position.z = 60 * side;
  group.rotation.y = side < 0 ? 0 : Math.PI;
  const { box,pole,mount } = fixtures(group);
  const post = 0xffcf26, steel = 0x98acb3;
  pole(0x16426b,0,1.02,-1.45,.29,2.06);
  pole(post,0,2.63,-1.45,.12,1.34);
  pole(post,0,3.28,-.75,.12,1.46,Math.PI/2);
  pole(post,0,3.33,0,.084,7.84,Math.PI/2);
  for (const sign of [-1,1]) {
    pole(post,sign*3.92,6.72,0,.066,6.85);
    box(0xfd6637,sign*3.92,10.17,-.29,.04,.18,.58,0,-.12);
    for (const z of [0,10]) box(0xfe692b,sign*halfWidth,.27,z,.14,.54,.14);
  }
  box(0x152f4e,0,.88,-20,85,1.86,.3);
  box(steel,0,1.87,-20,85,.12,.32);
  for (let x=-42; x<=42; x+=4) pole(steel,x,1,-19.8,.08,2.2);
  // Flat venue sign, no fictional score, clock, opponent or statistics.
  const sign = paint(1024,240,c => {
    c.fillStyle='#102a42';
    c.fillRect(0,0,1024,240);
    c.strokeStyle='#54768e';
    c.lineWidth=6;
    c.strokeRect(8,8,1008,224);
    c.fillStyle='#ffb066';
    for (const x of [70,854]) for(let i=0;i<3;i++) c.fillRect(x+7*i,90+i*25,91-i*14,12);
    c.textBaseline='middle';
    c.textAlign='center';
    c.font='900 94px Arial';
    c.fillStyle='#f4f5ec';
    c.fillText('COACH CORE AI',512,126,680);
  });
  const panel = new Mesh(new PlaneGeometry(16,3.75),new MeshBasicMaterial({map:sign,side:DoubleSide}));
  panel.position.set(16,6.4,-20.1);
  group.add(panel);
  box(0x172f46,16,6.4,-20.42,16.3,4,.55);
  for (const p of [10,22]) pole(steel,p,2.8,-20,.19,5.6);
  mount();
  return group;
}

export function addVenue(group: Group, width: number) {
  group.name = 'CoachCoreVenue';
  group.add(trees(),runningTrack());
  const lawn = new Mesh(new PlaneGeometry(520,520),new MeshBasicMaterial({color:0x2d5944}));
  lawn.rotation.x = -Math.PI / 2;
  lawn.position.y = -.11;
  group.add(lawn);
  for (const side of [-1,1]) group.add(grandstand(side,width/2),endline(side,width/2));
}
