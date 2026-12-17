// @vitest-environment node
import { readFileSync } from 'node:fs';
import { CanvasTexture, Group, Matrix4, MeshDepthMaterial, SkinnedMesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { describe, expect, it, vi } from 'vitest';
import { makeAthletes, unpackAthlete } from './athlete';
import { JOINTS, type Joint } from './body';
import { duel } from './duel';
import * as capture from './pairSignals';

type Player = ReturnType<typeof duel>['a'];
const up = new Vector3(0,1,0);
const world = (p:Player,v:Vector3) => v.clone().applyAxisAngle(up,-p.facing).add(new Vector3(p.at.x,0,-p.at.y));
const sides = ['L','R'] as const;
const kinds = ['catch','tackle'] as const;
const actors = ['a','b'] as const;
function toe(p:Player,side:'L'|'R') {
  const j=p.pose[`Boot${side}`];
  return world(p,new Vector3(0,-.094,-.194).applyQuaternion(j.q).add(j.at));
}

describe.each(kinds)('%s · paired study',kind=>{
  it('mirrors every joint and the ball, independent of seek order',()=>{
    for (const t of [1.07,.32,2,0,1.27,.975,1.823]) {
      const rep=duel(kind,t,false),other=duel(kind,t,true);
      expect(other.ball).toEqual({...rep.ball,x:-rep.ball.x,yaw:-rep.ball.yaw});
      let worst=0;
      for(const k of actors) for(const key of JOINTS) {
        const opposite=key.replace(/[LR]$/,s=>s==='L'?'R':'L') as Joint;
        const p=rep[k],q=other[k];
        const reflected=world(p,p.pose[key].at);
        reflected.x*=-1;
        worst=Math.max(worst,reflected.distanceTo(world(q,q.pose[opposite].at)));
      }
      expect(worst).toBeLessThan(1e-9);
      expect(duel(kind,t,false)).toEqual(rep);
    }
  });

  it('responds to each participant’s track through the hips, upper body and recovery',()=>{
    const t=kind==='tackle' ? 1.19 : .86;
    const normal=duel(kind,t,false);
    const traces=capture.pairSignals(kind,t);
    const hook=vi.spyOn(capture,'pairSignals');
    try {
      for (const [i,k] of actors.entries()) {
        const muted={lift:0,lean:0,reach:0,stride:0};
        hook.mockReturnValueOnce(i===0 ? [muted,traces[1]] : [traces[0],muted]);
        const posed=duel(kind,t,false)[k].pose;
        const original=normal[k].pose;
        expect(posed.Pelvis.at.distanceTo(original.Pelvis.at)).toBeGreaterThan(.001);
        expect(posed.Torso.q.angleTo(original.Torso.q)).toBeGreaterThan(.001);
        expect(posed.ForearmR.at.distanceTo(original.ForearmR.at)).toBeGreaterThan(.001);
        const change=sides.map(side=>posed[`Boot${side}`].at.distanceTo(original[`Boot${side}`].at));
        expect(Math.max(...change)).toBeGreaterThan(.0001);
      }
    } finally { hook.mockRestore(); }
  });

  it('keeps feet on or above turf, preserves bone lengths and avoids flips at 240 Hz',()=>{
    let shortest=Infinity, floor=Infinity, lengthError=0, turn=0;
    let previous=duel(kind,0,false);
    for(let tick=0;tick<=480;tick++) {
      const next=duel(kind,tick/240,false);
      const {a,b}=next;
      shortest=Math.min(shortest,world(a,a.pose.Head.at).distanceTo(world(b,b.pose.Head.at)));
      for (const k of actors) {
        const {pose}=next[k];
        for(const joint of JOINTS) turn=Math.max(turn,pose[joint].q.angleTo(previous[k].pose[joint].q));
        for(const s of sides) {
          const boot=pose[`Boot${s}`], knee=pose[`Shin${s}`].at;
          const heel=new Vector3(0,-.094,.088).applyQuaternion(boot.q).add(boot.at);
          floor=Math.min(floor,heel.y,toe(next[k],s).y,knee.y);
          lengthError=Math.max(lengthError,Math.abs(knee.distanceTo(boot.at)-.421),
            Math.abs(knee.distanceTo(pose[`Thigh${s}`].at)-.42),
            Math.abs(pose[`Arm${s}`].at.distanceTo(pose[`Forearm${s}`].at)-.342));
        }
      }
      previous=next;
    }
    if(process.env.CC_CONTACT_REPORT) console.log('Duel',{kind,shortest,floor,lengthError,turn});
    expect(floor).toBeGreaterThan(-1e-7);
    expect(lengthError).toBeLessThan(1e-7);
    expect(shortest).toBeGreaterThan(.57);
    expect(turn).toBeLessThan(.23);
  });
});

it('anchors through takeoff, landing, the wrap and both toe rolls',()=>{
  for (const [kind,k,s,start,end] of [
    ['catch','a','L',.59,.79],['catch','b','L',.65,.805],['catch','a','L',1.19,1.39],
    ['catch','b','R',1.15,1.37],['tackle','a','R',.89,1.14],['tackle','b','R',.96,1.29],
    ['tackle','a','L',1.57,2],['tackle','b','R',1.825,2],
  ] as const) {
    const plant=toe(duel(kind,start,false)[k],s);
    let drift=Math.abs(plant.y);
    for(let i=1;i<=60;i++) {
      drift=Math.max(drift,plant.distanceTo(toe(duel(kind,start+(end-start)*i/60,false)[k],s)));
    }
    expect(drift).toBeLessThan(1e-6);
  }
});

it('carries the ball through the airborne catch and absorbs the landing',()=>{
  const {a,b,ball}=duel('catch',1,false);
  expect(ball.height).toBeGreaterThan(world(a,a.pose.Head.at).y+.085);
  for (const player of [a,b]) for (const s of sides) expect(toe(player,s).y).toBeGreaterThan(.08);
  expect(duel('catch',1.3,false).a.pose.Pelvis.at.y).toBeLessThan(.74);
  expect(duel('catch',1.3,false).ball.height).toBeLessThan(1.17);
  for (const t of [.99999,1.00001]) {
    const q=duel('catch',t,false).ball;
    expect(Math.hypot(q.x-ball.x,q.y-ball.y,q.height-ball.height)).toBeLessThan(.0002);
  }
});

it('brackets the carrier with both arms until one knee settles',()=>{
  for(let tick=72;tick<=120;tick++) {
    const {a,b}=duel('tackle',tick/60,false);
    const hips=world(a,a.pose.Pelvis.at);
    for(const s of sides) {
      const arm=b.pose[`Forearm${s}`];
      const palm=world(b,new Vector3(0,-.36,0).applyQuaternion(arm.q).add(arm.at));
      const relative=palm.sub(hips).applyAxisAngle(up,a.facing);
      expect(relative.length()).toBeLessThan(.31);
      expect(relative.z*(s==='L'?-1:1)).toBeGreaterThan(.195);
    }
  }
  expect(duel('tackle',1.94,false).a.pose.ShinL.at.y).toBeLessThan(.1);
});

// Inspect the rendered glove, including thumb and finger controls. Bone
// endpoints cannot reveal fingers clipping through a rotating football.
it('keeps the detailed gloves on the leather and the trail defender just outside it',async()=>{
  const bytes=readFileSync('src/features/playbook2/v4/scene/athlete-detail.glb');
  const scene=await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer,'');
  const kit=unpackAthlete(scene.scene);
  const group=new Group();
  const actors=makeAthletes(group,kit,new MeshDepthMaterial(),undefined,new CanvasTexture());
  const vertices=sides.map(s=>kit.digits.flatMap((_,i)=>{
    for(let j=i*4;j<i*4+4;j++) {
      const name=kit.layout[kit.indices[j]].name;
      if(kit.weights[j]>0 && (name==='Wrist'+s || name==='Fingers'+s)) return [i];
    }
    return [];
  }));
  const identity=new Matrix4(),vertex=new Vector3();
  let swat=Infinity, deepest=0, gap=0, holds=0;
  for(const kind of kinds) {
    // Resolve the pass over the extended fingers at 240 Hz.
    const begin=kind==='catch'?.935:.55;
    for(let tick=Math.floor(240*begin);tick<=480;tick+=kind==='catch' && tick<252 ? 1 : 4) {
      const t=tick/240;
      const rep=duel(kind,t,false);
      for(const k of actorsToCheck(t,kind)) {
        const p=rep[k],q=rep.ball;
        actors.reset();
        actors.pose(identity,{attack:k==='a',role:k==='a'?kind==='catch'?'X':'RB':'MIKE',joints:p.pose});
        actors.finish();
        group.updateMatrixWorld(true);
        const mesh=group.children.find((m):m is SkinnedMesh=>m instanceof SkinnedMesh && m.visible)!;
        mesh.skeleton.update();
        const axis=new Vector3(0,Math.sin(q.pitch),-Math.cos(q.pitch)).applyAxisAngle(up,p.facing-q.yaw);
        const center=new Vector3(q.x-p.at.x,q.height,p.at.y-q.y).applyAxisAngle(up,p.facing);
        for(const [i,ids] of vertices.entries()){
          let nearest=Infinity;
          for(const id of ids) {
            mesh.getVertexPosition(id,vertex).sub(center);
            const d=vertex.length(),along=vertex.dot(axis);
            const radius=Math.sqrt(Math.max(0,d*d-along*along));
            nearest=Math.min(nearest,d*(1-1/Math.hypot(along/.161,radius/.099)));
          }
          const hold=kind==='catch'? t>=1 : i===1 || t>=.816;
          if(k==='b') swat=Math.min(swat,nearest);
          else if(hold) { gap=Math.max(gap,nearest); holds++; }
          deepest=Math.min(deepest,nearest);
        }
      }
    }
  }
  if(process.env.CC_CONTACT_REPORT) console.log('Duel gloves',{swat,deepest,gap,holds});
  expect(holds).toBeGreaterThan(250);
  expect(swat).toBeGreaterThan(0);
  expect(swat).toBeLessThan(.03);
  expect(deepest).toBeGreaterThan(-.005);
  expect(gap).toBeLessThan(.005);
});

function actorsToCheck(time:number,kind:typeof kinds[number]) {
  return kind==='catch' && time<=1.2 ? actors : (['a'] as const);
}
