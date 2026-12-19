// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {plays} from '../../features/coachDemo/catalog';
import {practiceLooks} from '../../features/coachDemo/rehearsal';
import {groundContact,groundPhase} from '../groundContact';
import {resolveLivePlay} from '../livePlay';
import {gap,local} from '../throwFlight';
import type {Yards} from '../types';

function collide(chasing:boolean,mirror=1){
  const runner={x:0,y:0},defender={x:mirror*.26,y:chasing?-.89:.89};
  const beforeRunner={x:0,y:-.6};
  const beforeDefender={x:mirror*.33,y:defender.y+(chasing?-.68:.65)};
  return groundContact({runner,defender,beforeRunner,beforeDefender,time:2,dt:.1,
    runnerRole:'RB',defenderRole:'SAM',side:mirror});
}

function clear(at:Yards,p:Yards,angle:number) {
  const along=Math.sin(angle)*(at.x-p.x)+Math.cos(angle)*(at.y-p.y);
  return gap(at,local(p,angle,0,Math.max(-.85,Math.min(.85,along))));
}

describe('contact and grounding on the shared play clock',()=>{
  it('transfers momentum and loses more ground speed on an opposing fit',()=>{
    const chase=collide(true),front=collide(false);
    expect(chase.ground.closingSpeed).toBeLessThan(front.ground.closingSpeed);
    expect(front.ground.closingSpeed).toBeGreaterThan(11);
    expect(chase.ground.sharedVelocity.y).toBeGreaterThan(6);
    expect(front.ground.sharedVelocity.y).toBeLessThan(0);
    expect(chase.frames).toBeGreaterThan(front.frames);
    expect(chase.at(chase.frames).runner.y).toBeGreaterThan(front.at(front.frames).runner.y+1);
  });

  it('keeps the initial contact positions and handles opposite directions without switching shoulders',()=>{
    for(const chasing of [false,true]){
      const right=collide(chasing),left=collide(chasing,-1);
      expect(gap(right.at(0).runner,{x:0,y:0})).toBeLessThan(1e-9);
      expect(gap(right.at(0).defender,{x:.26,y:chasing?-.89:.89})).toBeLessThan(1e-9);
      for(let i=0;i<=right.frames;i++){
        const a=left.at(i),b=right.at(i);
        expect(gap(a.runner,a.defender)).toBeGreaterThan(.8);
        expect(gap(a.runner,a.defender)).toBeLessThan(1.04);
        for(const role of ['runner','defender'] as const){
          expect(a[role].x).toBeCloseTo(-b[role].x,7);
          expect(a[role].y).toBeCloseTo(b[role].y,7);
        }
      }
      expect(right.at(right.frames+10)).toEqual(right.at(right.frames));
    }
  });

  it('keeps the ball with the runner, the pair together and other athletes clear across all live looks',()=>{
    let falls=0,misses=0;
    for(const call of plays)for(const flip of [false,true])for(const {play,id} of practiceLooks(call,flip)){
      const name=[call.id,id,flip].join('/');
      const model=resolveLivePlay(play),f=model.finish!;
      if(!f.ground){
        expect(f.result,name).toBe('incomplete');
        expect(model.events.some(e=>e.label==='Down')).toBe(false);
        expect(model.sample(f.whistle).carrier).toBeUndefined();
        misses++;
        continue;
      }
      const ground=f.ground;
      expect(ground.down).toBeGreaterThan(f.contact);
      expect(f.whistle).toBeGreaterThan(ground.down);
      const tail=name.includes('counter-trey')?['Contact','Assist','Down','Whistle']:['Contact','Down','Whistle'];
      expect(model.events.slice(-tail.length).map(e=>e.label)).toEqual(tail);
      expect(groundPhase(f,f.contact).drop).toBe(0);
      expect(groundPhase(f,f.whistle).drop).toBe(1);
      let minimum=Infinity,maximum=0,release=0,high=0,low=Infinity;
      const landing=model.liveMotion!(ground.down);
      for(let i=0;i<=100;i++){
        const t=f.contact+(f.whistle-f.contact)*i/100;
        const at=model.sample(t),pose=model.liveMotion!(t);
        const gapNow=gap(at.positions[f.targetId],pose.defense[f.tacklerId!]);
        minimum=Math.min(minimum,gapNow);
        maximum=Math.max(maximum,gapNow);
        if(at.carrier!==f.targetId||pose.football?.phase!=='carry')release++;
        high=Math.max(high,pose.football!.height);low=Math.min(low,pose.football!.height);
      }
      expect(minimum,name).toBeGreaterThan(.8);
      expect(maximum,name).toBeLessThan(1.04);
      expect(release,name).toBe(0);
      expect(low,name).toBeGreaterThan(.18);
      expect(high,name).toBeLessThan(1.5);
      const final=model.sample(f.whistle);
      const motion=model.liveMotion!(f.whistle);
      const a=final.positions[f.targetId],b=motion.defense[f.tacklerId!];
      expect(gap(b,local(a,ground.heading,ground.side*.89,-.22)),name).toBeLessThan(.001);
      expect(motion.football!.height,name).toBeLessThan(.95);
      expect(motion.football!.height,name).toBeGreaterThan(.22);
      const others=[...Object.entries(final.positions).filter(([k])=>k!==f.targetId),
        ...Object.entries(motion.defense).filter(([k])=>k!==f.tacklerId)];
      expect(others).toHaveLength(20);
      const clearance=Math.min(...others.map(([,p])=>Math.min(clear(p,a,ground.heading),clear(p,b,ground.heading))));
      expect(clearance,name).toBeGreaterThan(.74);
      expect(model.liveMotion!(ground.down)).toEqual(landing);
      falls++;
    }
    expect([falls,misses]).toEqual([114,14]);
  },20000);
});
