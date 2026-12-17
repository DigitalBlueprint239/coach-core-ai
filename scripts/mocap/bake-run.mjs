// Offline extraction from a specific CMU Graphics Lab trial. Never fetch from the client.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { readTrial, solveTrial } from './cmu.mjs';
import assert from 'node:assert/strict';

const root = process.argv[2] ?? 'artifacts/cmucapture';
const read = (name, hash) => readTrial(root, name, hash);

const poses=solveTrial(
  read('09.asf','be10dbce393fd60a2d322410032d618757afcc5bb2f7a508d887c5b0213f1897'),
  read('09_01.amc','02c94e8c2d4d2ff05f9a784f06403700c2c9d7caedd9bd92b50284d1a05f2bee'),148);
const football=solveTrial(
  read('143.asf','6d7207da3bb9eceeaa32f23fb641b69f5836d11242b00c052e7d64f0cbe20a35'),
  read('143_22.amc','85a0e976e2099e82c21b84e4fb2ecdb51f8f8d00a1f1bdcd59303fc0bb997b33'),1091);
const press=solveTrial(
  read('82.asf','32f0f3a53099526ed4df3ef443d4ba65419e4952ab3fd6bdf89d901addda4a1f'),
  read('82_06.amc','f08fabdea09c1236bd1a325fb68d2a9a3c01a4fbbde3505bde96edf0cd50798d'),1091);
if (process.argv.includes('--inspect')) {
  console.log('frame root L ankle L toe L forward R ankle R toe R forward L wrist x,y,z from shoulder');
  for (const [i,p] of poses.entries()) if (i%3===0)
    console.log(i+1,...[p.root.y,...['l','r'].flatMap(s=>[p[s+'tibia'].y,p[s+'toes'].y,p[s+'tibia'].z]),...p.lwrist.clone().sub(p.lclavicle).toArray()].map(x=>x.toFixed(3)));
}

if(process.argv.includes('--diagnose')) for (const [name,clip] of Object.entries({football,press})){
 console.log(name,clip.length,'frame rootHeight lean shoulderYaw handDistance averageHandHeight handReach leftArm rightArm');
 for(const [i,p] of clip.entries()) if(i%20===0){
   const d = p.rclavicle.clone().sub(p.lclavicle);
   const up = p.thorax.clone().sub(p.root);
   const h = p.lhand.clone().lerp(p.rhand,.5).sub(p.thorax);
   console.log(i+1,...[p.root.y,Math.atan2(Math.hypot(up.x,up.z),up.y),Math.atan2(d.z,-d.x),p.lhand.distanceTo(p.rhand),(p.lhand.y+p.rhand.y)*.5,h.length(),p.lclavicle.distanceTo(p.lhand),p.rclavicle.distanceTo(p.rhand)].map(x=>x.toFixed(2)));
 }
}

