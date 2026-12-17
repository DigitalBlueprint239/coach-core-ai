// @vitest-environment node
import {readFileSync} from 'node:fs';
import {CanvasTexture,Group,Matrix4,MeshDepthMaterial,SkinnedMesh,Vector3} from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {describe,expect,it} from 'vitest';
import {plays} from '../../../coachDemo/catalog';
import {practicePlay} from '../../../coachDemo/rehearsal';
import {resolveLivePlay} from '../../../../football-core/livePlay';
import {JOINTS} from './body';
import {gaitPlan} from './gaitPlan';
import {pairedPads} from './pairedPads';
import {finishCue} from './finishPose';
import {makeAthletes,unpackAthlete} from './athlete';
import {surfaces} from './uniformMaterial';

async function loadRig(name:string) {
  const bytes=readFileSync('src/features/playbook2/v4/scene/'+name+'.glb');
  const {scene}=await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer,'');
  scene.updateMatrixWorld(true);
  const points:Vector3[]=[], slots:string[]=[], follow:number[]=[];
  scene.traverse(o=>{
    if(!(o instanceof SkinnedMesh))return;
    const {position,skinWeight,skinIndex}=o.geometry.attributes;
    for(let i=0;i<position.count;i++) {
      points.push(new Vector3().fromBufferAttribute(position,i).applyMatrix4(o.matrixWorld));
      slots.push(o.material.name);
      let arm=0;
      for(let j=0;j<4;j++){
        const bone=o.skeleton.bones[skinIndex.getComponent(i,j)];
        if(bone?.name.startsWith('Arm'))arm+=skinWeight.getComponent(i,j);
      }
      follow.push(arm);
    }
  });
  return {points,slots,follow,kit:unpackAthlete(scene)};
}

describe('football jersey and shoulder fit',()=>{
  for(const name of ['athlete','athlete-detail'])it('keeps '+name+' cuff seams closed on all 22 players',async()=>{
    const {points,slots,follow,kit}=await loadRig(name);
    const seam=new Map<string,number>(),pairs:[number,number][]=[];
    const outer:number[]=[];
    const arm=(i:number)=>kit.weights.slice(i*4,i*4+4).reduce((a,w,k)=>
      a+(JOINTS[kit.indices[i*4+k]].startsWith('Arm')?w:0),0);
    let width=0,originalWidth=0,untouched=0,skinTucked=0,wrapLifted=0;
    for(const [i,p] of points.entries()){
      if(slots[i]==='Helmet'||slots[i]==='Glove'||slots[i]==='Visor'||p.y<.45){
        if(!new Vector3().fromArray(kit.positions,3*i).equals(p))throw Error('Unexpected change to helmet or extremities');
        untouched++;
      }
      if(p.y>=1.01&&p.y<=1.083&&Math.abs(p.x)>.22){
        const radius=Math.hypot(Math.abs(p.x)-.305,p.z);
        const fitted=Math.hypot(Math.abs(kit.positions[3*i])-.305,kit.positions[3*i+2]);
        if(slots[i]==='Skin'&&fitted<radius-.002)skinTucked++;
        if(slots[i]!=='Skin'&&fitted>radius+.002)wrapLifted++;
      }
      if(p.y<1.19||p.y>1.57)continue;
      const key=p.toArray().join('/');
      const j=seam.get(key);
      if(j!==undefined&&slots[i]!==slots[j]&&(slots[i]==='Sleeve'||slots[j]==='Sleeve'))pairs.push([i,j]);
      seam.set(key,i);
      if(slots[i]!=='Sleeve')continue;
      width=Math.max(width,Math.abs(kit.positions[3*i]));
      originalWidth=Math.max(originalWidth,Math.abs(p.x));
      if(Math.abs(p.x)>.375&&p.y>1.405&&p.y<1.435)outer.push(i);
      if(p.y>1.53&&arm(i)!==0)throw Error('Loose top edge');
      if(p.y<1.25&&arm(i)<.999)throw Error('Loose cuff');
    }
    expect(untouched).toBeGreaterThan(1000);
    expect(skinTucked).toBeGreaterThan(10);
    expect(wrapLifted).toBeGreaterThan(10);
    expect(pairs.length).toBeGreaterThan(50);
    expect(outer.length).toBeGreaterThan(3);
    expect(width).toBeLessThan(originalWidth-.012);
    expect(width).toBeGreaterThan(.36);
    const average=(fn:(i:number)=>number)=>outer.reduce((a,i)=>a+fn(i),0)/outer.length;
    expect(average(arm)).toBeGreaterThan(average(i=>follow[i])+.1);
    for(let i=0;i<kit.faces.length;i+=3){
      const a=kit.surfaceIDs[kit.faces[i]];
      if(a!==kit.surfaceIDs[kit.faces[i+1]]||a!==kit.surfaceIDs[kit.faces[i+2]])throw Error('Split panel '+kit.faces[i]);
    }
    const group=new Group();
    const actors=makeAthletes(group,kit,new MeshDepthMaterial(),undefined,new CanvasTexture());
    const root=new Matrix4(),a=new Vector3(),b=new Vector3();
    let count=0,maxGap=0;
    for(const call of ['inside-zone@1','slant-flat']){
      const play=practicePlay(plays.find(p=>p.id===call)!)!;
      const model=resolveLivePlay(play),f=model.finish!,plan=gaitPlan(play,true,model);
      for(const time of [-.5,.25,f.readAt,f.release,f.arrival,f.contact,f.ground!.down,f.whistle]){
        const {positions,motion}=plan.at(time),contacts=pairedPads(plan,time,motion,positions);
        actors.reset();
        for(const p of [...play.players,...play.defense!.defenders]){
          const attack='onLine' in p;
          const at=attack?positions[p.id]:motion.defense[p.id];
          const facing=attack?motion.facing[p.id]:motion.facingDefense[p.id];
          actors.pose(root,{at,facing,attack,time,role:p.role,fit:true,contacts:contacts(p.id,attack),
            feet:(attack?plan.offense:plan.defense).get(p.id)!(time),ball:motion.football,
            cue:finishCue(p.id,attack,time,positions,motion)});
        }
        actors.finish();
        group.updateMatrixWorld(true);
        for(const mesh of group.children){
          if(!(mesh instanceof SkinnedMesh)||!mesh.visible)continue;
          count++;
          for(const [i,j] of pairs){
            mesh.getVertexPosition(i,a);mesh.getVertexPosition(j,b);
            maxGap=Math.max(maxGap,a.distanceTo(b));
          }
        }
      }
    }
    expect(count).toBe(352);
    expect(maxGap).toBeLessThan(1e-5);
    const firstPerson=new Set(kit.arms.map(i=>kit.surfaceIDs[i]));
    expect(firstPerson.has(surfaces.Sleeve)).toBe(true);
    expect(firstPerson.has(surfaces.Jersey)).toBe(false);
  },30000);
});
