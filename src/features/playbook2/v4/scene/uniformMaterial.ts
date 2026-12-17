import {
  Color, DataTexture, FrontSide, LinearFilter, LinearMipmapLinearFilter, MeshPhongMaterial,
  RepeatWrapping, Vector4, type Texture,
} from 'three';
import { shirtPositions, syntheticNumber } from './uniform';

// Named slots in the authored mesh. The same ID is assigned to every vertex
// of a primitive, so a material edge never interpolates into another fabric.
export const surfaces: Record<string, number> = {
  Jersey: 1, Pants: 2, Skin: 3, Helmet: 4, Visor: 5, Metal: 6, Stripe: 7, Sleeve: 8,
  Trim: 9, Sock: 10, Liner: 11, Glove: 12, Rubber: 13, Ink: 14, White: 15, Accent: 16,
};

// One seamless data texture per scene. Store three high-frequency finishes
// in the same pixels so a uniform costs one additional filtered lookup.
const fabricForAtlas = new WeakMap<Texture, Texture>();
function practiceFabric(atlas: Texture) {
  const existing = fabricForAtlas.get(atlas);
  if (existing) return existing;
  const size = 256, data = new Uint8Array(size * size * 4);
  const tau = Math.PI * 2;
  for (let y = 0; y < size; y++) {
    const v = (y + .5) / size;
    for (let x = 0; x < size; x++) {
      const u = (x + .5) / size;
      // Stagger the perforations on adjacent rows of a double-knit jersey.
      const dx = ((u * 11 + (Math.floor(v * 14) % 2) * .5) % 1 - .5) * 5.5;
      const dy = ((v * 14) % 1 - .5) * 3.45;
      const radius = dx * dx + dy * dy;
      const hole = Math.max(0, 1 - radius);
      const eyelet = Math.max(0, 1 - Math.abs(radius - 1.18) * 1.45);
      const wale = Math.abs(2 * ((u * 44) % 1) - 1);
      const yarn = Math.sin(tau * (42 * v - .48 * wale)) * (1 - wale * wale);
      const rib = Math.cos(tau * 22 * u);
      const grip = (1 - Math.cos(tau * 13 * (u + v))) * (1 - Math.cos(tau * 13 * (u - v)));
      const i = (y * size + x) * 4;
      data[i] = Math.round(132 + 21 * yarn - 106 * hole + 19 * eyelet);
      data[i+1] = Math.round(128 + 43 * rib + 14 * yarn);
      data[i+2] = Math.round(93 + 108 * Math.min(1, grip * .5) + 7 * yarn);
      data[i+3] = 255;
    }
  }
  const tile = new DataTexture(data, size, size);
  tile.name = 'Practice kit · mesh, rib and grip';
  tile.wrapS = tile.wrapT = RepeatWrapping;
  tile.generateMipmaps = true;
  tile.magFilter = LinearFilter;
  tile.minFilter = LinearMipmapLinearFilter;
  tile.anisotropy = 2;
  tile.needsUpdate = true;
  fabricForAtlas.set(atlas, tile);
  // The scene owns the shared number atlas. Dispose its companion exactly once.
  function release() {
    atlas.removeEventListener('dispose', release);
    fabricForAtlas.delete(atlas);
    tile.dispose();
  }
  atlas.addEventListener('dispose', release);
  return tile;
}

const tones = [0x754636,0xb27a54,0x6a3925,0xde9c73,0xa26244,0x583323,0xc4885e];
const common = `
varying vec4 vCloth;
varying float vCavity;
`;
const slotConstants = Object.entries(surfaces).map(([name, id]) =>
  `const float CC_${name.toUpperCase()} = ${id}.0;`).join('\n');

