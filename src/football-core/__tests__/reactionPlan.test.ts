import {describe,expect,it} from 'vitest';
import {plays} from '../../features/coachDemo/catalog';
import {practiceLooks} from '../../features/coachDemo/rehearsal';
import {setDefensiveCall} from '../defensiveCalls';
import {liveFronts} from '../defense';
import {isPassRusher} from '../passFront';
import type {DefensiveReaction,PlayDocV4} from '../playDocumentV4';
import {flipPlay,setBall,setDefense,setRouteDepth} from '../playEditsV4';
import {motionPaths,setPreSnapMove,type MovementKind} from '../preSnapPath';
import {planReaction,reactionOptions,reactionUnavailable} from '../reactionPlan';
import {resolveRehearsal} from '../zoneRehearsal';

const stock=(id='slant-flat',front='43-over',shell='cover-3')=>
  practiceLooks(plays.find(p=>p.id===id)!,false,front).find(l=>l.id===shell)!.play;
const off=(p:PlayDocV4,role:string)=>p.players.find(q=>q.role===role)!.id;
const def=(p:PlayDocV4,role:string)=>p.defense!.defenders.find(q=>q.role===role)!.id;
const move=(p:PlayDocV4,role='Y',kind:MovementKind='jet')=>setPreSnapMove(p,off(p,role),{kind});
const spots=(p:PlayDocV4)=>Object.fromEntries(p.defense!.defenders.map(d=>[d.id,d.at]));
function call(p:PlayDocV4,kind:DefensiveReaction['kind'],first:string,second?:string,role='Y'):DefensiveReaction{
  return {kind,moverId:off(p,role),defenderId:def(p,first),...(second&&{partnerId:def(p,second)})};
}

