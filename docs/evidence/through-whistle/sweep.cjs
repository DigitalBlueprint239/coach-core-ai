// Launch from the repository root with CC_LIVE_OUTPUT set to a disposable directory.
const {buildSync}=require('esbuild');
const {resolve}=require('node:path');
const {mkdirSync}=require('node:fs');
const root=resolve(process.env.CC_LIVE_OUTPUT);
mkdirSync(root,{recursive:true});
const outfile=resolve(root,'through-whistle.cjs');
buildSync({platform:'node',format:'cjs',outfile,bundle:true,
  stdin:{loader:'ts',resolveDir:process.cwd(),contents:`
    import {plays} from './src/features/coachDemo/catalog';
    import {practiceLooks} from './src/features/coachDemo/rehearsal';
    import {resolveLivePlay} from './src/football-core/livePlay';
    import {teachingMotion} from './src/football-core/teachingMotion';
    const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
    const cases=[];
    for(const call of plays)for(const flip of [false,true])for(const {play,id} of practiceLooks(call,flip)){
      const key=call.id+' '+id+(flip?'*':'');
      const m=resolveLivePlay(play),f=m.finish;
      if(!f) throw Error(key);
      const group=[...play.players,...play.defense.defenders];
      const roots=(t)=>{
        const frame=m.sample(t),motion=teachingMotion(play,m,t,true);
        const pts=group.map((u,j)=>j<11?frame.positions[u.id]:motion.defense[u.id]);
        const heading=group.map((u,j)=>j<11?motion.facing[u.id]:motion.facingDefense[u.id]);
        return {pts,heading,b:motion.football};
      };
      let max=0,min=Infinity,angle=0,peak=0;
      let prev=roots(0);
      for(let i=1;i<=Math.ceil(60*m.duration);i++){
        const cur=roots(i/60);
        peak=Math.max(peak,60*Math.hypot(cur.b.height-prev.b.height,distance(cur.b,prev.b)));
        for(let j=0;j<group.length;j++){
          max=Math.max(max,60*distance(cur.pts[j],prev.pts[j]));
          const dy=cur.heading[j]-prev.heading[j];
          angle=Math.max(angle,Math.abs(Math.atan2(Math.sin(dy),Math.cos(dy))));
          for(let k=0;k<j;k++)min=Math.min(min,distance(cur.pts[j],cur.pts[k]));
        }
        prev=cur;
      }
      const stop=roots(f.whistle);
      const slow=Math.min(...roots(f.arrival).pts.map((a,j)=>distance(a,stop.pts[j])));
      if(!(group.length===22 && max<10.6 && min>.8 && angle<.32 && peak<34 && slow>.035))throw Error(key);
      cases.push({key,max,min,angle,peak,slow,f});
    }
    if(cases.length!==78)throw Error('Check supported play list');
    require('node:fs').writeFileSync(__dirname+'/analysis.json',JSON.stringify(cases,null,1)+'\\n');
    console.log(cases.length,'cases passed,',Math.min(...cases.map(r=>r.min)),'yard minimum separation');
  `},
});
require(outfile);