const print = `
  float surfaceID = floor(vCloth.w + 0.5);
  vec3 rest = vCloth.xyz;
  bool jersey = surfaceID == CC_JERSEY || surfaceID == CC_SLEEVE;
  bool gloves = surfaceID == CC_GLOVE;
  bool trim = surfaceID == CC_TRIM || surfaceID == CC_SOCK || surfaceID == CC_LINER;
  bool tape = surfaceID == CC_WHITE && rest.y > .77 && rest.y < .87;
  bool skin = surfaceID == CC_SKIN;
  bool cloth = jersey || trim || surfaceID == CC_PANTS || tape;
  bool stripe = surfaceID == CC_STRIPE || surfaceID == CC_ACCENT;
  // Stripe and accent are shared with soft trim below the helmet.
  bool shell = surfaceID == CC_HELMET || (stripe && rest.y > 1.57);
  bool visor = surfaceID == CC_VISOR;
  bool cage = surfaceID == CC_METAL;

  // One UV unit = one yard. Use the standard map UV varying for the fabric,
  // leaving the print atlas in bind space even when the panel crosses a UV seam.
  vec2 knitUV = vMapUv * 12.5;
  vec2 du = dFdx(knitUV), dv = dFdy(knitUV);
  float footprint = max(length(du), length(dv));
  float detail = 1.0 - smoothstep(.032,.097,footprint);
  float relief = 1.0 - smoothstep(.126,.40,footprint);
  float grain = 0.;
  if ((cloth || gloves || skin) && detail > 0.) {
    vec3 pattern = textureGrad(kitFabric, knitUV, du, dv).rgb - vec3(.5);
    grain = detail * (gloves ? pattern.b : trim || tape ? pattern.g : pattern.r);
    if (skin) grain = detail * (.13*pattern.b + .12*pattern.g);
  }

  // A thin height field, expressed in the same yards as the skinned mesh.
  // Larger creases survive the mip level where individual stitches disappear.
  float height = grain * (gloves ? .0013 : .00088);
  float width = abs(rest.x);
  float numberInk = 0.;
  if (jersey) {
    vec2 uvPrint = vec2(.5 + sign(rest.z)*rest.x/.406, (1.514-rest.y)/.442);
    bool sleeve = surfaceID == CC_SLEEVE;
    if (sleeve) uvPrint = vec2(.5 - sign(rest.x)*rest.z/.183, .55+(1.377-rest.y)/.171);
    vec3 texel = texture2D(map, (kit.xy + clamp(uvPrint,.01,.99)) * vec2(.125,.25)).rgb;
    bool printSide = sleeve ? abs(rest.x) > .315 && uvPrint.y > .2 : abs(rest.z) > .06;
    if (kit.w > .5 && printSide && max(abs(uvPrint.x-.5),abs(uvPrint.y-.5)) < .5) {
      vec3 ink = mix(vec3(.97,.955,.92),vec3(.005,.022,.115),kit.z);
      vec3 thread = mix(vec3(.98,.61,.25),vec3(.59,.35,.075),kit.z);
      vec3 keyline = mix(vec3(.09,.005,.019),vec3(.003,.009,.044),kit.z);
      numberInk = min(1., dot(texel,vec3(1.)));
      diffuseColor.rgb = diffuseColor.rgb * (1. - numberInk) + ink*texel.r + thread*texel.g + keyline*texel.b;
      float twill = sin(950.*(rest.y + (sleeve ? rest.z : rest.x)));
      grain = mix(grain, .071*twill*detail, numberInk);
      height = .00088*grain + (.00098*numberInk + .00043*texel.g)*relief;
    }
    // Contact occlusion beneath the helmet rim, at the sleeve join and belt.
    float collar = smoothstep(1.39,1.555,rest.y) * (1. - smoothstep(.1,.235,abs(rest.x)));
    float pad = (1. - smoothstep(.008,.066,abs(abs(rest.x)-.208)))
              * (1. - smoothstep(.02,.19,abs(rest.y-1.308)));
    float waist = 1. - smoothstep(.0,.125,abs(rest.y-.984));
    diffuseColor.rgb *= 1. - .42*collar - .24*pad - .21*waist;
    if (relief > 0.) {
      // Cloth radiates out from the armhole, tightening under the pad
      // and collecting at the waist. Use the undeformed coordinates.
      float seam = 1. - smoothstep(.002,.014,abs(rest.y - 1.429 + .154*width));
      float hem = 1. - smoothstep(.0,.18,abs(rest.y-1.052));
      float trough = sin(156.*rest.y + 2.8*cos(rest.x*21.+.4) + 11.*rest.z + 10.*rest.x);
      float pull = sin(137.*rest.y + 67.*width + 2.3*cos(width*29.+27.*rest.y) + 25.*rest.z);
      float gather = smoothstep(.08,.19,width) * (1.-smoothstep(.224,.406,width))
                   * (1.-smoothstep(.016,.138,abs(rest.y-1.318)));
      float tension = (.69*pull*gather + .68*trough*hem) * (1.-.66*numberInk);
      // Piping follows the outside of the pad instead of drawing a ring
      // around its top. The lower seam creases as the bicep moves.
      float flange = rest.y - 1.435 + .32*(width-.30) + .29*abs(rest.z);
      float seamLine = sleeve ? 1. - smoothstep(.001,.008,abs(flange)) : seam;
      if (sleeve) {
        float tuck = 1. - smoothstep(.004,.05,abs(rest.y-1.291));
        float cuffWave = sin(184.*rest.y + 31.*rest.z + 2.*cos(55.*width));
        height += .0026 * relief * tuck * cuffWave;
        diffuseColor.rgb *= 1. - relief * (.095 * tuck + .12*seamLine);
      }
      height += relief * (.0035*tension - .0021*seamLine);
      diffuseColor.rgb *= 1. + relief * (.118*tension - .124*seamLine);
    }
  } else if (surfaceID == CC_PANTS) {
    float thigh = (1. - smoothstep(.015,.09,abs(rest.x))) * smoothstep(.53,.84,rest.y);
    float belt = 1. - smoothstep(.01,.07,abs(rest.y-.963));
    diffuseColor.rgb *= 1. - .27*thigh - .19*belt;
    if (relief > 0. && rest.y < .96) {
      float hip = 1. - smoothstep(.012,.12,abs(rest.y-.858));
      float knee = 1. - smoothstep(.018,.112,abs(rest.y-.55));
      float crease = sin(152.*rest.y + 44.*width + 1.9*sin(rest.z*31.+7.*rest.y))*knee
                   + sin(118.*rest.y - 44.*width - 19.*rest.z + 2.*rest.x)*hip;
      diffuseColor.rgb *= 1. + .08*crease*relief;
      height += .0017 * crease * relief;
      // Taper around the sewn pad pocket instead of an unbroken cylindrical
      // highlight from hip to shin. Only the front panel has a kneecap.
      float mid = abs(width-.145);
      float front = smoothstep(.045,.103,-rest.z);
      float shinPad = length(vec2(mid/.076,(rest.y-.524)/.066));
      float padEdge = 1.-smoothstep(.015,.156,abs(shinPad-1.));
      float quad = length(max(vec2(abs(mid-.018)-.039,abs(rest.y-.753)-.061),vec2(0.)));
      float border = 1.-smoothstep(.001,.013,abs(quad-.025));
      height -= (.00165*padEdge + .0018*border) * relief * front;
      diffuseColor.rgb *= 1.-(.136*padEdge+.128*border)*front*relief;
    }
  } else if (skin) {
    float cuff = (smoothstep(1.161,1.23,rest.y) + 1. - smoothstep(1.07,1.15,rest.y))
               * (1. - smoothstep(1.26,1.46,rest.y));
    float jaw = smoothstep(1.57,1.70,rest.y);
    diffuseColor.rgb = skinTone * (1. - .29*cuff - .16*jaw);
  } else if (surfaceID == CC_SOCK || surfaceID == CC_LINER || tape) {
    float opening = min(abs(rest.y-.465),abs(rest.y-.81));
    diffuseColor.rgb *= 1. - .16*(1. - smoothstep(.005,.073,opening));
    float twist = tape ? 446. : 237.;
    float bunch = tape ? .72 : 1. - smoothstep(.0,.089,min(abs(rest.y-.19),abs(rest.y-1.03)));
    float wrap = relief * bunch * sin(twist*rest.y + 52.*rest.z + 12.*rest.x);
    height += .00098*wrap;
    diffuseColor.rgb *= 1. + .082*wrap;
  } else if (surfaceID == CC_HELMET) {
    // Darken just the colored shell. The crown stripes remain bright.
    diffuseColor.rgb *= vec3(.55,.57,.63);
  }
  diffuseColor.rgb *= 1. + grain * (jersey ? 1.35 : gloves ? .78 : .47);
`;

