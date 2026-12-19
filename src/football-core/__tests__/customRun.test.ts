// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {customRunChoices,customRunProblem,customRunRehearsal,designCustomRun,editCustomRun,isCustomRun} from '../customRun';
import {newGapPlay} from '../gapPlays';
import {flipPlay,setBall,setDefense,setAlignmentAxis} from '../playEditsV4';
import {resolveLivePlay} from '../livePlay';
import {allFilmJobs} from '../filmJobs';
import {installCheck} from '../installCheck';
import {gap} from '../throwFlight';
import type {PlayDocV4} from '../playDocumentV4';

const calls=['power','counter','iso'] as const;
const get=(p:PlayDocV4,role:string)=>p.players.find(a=>a.role===role)!;
const starter=()=>designCustomRun(newGapPlay('power'),'power');

describe('staff 21-personnel blocking calls',()=>{
  it.each(calls)('preserves identity, formation edits and teaching on a %s call change',kind=>{
    const stock=newGapPlay('power');
    const base=flipPlay(setBall(designCustomRun(stock,'power'),'left'));
    const edited=setAlignmentAxis(base,get(base,'RB').id,'y',-7);
    const before=editCustomRun(edited,{hip:true,switchClimb:true});
    const p=designCustomRun({...before,name:'Staff favorite'},kind);
    expect(isCustomRun(stock)).toBe(false);
    expect(p.name).toBe('Staff favorite');
    expect(get(p,'RB').at.y).toEqual(-7);
    expect(get(p,'FB').at.x).toEqual(kind==='iso'?-2:kind==='counter'?2:0);
    expect(p.players.map(q=>q.id)).toEqual(base.players.map(q=>q.id));
    expect(customRunProblem(p)).toBeUndefined();
    expect(customRunChoices(p)).toMatchObject({kind,hip:true,switchClimb:true});
  });

  it('holds missing or mismatched jobs without silently issuing new assignments',()=>{
    const p=starter();
    const bad={...p,assignments:p.assignments.filter(a=>a.playerId!==get(p,'FB').id)};
    expect(customRunProblem(editCustomRun(bad,{hip:true}))).toMatch(/11 players/);
    expect(customRunProblem({...bad,assignments:undefined} as unknown as PlayDocV4)).toBeTruthy();
    const conflict:PlayDocV4={...p,assignments:p.assignments.map(a=>a.kind==='block'&&a.playerId===get(p,'RG').id?{...a,rule:'combo'}:a)};
    expect(customRunProblem(conflict)).toMatch(/RT/);
    expect(customRunRehearsal(conflict).finish).toBeUndefined();
    expect(resolveLivePlay(conflict).finish).toBeUndefined();
    expect(customRunProblem(designCustomRun(conflict,'power'))).toBeUndefined();
    expect(customRunProblem(setDefense(p,'cover-4'))).toMatch(/Cover 2 or Cover 3/);
  });

  it.each(calls)('uses the saved %s call through the whistle, including the flip',kind=>{
    for(const hip of [true,false])for(const switchClimb of [true,false]){
      const doc=editCustomRun(designCustomRun(newGapPlay(kind),kind),{hip,switchClimb});
      const base=setBall(setDefense(doc,hip?'cover-2':'cover-3'),switchClimb?'left':'right');
      for(const p of [base,flipPlay(base)]){
        const saved:PlayDocV4=JSON.parse(JSON.stringify(p));
        const rep=resolveLivePlay(saved);
        const c=customRunChoices(saved)!;
        expect(c).toMatchObject({kind,hip,switchClimb});
        const findings=installCheck(saved).findings;
        expect(findings.some(f=>f.pauses.includes('3d'))).toBe(false);
        expect(findings.some(f=>f.pauses.includes('player-check'))).toBe(true);
        const jobs=allFilmJobs(saved,rep);
        expect(jobs).toHaveLength(22);
        expect(jobs.some(q=>q.job==='Coach Choice Needed')).toBe(false);
        const climb=get(saved,c.climb),stay=get(saved,c.stay);
        expect(rep.jobs[climb.id]).toMatchObject({target:c.lineman,secondTarget:'WILL'});
        expect(rep.jobs[stay.id].secondTarget).toBeUndefined();
        expect(rep.events.find(e=>e.label==='Climb')?.detail).toContain(c.climb+' climbs');
        expect(rep.events.every((e,i)=>i===0||e.t>rep.events[i-1].t)).toBe(true);
        expect(rep.sample(.799).carrier).toBe(get(saved,'QB').id);
        expect(rep.sample(.8).carrier).toBe(get(saved,'RB').id);
        expect(rep.sample(rep.duration).carrier).toBe(get(saved,'RB').id);
        const defense=saved.defense!.defenders;
        const crew=[...saved.players,...defense];
        const maxMove=crew.map(()=>0);
        const seen=new Set<string>();
        let clearance=Infinity;
        for(let i=0;i<=Math.ceil(rep.duration*30);i++){
          const t=i/30,frame=rep.sample(t),live=rep.liveMotion!(t);
          const spots=crew.map((q,j)=>j<11?frame.positions[q.id]:live.defense[q.id]);
          if(!i)expect(spots).toEqual(crew.map(q=>q.at));
          for(let j=0;j<22;j++){
            maxMove[j]=Math.max(maxMove[j],gap(spots[j],crew[j].at));
            for(let k=0;k<j;k++)clearance=Math.min(clearance,gap(spots[j],spots[k]));
          }
          for(const q of live.contacts)if(q.weight>.4)
            seen.add(q.offenseId+'/'+defense.find(d=>d.id===q.defenseId)!.role);
        }
        expect(Math.min(...maxMove)).toBeGreaterThan(.35);
        expect(clearance).toBeGreaterThan(.8);
        for(const player of saved.players.filter(a=>a.role!=='QB'&&a.role!=='RB')){
          const {target,secondTarget}=rep.jobs[player.id];
          expect(seen.has(player.id+'/'+target)).toBe(true);
          if(secondTarget)expect(seen.has(player.id+'/'+secondTarget)).toBe(true);
        }
        expect(saved).toEqual(p);
      }
    }
  });
});