// The capture coordinates have left +X, forward +Z. Convert to app coordinates.
// Resample only *relative* gestures. World motion belongs to the stored play.
function series(clip,first,last,n,extract) {
  const values = clip.map(extract);
  return Array.from({length:n+1},(_,i)=>{
    const at = first-1+(last-first)*i/n, a=Math.floor(at), b=Math.ceil(at);
    return values[a].map((x,j)=>x+(values[b][j]-x)*(at-a));
  });
}
const pitch = v => Math.atan2(v.y,Math.hypot(v.x,v.z));
const lean = p => Math.PI/2-pitch(p.thorax.clone().sub(p.root));
const yaw = d => Math.atan2(d.z,-d.x);
const chest = p => p.rclavicle.clone().sub(p.lclavicle);
const weighted = (a,b,u) => a.map((v,j)=>v+(b[j]-v)*u);
const range = a=>Math.max(...a)-Math.min(...a);
const unitCurve = a=>{ const lo=Math.min(...a), d=range(a); assert.ok(d>0); return a.map(v=>(v-lo)/d); };
// Measured heel recovery through contact. Use each ankle's own contact height
// and toe axis as the reference and blend the two sides in normalized time.
function leg(s,a,b) {
  const raw=series(poses,a,b,32,p=>{
    const ankle=p[s+'tibia'];
    return [ankle.z,ankle.y,pitch(p[s+'toes'].clone().sub(ankle))];
  });
  const xy=raw.map((row,i)=>row.map((x,j)=>j===0 ? (x-raw[0][0])/(raw.at(-1)[0]-raw[0][0])
    : x-weighted(raw[0],raw.at(-1),i/32)[j]));
  const peak=Math.max(...xy.map(s=>s[1]));
  assert.ok(peak>.38 && peak<.52);
  let distance=0;
  return xy.map(([z,y,r])=>[distance=Math.max(distance,Math.min(1,z)),Math.max(0,y/peak),r]);
}
const right=leg('r',54,133);
const swing=leg('l',10,87).map((v,i)=>weighted(v,right[i],.5));
const body=series(poses,43,131,48,p=>{
  const c=chest(p);
  return [lean(p),yaw(c),pitch(c),yaw(p.rhipjoint.clone().sub(p.lhipjoint)),p.root.y,
    ...['l','r'].flatMap(s=>{
      const shoulder=p[s+'clavicle'], elbow=p[s+'humerus'], wrist=p[s+'wrist'];
      // Transfer directions, with the target rig's padded arm lengths.
      const upper=elbow.clone().sub(shoulder).setLength(.342);
      const fore=wrist.clone().sub(elbow).setLength(.36);
      return [...upper.clone().add(fore).toArray(),...upper.toArray()].map((v,i)=>i%3===1?v:-v);
    })];
});
// 43 starts on the right foot. Rotate by half a stride and close the seam.
const edge=weighted(body[0],body.at(-1),.5);
body.forEach((v,i)=>{
  if (i<4 || i>44) body[i]=weighted(v,edge,(1-Math.min(i,48-i)/4)**2);
});
body.pop();
const running=body.slice(24).concat(body.slice(0,24));
for(let j=0;j<5;j++){
  const mean=running.reduce((sum,v)=>sum+v[j],0)/running.length;
  for(const row of running) row[j]-=mean;
}
// An excerpt of the second two-handed receive, up to the beginning of the throw.
// Use the recorded timing of the reach, elbow fold and chest flexion only.
const hands=series(football,481,562,24,p=>[
  (p.rhand.y+p.lhand.y)/2,
  (p.lclavicle.distanceTo(p.lhand)+p.rclavicle.distanceTo(p.rhand))/2,
  lean(p),p.lhand.distanceTo(p.rhand),
]);
// One push under resistance. Keep the change in posture, never the absolute
// bend, location or orientation of the object being pushed.
const drive=series(press,390,553,32,p=>[p.root.y,lean(p),yaw(chest(p)),pitch(chest(p))]);
function normalized(raw){
  const cols=raw[0].map((_,j)=>unitCurve(raw.map(row=>row[j])));
  return raw.map((_,i)=>cols.map(c=>c[i]));
}
const packs={swing,running,hands:normalized(hands),drive:normalized(drive)};
const source=Object.entries(packs).map(([name,table])=>{
  const rows=table.map(row=>'  '+JSON.stringify(row.map(v=>+v.toFixed(5))));
  return 'export const '+name+' = [\n'+rows.join(',\n')+'\n];';
});
const out='// Generated by scripts/mocap/bake-run.mjs from CMU 09_01, 143_22 and 82_06.\n'+
  '// Carnegie Mellon Graphics Lab, funded by NSF EIA-0196217. See scripts/mocap/README.md.\n'+source.join('\n\n')+'\n';
if(process.argv.includes('--check')){
  assert.equal(readFileSync('src/features/playbook2/v4/scene/captureData.ts','utf8').replaceAll('\r',''),out);
} else writeFileSync('src/features/playbook2/v4/scene/captureData.ts',out);
console.log('Retargeted',Object.keys(packs).map(key=>[key,packs[key].length]),createHash('sha256').update(out).digest('hex'));
