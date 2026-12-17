import {
  BufferGeometry, DataTexture, Float32BufferAttribute, Group, LinearFilter, LinearMipmapLinearFilter,
  Mesh, type MeshDepthMaterial, MeshPhongMaterial, RepeatWrapping, SphereGeometry, SRGBColorSpace,
} from 'three';
import { ZONE_CLOCK } from '../../../../football-core/runGame';

// Keep the shell aligned with the glove solver. The local long axis is Z.
const radius = .099, halfLength = .161;
const lacePitch = .012;
const clamp = (n:number) => Math.max(0,Math.min(1,n));

// Rotate one turn along the snap, then present the panel toward the QB as
// he opens the pocket. YXZ in figures.ts applies this roll in ball space.
export function footballRoll(time:number, side:number) {
  const {receive,mesh} = ZONE_CLOCK;
  const ease = (t:number) => { const s = clamp(t); return s*s*(3-2*s); };
  const snap = ease((time-.018)/(receive-.018));
  return (Math.PI*2+.28)*(snap-1) - side*1.17*ease((time-receive)/(mesh-receive));
}

// A single mipmapped SRGB albedo carries pebbling, four panel seams, lace
// impressions and the two painted half stripes. No extra shader or sampler.
function leatherMap() {
  const width = 512, height = 256;
  const pixels = new Uint8Array(width*height*4);
  let seed = 0x451c;
  const random = () => {
    seed = (Math.imul(1664525,seed)+1013904223) >>> 0;
    return seed/4294967296;
  };
  const columns = width/4, rows = 80;
  const grain = Float32Array.from({ length:columns*rows },random);
  for (let y=0;y<height;y++) {
    const latitude = Math.PI*((y+.5)/height-.5);
    const z = halfLength*Math.sin(latitude);
    const pixelWidth = 2*Math.PI*radius*Math.cos(latitude)/width;
    const stripe = clamp((.0105-Math.abs(Math.abs(z)-.093))/.0018);
    const row = (y+.5)*rows/height;
    const stagger = Math.floor(row)%2*2;
    const start = Math.floor(row)*columns;
    const along = row%1-.5;
    const cross = Math.abs(Math.abs(z)%lacePitch-lacePitch/2);
    const seamSpacing = width/4;
    for (let x=0;x<width;x++) {
      // Four texels per pebble. Power-of-two wrap across the UV seam.
      const sample = (x+stagger)&(width-1);
      const cell = grain[start+(sample>>2)]-.5;
      const across = ((sample&3)-1.5)/4+cell*.15;
      const dome = clamp(1-3.8*(across*across+along*along));
      const relief = .78 + dome*(.46+.42*along-.26*across) + cell*.15 + (random()-.5)*.08;
      const band = x>=width/2 ? stripe : 0;
      const panel = (x+seamSpacing/2)&(seamSpacing-1);
      const seam = Math.abs(panel+.5-seamSpacing/2)*pixelWidth;
      const groove = .49+.51*clamp(seam/.0023)+.09*clamp(1-Math.abs(seam-.003)/.0015);
      const lateral = Math.abs(x+.5-width*.75)*pixelWidth;
      const shadow = Math.abs(z)<.053 ? Math.max(
        clamp((.015-lateral)/.009),
        clamp((.025-lateral)/.005)*clamp((.006-cross)/.003),
      ) : 0;
      const shade = groove*(1-.48*shadow);
      const leather = (1-band)*relief*shade, paint = band*(.81+.19*relief)*shade;
      const i = 4*(y*width+x);
      pixels[i]   = Math.min(255,144*leather+246*paint);
      pixels[i+1] = Math.min(255, 57*leather+235*paint);
      pixels[i+2] = Math.min(255, 33*leather+211*paint);
      pixels[i+3] = 255;
    }
  }
  const map = new DataTexture(pixels,width,height);
  map.colorSpace = SRGBColorSpace;
  map.wrapS = RepeatWrapping;
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

// Two raised cords threaded under eight cross laces in a single draw.
// Each curved strip ends under the leather so no end caps are visible.
function laces() {
  const vertices:number[] = [], indices:number[] = [];
  const steps = 12, sides = 8;
  function cord(cross:boolean, offset:number) {
    for (let i=0;i<=steps;i++) {
      const t = i*2/steps-1;
      const x = cross ? t*.021 : offset, z = cross ? offset : t*.056;
      const surface = radius*Math.sqrt(1-(z/halfLength)**2-(x/radius)**2);
      const y = surface + (cross ? .006-.011*t**4 : .001-.006*t**10);
      const base = vertices.length/3;
      for (let j=0;j<sides;j++) {
        const a = j*2*Math.PI/sides;
        const w = Math.sin(a)*(cross ? .0033 : .0038);
        vertices.push(x-(cross ? 0 : w), y+.0027*Math.cos(a), z+(cross ? w : 0));
        if (i===steps) continue;
        const left = base+j, right = base+(j+1)%sides;
        indices.push(left,right,left+sides, right,right+sides,left+sides);
      }
    }
  }
  for (const x of [-.004,.004]) cord(false,x);
  for (let n=0;n<8;n++) cord(true,(n-3.5)*lacePitch);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(vertices,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function makeFootball(depth:MeshDepthMaterial) {
  const ball = new Group();
  // Rotate the UV poles onto the tips. The laced panel is centered at U=.75.
  const shell = new SphereGeometry(1,48,32).rotateX(Math.PI/2);
  const leather = new Mesh(shell,new MeshPhongMaterial({
    map:leatherMap(), shininess:19, specular:0x211710,
  }));
  leather.scale.set(radius,radius,halfLength);
  leather.castShadow = true;
  leather.customDepthMaterial = depth;
  ball.add(leather,new Mesh(laces(),new MeshPhongMaterial({ color:0xfff3da, shininess:16 })));
  return ball;
}
