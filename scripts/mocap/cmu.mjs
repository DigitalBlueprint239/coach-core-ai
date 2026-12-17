// Offline CMU ASF/AMC decoder shared by the contact and locomotion bakes.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Euler, Quaternion, Vector3 } from 'three';
import assert from 'node:assert/strict';

export function readTrial(root, name, hash) {
  const contents = readFileSync(join(root,name));
  assert.equal(createHash('sha256').update(contents).digest('hex'),hash,'Unexpected CMU input '+name);
  return contents.toString('utf8').replaceAll('\r','');
}
export function solveTrial(asf,amc,expected) {
  const unit = .0254/.45;
  const deg = Math.PI/180;
  const xyz = (x=0,y=0,z=0) => new Quaternion().setFromEuler(new Euler(x*deg,y*deg,z*deg,'ZYX'));
  const description = new Map();
  for (const section of asf.split(':bonedata')[1].split(':hierarchy')[0].matchAll(/\bbegin\s+([\s\S]*?)\bend\b/g)) {
    const fields = Object.fromEntries(section[1].trim().split('\n').map(text=>{
      const [field,...rest] = text.trim().split(/\s+/);
      return [field,rest];
    }));
    assert.equal(fields.axis[3],'XYZ');
    description.set(fields.name[0],{
      direction:new Vector3(...fields.direction.map(Number)).multiplyScalar(Number(fields.length[0])*unit),
      basis:xyz(...fields.axis.slice(0,3).map(Number)),
      dof:fields.dof ?? [],
    });
  }
  const links = asf.split(':hierarchy')[1].split('begin')[1].split('end')[0].trim().split('\n').map(row=>row.trim().split(/\s+/));
  const frames = [];
  for (const line of amc.split('\n')) {
    const [key,...values] = line.trim().split(/\s+/);
    if (!key || /^[:#]/.test(key)) continue;
    if (/^\d+$/.test(key)) {
      assert.equal(+key,frames.length+1); frames.push({});
    } else frames.at(-1)[key] = values.map(Number);
  }
  assert.equal(frames.length,expected);
  // ASF absolute rest axes C. Each parent contributes its own accumulated
  // rotation before the local C * R * C^-1 is applied to the rest vector.
  function solve(data) {
    const q = {root:xyz(...data.root.slice(3))};
    const p = {root:new Vector3(...data.root.slice(0,3)).multiplyScalar(unit)};
    for (const [parent,...children] of links) for (const bone of children) {
      const {basis,dof,direction} = description.get(bone);
      const e = [0,0,0];
      dof.forEach((axis,n)=>{ e[['rx','ry','rz'].indexOf(axis)]=data[bone][n]; });
      q[bone]=q[parent].clone().multiply(basis).multiply(xyz(...e)).multiply(basis.clone().invert());
      p[bone]=direction.clone().applyQuaternion(q[bone]).add(p[parent]);
      assert.ok(p[bone].toArray().every(Number.isFinite));
    }
    return p;
  }
  return frames.map(solve);
}