describe('Defensive reactions on the shared motion clock',()=>{
  it('keeps all 11 at their marks unless the coach calls an available response',()=>{
    const p=move(stock());
    expect(planReaction(p).status).toBe('hold');
    expect(planReaction(p).sample(-1)).toEqual(spots(p));
    for(const reaction of [
      call(p,'bump','SAM','SAM'),call(p,'bump','MIKE'),call(p,'bump','SAM','DE-S'),
      call(p,'rock','SAM','SS'),call(p,'travel','SS'),call(p,'rock','SS','FS','H'),
      {...call(p,'bump','SAM','SS'),defenderId:'removed'},
    ]){
      const plan=planReaction(p,reaction);
      expect(plan.status).toBe('blocked');
      expect(plan.ids).toEqual([]);
      expect(plan.sample(-1)).toEqual(spots(p));
      expect(plan.trails).toEqual({});
    }
    expect(reactionUnavailable(p,off(p,'Y'))).toBe('');
    expect(reactionUnavailable(p,off(p,'X'))).toMatch(/complete motion or shift/);
    expect(planReaction({...p,defense:undefined},call(p,'rock','SS','FS')).status).toBe('blocked');
  });

  it('holds invalid alignments and response paths at the installed marks',()=>{
    const p=move(stock());
    const reaction=call(p,'rock','SS','FS');
    const ss=p.defense!.defenders.find(d=>d.role==='SS')!;
    ss.at={x:-25,y:6};
    expect(planReaction(p,reaction).message).toMatch(/SS would cross the sideline/);
    ss.at={x:30,y:6};
    expect(reactionOptions(p,reaction.moverId)).toEqual([]);
    expect(reactionUnavailable(p,reaction.moverId)).toMatch(/Move SS inside/);
    ss.at={...p.defense!.defenders.find(d=>d.role==='FS')!.at};
    expect(planReaction(p,reaction).message).toMatch(/Separate/);
    expect(planReaction(p,reaction).sample(-1)).toEqual(spots(p));
  });

  it('supports all 1,020 Cover 3 preset drawings across five fronts without changing a snap job',()=>{
    let checked=0;
    for(const entry of ['slant-flat','inside-zone@1'])for(const front of liveFronts){
      const p=stock(entry,front.id);
      for(const hash of ['left','middle','right'] as const){
        const aligned=setBall(p,hash);
        for(const side of [aligned,flipPlay(aligned)]){
          for(const role of ['H','Y','RB','X','Z'])for(const kind of ['jet','orbit','across','return','shift'] as const){
            if(['X','Z'].includes(role)&&kind!=='shift')continue;
            const draft=move(side,role,kind);
            const id=off(draft,role);
            const options=reactionOptions(draft,id);
            const plan=planReaction(draft,options[0]);
            expect(plan.status,[entry,front.id,hash,role,kind,plan.message].join(' ')).toBe('ready');
            const m=motionPaths(draft)[0];
            const t=(m.timing.startsAt+m.timing.endsAt)/2;
            const snapshot=spots(draft),at=plan.sample(t);
            expect(Object.keys(at)).toHaveLength(11);
            expect(plan.sample(0)).toEqual(snapshot);
            for(const d of draft.defense!.defenders){
              if(plan.ids.includes(d.id)){
                expect(Math.abs(at[d.id].x-d.at.x)).toBeGreaterThan(.01);
                expect(isPassRusher(draft.defense!,d)).toBe(false);
              }else if(at[d.id].x!==d.at.x||at[d.id].y!==d.at.y)throw Error(d.role+' lost leverage');
            }
            checked++;
          }
        }
      }
    }
    expect(checked).toBe(1020);
  },30000);

  it('uses the named mover independently of simultaneous shifts, card order and the subsequent jet',()=>{
    const p=move(move(move(stock()),'X','shift'),'Z','shift');
    const before=structuredClone(p);
    const align=spots(p);
    const shift=call(p,'bump','WILL','MIKE','X');
    const timing=motionPaths(p).find(m=>m.playerId===off(p,'X'))!.timing;
    const start=timing.startsAt;
    const first=planReaction(p,shift),second=planReaction({...p,assignments:[...p.assignments].reverse()},shift);
    expect(first.status).toBe('ready');
    expect(first.sample(start)).not.toEqual(align);
    expect(first.sample(start)).toEqual(second.sample(start));
    expect(first.sample(timing.endsAt)).toEqual(align);
    expect(first.sample(-1)).toEqual(align);
    const follow=planReaction(p,call(p,'rock','SS','FS'));
    expect(follow.status).toBe('ready');
    expect(follow.sample(start)).toEqual(follow.sample(timing.endsAt));
    expect(follow.sample(-1)).not.toEqual(align);
    expect(follow.sample(0)).toEqual(align);
    expect(p).toEqual(before);
  });

  it('returns with the mover and mirrors the complete path on an edited play',()=>{
    const initial=stock();
    const p=move(setRouteDepth(initial,off(initial,'Z'),8),'Y','return');
    const selected=call(p,'rock','SS','FS');
    const normal=planReaction(p,selected);
    const flip=planReaction(flipPlay(p),selected);
    expect(normal.status).toBe('ready');
    expect(flip.status).toBe('ready');
    for(const id of normal.ids){
      expect(normal.trails[id][0]).toEqual(spots(p)[id]);
      expect(normal.trails[id].at(-1)).toEqual(spots(p)[id]);
      expect(normal.trails[id].some(s=>Math.abs(s.x-spots(p)[id].x)>.5)).toBe(true);
      for(const t of [-2,-1.3,-.7,-.2,-.001,0,.5]){
        expect(flip.sample(t)[id].x).toBeCloseTo(-normal.sample(t)[id].x,8);
      }
    }
    const noMotion=setPreSnapMove(p,selected.moverId,null);
    expect(planReaction(noMotion,selected).status).toBe('blocked');
    expect(planReaction(setDefense(p,'cover-1'),selected).status).toBe('blocked');
  });

  it('binds travel to the installed man match, holds an unsafe cross and never follows a protecting back',()=>{
    for(const shell of ['cover-0','cover-1']){
      const p=stock('slant-flat','43-over',shell);
      for(const side of [p,flipPlay(p)]){
        for(const role of ['X','Z','Y']){
          const draft=move(side,role,role==='Y'?(shell==='cover-0'?'return':'jet'):'shift');
          const options=reactionOptions(draft,off(draft,role));
          expect(options).toHaveLength(1);
          const option=options[0];
          expect(option.kind).toBe('travel');
          const model=resolveRehearsal(draft);
          expect(model.pass?.fits[option.defenderId].key?.id).toBe(option.moverId);
          expect(planReaction(draft,option).status).toBe('ready');
          expect(planReaction(draft,call(draft,'travel','MIKE',undefined,role)).status).toBe('blocked');
        }
        if(shell==='cover-0')expect(reactionUnavailable(move(side),off(side,'Y'))).toMatch(/SS would cross SAM/);
        const h=move(side,'H');
        expect(reactionOptions(h,off(h,'H'))).toHaveLength(0);
        expect(reactionUnavailable(h,off(h,'H'))).toMatch(/would cross/);
        const back=move(side,'RB');
        expect(reactionUnavailable(back,off(back,'RB'))).toMatch(/No defender/);
      }
    }
  });

  it('excludes both blitzers and both stunt pairs, and obeys the named post-snap coverage',()=>{
    for(const front of ['43-over','nickel-425','34-base']){
      const base=stock('slant-flat',front);
      const p=move(setDefensiveCall(base,'double-fire+tex+opp-et+roll-3'));
      const d=p.defense!;
      expect(d.rotation).toBe('cover-3');
      expect(d.pressureIds).toHaveLength(2);
      const options=reactionOptions(p,off(p,'Y'));
      expect(options.some(o=>o.kind==='bump')).toBe(true);
      for(const choice of options){
        const plan=planReaction(p,choice);
        expect(plan.status).toBe('ready');
        for(const defender of d.defenders.filter(q=>isPassRusher(d,q))){
          expect(plan.sample(-1)[defender.id]).toEqual(defender.at);
        }
      }
      const match=move(setDefensiveCall(base,'double-fire+tex+opp-et+man-free'),'X','shift');
      const option=reactionOptions(match,off(match,'X'));
      expect(option.map(o=>o.kind)).toEqual(['travel']);
      const fit=resolveRehearsal(match).pass?.fits[option[0].defenderId];
      expect(fit?.key?.id).toBe(off(match,'X'));
    }
  });
});