// Convert height changes to a slope on the animated surface, including
// flexion around elbows. No tangent buffer or per-player normal map needed.
const reliefNormal = `
  vec3 ds = dFdx(-vViewPosition), dt = dFdy(-vViewPosition);
  vec2 rise = vec2(dFdx(height), dFdy(height));
  if ((cloth || gloves || skin) && relief > 0.) {
    vec3 along = cross(dt,normal), across = cross(normal,ds);
    float area = dot(ds,along);
    vec3 slope = sign(area)*(rise.x * along + rise.y * across) / max(abs(area),1.e-10);
    // Limit the slope at grazing angles and UV boundaries.
    normal = normalize(normal - slope * inversesqrt(max(1., 5. * dot(slope,slope))));
  }
`;

const finish = `
  if (shell || visor || cage) {
    material.specularColor = cage ? vec3(.175,.19,.23) : vec3(.068,.074,.091);
    material.specularShininess = cage ? 92. : 179.;
  } else if (cloth || gloves) {
    float gloss = gloves ? .026 : mix(.008,.019,numberInk);
    if (surfaceID == CC_PANTS) gloss = .017;
    material.specularColor = vec3(gloss * (1. + grain));
    material.specularShininess = gloves ? 37. : mix(10.,33.,numberInk);
  } else if (skin) {
    material.specularColor = vec3(.034,.028,.025);
    material.specularShininess = 21.;
  } else if (surfaceID == CC_RUBBER) {
    material.specularColor = vec3(.008);
    material.specularShininess = 6.;
  }
`;

