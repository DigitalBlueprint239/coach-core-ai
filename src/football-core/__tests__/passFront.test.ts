// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {confirmProgression,inspectPlayV4} from '../checksV4';
import {SPREAD_FORMATIONS} from '../content/formations.spread';
import {allFilmJobs} from '../filmJobs';
import {installCheck} from '../installCheck';
import {resolveLivePlay} from '../livePlay';
import {passDecision} from '../passDecision';
import {passFrontIssue} from '../passFront';
import {installPass,installedRead,PASS_INSTALLS,passOptions} from '../passInstall';
import {createPlayDocV4,type PlayDocV4} from '../playDocumentV4';
import {assignRoute,flipPlay,refitFieldGeometry,setBall,setDefense,setDefensiveFront} from '../playEditsV4';
import {applyProtection,protectionReview} from '../protection';
import {teachingMotion} from '../teachingMotion';
import type {CoverageId} from '../types';
import {resolveRehearsal} from '../zoneRehearsal';

const looks=[
  ['nickel-425','cover-2','CB-S','NICKEL',4],
  ['nickel-425','cover-3','NICKEL','MIKE',4],
  ['nickel-425','cover-4','NICKEL','MIKE',4],
  ['34-base','cover-2','CB-S','SAM',4],
  ['34-base','cover-3','SAM','MIKE',4],
  ['34-base','cover-4','SAM','MIKE',4],
  ['youth-53','cover-3','SAM','MIKE',5],
  ['goal-line-62','cover-3','MIKE','FS',6],
] as const;
const hashes=['middle','left','right'] as const;

function example(front:string,coverage:CoverageId,hash:PlayDocV4['ball']['hash']='middle',call='slant-flat'){
  const set=PASS_INSTALLS.find(c=>c.id===call)!.formation;
  const formation=SPREAD_FORMATIONS.find(f=>f.id===(set==='trips'?'trips-right':set==='trey'?'trey-right':'doubles'))!;
  const stock=setDefense(setBall(createPlayDocV4('synthetic',formation),hash),coverage);
  return setDefensiveFront(applyProtection(installPass(stock,call),{kind:'half-slide',side:'right'}),front);
}
const id=(p:PlayDocV4,role:string)=>p.players.find(o=>o.role===role)!.id;
const defender=(p:PlayDocV4,role:string)=>p.defense!.defenders.find(d=>d.role===role)!;
const progression=(p:PlayDocV4,...roles:string[])=>confirmProgression(p,roles.map(role=>id(p,role)));

