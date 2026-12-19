// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {plays} from '../../features/coachDemo/catalog';
import {practicePlay} from '../../features/coachDemo/rehearsal';
import {confirmProgression} from '../checksV4';
import {gamePlayers,isGame,supportsCall,defensiveCalls} from '../callRules';
import {setDefensiveCall} from '../defensiveCalls';
import {liveFronts} from '../defense';
import {resolveLivePlay} from '../livePlay';
import {passFrontIssue,isPassRusher} from '../passFront';
import {assignRoute,flipPlay,setBall,setDefensiveFront} from '../playEditsV4';
import type {PlayDocV4} from '../playDocumentV4';
import {applyProtection,protectionReview} from '../protection';
import {teachingMotion} from '../teachingMotion';
import {resolveRehearsal} from '../zoneRehearsal';

const example=(id:string)=>practicePlay(plays.find(p=>p.id===id)!)!;
const stock=example('slant-flat');
const receiver=(p:PlayDocV4,role:string)=>p.players.find(a=>a.role===role)!.id;
const calls=liveFronts.flatMap(({id})=>{
  const base=setDefensiveFront(stock,id);
  return defensiveCalls.filter(c=>supportsCall(base,c.id)).map(c=>[id,c.id] as const);
});
const player=(p:PlayDocV4,role:string)=>p.defense!.defenders.find(d=>d.role===role)!;

// Check movement in the actual pocket until release, independently of
// whether a quick throw leaves time for a back to meet the far edge.
function distanceAudit(p:PlayDocV4){
  const model=resolveRehearsal(p);
  const defenders=p.defense!.defenders,rush=defenders.filter(d=>isPassRusher(p.defense!,d));
  const fixed=defenders.filter(d=>!rush.includes(d));
  function sample(t:number){
    const frame=model.sample(t),d=teachingMotion(p,model,t,true).defense;
    return [...rush.map(q=>d[q.id]),...fixed.map(q=>d[q.id]),...p.players.map(q=>frame.positions[q.id])];
  }
  let previous=sample(0),nearest=Infinity,fastest=0;
  expect(previous).toHaveLength(22);
  for(let i=1;i<=66;i++){
    const now=sample(i/30);
    for(let j=0;j<rush.length;j++){
      const {x,y}=now[j];
      fastest=Math.max(fastest,30*Math.hypot(x-previous[j].x,y-previous[j].y));
      for(let k=j+1;k<now.length;k++)nearest=Math.min(nearest,Math.hypot(x-now[k].x,y-now[k].y));
    }
    previous=now;
  }
  expect(fastest).toBeLessThanOrEqual(6.6+1e-7);
  expect(nearest).toBeGreaterThan(.9);
}

