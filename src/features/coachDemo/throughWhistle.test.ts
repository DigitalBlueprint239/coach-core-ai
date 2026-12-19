// @vitest-environment node
import { describe,expect,it } from 'vitest';
import { plays } from './catalog';
import { practiceLooks,practicePlay } from './rehearsal';
import { resolveLivePlay } from '../../football-core/livePlay';
import { teachingMotion } from '../../football-core/teachingMotion';
import { gap } from '../../football-core/throwFlight';
import { breakdown,isolate } from '../playbook2/v4/studio';
import type { Yards } from '../../football-core/types';

const slant=plays.find(c=>c.id==='slant-flat')!;
const get=(look:string)=>practiceLooks(slant,false).find(item=>item.id===look)!.play;

describe('live rehearsal from the snap through the whistle',()=>{
  it('keeps every athlete engaged and the ball continuous on all 128 live combinations',()=>{
    let reps=0,passes=0,breakups=0,runs=0;
    for(const call of plays)for(const flip of [false,true])for(const {play:p,id} of practiceLooks(call,flip)){
      const key=[call.id,id,flip].join(' ');
      const m=resolveLivePlay(p),f=m.finish!;
      expect(f,key).toBeDefined();
      expect(Object.keys(m.jobs),key).toHaveLength(11);
      expect(m.events.at(-1),key).toMatchObject({label:'Whistle',t:m.duration});
      expect(m.events.every((e,i)=>i===0||e.t>m.events[i-1].t),key).toBe(true);
      expect(m.duration,key).toBeGreaterThan(f.arrival);
      const group=[...p.players,...p.defense!.defenders];
      expect(group,key).toHaveLength(22);
      const roots=(t:number)=>{
        const frame=m.sample(t),pose=teachingMotion(p,m,t,true);
        return group.map((u,i)=>i<11?frame.positions[u.id]:pose.defense[u.id]);
      };
      const atControl=roots(f.arrival),final=roots(f.whistle);
      const minWork=Math.min(...atControl.map((pt,j)=>gap(pt,final[j])));
      expect(minWork,key).toBeGreaterThan(.035);
      let prev:Yards[]=[],priorYaw:number[]=[];
      let nearest=Infinity,speed=0,turn=0,ballSpeed=0;
      let football=m.liveMotion!(0).football!;
      for(let i=0;i<=Math.ceil(60*m.duration);i++){
        const t=i/60,points=roots(t),pose=m.liveMotion!(t);
        const yaw=group.map((u,j)=>j<11?pose.facing[u.id]:pose.facingDefense[u.id]);
        const b=pose.football!;
        ballSpeed=Math.max(ballSpeed,60*Math.hypot(b.height-football.height,gap(b,football)));
        for(let j=0;j<points.length;j++){
          if(i){
            speed=Math.max(speed,60*gap(points[j],prev[j]));
            turn=Math.max(turn,Math.acos(Math.cos(yaw[j]-priorYaw[j])));
          }
          for(let k=0;k<j;k++)nearest=Math.min(nearest,gap(points[j],points[k]));
        }
        prev=points;priorYaw=yaw;football=b;
      }
      expect(nearest,key).toBeGreaterThan(.8);
      expect(speed,key).toBeLessThan(10.6);
      expect(turn,key).toBeLessThan(.32);
      expect(ballSpeed,key).toBeLessThan(34);
      expect(m.sample(0).carrier,key).toBeUndefined();
      expect(m.sample(.25).carrier,key).toBe(f.qbId);
      expect(m.sample(f.release-.001).carrier,key).toBe(f.qbId);
      if(f.kind==='pass'){
        passes++;
        expect(f.readAt,key).toBeLessThan(f.release);
        const mid=(f.release+f.arrival)/2;
        for(const t of [f.release,mid,f.arrival-.001]){
          expect(m.sample(t).carrier,key).toBeUndefined();
          expect(m.liveMotion!(t).football!.phase,key).toBe('flight');
        }
        expect(m.liveMotion!(mid).football!.height,key).toBeGreaterThan(1.59);
        expect(gap(m.sample(f.arrival).ball!,m.sample(f.arrival).positions[f.targetId]),key).toBeCloseTo(.56,3);
      }else{
        runs++;
        expect(m.sample(1.7).positions[f.targetId].y,key).toBeLessThan(f.spot.y);
      }
      if(f.result==='incomplete'){
        breakups++;
        expect(m.liveMotion!(f.whistle).football!.height,key).toBeLessThan(.2);
        expect(m.events.some(e=>e.label==='Catch'),key).toBe(false);
      }else if(f.result==='tackle'){
        expect(f.contact,key).toBeGreaterThan(f.arrival);
        expect(f.whistle,key).toBeGreaterThan(f.contact);
        expect(gap(m.liveMotion!(f.whistle).defense[f.tacklerId!],f.spot),key).toBeLessThan(1.04);
      }
      for(const t of [f.arrival,f.contact,f.whistle]){
        expect(m.sample(t).carrier,key).toBe(f.result==='incomplete'?undefined:f.targetId);
      }
      expect(m.sample(m.duration+1),key).toEqual(m.sample(f.whistle));
      expect(roots(f.arrival),key).toEqual(atControl);
      reps++;
    }
    expect([reps,passes,runs]).toEqual([128,104,24]);
    expect(breakups).toBeGreaterThan(0);
    expect(breakups).toBeLessThan(passes);
  },30000);

  it('switches from the slant to the flat when the window closes, and isolates both ends of the pass',()=>{
    for(const [look,role] of [['cover-3','Z'],['cover-2','Y']]){
      const p=get(look),m=resolveLivePlay(p),f=m.finish!;
      expect(p.players.find(u=>u.id===f.targetId)?.role).toBe(role);
      expect(f.result).toBe('tackle');
      const cut=breakdown(p,m,f.qbId);
      expect(cut.at(-1)?.to).toBe(f.whistle);
      const pair=isolate(p,m,f.targetId,'assignment')!;
      expect(pair.showBall).toBe(true);
      expect(pair.offense.has(f.qbId)).toBe(true);
      expect(pair.defense.has(f.tacklerId!)).toBe(true);
      const pre=m.liveMotion!(f.readAt);
      const replay=resolveLivePlay(p);
      replay.sample(replay.duration);
      expect(replay.liveMotion!(f.readAt)).toEqual(pre);
    }
  });

  it('mirrors all 22 pursuit paths while keeping the passer right handed',()=>{
    for(const call of plays){
      const p=practicePlay(call),r=practicePlay(call,true);
      if(!p||!r)continue;
      const a=resolveLivePlay(p),b=resolveLivePlay(r),f=a.finish!;
      expect(b.finish?.targetId).toBe(f.targetId);
      expect(b.duration).toBeCloseTo(a.duration,5);
      for(const t of [f.release,f.arrival,f.contact,f.whistle]){
        const mirror=(left:Record<string,Yards>,right:Record<string,Yards>)=>{
          for(const [k,pt] of Object.entries(left)){
            expect(pt.x).toBeCloseTo(-right[k].x,5);
            expect(pt.y).toBeCloseTo(right[k].y,5);
          }
        };
        mirror(a.sample(t).positions,b.sample(t).positions);
        mirror(a.liveMotion!(t).defense,b.liveMotion!(t).defense);
      }
      if(f.kind==='pass'){
        expect(a.liveMotion!(f.release).football!.exchangeSide).toBe(1);
        expect(b.liveMotion!(f.release).football!.exchangeSide).toBe(1);
      }
    }
  });
});