describe.each(looks)('%s / %s staff pass example',(front,coverage,key,help,count)=>{
  it.each(hashes)('keeps the %s hash read, coverage jobs and throw on a mirror',hash=>{
    const stock=example(front,coverage,hash);
    const original=JSON.stringify(stock);
    const first=resolveLivePlay(stock).finish!;
    for(const p of [stock,flipPlay(stock)]){
      const live=resolveLivePlay(p),jobs=allFilmJobs(p,live),read=installedRead(p)!;
      expect(installCheck(p).weakest).toBe('draft');
      expect(p.defense?.frontId).toBe(front);
      expect(p.defense?.coverageId).toBe(coverage);
      expect(read.lines[1]).toContain(count+' rush · '+(11-count)+' in coverage');
      expect(read.lines[2]).toContain('('+key+')');
      expect(read.lines[2]).toContain(help);
      expect(live.finish).toMatchObject({kind:'pass',keyId:defender(p,key).id,targetId:first.targetId});
      expect(live.finish!.reason).toContain('Key '+key+'. Check '+help+(help==='FS'?' deep':' inside'));
      expect(jobs).toHaveLength(22);
      expect(jobs.every(j=>j.job!=='Coach Choice Needed'&&j.key&&j.first&&j.finish)).toBe(true);
      expect(jobs.find(j=>j.label==='QB')).toMatchObject({key,first:expect.stringContaining(read.lines[2])});
      expect(jobs.filter(j=>j.job==='Rush the passer')).toHaveLength(count);
      expect(jobs.filter(j=>j.job==='Flat defender')).toHaveLength(2);
      expect(jobs.find(j=>j.label===key)?.job).toBe('Flat defender');
      expect(jobs.find(j=>j.label===help)?.job).toBe(help==='FS'?'Deep middle':'Inside hook');
      const deep=Number(coverage.at(-1));
      expect(jobs.filter(j=>j.job==='Inside hook')).toHaveLength(11-count-deep-2);
      expect(jobs.filter(j=>/^Deep|^Outside third/.test(j.job))).toHaveLength(deep);
    }
    expect(JSON.stringify(stock)).toBe(original);
  });

  it('accounts for every pressure exactly once in both slide directions, without crossing the rush lanes',()=>{
    for(const kind of ['half-slide','full-slide'] as const)for(const side of ['left','right'] as const){
      const p=applyProtection(example(front,coverage),{kind,side});
      expect(p.protection).toMatchObject({kind,side});
      const review=protectionReview(p)!;
      expect(review.valid).toBe(true);
      expect(review.freeIds).toEqual([]);
      expect(Object.keys(review.jobs)).toHaveLength(6);
      const pocket=resolveRehearsal(p),fits=pocket.pass!.fits;
      const rushers=p.defense!.defenders.filter(d=>fits[d.id].task==='rush');
      expect(rushers).toHaveLength(count);
      expect(Object.values(review.jobs).filter(j=>j.targetId)).toHaveLength(count);
      for(const d of rushers){
        const target=fits[d.id].key!;
        expect(review.jobs[target.id].targetId).toBe(d.id);
      }
      if(front==='34-base')expect(fits[defender(p,'JACK').id].key?.role).toBe(side==='right'?'RB':'LT');
      if(front==='goal-line-62'&&kind==='half-slide')
        expect(review.jobs[id(p,'RB')].targetId).toBe(defender(p,side==='right'?'NG-W':'NG-S').id);

      let fastest=0,smallest=Infinity;
      const sample=(t:number)=>[...Object.values(pocket.sample(t).positions),...Object.values(teachingMotion(p,pocket,t,true).defense)];
      let previous=sample(0);
      expect(previous).toHaveLength(22);
      for(let frame=1;frame<=66;frame++){
        const now=sample(frame/30);
        for(const [i,at] of now.entries()){
          fastest=Math.max(fastest,30*Math.hypot(at.x-previous[i].x,at.y-previous[i].y));
          for(let j=0;j<i;j++)smallest=Math.min(smallest,Math.hypot(at.x-now[j].x,at.y-now[j].y));
        }
        previous=now;
      }
      expect(fastest).toBeLessThanOrEqual(6.6+1e-8);
      expect(smallest).toBeGreaterThan(.9);
    }
  });

  it('withdraws a stale read, follows the confirmed first open option and keeps the edited hitch after flipping',()=>{
    const p=example(front,coverage);
    const edited=assignRoute(p,id(p,'X'),'hitch',7);
    expect(installedRead(edited)).toBeUndefined();
    expect(passDecision(edited,resolveRehearsal(edited))).toBeUndefined();
    for(const roles of [['X','Z'],['Z','X']]){
      const call=progression(edited,...roles);
      for(const drawing of [call,flipPlay(call)]){
        const live=resolveLivePlay(drawing);
        expect(inspectPlayV4(drawing).qb.kind).toBe('coach');
        expect(live.jobs[id(p,'QB')].detail).toContain('Coach order · '+roles[0]);
        expect(live.jobs[id(p,'QB')].detail).toContain('Hitch at 7 yd');
        const first=id(p,roles[0]);
        const target=front==='goal-line-62'?id(p,'X'):first;
        expect(live.finish).toMatchObject({primaryId:first,targetId:target});
      }
    }
  });

  it('runs every fitting staff pass. Boundary Trips Stick needs a different spot on a high-school field',()=>{
    for(const call of PASS_INSTALLS)for(const hash of hashes){
      const base=example(front,coverage,hash,call.id);
      for(const p of [base,flipPlay(base)]){
        if(call.id==='dragon-over'){
          expect(passFrontIssue(p)).toMatch(/Dragon Over/);
          expect(installedRead(p)).toBeUndefined();
          expect(resolveLivePlay(p).finish).toBeUndefined();
          continue;
        }
        if(call.id==='stick'&&p.ball.hash===p.formation.strength){
          expect(p.install).toBeUndefined();
          expect(passOptions(p).findings).toContainEqual(expect.objectContaining({
            callId:'stick',gate:'G-geometry',message:expect.stringContaining('opposite hash'),
          }));
          expect(installPass(p,'stick')).toBe(p);
          const college=installPass(refitFieldGeometry(p,'ncaa-11@1'),'stick');
          expect(resolveLivePlay(college).finish?.kind).toBe('pass');
          continue;
        }
        expect(installedRead(p)).toBeDefined();
        const live=resolveLivePlay(p);
        expect(live.finish?.kind).toBe('pass');
        const keyRole=p.defense!.defenders.find(d=>d.id===live.finish?.keyId)!.role;
        expect(live.jobs[id(p,'QB')].detail).toContain(keyRole);
        expect(allFilmJobs(p,live).every(j=>j.job!=='Coach Choice Needed')).toBe(true);
      }
    }
  });
});

describe('Imported look guardrails',()=>{
  it('rejects extra pressure, rotation, mislabeled personnel, stale help and incompatible shells',()=>{
    const p=example('youth-53','cover-3'),d=p.defense!;
    const stale=structuredClone(d);
    stale.defenders.find(r=>r.role==='SAM')!.at.x+=1;
    for(const defense of [stale,{...d,frontId:'34-base'},{...d,pressureIds:[defender(p,'SAM').id]},
      {...d,rotation:'cover-2' as const},{...d,coverageId:'cover-2' as const}]){
      const invalid={...p,defense};
      expect(passFrontIssue(invalid)).toBeTruthy();
      expect(inspectPlayV4(invalid).qb.kind).toBe('review');
      expect(protectionReview(invalid)?.valid).toBe(false);
      expect(installedRead(invalid)).toBeUndefined();
      expect(resolveLivePlay(invalid).finish).toBeUndefined();
    }
  });
});
