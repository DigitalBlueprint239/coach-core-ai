import type { Yards } from './types';
export function separateGtPads(tracks:Yards[][]) {
  const n=tracks[0].length-1;
  const originals=tracks.map(track=>track.slice());
  for(let pass=0;pass<14;pass++){
    for(let i=1;i<=n;i++)for(let a=0;a<tracks.length;a++)for(let b=0;b<a;b++){
      const p=tracks[a][i],q=tracks[b][i],dx=p.x-q.x,dy=p.y-q.y;
      if(Math.abs(dx)>.84||Math.abs(dy)>.84)continue;
      const sep=Math.hypot(dx,dy);
      if(sep>=.84||sep<1e-7)continue;
      const push=(.84-sep)/sep*.5;
      tracks[a][i]={x:p.x+dx*push,y:p.y+dy*push};tracks[b][i]={x:q.x-dx*push,y:q.y-dy*push};
    }
    // Smooth only the correction to avoid making a puller skid.
    const radius=pass<8?12:5;
    tracks.forEach((track,j)=>{
      const delta=track.map((p,i)=>({x:p.x-originals[j][i].x,y:p.y-originals[j][i].y}));
      for(let i=1;i<=n;i++){
        let x=0,y=0,sum=0;
        for(let dt=-radius;dt<=radius;dt++){
          const p=delta[Math.max(0,Math.min(n,i+dt))],w=radius+1-Math.abs(dt);
          x+=p.x*w;y+=p.y*w;sum+=w;
        }
        track[i]={x:originals[j][i].x+x/sum,y:originals[j][i].y+y/sum};
      }
    });
  }

}