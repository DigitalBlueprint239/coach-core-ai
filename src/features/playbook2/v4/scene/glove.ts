import { Matrix4, type Bone, type Float32BufferAttribute, type Uint16BufferAttribute } from 'three';
import { JOINTS, type Pose } from './body';
import type { AthleteData } from './athlete';

// The close mesh labels each glove panel, including its seams. Add only
// distal flexion, so wrist IK, palm contact and the 17 authored joints are
// identical to the field rig. Coordinates match extremities.glove in yards.
const digits = [
  { name:'Index',  h:.656, open:-.33, closed:.41 },
  { name:'Middle', h:.651, open:-.37, closed:.29 },
  { name:'Ring',   h:.657, open:-.40, closed:.23 },
  { name:'Little', h:.672, open:-.43, closed:.28 },
  { name:'Thumb',  h:.719, open:-.12, closed:.17 },
];

export function gloveControls(data: AthleteData, index: Uint16BufferAttribute, weight: Float32BufferAttribute) {
  if (!data.digits.some(Boolean)) return;
  const controls = (['L','R'] as const).flatMap(side => digits.map(digit => {
    const thumb = digit.name === 'Thumb';
    const parent = JOINTS.indexOf(thumb ? `Wrist${side}` : `Fingers${side}`);
    const sign = side === 'L' ? -1 : 1;
    const pivot = new Matrix4().makeTranslation(sign * (thumb ? .261 : .303), digit.h, thumb ? -.071 : 0);
    return {
      ...digit, side, sign, thumb, parent, name:digit.name + side,
      local: new Matrix4().multiplyMatrices(data.layout[parent].inverse,pivot),
      inverse:pivot.invert(),
    };
  }));

  // Split the proximal joint's weight, keeping the root of each panel
  // attached. Only the per-scene GPU attributes change. Source buffers
  // remain immutable for switching views and for a second rehearsal.
  const offset = data.layout.length;
  data.digits.forEach((id,i) => {
    if (!id) return;
    const control = controls[id-1];
    const y = data.positions[i*3+1];
    const t = Math.max(0, Math.min(1, .5 + (control.h-y)/.024));
    const distal = t*t*(3-2*t);
    if (!distal) return;
    for (let k=0; k<3; k++) {
      if (index.getComponent(i,k) !== control.parent) continue;
      const w = weight.getComponent(i,k);
      weight.setComponent(i,k,w*(1-distal));
      index.setW(i,offset+id-1);
      weight.setW(i,w*distal);
      break;
    }
  });

  const rotation = new Matrix4();
  const oppose = new Matrix4();
  const amount = (pose:Pose, side:'L'|'R') => {
    const curl = pose[`Wrist${side}`].q.angleTo(pose[`Fingers${side}`].q);
    const t = Math.max(0, Math.min(1,(curl-.08)/.5));
    return t*t*(3-2*t);
  };
  function poseFingers(bones: Bone[], pose: Pose) {
    // The index starts straighter than the little finger in the authored
    // glove. Give it extra travel while the thumb rolls around the shell.
    const left = amount(pose,'L'), right = amount(pose,'R');
    controls.forEach(({side,open,closed,sign,thumb,local},i) => {
      const grip = side === 'L' ? left : right;
      const bend = open + (closed-open)*grip;
      if (thumb) rotation.makeRotationZ(sign*.21*grip).multiply(oppose.makeRotationX(-bend));
      else rotation.makeRotationZ(-sign*bend);
      const bone = bones[offset+i];
      bone.matrix.multiplyMatrices(local,rotation);
      bone.matrixWorldNeedsUpdate = true;
    });
  }
  return { controls, poseFingers };
}
