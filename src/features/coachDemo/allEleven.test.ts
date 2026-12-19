import { describe,expect,it } from 'vitest';
import { plays } from './catalog';
import { practiceLooks,practicePlay,demoRead } from './rehearsal';
import { resolveRehearsal } from '../../football-core/zoneRehearsal';
import { teachingMotion } from '../../football-core/teachingMotion';
import { assignRoute, flipPlay, setBlock } from '../../football-core/playEditsV4';
import { applyProtection, protectionReview } from '../../football-core/protection';
import { togglePressure, setRotation } from '../../football-core/pressure';
import { positionOnTrack } from '../../football-core/timelineV4';
import type { Yards } from '../../football-core/types';

const distance=(a:Yards,b:Yards)=>Math.hypot(a.x-b.x,a.y-b.y);
const get=(id:string)=>practicePlay(plays.find(p=>p.id===id)!)!;
const slant=get('slant-flat');

describe('live coach examples',()=>{
  it('accounts for all 22 players and keeps the lanes apart in every direction and coverage',()=>{
    let reps=0;
    for(const call of plays)for(const mirror of [false,true]){
      for(const {play:p,id} of practiceLooks(call,mirror)){
        const m=resolveRehearsal(p);
        const label=[call.id,id,mirror].join(' ');
        const players=[...p.players,...p.defense!.defenders];
        const moved=players.map(()=>0);
        expect(Object.keys(m.jobs),label).toHaveLength(11);
        expect(m.warnings.join(' '),label).not.toMatch(/no animation/i);
        let nearest=Infinity,topSpeed=0;
        let prev:Yards[]=[];
        for(let i=0;i<=Math.ceil(30*m.duration);i++){
          const t=i/30,frame=m.sample(t),motion=teachingMotion(p,m,t,true);
          const roots=players.map((u,j)=>j<11?frame.positions[u.id]:motion.defense[u.id]);
          roots.forEach((at,j)=>{
            moved[j]=Math.max(moved[j],distance(at,players[j].at));
            if(prev.length)topSpeed=Math.max(topSpeed,distance(at,prev[j])*30);
            for(let h=0;h<j;h++)nearest=Math.min(nearest,distance(at,roots[h]));
          });
          prev=roots;
        }
        expect(players.filter((_,i)=>moved[i]<.1).map(u=>u.role),label).toEqual([]);
        expect(nearest,label).toBeGreaterThan(.8);
        expect(topSpeed,label).toBeLessThan(10.5);
        reps++;
      }
    }
    expect(reps).toBe(128);
  },20000);

  it('snaps, sets and scans in Slant Flat, keeping quick game shallower than longer drops',()=>{
    const m=resolveRehearsal(slant),long=resolveRehearsal(get('four-verticals'));
    expect(m.sample(-.1).carrier).toBe('p3');
    expect(m.sample(.1).carrier).toBeUndefined();
    expect(m.sample(.25).carrier).toBe('p6');
    expect(m.sample(.57).positions.p6.y).toBeCloseTo(-5.73);
    expect(long.sample(.98).positions.p6.y).toBeLessThan(-6.55);
    expect(m.sample(1.06).positions.p7.y).toBeGreaterThan(-4);
    const fit=teachingMotion(slant,m,1.06,true);
    expect(fit.contacts.map(x=>x.offenseId).sort()).toEqual(['p1','p2','p4','p5']);
    expect(m.jobs.p3.title).toMatch(/Right A/);
    expect(m.jobs.p7.title).toMatch(/Scan left/);
    expect(m.jobs.p3.target).toBeUndefined();
    expect(m.sample(m.duration).carrier).toBe('p6');
    expect(teachingMotion(slant,m,1.06,false)).toEqual(fit);
  });

  it('reflects the call, set points, targets and read without rewriting the original play',()=>{
    const a=resolveRehearsal(slant),flipped=flipPlay(slant),b=resolveRehearsal(flipped);
    expect(b.jobs.p7.title).toMatch(/Scan right/);
    expect(b.jobs.p3.title).toMatch(/Left A/);
    expect(a.jobs.p1.target).toBe(b.jobs.p1.target);
    for(const t of [0,.29,.65,1.1,1.8]){
      const before=a.sample(t),after=b.sample(t);
      for(const {id} of slant.players){
        expect(after.positions[id].x).toBeCloseTo(-before.positions[id].x);
        expect(after.positions[id].y).toBeCloseTo(before.positions[id].y);
      }
    }
    const edited=assignRoute(slant,'p8','go');
    const model=resolveRehearsal(edited);
    expect(demoRead(edited)).toBeUndefined();
    expect(model.jobs.p6.detail).not.toMatch(/slant/i);
    expect(model.jobs.p7).toEqual(a.jobs.p7);
    expect(model.sample(1.2).positions.p8).toEqual(positionOnTrack(model.routes.find(r=>r.playerId==='p8')!,1.2));
    expect(demoRead(slant)?.answer).toMatch(/slant/);
  });

  it('honors the point, release, rotation, added rushers and unaccounted threats',()=>{
    const will=togglePressure(slant,'d7');
    const blitz=togglePressure(will,'d6');
    const m=resolveRehearsal(blitz);
    expect(m.jobs.p7.target).toBe('WILL');
    expect(m.jobs.p3.target).toBe('MIKE');
    expect(teachingMotion(blitz,m,1.5,true).contacts).toHaveLength(6);
    const overloaded=togglePressure(blitz,'d5');
    expect(protectionReview(overloaded)?.freeIds).toContain('d5');
    expect(resolveRehearsal(overloaded).warnings.join(' ')).toContain('SAM');
    const rotated=setRotation(slant,'cover-2');
    expect(teachingMotion(rotated,resolveRehearsal(rotated),1.1,true).defense.d10.y)
      .toBeGreaterThan(teachingMotion(slant,resolveRehearsal(slant),1.1,true).defense.d10.y);
    const five=applyProtection(slant,{kind:'big-on-big',side:'right',pointId:'d6'});
    const release=assignRoute(five,'p7','flat');
    const f=resolveRehearsal(release);
    expect(f.pass).toBeDefined();
    expect(f.sample(1).positions.p7).toEqual(positionOnTrack(f.routes.find(r=>r.playerId==='p7')!,1));
    expect(resolveRehearsal(setBlock(slant,'p1','base')).pass).toBeUndefined();
  });
});