// Bake only local cavities, leaving flash and long shadows to scene lights.
const localOcclusion = `
  float openness = clamp(vCavity,0.,1.);
  vec3 contactLight = mix(vec3(.24,.21,.19),vec3(1.),openness);
  reflectedLight.indirectDiffuse *= contactLight;
  reflectedLight.directDiffuse *= mix(.53,1.,openness);
  reflectedLight.directSpecular *= mix(.46,1.,openness);
`;

const reflection = `
  vec3 V = normalize(vViewPosition);
  float edge = 1.0 - clamp(dot(V,normal),0.,1.);
  float rim = edge*edge*edge;
  if (shell || visor || cage) {
    // The horizon, upper deck, light bars and sun stay in world space.
    vec3 r = normalize((vec4(reflect(-V,normal),0.) * viewMatrix).xyz);
    vec3 dome = mix(vec3(.054,.099,.06),vec3(.006,.009,.019),smoothstep(-.24,-.02,r.y));
    dome = mix(dome, vec3(.63,.75,.91), smoothstep(.16,.33,r.y));
    dome = mix(dome, vec3(.082,.209,.51), smoothstep(.26,.97,r.y));
    float horizontal = abs(r.y-.167);
    float strip = 1. - smoothstep(.009,.036,horizontal);
    float bank = pow(abs(sin(5.*atan(r.z+.00001,r.x))),14.);
    float sun = max(0.,dot(r,normalize(vec3(-15.,21.,-14.))));
    float skylight = (1. - smoothstep(.017,.116,abs(.71*r.x+.46*r.z-.44*r.y-.074)))
                   * smoothstep(.24,.54,r.y)*(1.-smoothstep(.86,.98,r.y));
    vec3 lights = vec3(.83,.94,1.) * (strip*(.065+1.8*bank) + 1.68*skylight)
                + vec3(1.,.88,.75) * (1.62*pow(sun,63.) + 3.2*pow(sun,520.));
    if (visor) {
      vec3 shield = mix(vec3(.001,.002,.005),vec3(.005,.011,.021),smoothstep(1.7,1.855,rest.y));
      vec3 coating = mix(vec3(.075,.11,.14),vec3(.49,.64,.76),rim);
      float post = (1. - smoothstep(.032,.095,abs(.83*r.x-.54*r.z-.36)))
                 * smoothstep(-.47,.04,r.y)*(1.-smoothstep(.06,.38,r.y));
      outgoingLight = shield + openness*(dome*coating + lights*(.55+.29*rim) + post*vec3(.18,.21,.24));
    } else if (cage) {
      outgoingLight = mix(outgoingLight,openness*(dome+lights),.29 + .43*rim);
    } else {
      // Blue/red paint beneath a colorless layer of clear coat.
      float coat = .034 + .68*rim;
      outgoingLight = mix(outgoingLight,openness*dome,coat)
                    + openness*lights*(.15+.28*rim);
    }
  } else if (skin) {
    // Warm soft scattering near the silhouette and into partial shadow.
    outgoingLight += openness * skinTone * vec3(.33,.19,.14) * (rim+.19);
    outgoingLight += openness * vec3(.067,.045,.037) * edge * edge;
  } else {
    float fuzz = cloth ? (.078 - .049*numberInk) : .025;
    outgoingLight += vec3(.72,.85,1.)*fuzz*rim*openness;
  }
`;

