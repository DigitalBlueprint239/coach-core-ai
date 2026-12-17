// Same sampler and distance conventions on each version. --baseline also
// reads the previous four solver files from local Git without checking out.
import {build} from 'esbuild';
import {execFileSync} from 'node:child_process';
import {relative} from 'node:path';
import assert from 'node:assert/strict';

const base='bdef8cd58400c1d93457b10324aa5900457ec081';
const root=process.cwd();
const scene='./src/features/playbook2/v4/scene';
async function measure(previous) {
  const {outputFiles}=await build({
    stdin:{contents:`
      export {Vector3} from 'three'
      export {newZoneRehearsal} from './src/football-core/zoneRehearsal'
      export {gaitPlan} from '${scene}/gaitPlan'
      export {solveBody} from '${scene}/body'
    `,resolveDir:root},
    bundle:true,write:false,format:'esm',platform:'node',
    plugins:previous?[{name:'studio-baseline',setup(b){
      b.onLoad({filter:/[\\/](body|footwork|gaitPlan|teachingMotion)\.ts$/},({path})=>{
        const source=relative(root,path).replaceAll('\\','/');
        if (!source.startsWith('src/')) return;
        return {contents:execFileSync('git',['show',base+':'+source],{encoding:'utf8'}),loader:'ts'};
      });
    }}]:[],
  });
  const mod=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
  const {gaitPlan,newZoneRehearsal,solveBody,Vector3}=mod;
  const up=new Vector3(0,1,0);
  const runs=[];
  for(const direction of ['strong','weak']) for(const fit of [false,true]){
    const play=newZoneRehearsal('synthetic',direction);
    const plan=gaitPlan(play,fit);
    let count=0, total=0, worst=0, separation=Infinity, ankles=Infinity;
    let unsupported=0, frontSamples=0;
    for(let tick=0;tick<=408;tick++){
      const time=tick/240;
      const {motion,positions}=plan.at(time);
      const offense=new Map(),defense=new Map();
      for (const p of [...play.players,...play.defense.defenders]){
        const attack='onLine' in p;
        const {id,role}=p;
        const line=/^(LT|LG|C|RG|RT|DE-S|DE-W|DT-S|NT)$/.test(role);
        if(!line && role!=='QB' && role!=='RB') continue;
        const at=attack?positions[id]:motion.defense[id];
        const facing=attack?motion.facing[id]:motion.facingDefense[id];
        const feet=(attack?plan.offense:plan.defense).get(id)(time);
        if (line && feet.moving){
          frontSamples++;
          if(!feet.left.planted && !feet.right.planted) unsupported++;
        }
        const contacts=motion.contacts.filter(c=>attack?c.offenseId===id:fit&&c.defenseId===id)
          .map(c=>({at:attack?motion.defense[c.defenseId]:positions[c.offenseId],weight:c.weight,
            facing:attack?motion.facingDefense[c.defenseId]:motion.facing[c.offenseId]}));
        const body=solveBody({role,at,attack,time,fit,feet,facing,ball:motion.football,contacts});
        const field=v=>v.clone().applyAxisAngle(up,-facing).add(new Vector3(at.x,0,-at.y));
        const gloves=[body.ForearmL,body.ForearmR].map(j=>field(new Vector3(0,-.36,0).applyQuaternion(j.q).add(j.at)));
        const local=v=>v.clone().sub(field(body.Torso.at)).applyAxisAngle(up,facing).applyQuaternion(body.Torso.q.clone().invert());
        (attack?offense:defense).set(id,{gloves,local});
        if(role==='RB') ankles=Math.min(ankles,body.BootL.at.distanceTo(body.BootR.at));
      }
      if(time>=.4 && time<=.95) {
        const hands=role=>offense.get(play.players.find(p=>p.role===role).id).gloves;
        for(const a of hands('QB')) for(const b of hands('RB')) separation=Math.min(separation,a.distanceTo(b));
      }
      if(time<.6) continue;
      for(const c of motion.contacts) for(const glove of offense.get(c.offenseId).gloves){
        const p=defense.get(c.defenseId).local(glove);
        const depth=.254-.042*Math.min(1,Math.max(0,(Math.abs(p.x)-.13)/.18));
        const miss=Math.abs(p.z+depth);
        worst=Math.max(worst,miss);
        total+=miss;
        count++;
      }
    }
    assert.ok(count>500 && frontSamples>0 && Number.isFinite(separation+ankles+total));
    runs.push({direction,fit,frontSamples,unsupported,ankles,separation,count,mean:total/count,worst});
  }
  return runs;
}
const studio=process.argv.includes('--baseline')?await measure(true):undefined;
const current=await measure(false);
console.log(JSON.stringify({hz:240,units:'yards',baseline:studio?base:undefined,studio,current},null,2));
