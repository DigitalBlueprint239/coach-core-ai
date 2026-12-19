// One GLB skin, shared kit buffers and a separate skeleton per player.
// Import the authored weights and inverse binds. The rehearsal owns all motion.
import {
  Bone, BufferGeometry, Color, Float32BufferAttribute, Group, Matrix4, type MeshDepthMaterial, Object3D,
  Quaternion, Skeleton, SkinnedMesh, Sphere, type Texture, Uint16BufferAttribute, Uint32BufferAttribute, Vector3,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { jerseyAtlas } from './jerseyAtlas';
import { gloveControls } from './glove';
import { buildProfile } from './uniform';
import { surfaces, uniformMaterial } from './uniformMaterial';
import modelUrl from './athlete.glb?inline&url';
import { JOINTS, solveBody, type Joint, type BodyFrame, type Pose } from './body';

const blue: Record<string, number> = { Helmet: 0x103f91, Trim: 0x1648a1, Stripe: 0xf5fcff, Jersey: 0xedf2f8, Sleeve: 0xedf2f8, Pants: 0x112d62, Glove: 0x1347a0 };
const red: Record<string, number> = { Helmet: 0xca2532, Trim: 0xfff2df, Stripe: 0x59152d, Jersey: 0xc61a2d, Sleeve: 0xc61a2d, Pants: 0xfff4ea, Sock: 0x75172a, Glove: 0xf53548 };

const ramp = (v:number,lo:number,hi:number) => {
  const t = Math.min(1,Math.max(0,(v-lo)/(hi-lo)));
  return t*t*(3-2*t);
};

// Both authored rigs have a shoulder pivot .305 yd out and 1.428 yd high.
// The upper cloth was nearly fixed to the trunk even when the arm was raised.
// Tailor the rest cage once per loaded asset, before team and body variations.
// Collapse the ring of contrasting trim into a single continuous yoke.
function fitShoulders(positions:number[], normals:number[], weights:number[], indices:number[], slots:number[], shades:number[][], faces:number[]) {
  // The collar uses the same cloth as the shoulder trim. Follow connected
  // triangles from each cap's outside edge to avoid splitting either panel.
  const crown=new Set<string>(), panels:number[]=[];
  const seam = new Map<number,string>();
  for(let t=0;t<faces.length;t+=3) {
    const a=faces[t];
    if(positions[3*a+1]<1.48 || !(slots[a]===surfaces.Trim || slots[a]===surfaces.Pants))continue;
    panels.push(t);
    for(let k=t;k<t+3;k++){
      const j=faces[k]*3, key=positions.slice(j,j+3).join('/');
      seam.set(faces[k],key);
      if(Math.abs(positions[j])>.2)crown.add(key);
    }
  }
  let previousSize=0;
  while(crown.size!==previousSize){
    previousSize=crown.size;
    for(const t of panels) {
      const a=seam.get(faces[t])!,b=seam.get(faces[t+1])!,c=seam.get(faces[t+2])!;
      if(crown.has(a)||crown.has(b)||crown.has(c))crown.add(a).add(b).add(c);
    }
  }
  const colors = [blue, red].map(team=>new Color(team.Sleeve));
  const chest = JOINTS.indexOf('Torso');
  const n = new Vector3();
  for (let i=0; i<slots.length; i++) {
    const j=i*3, y=positions[j+1];
    if(y<1.2||y>1.56) continue;
    const x=positions[j], z=positions[j+2], w=Math.abs(x), sign=Math.sign(x);
    const humerus=JOINTS.indexOf(sign<0?'ArmL':'ArmR');
    const band = (slots[i]===surfaces.Trim||slots[i]===surfaces.Pants) &&
      (y>1.48 ? crown.has(seam.get(i)!) : indices[i*4]===humerus && y<1.28);
    if(slots[i]!==surfaces.Sleeve&&!band)continue;
    if(band&&y>1.48){
      for(const [side,c] of colors.entries())c.toArray(shades[side],j);
      slots[i]=surfaces.Sleeve;
    }
    // Keep the sleeve opening outside the bicep. Pull the lower pad close
    // to the shoulder, with a gradual slope away from the neckline.
    const lower=ramp(y,1.22,1.32)*(1-ramp(y,1.35,1.48));
    const outer=ramp(w,.238,.409);
    const lift=ramp(y,1.306,1.485);
    const taper=.042+.073*lower;
    positions[j]=sign*(w-(w-.305)*taper-outer*(.013*lower+.018*lift));
    positions[j+1]-=.037*outer*lift;
    positions[j+2]=z*(1-.085*lower-.041*lift);
    n.fromArray(normals,j);
    n.x= n.x/(1-taper)+.29*sign*n.y*lift*outer;
    n.z/=1-.085*lower-.041*lift;
    n.normalize().toArray(normals,j);
    // Let the outer flange ride with the humerus. Keep the shoulder seam
    // anchored to the torso and identical weights on duplicated UV vertices.
    if(y<=1.268||y>=1.53)continue;
    const follow=1-ramp(y,1.265,1.446+.065*outer);
    indices[4*i]=chest;
    indices[4*i+1]=humerus;
    weights[4*i]=1-follow;
    weights[4*i+1]=follow;
  }
}

function isSkin(obj: Object3D): obj is SkinnedMesh<BufferGeometry, import('three').MeshStandardMaterial> {
  if (!(obj as SkinnedMesh).isSkinnedMesh) return false;
  const material = (obj as SkinnedMesh).material;
  return !Array.isArray(material) && 'color' in material;
}

async function decode(url = modelUrl) {
  const bytes = url.startsWith('data:')
    ? Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), c => c.charCodeAt(0)).buffer
    : await fetch(url).then(r => {
      if (!r.ok) throw new Error('Player asset unavailable');
      return r.arrayBuffer();
    });
  const { scene } = await new GLTFLoader().parseAsync(bytes, '');
  return unpackAthlete(scene);
}

