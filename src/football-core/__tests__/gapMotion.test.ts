// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {gapProblem,newGapPlay} from '../gapPlays';
import {flipPlay,movePlayer,setBall,setDefense} from '../playEditsV4';
import {resolveLivePlay} from '../livePlay';
import {gap} from '../throwFlight';
import {setPreSnapMove} from '../preSnapPath';
import {reactionOptions} from '../reactionPlan';
import type {PlayDocV4} from '../playDocumentV4';
import type {Yards} from '../types';

const get=(p:PlayDocV4,role:string)=>p.players.find(x=>x.role===role)!;
const kinds=['counter','power','iso'] as const;
const hashes=['left','middle','right'] as const;
const shells=['cover-2','cover-3'] as const;
const cases=kinds.flatMap(kind=>hashes.flatMap(hash=>shells.map(coverage=>({kind,hash,coverage}))));

function check(play:PlayDocV4){
  const rep=resolveLivePlay(play),finish=rep.finish!;
  expect(finish).toMatchObject({kind:'run',result:'tackle',arrival:.8});
  const id=(role:string)=>get(play,role).id;
  expect(rep.zone).toBe(false);
  expect(rep.sample(0).carrier).toBeUndefined();
  expect(rep.sample(.25).carrier).toBe(id('QB'));
  expect(rep.sample(.799).carrier).toBe(id('QB'));
  expect(rep.sample(.8).carrier).toBe(id('RB'));
  expect(rep.sample(rep.duration).carrier).toBe(id('RB'));
  expect(rep.sample(rep.duration).positions[id('RB')]).toEqual(finish.spot);
  expect(rep.events.at(-1)).toMatchObject({label:'Whistle',t:rep.duration});
  expect(rep.events.every((e,i)=>!i||e.t>rep.events[i-1].t)).toBe(true);
  expect(Object.keys(rep.jobs)).toHaveLength(11);
  const defenders=play.defense!.defenders;
  const roleById=new Map(defenders.map(d=>[d.id,d.role]));
  const crew=[...play.players,...defenders];
  const touches=new Set<string>();
  const work=Array<number>(22).fill(0);
  let min=Infinity,speed=0,yaw=0,ballSpeed=0;
  let before:Yards[]=[],angles:number[]=[];
  let ball=rep.liveMotion!(0).football!;
  for(let i=0;i<=Math.ceil(rep.duration*60);i++){
    const t=i/60;
    const frame=rep.sample(t),pose=rep.liveMotion!(t);
    const spots=crew.map((p,j)=>j<11?frame.positions[p.id]:pose.defense[p.id]);
    const faces=crew.map((p,j)=>j<11?pose.facing[p.id]:pose.facingDefense[p.id]);
    if(!i)expect(spots).toEqual(crew.map(p=>p.at));
    const b=pose.football!;
    ballSpeed=Math.max(ballSpeed,60*Math.hypot(gap(b,ball),ball.height-b.height));
    for(const c of pose.contacts){
      if(c.weight>.4)touches.add(c.offenseId+'/'+roleById.get(c.defenseId));
    }
    for(let j=0;j<22;j++){
      if(i>0){
        work[j]=Math.max(work[j],gap(spots[j],crew[j].at));
        speed=Math.max(speed,60*gap(spots[j],before[j]));
        yaw=Math.max(yaw,Math.acos(Math.cos(angles[j]-faces[j])));
      }
      for(let k=0;k<j;k++)min=Math.min(min,gap(spots[j],spots[k]));
    }
    before=spots;angles=faces;ball=b;
  }
  expect(Math.min(...work)).toBeGreaterThan(.35);
  expect(min).toBeGreaterThan(.8);
  expect(speed).toBeLessThan(10.6);
  expect(yaw).toBeLessThan(.32);
  expect(ballSpeed).toBeLessThan(34);
  for(const x of play.players.filter(p=>p.role!=='QB'&&p.role!=='RB')){
    const job=rep.jobs[x.id];
    expect(touches.has(x.id+'/'+job.target),x.role+' vs '+job.target).toBe(true);
    if(job.secondTarget)expect(touches.has(x.id+'/'+job.secondTarget),x.role+' vs '+job.secondTarget).toBe(true);
  }
  expect(touches.has(id('RB')+'/SS')).toBe(true);
  return rep;
}

describe('under-center runs from the actual snap alignment',()=>{
  it.each(cases)('$kind $coverage at $hash through the whistle, mirrored and edited',({kind,hash,coverage})=>{
    const source=setBall(setDefense(newGapPlay(kind),coverage),hash);
    const edited=movePlayer(movePlayer(movePlayer(source,get(source,'FB').id,
      {...get(source,'FB').at,y:coverage==='cover-2'?-3.5:-4}),get(source,'RB').id,
      {x:0,y:coverage==='cover-2'?-7:-6}),get(source,'Z').id,{x:11,y:-3});
    for(const original of [source,edited]){
      const mirror=flipPlay(original);
      expect(gapProblem(original,kind)).toBeUndefined();
      expect(gapProblem(mirror,kind)).toBeUndefined();
      const a=check(original),b=check(mirror);
      expect(a.duration).toBe(b.duration);
      for(const t of [0,.45,.8,1.32,2.02,2.6,a.duration]){
        const points=(rep:typeof a)=>[...Object.values(rep.sample(t).positions),
          ...Object.values(rep.liveMotion!(t).defense),rep.sample(t).ball!];
        expect(points(a).map(p=>({x:-p.x+0,y:p.y}))).toEqual(points(b));
      }
      const runner=get(original,'RB').id;
      const fits=a.sample(1.91).positions;
      expect(fits[runner].x).toBeGreaterThan(kind==='iso'?2:4);
      expect(fits[runner].x).toBeLessThan(kind==='iso'?4:6);
      if(kind==='counter')expect(a.sample(.24).positions[runner].x).toBeLessThan(-.5);
    }
  });
  it.each(kinds)('preserves the %s run after a shift or jet with a named safety pair',kind=>{
    for(const move of ['jet','shift'] as const){
      const base=newGapPlay(kind);
      const z=get(base,'Z').id;
      const moved=setPreSnapMove(base,z,{kind:move,direction:'right',width:3,duration:1});
      const reaction=reactionOptions(moved,z).find(c=>c.kind==='rock');
      expect(reaction).toBeDefined();
      for(const rep of [{...moved,reaction},flipPlay({...moved,reaction})]){
        expect(gapProblem(rep,kind)).toBeUndefined();
        const m=resolveLivePlay(rep),start=m.preSnap!.start;
        const hats=m.preSnap!.reaction!.ids;
        expect(hats).toHaveLength(2);
        for(const key of hats)expect(m.liveMotion!(start).defense[key]).not.toEqual(m.liveMotion!(0).defense[key]);
        expect(m.sample(start).positions[z]).not.toEqual(m.sample(0).positions[z]);
        for(const t of [-.05,-1/60,-.001,0]){
          const frame=m.sample(t),pose=m.liveMotion!(t);
          expect(Number.isFinite(frame.headings[z])).toBe(true);
          expect(Object.keys(frame.positions)).toHaveLength(11);
          expect(Object.keys(pose.defense)).toHaveLength(11);
        }
        expect(m.sample(0).positions[z]).toEqual(get(rep,'Z').at);
        expect(m.sample(m.duration).carrier).toEqual(get(rep,'RB').id);
      }
    }
  });
});