// Optional caller-owned seamless detail map, linear data centered at 0.5,
// repeat wrapping and trilinear mips. A grayscale map drives all three finishes.
export function uniformMaterial(atlas: Texture, firstPerson: boolean, fabric: Texture = practiceFabric(atlas)) {
  const kit = new Vector4(), tone = new Color();
  const material = new MeshPhongMaterial({
    map: atlas, vertexColors: true, side: FrontSide,
    shininess: 12, specular: 0x1e2229,
  });
  material.customProgramCacheKey = () => 'cc-jersey-v5';
  material.onBeforeCompile = shader => {
    shader.uniforms.kitFabric = { value: fabric };
    shader.uniforms.kit = { value: kit };
    shader.uniforms.skinTone = { value: tone };
    shader.vertexShader = common + 'attribute float surfaceType;\nattribute float cavity;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vCloth=vec4(position,surfaceType);
        vCavity = cavity > 0. ? cavity : 1.;`);
    shader.fragmentShader = common + slotConstants + '\nuniform vec4 kit; uniform vec3 skinTone; uniform sampler2D kitFabric;\n' + shader.fragmentShader
      .replace('#include <map_fragment>','')
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + print)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + reliefNormal)
      .replace('#include <lights_phong_fragment>', '#include <lights_phong_fragment>\n' + finish)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + localOcclusion)
      .replace('#include <opaque_fragment>', reflection + '\n#include <opaque_fragment>');
  };
  let current: string | undefined;
  let side: boolean | undefined;
  function dress(role: string, attack: boolean) {
    if (role === current && side === attack) return;
    current = role;
    side = attack;
    const number = syntheticNumber(role,attack);
    const index = shirtPositions.findIndex(([key]) => key === role);
    kit.set(index%8,Math.floor(index/8),attack ? 1 : 0,firstPerson || number === undefined ? 0 : 1);
    tone.setHex(tones[(number ?? 0)%tones.length]);
  }
  return { material, dress };
}