export function unpackAthlete(scene: Object3D) {
  scene.updateMatrixWorld(true);
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = [], weights: number[] = [];
  const shades = [[], []] as number[][], faces: number[] = [], surfaceIDs: number[] = [];
  const cavity: number[] = [], digits: number[] = [];
  const meshes: SkinnedMesh<BufferGeometry, import('three').MeshStandardMaterial>[] = [];
  scene.traverse(obj => { if (isSkin(obj)) meshes.push(obj); });
  if (!meshes.length) throw new Error('No skinned athlete in GLB');
  const skeleton = meshes[0].skeleton;
  const layout = JOINTS.map(name => {
    const index = skeleton.bones.findIndex(b => b.name === name);
    if (index < 0) throw new Error('Missing joint in player rig');
    const parent = JOINTS.findIndex(key => key === skeleton.bones[index].parent?.name);
    const inverse = skeleton.boneInverses[index].clone();
    const bind = inverse.clone().invert();
    const rest = new Quaternion().setFromRotationMatrix(bind).normalize();
    if (parent >= JOINTS.indexOf(name) || (name !== 'Pelvis' && parent < 0)) throw new Error('Unexpected bone hierarchy');
    return { name, parent, inverse, rest };
  });
  for (const obj of meshes) {
    const g = obj.geometry;
    const uv = g.attributes.uv;
    const map = obj.skeleton.bones.map(b => JOINTS.indexOf(b.name as Joint));
    const n = g.attributes.position.count;
    const offset = positions.length / 3;
    const surface = surfaces[obj.material.name] ?? 0;
    for (let i = 0; i < (g.index?.count ?? n); i++) faces.push(offset + (g.index?.getX(i) ?? i));
    const point = new Vector3();
    for (let i = 0; i < n; i++) {
      surfaceIDs.push(surface);
      const digit = g.attributes._digit?.getX(i) ?? 0;
      if (!Number.isInteger(digit) || digit < 0 || digit > 10) throw new Error('Invalid glove panel');
      digits.push(digit);
      // Blender stores local ambient occlusion separately from the team palette.
      const ao = g.attributes.color?.getX(i);
      cavity.push(Number.isFinite(ao) ? Math.max(.1, Math.min(1, ao)) : 1);
      point.fromBufferAttribute(g.attributes.position, i).applyMatrix4(obj.matrixWorld);
      positions.push(point.x, point.y, point.z);
      // TEXCOORD_0 is already in glTF orientation. Keep UV splits and repeats.
      // Older rigs lack UVs and use a one-yard bind-space projection instead.
      const u = uv?.getX(i), v = uv?.getY(i);
      if (Number.isFinite(u) && Number.isFinite(v)) uvs.push(u,v);
      else uvs.push(.5 + point.x + .52*point.z, 1 - point.y);
      point.fromBufferAttribute(g.attributes.normal, i).transformDirection(obj.matrixWorld);
      normals.push(point.x, point.y, point.z);
      for (let k = 0; k < 4; k++) {
        const weight = g.attributes.skinWeight.getComponent(i,k);
        const bone = map[g.attributes.skinIndex.getComponent(i,k)];
        if (weight > 0 && !(bone >= 0)) throw new Error('Unknown joint influence');
        indices.push(weight > 0 ? bone : 0);
        weights.push(weight);
      }
    }
    for (const [i, palette] of [blue, red].entries()) {
      const override = palette[obj.material.name];
      const c = override === undefined ? obj.material.color : new Color(override);
      for (let j = 0; j < n; j++) shades[i].push(c.r, c.g, c.b);
    }
    g.dispose();
    obj.material.dispose();
    obj.skeleton.dispose();
  }
  fitShoulders(positions,normals,weights,indices,surfaceIDs,shades,faces);
  // Seat both the skin and the compression wrap on the same elbow hinge.
  // The two stock layers used to alternate on top at the rolled edge.
  for(let i=0;i<surfaceIDs.length;i++){
    const j=i*3,x=positions[j],y=positions[j+1],z=positions[j+2];
    const slot=surfaceIDs[i];
    if(y<.96||y>1.15||!/^(Arm|Forearm)/.test(JOINTS[indices[4*i]]))continue;
    const weight=ramp(y,.96,1.027)*(1-ramp(y,1.067,1.15));
    const delta=weight*(slot===surfaces.Skin?-.095:.073);
    positions[j]+=delta*(x-Math.sign(x)*.305);
    positions[j+2]+=delta*z;
  }
  // The eye camera sits inside the helmet. Keep both animated arms in the
  // shot without drawing the back of the visor over the lens.
  const arms: number[] = [];
  const isArm = (i: number) => {
    // A raised pad is attached at the torso and would fold across the lens.
    if (surfaceIDs[i]===surfaces.Sleeve) return positions[i*3+1]<1.454;
    for (let k = i*4; k < i*4+4; k++) {
      if (weights[k] > 0 && /^(Arm|Forearm|Wrist|Fingers)/.test(layout[indices[k]].name)) return true;
    }
    return false;
  };
  for (let n = 0; n < faces.length; n += 3) {
    if (isArm(faces[n]) && isArm(faces[n+1]) && isArm(faces[n+2])) arms.push(faces[n],faces[n+1],faces[n+2]);
  }
  return { layout, positions, normals, uvs, indices, weights, shades, faces, arms, surfaceIDs, cavity, digits };
}
let source: ReturnType<typeof decode> | undefined;
export function loadAthletes() {
  source ??= decode().catch(e => { source = undefined; throw e; });
  return source;
}

