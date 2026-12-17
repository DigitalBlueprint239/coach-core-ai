// Sample both teams on a fixed clock independently of the browser.
const {buildSync}=require('esbuild');
const {resolve}=require('node:path');
const root=resolve(process.env.CC_LIVE_OUTPUT);
const outfile=resolve(root,'stride-check.cjs');
buildSync({platform:'node',format:'cjs',outfile,bundle:true,
 stdin:{loader:'ts',resolveDir:process.cwd(),contents:`
 import {Vector3} from 'three';
 import {plays} from './src/features/coachDemo/catalog';
 import {practiceLooks} from './src/features/coachDemo/rehearsal';
 import {resolveLivePlay} from './src/football-core/livePlay';
 import {gaitPlan} from './src/features/playbook2/v4/scene/gaitPlan';
 import {finishCue} from './src/features/playbook2/v4/scene/finishPose';
 import {solveBody} from './src/features/playbook2/v4/scene/body';
 import {pairedPads} from './src/features/playbook2/v4/scene/pairedPads';
 const full=process.argv.includes('--all');
 const cases=[],up=new Vector3(0,1,0),hz=60;
 for(const call of plays)for(const flip of full?[false,true]:[false])for(const {play,id} of practiceLooks(call,flip)){
   if(!full&&id!=='cover-3')continue;
   const key=call.id+' '+id+(flip?'*':'');
   const model=resolveLivePlay(play),f=model.finish,plan=gaitPlan(play,true,model);
   const tracks=[...play.players,...play.defense.defenders].map(p=>({p,prior:null,obs:{key,role:p.role,plant:0,slip:0,air:0,swing:0,low:0,pump:0,samples:0,step:0,ankle:0,knee:0,hip:0,wrist:0,rotate:0,clearance:1,flight:0,fast:0,loaded:0,sole:0}}));
   for(let i=0;i<=Math.ceil(hz*f.whistle);i++){
     const t=Math.min(f.whistle,i/hz);
     const {motion,positions}=plan.at(t);
     const contacts=pairedPads(plan,t,motion,positions);
     for(const [j,track] of tracks.entries()){
       const {p,prior,obs}=track,attack=j<11;
       const feet=(attack?plan.offense:plan.defense).get(p.id)(t);
       const facing=attack?motion.facing[p.id]:motion.facingDefense[p.id],at=attack?positions[p.id]:motion.defense[p.id];
       const cue=finishCue(p.id,attack,t,positions,motion);
       if(cue.landing)continue;
       const pose=solveBody({at,facing,role:p.role,attack,feet,cue,time:t,ball:motion.football,contacts:contacts(p.id,attack),fit:true});
       const world=joint=>pose[joint].at.clone().applyAxisAngle(up,-facing).add(new Vector3(at.x,0,-at.y));
       const current={at,feet,hip:world('Pelvis'),facing,pump:pose.WristL.at.z-pose.WristR.at.z};
       for(const side of ['L','R']){
         current[side]=world('Boot'+side);current['k'+side]=world('Shin'+side);current['w'+side]=world('Wrist'+side);
       }
       track.prior=current;
       if(!prior)continue;
       const update=(name,n)=>{if(!Number.isFinite(n))throw Error(key+' '+p.role+' '+name); if(n>obs[name]){obs[name]=n;obs[name+'Time']=t;}};
       const speed=hz*Math.hypot(at.x-prior.at.x,at.y-prior.at.y);
       const dir=Math.atan2(at.x-prior.at.x,at.y-prior.at.y)-facing;
       obs.samples++;
       if(speed>4&&Math.cos(dir)>.6){obs.fast++;obs.pump+=Math.abs(current.pump);}
       if(!feet.left.planted&&!feet.right.planted)obs.air++;
       if(!feet.left.planted&&!feet.right.planted&&speed<1.2)obs.low++;
       if(feet.left.planted||feet.right.planted)obs.loaded++;
       update('hip',Math.abs(current.hip.y-prior.hip.y));
       update('rotate',Math.abs(Math.atan2(Math.sin(facing-prior.facing),Math.cos(facing-prior.facing))));
       obs.clearance=Math.min(obs.clearance,current.L.distanceTo(current.R));
       for(const side of ['L','R']){
         const foot=side==='L'?'left':'right';
         const gap=current[side].distanceTo(prior[side]);
         update('ankle',gap);update('knee',current['k'+side].distanceTo(prior['k'+side]));
         update('wrist',current['w'+side].distanceTo(prior['w'+side]));
         if(feet[foot].planted&&prior.feet[foot].planted){
           obs.plant++;
           update('slip',gap);
           update('sole',Math.abs(current[side].y-.094));
         }
         if(feet[foot].planted&&!prior.feet[foot].planted)obs.step++;
         const amount=feet[foot].planted?0:(prior['flight'+side]||0)+1;
         current['flight'+side]=amount;
         update('flight',amount/hz);
       }
     }
   }
   cases.push(...tracks.map(a=>a.obs));
 }
 if(cases.length!==22*(full?78:8))throw Error('unsupported count '+cases.length);
 const summary={};
 for(const metric of ['slip','sole','hip','ankle','knee','wrist','flight','low','rotate']){
    const sorted=[...cases].sort((a,b)=>b[metric]-a[metric]);
    summary[metric]=[sorted[0][metric],sorted[Math.floor(cases.length*.05)][metric],sorted[0].key,sorted[0].role,sorted[0][metric+'Time']];
 }
 const name=process.argv.includes('--before')?'before/':'';
 require('node:fs').writeFileSync(require('node:path').join(process.env.CC_LIVE_OUTPUT,name+(full?'full-':'')+'stride.json'),JSON.stringify({hz,summary,cases},null,1));
 console.log(JSON.stringify(summary));
 `}});
require(outfile);
