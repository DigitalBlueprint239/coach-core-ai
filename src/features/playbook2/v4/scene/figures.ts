import {
  CanvasTexture, Color, DynamicDrawUsage, Group, InstancedMesh, Mesh, MeshBasicMaterial,
  MeshDepthMaterial, MeshPhongMaterial, Object3D, type PerspectiveCamera, PlaneGeometry, RingGeometry, SphereGeometry, Vector3,
} from 'three';
import { solveBody, type Pose } from './body';
import { ZONE_CLOCK } from '../../../../football-core/runGame';
import type { FootPose } from './footwork';
import { gaitPlan } from './gaitPlan';
import { pairedPads } from './pairedPads';
import { finishCue } from './finishPose';
import { type Frame, eyePlayer, world } from './space';
import { type AthleteData, makeAthletes } from './athlete';
import { jerseyAtlas } from './jerseyAtlas';
import { closePlayers } from './playerDetail';
import { footballRoll, makeFootball } from './footballMesh';

function shade() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Shadow texture unavailable');
  const shadow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  shadow.addColorStop(0, 'rgba(1,10,18,.80)');
  shadow.addColorStop(.44, 'rgba(1,10,18,.46)');
  shadow.addColorStop(1, 'rgba(1,10,18,0)');
  ctx.fillStyle = shadow;
  ctx.fillRect(0, 0, 64, 64);
  return new CanvasTexture(canvas);
}