describe.each(calls)('%s / %s six-man protection',(front,code)=>{
  const base=setDefensiveFront(stock,front);
  it('assigns each rusher exactly once and exchanges across adjacent sets on either slide',()=>{
    for(const side of ['left','right'] as const)for(const kind of ['half-slide','full-slide'] as const){
      const before=applyProtection(base,{kind,side});
      const play=setDefensiveCall(before,code);
      const stored=JSON.stringify(play);
      const check=protectionReview(play)!;
      expect(check).toMatchObject({valid:true,freeIds:[]});
      const d=play.defense!;
      const count=d.defenders.filter(q=>isPassRusher(d,q));
      const targets=Object.values(check.jobs).map(j=>j.targetId).filter(Boolean);
      expect(Object.keys(check.jobs)).toHaveLength(6);
      expect(targets.sort()).toEqual(count.map(q=>q.id).sort());
      expect(check.title).toContain(count.length+' rush');
      const model=resolveRehearsal(play);
      for(const q of count){
        const fit=model.pass!.fits[q.id];
        expect(fit.task).toBe('rush');
        expect(check.jobs[fit.key!.id].targetId).toBe(q.id);
      }
      if(code==='mike-fire'||code==='will-fire'){
        const mike=code==='mike-fire',role=mike?'MIKE':'WILL';
        const rusher=player(play,role);
        const lane=mike?'strong A':front==='34-base'?'weak A':'weak B';
        const job=check.jobs[model.pass!.fits[rusher.id].key!.id];
        expect(job.title).toContain('Pick up '+lane+' · '+role);
        const x=teachingMotion(play,model,1,true).defense[rusher.id].x;
        if(mike)expect(x).toBeGreaterThan(0);
        else if(front==='34-base')expect(x).toBeGreaterThan(-2.3);
        else expect(x).toBeLessThan(-2.3);
      }
      if(isGame(code)){
        const prior=protectionReview(before)!.jobs;
        const {first,loop}=gamePlayers(play);
        const pen=player(play,first),wrap=player(play,loop);
        const owner=(target:string)=>Object.keys(prior).find(k=>prior[k].targetId===target)!;
        expect(check.jobs[owner(pen.id)].targetId).toBe(wrap.id);
        expect(check.jobs[owner(wrap.id)].targetId).toBe(pen.id);
        const middle=teachingMotion(play,model,.56,true).defense;
        expect(middle[pen.id].y).toBeLessThan(middle[wrap.id].y);
        const end=teachingMotion(play,model,1.24,true).defense;
        expect((end[pen.id].x-end[wrap.id].x)*(pen.at.x-wrap.at.x)).toBeLessThan(0);
      }
      distanceAudit(play);
      expect(JSON.stringify(play)).toBe(stored);
    }
  });
  it('keeps rush IDs, assignments and trajectories in sync on an edited hash and its mirror',()=>{
    const original=setDefensiveCall(setBall(base,'left'),code);
    const edited=assignRoute(original,receiver(original,'X'),'hitch',7);
    const p=confirmProgression(edited,['X','Z'].map(name=>receiver(edited,name)));
    const q=flipPlay(p);
    const left=resolveLivePlay(p),right=resolveLivePlay(q);
    expect(left.finish?.kind).toBe('pass');
    expect(right.finish?.kind).toBe('pass');
    expect(q.defense!.packageId).toBe(code);
    const a=protectionReview(p)!.jobs,b=protectionReview(q)!.jobs;
    for(const id of Object.keys(a))expect(a[id].targetId).toBe(b[id].targetId);
    for(const time of [.2,.55,.88,1.05]){
      const x=left.liveMotion!(time).defense,y=right.liveMotion!(time).defense;
      for(const {id} of p.defense!.defenders.filter(d=>isPassRusher(p.defense!,d))){
        expect(x[id].x).toBeCloseTo(-y[id].x,6);
        expect(x[id].y).toBeCloseTo(y[id].y,6);
      }
    }
  });
});

it('avoids the slot release on tight boundaries while preserving route points',()=>{
  for(const front of liveFronts)for(const code of ['tex','et','mike-fire']){
    const seed=setDefensiveFront(example('four-verticals'),front.id);
    if(!supportsCall(seed,code))continue;
    for(const spot of ['left','right'] as const){
      const play=setDefensiveCall(setBall(seed,spot),code);
      const paths=JSON.stringify(play.assignments);
      distanceAudit(play);
      expect(JSON.stringify(play.assignments)).toBe(paths);
    }
  }
});

it('refuses wrong rushers, mixed calls and off-profile pressure on every front',()=>{
  for(const f of liveFronts){
    const play=setDefensiveCall(setDefensiveFront(stock,f.id),'tex');
    const d=play.defense!;
    for(const changed of [{...d,rotation:'cover-1' as const},{...d,pressureIds:[player(play,'MIKE').id]},
      {...d,packageId:'mike-fire' as const,pressureIds:[player(play,'WILL').id]}]){
      const invalid={...play,defense:changed};
      expect(passFrontIssue(invalid)).toBeTruthy();
      expect(protectionReview(invalid)?.valid).toBe(false);
    }
  }
});