export type AthleteData = Awaited<ReturnType<typeof decode>>;
let detail: Promise<AthleteData> | undefined;
async function readCloseAsset() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const asset = import('./athlete-detail.glb?url').then(m => decode(m.default));
    return await Promise.race([asset, new Promise<never>((_,reject) => {
      timer = setTimeout(() => reject(new Error('Close camera asset timed out')), 8000);
    })]);
  } finally {
    clearTimeout(timer);
  }
}
export function loadDetail() {
  // Keep the high-resolution GLB out of the opening field and the 2D editor.
  detail ??= readCloseAsset()
    .catch(e => { detail = undefined; throw e; });
  return detail;
}

export function makeAthletes(group: Group, data: AthleteData, depth: MeshDepthMaterial, fabric?: Texture, atlas = jerseyAtlas()) {
  const scale = new Vector3(1,1,1), turn = new Quaternion(), inverse = new Matrix4();
  const transforms = JOINTS.map(() => new Matrix4());
  const position = new Float32BufferAttribute(data.positions,3);
  const normal = new Float32BufferAttribute(data.normals,3);
  const uv = new Float32BufferAttribute(data.uvs,2);
  const surface = new Float32BufferAttribute(data.surfaceIDs,1);
  const cavity = new Float32BufferAttribute(data.cavity,1);
  const skinWeight = new Float32BufferAttribute(data.weights,4);
  const skinIndex = new Uint16BufferAttribute(data.indices,4);
  const faces = position.count >= 65535 ? new Uint32BufferAttribute(data.faces,1) : new Uint16BufferAttribute(data.faces,1);
  const colors = data.shades.map(shade => new Float32BufferAttribute(shade,3));
  // Vary the cut of the padded jersey and trousers around stable joints.
  // Reach targets, body roots, helmets, gloves and foot contacts are untouched.
  function profile(size: number) {
    const attribute = position.clone();
    for (let i = 0; i < attribute.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      let dx = 0, dz = 0;
      for (let k = 0; k < 4; k++) {
        const weight = skinWeight.getComponent(i,k);
        if (weight === 0) continue;
        const bone = JOINTS[skinIndex.getComponent(i,k)];
        const center = Math.sign(x) * (bone.startsWith('Thigh') ? .145 : bone.startsWith('Arm') ? .305 : 0);
        const bulk = /^(Pelvis|Torso)$/.test(bone) ? .123 :
          bone.startsWith('Thigh') || bone.startsWith('Arm') ? .14 : 0;
        dx += weight * bulk * (x-center);
        dz += weight * bulk * z;
      }
      // Broader linemen carry more mass through the trunk and legs.
      // Taper the extra pad width toward the neck instead of ballooning
      // the shoulders and sleeve tops. Preserve every skeleton anchor.
      const taper = size > 0 ? Math.min(1, Math.max(0, (y - 1.17) / .22)) : 0;
      attribute.setXYZ(i, x + size*dx*(1-.79*taper), y, z + size*dz*(1-.61*taper));
    }
    return attribute;
  }
  const builds = { regular: position, line: profile(1.16), light: profile(-.74) };
  const gloves = gloveControls(data,skinIndex,skinWeight);
  const rig = [...data.layout, ...(gloves?.controls ?? [])];
  function create(geometry: BufferGeometry, firstPerson: boolean) {
    const { material, dress } = uniformMaterial(atlas, firstPerson, fabric);
    const mesh = new SkinnedMesh(geometry,material);
    const bones = rig.map(b => {
      const bone = new Bone();
      bone.name = b.name;
      bone.matrixAutoUpdate = false;
      return bone;
    });
    rig.forEach(({parent},i) => (parent < 0 ? mesh : bones[parent]).add(bones[i]));
    mesh.bind(new Skeleton(bones, rig.map(b => b.inverse)), new Matrix4());
    // Three sorts even uncullable meshes by their local bounding sphere.
    // Use the torso as the sort center instead of skinning every vertex on
    // the CPU at first paint. Field selection uses projected player markers.
    mesh.boundingSphere = new Sphere(new Vector3(0, .95, 0), 3);
    mesh.frustumCulled = false;
    mesh.castShadow = !firstPerson;
    mesh.receiveShadow = !firstPerson;
    mesh.customDepthMaterial = depth;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    return { mesh, dress };
  }
  function suit(attack: boolean, build: keyof typeof builds, eye = false) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position',builds[build]);
    geometry.setAttribute('normal',normal);
    geometry.setAttribute('uv',uv);
    geometry.setAttribute('surfaceType',surface);
    geometry.setAttribute('cavity',cavity);
    geometry.setAttribute('skinWeight',skinWeight);
    geometry.setAttribute('skinIndex',skinIndex);
    geometry.setAttribute('color',colors[attack ? 0 : 1]);
    geometry.setIndex(eye ? data.arms : faces);
    return { geometry, count: 0, players: [] as ReturnType<typeof create>[] };
  }
  const outfits = [true,false].map(attack => ({
    regular: suit(attack,'regular'), light: suit(attack,'light'), line: suit(attack,'line'),
  }));
  const firstPerson = suit(true,'regular',true);
  const suits = [firstPerson,...outfits.flatMap(group => Object.values(group))];
  function pose(base: Matrix4, frame: BodyFrame | {role:string; attack:boolean; joints:Pose}, eye = false) {
    const style = eye ? firstPerson : outfits[frame.attack ? 0 : 1][buildProfile(frame.role)];
    const instance = style.players[style.count++] ?? create(style.geometry,eye);
    if (style.count > style.players.length) style.players.push(instance);
    instance.dress(frame.role,frame.attack);
    const player = instance.mesh;
    player.visible = true;
    player.matrix.copy(base);
    player.matrixWorldNeedsUpdate = true;
    const joints = 'joints' in frame ? frame.joints : solveBody(frame);
    // Convert each desired player-space orientation to parent space with the Blender bind basis.
    for (let i = 0; i < data.layout.length; i++) {
      const { name, parent, rest } = data.layout[i];
      const j = joints[name];
      const bone = player.skeleton.bones[i];
      const matrix = transforms[i].compose(j.at,turn.multiplyQuaternions(j.q, rest),scale);
      if (parent < 0) bone.matrix.copy(matrix);
      else bone.matrix.multiplyMatrices(inverse.copy(transforms[parent]).invert(), matrix);
      bone.matrixWorldNeedsUpdate = true;
    }
    gloves?.poseFingers(player.skeleton.bones,joints);
  }
  function reset() { for (const s of suits) s.count = 0; }
  function finish() {
    for (const s of suits) for (let i = s.count; i < s.players.length; i++) s.players[i].mesh.visible = false;
  }
  return { pose, reset, finish, fingerControls: gloves?.controls.length ?? 0 };
}