export function makeFigures(asset?: AthleteData) {
  const group = new Group();
  const depth = new MeshDepthMaterial();
  const atlas = asset && jerseyAtlas();
  const athletes = asset && makeAthletes(group, asset, depth, undefined, atlas);
  let detail: ReturnType<typeof makeAthletes> | undefined;
  let near = new Set<string>();
  function setDetail(data: AthleteData) {
    if (athletes && !detail) detail = makeAthletes(group, data, depth, undefined, atlas);
    return detail?.fingerControls ?? 0;
  }
  const kits = {
    attack: { helmet: 0x237bd9, pads: 0xf5fbff, trim: 0x2589ee, pants: 0x143f81, stripe: 0xffffff },
    defense: { helmet: 0xff5b4a, pads: 0xe43133, trim: 0xffffff, pants: 0xfce6df, stripe: 0x6f1830 },
  };
  const dark = 0x0b192f, white = 0xe8f6ff;
  let plan: ReturnType<typeof gaitPlan> | undefined;
  const ball = makeFootball(depth);
  group.add(ball);
  const parts = new InstancedMesh(new SphereGeometry(1, 10, 8), new MeshPhongMaterial({
    shininess: 22, specular: 0x373e47,
  }), athletes ? 1 : 44 * 38);
  const shadows = new InstancedMesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({
    map: shade(), transparent: true, depthWrite: false,
  }), 44 * 3);
  for (const batch of [parts, shadows]) {
    batch.frustumCulled = false;
    batch.instanceMatrix.setUsage(DynamicDrawUsage);
    group.add(batch);
  }
  const ring = new Mesh(new RingGeometry(.55, .637, 48), new MeshBasicMaterial({ color: 0xffcd46 }));
  ring.rotation.x = -Math.PI / 2;
  group.add(ring);
  const base = new Object3D(), piece = new Object3D(), color = new Color();
  const up = new Vector3(0, 1, 0), direction = new Vector3();
  let index = 0;
  function stamp(rgb: number) {
    piece.updateMatrix();
    parts.setMatrixAt(index, piece.matrix.premultiply(base.matrix));
    parts.setColorAt(index++, color.setHex(rgb));
  }
  // Even without a downloaded skin, draw the same joints, stance and glove
  // targets as the full Blender model. No separate guessed stride clock.
  function basic(pose:Pose, kit:typeof kits.attack, eye:boolean) {
    const point = (joint:Pose['Torso'],x:number,y:number,z:number) =>
      new Vector3(x,y,z).applyQuaternion(joint.q).add(joint.at);
    function oval(rgb:number, joint:Pose['Torso'], w:number, h:number, d:number, x=0,y=0,z=0) {
      piece.position.copy(point(joint,x,y,z));
      piece.scale.set(w,h,d);
      piece.quaternion.copy(joint.q);
      stamp(rgb);
    }
    function limb(rgb:number, a:Vector3, b:Vector3, thickness:number) {
      direction.subVectors(b,a);
      piece.position.lerpVectors(a,b,.5);
      piece.scale.set(thickness,direction.length()/2+thickness*.65,thickness);
      piece.quaternion.setFromUnitVectors(up,direction.normalize());
      stamp(rgb);
    }
    const {Torso,Head} = pose;
    for (const side of ['L','R'] as const) {
      const arm = pose[`Arm${side}`], elbow = pose[`Forearm${side}`], hand = pose[`Wrist${side}`];
      limb(dark,arm.at,elbow.at,.098);
      limb(dark,elbow.at,hand.at,.085);
      oval(kit.trim,hand,.083,.12,.065,0,-.07,0);
      if (eye) continue;
      const thigh = pose[`Thigh${side}`], knee = pose[`Shin${side}`], boot = pose[`Boot${side}`];
      limb(kit.pants,thigh.at,knee.at,.153);
      limb(dark,knee.at,boot.at,.105);
      oval(white,boot,.103,.065,.103,0,.09,0);
      oval(dark,boot,.117,.094,.191,0,0,-.052);
      oval(kit.pads,arm,.18,.185,.22);
      oval(kit.trim,arm,.15,.05,.183,0,-.089,0);
    }
    if (eye) return;
    oval(kit.pants,pose.Pelvis,.27,.19,.19);
    oval(kit.pads,Torso,.298,.36,.22,0,.23,0);
    oval(kit.pads,Torso,.445,.22,.26,0,.488,0);
    oval(kit.trim,Torso,.18,.032,.022,0,.52,.251);
    oval(kit.helmet,Head,.23,.241,.24);
    oval(kit.stripe,Head,.058,.245,.243);
    oval(dark,Head,.196,.125,.137,0,-.044,-.145);
    oval(kit.stripe,Head,.209,.026,.09,0,-.155,-.223);
    oval(kit.stripe,Head,.21,.018,.089,0,-.094,-.236);
    for (const side of [-1,1]) {
      limb(kit.stripe,point(Head,side*.161,-.065,-.165),point(Head,side*.15,-.18,-.26),.019);
    }
  }

  function update(frame: Frame, camera?: PerspectiveCamera) {
    index = 0;
    let trackedFeet: FootPose | undefined;
    athletes?.reset();
    detail?.reset();
    let shadowCount = 0;
    ring.visible = false;
    if (frame.pair?.actors && athletes) {
      const {a,b,ball:anchor}=frame.pair.actors;
      const receive=frame.pair.kind==='catch';
      near = new Set(['o:lead','d:partner']);
      for (const actor of [a,b]) {
        const attack=actor===a;
        const role=receive ? attack?'X':'CB-S' : attack?'RB':'MIKE';
        const {at,facing,pose}=actor;
        base.position.set(at.x,0,-at.y);
        base.rotation.set(0,-facing,0);
        base.updateMatrix();
        (detail ?? athletes).pose(base.matrix,{attack,role,joints:pose});
        piece.position.set(at.x+.16,.014,-at.y+.09);
        piece.rotation.set(-Math.PI/2,0,-.6);
        piece.scale.set(2.25,1.5,1);
        piece.updateMatrix();
        shadows.setMatrixAt(shadowCount++,piece.matrix);
        // Ground the bent knee as the runner settles. Use the shin pivot
        // itself so a mirrored finish cannot leave a shadow on the wrong side.
        for(const joint of [pose.ShinL,pose.ShinR]) {
          const knee=joint.at.clone().applyMatrix4(base.matrix);
          const shade=Math.max(0,1-Math.max(0,knee.y-.085)*6);
          if (!shade) continue;
          piece.position.set(knee.x,.012,knee.z);
          piece.rotation.set(-Math.PI/2,0,-facing);
          piece.scale.set(.5*shade,.58*shade,1);
          piece.updateMatrix();
          shadows.setMatrixAt(shadowCount++,piece.matrix);
        }
        for(const foot of [pose.BootL,pose.BootR]) {
          const ankle=foot.at.clone().applyMatrix4(base.matrix);
          const weight=Math.max(0,1-(ankle.y-.09)*5);
          if (!weight) continue;
          piece.position.set(ankle.x,.012,ankle.z);
          piece.rotation.set(-Math.PI/2,0,-facing);
          piece.scale.set(.43*weight,.65*weight,1);
          piece.updateMatrix();
          shadows.setMatrixAt(shadowCount++,piece.matrix);
        }
      }
      ball.visible=true;
      ball.position.set(anchor.x,anchor.height,-anchor.y);
      const spin=receive ? 29*Math.min(0,frame.time-1)*(frame.pair.flip?-1:1) : 0;
      ball.rotation.set(anchor.pitch,-anchor.yaw,spin,'YXZ');
      finishBatches(shadowCount);
      return;
    }
    const fit = !!frame.motion?.enabled;
    if (!plan || plan.play !== frame.play || plan.fit !== fit || (frame.model && plan.model !== frame.model)) {
      plan = gaitPlan(frame.play, fit, frame.model);
    }
    const motion = frame.motion ?? plan.at(frame.time).motion;
    const contactsFor = pairedPads(plan,frame.time,motion,frame.positions);
    const eye = frame.camera === 'qb' ? eyePlayer(frame.play)?.id : undefined;
    const players = [...frame.play.players, ...frame.play.defense?.defenders ?? []];
    if (camera && athletes) {
      const candidates = players.flatMap(p => {
        const attack = 'onLine' in p;
        const firstPerson = attack && p.id === eye;
        if (firstPerson && !motion.football) return [];
        if (frame.isolate && !(attack ? frame.isolate.offense : frame.isolate.defense).has(p.id)) return [];
        const at = attack ? frame.positions[p.id] ?? p.at : motion.defense[p.id] ?? p.at;
        return [{ id:(attack ? 'o:' : 'd:') + p.id, at, firstPerson, selected: attack && frame.selected === p.id }];
      });
      near = closePlayers(camera,candidates,near);
    } else near.clear();
    for (const p of players) {
      const attack = 'onLine' in p;
      if (frame.isolate && !(attack ? frame.isolate.offense : frame.isolate.defense).has(p.id)) continue;
      const firstPerson = attack && p.id === eye;
      if (firstPerson && !motion.football) continue;
      const kit = attack ? kits.attack : kits.defense;
      const at = attack ? frame.positions[p.id] ?? p.at : motion.defense[p.id] ?? p.at;
      const pos = world(at);
      base.position.set(pos.x, 0, pos.z);
      const facing = attack ? motion.facing[p.id] ?? 0 : motion.facingDefense[p.id] ?? Math.PI;
      base.rotation.set(0, -facing, 0);
      base.updateMatrix();
      if (!frame.clean && frame.camera !== 'feet' && attack && p.id === frame.selected) {
        ring.position.set(pos.x, .035, pos.z);
        ring.visible = true;
      }
      piece.position.set(pos.x + .22, .015, pos.z + .18);
      piece.rotation.set(-Math.PI / 2, 0, -.6);
      piece.scale.set(2.5, 1.6, 1);
      piece.updateMatrix();
      if (!firstPerson) shadows.setMatrixAt(shadowCount++, piece.matrix);

      const feet = (attack ? plan.offense : plan.defense).get(p.id)!(frame.time);
      const body = { at, facing, attack, role:p.role, time:frame.time, feet,
        cue:finishCue(p.id,attack,frame.time,frame.positions,motion),
        contacts:contactsFor(p.id,attack), fit:fit || !!motion.pass, ball:motion.football };
      const landing=body.cue?.landing;
      const joints=landing ? solveBody(body) : undefined;
      if (!landing && attack && p.id === frame.selected && frame.camera === 'feet') trackedFeet=feet;
      if (joints && !firstPerson) {
        // Contact shadows travel with the solved limbs. A cleat can swing
        // free while a knee or low pad remains loaded against the turf.
        const stampContact=(joint:Pose['Pelvis'],h:number,width:number,length:number)=>{
          const center=joint.at.clone().applyMatrix4(base.matrix);
          const weight=Math.min(1,1-(center.y-h)*4);
          if(weight<=0)return;
          piece.position.set(center.x,.013,center.z);
          piece.rotation.set(-Math.PI/2,0,-facing);
          piece.scale.set(width*weight,length*weight,1);
          piece.updateMatrix();
          shadows.setMatrixAt(shadowCount++,piece.matrix);
        };
        for(const side of ['L','R'] as const){
          stampContact(joints[`Boot${side}`],.135,.43,.69);
          stampContact(joints[`Shin${side}`],.119,.49,.64);
          stampContact(joints[`Arm${side}`],.24,.72,.83);
        }
        stampContact(joints.Pelvis,.29,.84,1.07);
        stampContact(joints.Head,.27,.62,.63);
      }
      // Tight ambient shadow under each cleat, fading with lift. The same
      // instanced draw carries the looser shadow beneath the torso.
      if (!firstPerson && !joints) for (const foot of [feet.left,feet.right]) {
        const weight=Math.max(0,1-(foot.height-.094)*6);
        if (weight<=0) continue;
        const reach=.057*Math.cos(foot.pitch);
        piece.position.set(foot.at.x+reach*Math.sin(foot.heading),.012,-foot.at.y-reach*Math.cos(foot.heading));
        piece.rotation.set(-Math.PI/2,0,-foot.heading);
        piece.scale.set(.41*weight,.69*weight,1);
        piece.updateMatrix();
        shadows.setMatrixAt(shadowCount++,piece.matrix);
      }
      const kitForView = detail && near.has((attack ? 'o:' : 'd:') + p.id) ? detail : athletes;
      if (kitForView) kitForView.pose(base.matrix,joints?{attack,role:p.role,joints}:body,firstPerson);
      else basic(joints??solveBody(body),kit,firstPerson);
    }
    const anchor = motion.football ?? frame.ball;
    ball.visible = !!anchor && (!frame.isolate || frame.isolate.showBall);
    if (anchor) {
      const pos = world(anchor, motion.football?.height ?? (frame.time <= 0 ? .2 : 1.14));
      ball.position.set(pos.x, pos.y, pos.z);
      const clock = motion.pass ? Math.min(frame.time,ZONE_CLOCK.receive) : frame.time;
      const finish=motion.finish;
      const roll = finish?.kind==='pass' && frame.time>finish.release
        ? 38*(Math.min(frame.time,finish.result==='incomplete'?finish.whistle:finish.arrival)-finish.release)
        : motion.football ? footballRoll(clock,motion.football.exchangeSide) : 0;
      ball.rotation.set(motion.football?.pitch ?? 0, -(motion.football?.yaw ?? 0), roll, 'YXZ');
    }
    finishBatches(shadowCount);
    return trackedFeet;
  }
  function finishBatches(shadowCount:number) {
    athletes?.finish();
    detail?.finish();
    parts.count = index;
    shadows.count = shadowCount;
    parts.instanceMatrix.needsUpdate = true;
    if (parts.instanceColor) parts.instanceColor.needsUpdate = true;
    shadows.instanceMatrix.needsUpdate = true;
  }
  return { group, update, setDetail, get nearCount() { return near.size; },
    get detailedCount() { return detail ? near.size : 0; },
    gait:(id:string)=>plan?.offense.get(id) };
}
