import {
  Group, Mesh, MeshBasicMaterial, PlaneGeometry, RepeatWrapping, ShadowMaterial,
} from 'three';
import type { PlayDocV4 } from '../../../../football-core';
import { turf } from './space';
import { addVenue, paint, seeded } from './stadium';

export { lightField } from './stadium';

const WIDTH = 64;
const LENGTH = 122;

function markings(width: number, hash: number) {
  const half = width / 2;
  const density = globalThis.innerWidth < 760 ? 16 : 28;
  return paint(WIDTH * density, LENGTH * density, c => {
    c.scale(density, density);
    c.translate(WIDTH/2, LENGTH/2);
    c.fillStyle = '#235242';
    c.fillRect(-32,-61,64,122);
    for (let y = -50; y < 50; y += 5) {
      c.fillStyle = y % 10 ? '#31764b' : '#265f42';
      c.fillRect(-half, y, width, 5);
    }
    const falloff = c.createRadialGradient(-8, -6, 1, 0, 0, 52);
    falloff.addColorStop(0, 'rgba(184,208,94,.105)');
    falloff.addColorStop(1, 'rgba(4,26,32,.42)');
    c.fillStyle = falloff;
    c.fillRect(-half,-50,width,100);

    // Wind-polished stripes and a soft drop in brightness near the apron.
    for (const side of [-1,1]) {
      const edge = c.createLinearGradient(side*(half-14),0,side*(half+2),0);
      edge.addColorStop(0,'rgba(6,29,36,0)');
      edge.addColorStop(1,'rgba(6,29,36,.18)');
      c.fillStyle = edge;
      c.fillRect(side*(half-14),-50,side*16,100);
    }
    // Patchy blade orientation reads at field scale after the fine turf
    // has mipmapped away. Seeded once per field, never changes during a rep.
    const random = seeded(2106);
    for (let i=0; i<2800; i++) {
      c.fillStyle = i % 2 ? 'rgba(206,230,139,.031)' : 'rgba(4,36,31,.045)';
      c.beginPath();
      c.ellipse((random()-.5)*width,(random()-.5)*99,.24+random()*1.8,.034+random()*.16,0,0,Math.PI*2);
      c.fill();
    }
    const chalk = '#f1f2dc';
    for (const side of [-1,1]) {
      c.fillStyle = '#193954';
      c.fillRect(-half,50*side,width,side*10);
      c.save();
      c.translate(0,55*side);
      c.rotate(side > 0 ? Math.PI : 0);
      c.fillStyle='#e0e7df';
      c.textAlign='center';
      c.textBaseline='middle';
      c.font='900 5.8px Arial';
      c.fillText('COACH CORE AI',0,.38,37);
      for (const sign of [-1,1]) {
        c.fillStyle = '#eb9c55';
        for (let i=0; i<3; i++) c.fillRect(sign*(20+i*.24),-1.55+i*1.35,sign*(4-.48*i),.71);
      }
      c.restore();
      c.fillStyle=chalk;
      c.fillRect(-half-.34,side*60,width+.68,side*.34);
      c.fillRect(-half,side*50,width,side*.22);
      c.fillRect(side*half,-60,side*.34,120);
      // The area outside the stripe is part of the sideline, not the playable width.
      c.globalAlpha = .78;
      c.fillRect(side*(half+2.35),-25,side*.1,50);
      for (let yard=-59;yard<=59;yard+=2) {
        if (Math.abs(yard) > 25) c.fillRect(side*(half+2.35),yard,side*.08,.84);
      }
      c.globalAlpha = 1;
      for (const end of [-1,1]) c.fillRect(side*(half+2.35),25*end,side*2.98,.09);
      // Contact beneath the sideline equipment.
      c.fillStyle = 'rgba(0,23,27,.34)';
      for (const end of [-1,1]) {
        c.fillRect(side*(half+3),end*12-3.7,side*.96,7.4);
        c.fillRect(side*(half+3),end*12-side*5.7-.89,side*1.37,1.81);
        for (let k=0;k<3;k++) {
          c.beginPath();
          c.ellipse(side*(half+3.28)+.26,end*(22+k*1.9)+.26,.89,.5,.76,0,2*Math.PI);
          c.fill();
        }
      }
    }
    // Long, low-angle shadows beneath the goal posts.
    c.strokeStyle='rgba(12,27,30,.32)';
    c.lineWidth=.14;
    for (const side of [-1,1]) {
      c.beginPath();
      c.moveTo(0,60*side);
      c.lineTo(2.38,60*side+2.22);
      for (const p of [-3.92,3.92]) {
        c.moveTo(2.38,60*side+2.22);
        c.lineTo(2.38+p,60*side+2.22);
        c.lineTo(7.28+p,60*side+6.79);
      }
      c.stroke();
    }
    c.fillStyle=chalk;
    for (let y = -49; y <= 49; y++) {
      if (y % 5 === 0) {
        c.globalAlpha = y % 10 ? .73 : .91;
        c.fillRect(-half, y - .056, width, .112);
      }
      for (const s of [-1, 1]) {
        c.globalAlpha = .87;
        c.fillRect(s * hash - .34, y - .056, .68, .112);
        c.fillRect(s * (half - .61) - .34, y - .056, .68, .112);
        if (y % 10 === 0) {
          // The illustration places scrimmage at midfield. These are backdrop
          // markings only. No absolute game yard line is inferred or stored.
          c.save();
          c.translate(s * (half - 8), y);
          c.rotate(-s * Math.PI / 2);
          c.font = '900 2.87px Arial';
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.globalAlpha = y === 0 ? .54 : .89;
          c.fillText(String(5 - Math.abs(y) / 10), -1.06, .12, 1.45);
          c.fillText('0', 1.06, .12, 1.45);
          if (y !== 0) {
            const end = -s*Math.sign(y);
            c.beginPath();
            c.moveTo(end*2.82,0);
            c.lineTo(end*2.03,-.36);
            c.lineTo(end*2.03,.36);
            c.fill();
          }
          c.restore();
        }
      }
    }
    c.globalAlpha = .98;
    c.fillStyle = '#ffb456';
    c.fillRect(-half, -.068, width, .136);
    for (const s of [-1, 1]) {
      c.save();
      c.translate(s * (half - 1.7), 0);
      c.beginPath();
      c.moveTo(-.58, .79);
      c.lineTo(0, -.79);
      c.lineTo(.58, .79);
      c.closePath();
      c.fill();
      c.restore();
    }
  });
}

