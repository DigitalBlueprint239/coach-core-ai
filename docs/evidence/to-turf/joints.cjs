// Exercise the packaged solver for both teams without WebGL or a hardware clock.
const {buildSync}=require('esbuild');
const {resolve}=require('node:path');
const {mkdirSync}=require('node:fs');
const root=resolve(process.env.CC_LIVE_OUTPUT);
mkdirSync(root,{recursive:true});
const outfile=resolve(root,'check-joints.cjs');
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
    const cases=[],errors=[];
    const up=new Vector3(0,1,0);
    for(const call of plays)for(const flip of [false,true])for(const {play,id} of practiceLooks(call,flip)){
      const key=call.id+' '+id+(flip?'*':'');
      const model=resolveLivePlay(play);
      const f=model.finish;
      const plan=gaitPlan(play,true,model);
      let lowestSupport=Infinity;
      for(const feet of [...plan.offense.values(),...plan.defense.values()]){
        for(let i=0;i<=Math.ceil(60*f.whistle);i++)lowestSupport=Math.min(lowestSupport,feet(Math.min(i/60,f.whistle)).hip);
      }
      if(!(lowestSupport>.52))errors.push([key,'extended stance',lowestSupport]);
      if(!f.ground){
        cases.push({key,lowestSupport,result:f.result});
        continue;
      }
      const carrier=play.players.find(p=>p.id===f.targetId);
      const closing=play.defense.defenders.find(p=>p.id===f.tacklerId);
      function pair(t){
        const {motion,positions}=plan.at(t);
        const ball=motion.football;
        const contacts=pairedPads(plan,t,motion,positions);
        const solve=(p,attack)=>{
          const {id,role}=p;
          const at=(attack?positions:motion.defense)[id];
          const facing=(attack?motion.facing:motion.facingDefense)[id];
          const feet=(attack?plan.offense:plan.defense).get(id)(t);
          const cue=finishCue(id,attack,t,positions,motion);
          const pose=solveBody({at,facing,role,attack,feet,ball,cue,fit:true,time:t,contacts:contacts(id,attack)});
          const project=v=>v.applyAxisAngle(up,-facing).add(new Vector3(at.x,0,-at.y));
          const head=project(pose.Head.at.clone());
          const wrist=pose[f.side<0?'WristL':'WristR'];
          const palm=project(new Vector3(0,-.07,0).applyQuaternion(wrist.q).add(wrist.at));
          return {head,palm,knee:Math.min(pose.ShinL.at.y,pose.ShinR.at.y),hip:pose.Pelvis.at.y};
        };
        return {a:solve(carrier,true),d:solve(closing,false),center:new Vector3(ball.x,ball.height,-ball.y)};
      }
      const frames=Math.ceil((f.whistle-f.contact)*120);
      let helmetGap=Infinity,handGap=0;
      for(let i=0;i<=frames;i++){
        const {a,d,center}=pair(f.contact+(f.whistle-f.contact)*i/frames);
        helmetGap=Math.min(helmetGap,a.head.distanceTo(d.head));
        handGap=Math.max(handGap,a.palm.distanceTo(center));
      }
      const touchdown=pair(f.ground.down),last=pair(f.whistle);
      const knee=[touchdown.a.knee,touchdown.d.knee],hip=[last.a.hip,last.d.hip];
      if(!(helmetGap>.4 && handGap<.21 && hip.every(v=>v>.09&&v<.36) && knee.every(v=>v>.07&&v<.16)))errors.push([key,'pose',{helmetGap,handGap,knee,hip}]);
      cases.push({key,frames,lowestSupport,helmetGap,handGap,knee,hip});
    }
    require('node:fs').writeFileSync(__dirname+'/joints.json',JSON.stringify({cases,errors},null,1)+'\\n');
    const pairs=cases.filter(c=>c.frames);
    console.log(cases.length,'calls,',pairs.length,'paired landings,',errors.length,'errors');
    console.log('Minimum stance',Math.min(...cases.map(c=>c.lowestSupport)),'minimum helmet gap',Math.min(...pairs.map(c=>c.helmetGap)),'maximum palm gap',Math.max(...pairs.map(c=>c.handGap)));
    if(errors.length||cases.length!==78||pairs.length!==70){ console.log(JSON.stringify(errors.slice(0,2)));process.exitCode=1; }
  `},
});
require(outfile);