function surface(width: number, hash: number, center: number, tactics: { value: boolean }) {
  const turf = new MeshBasicMaterial({ map: markings(width,hash) });
  // A second texture provides sub-inch detail even at the exchange camera.
  // Mipmapping attenuates it naturally on overhead shots. The two sample
  // directions suppress obvious tiling without a full-field 8K asset.
  const grain = paint(512,512,c => {
    const random = seeded(73);
    const data = c.createImageData(512,512);
    const pixels = data.data;
    for (let i=0;i<pixels.length;i+=4) {
      const n = 62+random()*129;
      pixels[i] = n;
      pixels[i+1] = n;
      pixels[i+2] = n;
      pixels[i+3] = 255;
    }
    c.putImageData(data,0,0);
    for (let j=0;j<12;j++) {
      c.beginPath();
      c.strokeStyle = j%2 ? 'rgba(234,253,209,.55)' : 'rgba(3,19,35,.62)';
      c.lineWidth = .85;
      for (let i=0;i<3000;i++) {
        const x = random()*512, y = random()*512;
        c.moveTo(x,y);
        c.lineTo(x+random()*5-2, y+random()*4);
      }
      c.stroke();
    }
  });
  grain.wrapS = grain.wrapT = RepeatWrapping;
  turf.addEventListener('dispose', () => grain.dispose());
  turf.onBeforeCompile = shader => {
    shader.uniforms.blades = { value: grain };
    shader.uniforms.tactics = tactics;
    shader.uniforms.turfCenter = {value:center};
    shader.fragmentShader = 'uniform sampler2D blades; uniform bool tactics; uniform float turfCenter;\n' + shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      vec2 yard = vMapUv * vec2(${WIDTH}.0, ${LENGTH}.0);
      if (tactics) {
        // World-space yard grid with pixel-width antialiasing. Recover the
        // painted marks from the same map so hashes and sidelines never move.
        vec2 cell = yard - vec2(${WIDTH/2}.0, ${LENGTH/2}.0);
        cell.x += turfCenter;
        vec2 footprint = max(fwidth(cell),vec2(.001));
        vec2 line = abs(fract(cell+.5)-.5) / footprint;
        vec2 ink = (1.-smoothstep(vec2(.05),vec2(1.),line))*(1.-smoothstep(vec2(.18),vec2(.48),footprint));
        float chalk = smoothstep(.08,.75,diffuseColor.r);
        vec3 base = vec3(.004,.023,.044) + max(ink.x,ink.y)*vec3(.009,.04,.06);
        vec3 marking = abs(cell.y) < .14 ? vec3(1.,.43,.105) : vec3(.24,.48,.61);
        diffuseColor.rgb = mix(base,marking,chalk);
      } else {
        float closeGrass = texture2D(blades, yard * .514).g;
        float farGrass = texture2D(blades, mat2(.15,-.10,.10,.15) * yard).r;
        float worn = texture2D(blades, yard * vec2(.019,.043)).r;
        float tint = (closeGrass-.25)*1.38 + (farGrass-.25)*.85 + (worn-.25)*.34;
        diffuseColor.rgb *= max(.38, 1.0 + tint);
      }
      `,
    );
  };
  return turf;
}

export function makeField(play: PlayDocV4) {
  const field = new Group();
  const { x, width, hash } = turf(play);
  const tactics = { value:false };
  const grass = new Mesh(new PlaneGeometry(WIDTH,LENGTH),surface(width,hash,x,tactics));
  grass.rotation.x = -Math.PI / 2;
  field.position.x = x;
  const receiver = new Mesh(grass.geometry, new ShadowMaterial({ opacity: .41, color: 0x041b29, depthWrite: false }));
  receiver.rotation.x = -Math.PI / 2;
  receiver.position.y = .006;
  receiver.receiveShadow = true;
  field.add(grass, receiver);
  const venue = new Group();
  addVenue(venue,width);
  venue.position.x = x;
  return { field, venue, setTactical(active:boolean) {
    tactics.value = active;
    venue.visible = !active;
    receiver.visible = !active;
  } };
}
