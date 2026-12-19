// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { SPREAD_FORMATIONS } from '../content/formations.spread';
import { createPlayDocV4, FIELD_PROFILES, formationOf, type PlayDocV4 } from '../playDocumentV4';
import { fieldCenterX, spreadSplits, treyReceivers } from '../receiverSplits';
import { flipPlay, refitFieldGeometry, setAlignmentAxis, setBall, setDefense, setDefensiveFront, setOnLine, setRole, setRouteDepth } from '../playEditsV4';
import { passFrontIssue } from '../passFront';
import { applyProtection, canApplyProtection, protectionReview } from '../protection';
import { installPass, installedRead } from '../passInstall';
import { confirmProgression } from '../checksV4';
import { allFilmJobs } from '../filmJobs';
import { installCheck } from '../installCheck';
import { resolveLivePlay } from '../livePlay';
import { slotsFor } from '../formations';

const draft = (): PlayDocV4 => ({
  ...createPlayDocV4('test', SPREAD_FORMATIONS.find(f => f.id==='trey-right')!),
  concept: {id:'dragon-over',family:'pass'},
});
const alignment = (p:PlayDocV4, role:string) => p.players.find(q=>q.role===role)!;
const defense = (p:PlayDocV4, role:string) => p.defense!.defenders.find(q=>q.role===role)!;
const hashes = ['left','middle','right'] as const;
const looks = ['cover-2','cover-3'] as const;

describe('Trey 11 personnel split and protection contract',()=>{
  it.each(looks)('fits the attached end, short arrow, both corners and all eleven jobs on %s',shell=>{
    for(const field of Object.values(FIELD_PROFILES))for(const hash of hashes){
      const look=setDefense(draft(),shell);
      const p=refitFieldGeometry(look,field.id,hash);
      for(const play of [p,flipPlay(p)]){
        const sign=play.formation.strength==='right'?1:-1;
        const center=fieldCenterX(field,play.ball.hash);
        const trey=treyReceivers(play)!;
        expect(trey.map(q=>q.role)).toEqual(['Z','H','TE','X']);
        expect(trey.map(q=>q.onLine)).toEqual([false,false,true,true]);
        expect(trey[2].at.x).toBe(sign*6.9);
        expect(slotsFor(formationOf(play)).get('strong-3')?.role).toBe('TE');
        expect(play.players.filter(q=>q.onLine)).toHaveLength(7);
        const margin=(x:number)=>field.widthYd/2-Math.abs(x-center);
        expect(margin(trey[1].at.x+sign*7)).toBeGreaterThanOrEqual(1);
        expect(spreadSplits(play,field,play.ball.hash)).toHaveLength(3);
        const corner=defense(play,'CB-S');
        expect(corner.at.x).toBe(trey[0].at.x+sign);
        expect(defense(play,'CB-W').at.x).toBe(trey[3].at.x-sign);
        expect(defense(play,'SAM').at.x).toBe((trey[1].at.x+4.6*sign)/2);
        const players=[...play.players,...play.defense!.defenders];
        expect(players).toHaveLength(22);
        for(const q of players)expect(margin(q.at.x)).toBeGreaterThanOrEqual(1);
        expect(passFrontIssue(play)).toBeUndefined();
        for (const kind of ['half-slide','full-slide'] as const){
          const installed=applyProtection(play,{kind,side:play.formation.strength});
          const review=protectionReview(installed);
          expect(review?.valid).toBe(true);
          expect(Object.keys(review!.jobs)).toHaveLength(6);
          expect(review?.freeIds).toEqual([]);
        }
        expect(flipPlay(flipPlay(play))).toStrictEqual(play);
      }
    }
  });

  it('preserves an edited receiver and refits only a generated, matching look',()=>{
    const play=setDefense(draft(),'cover-3');
    const id=alignment(play,'Z').id;
    const edit=setAlignmentAxis(play,id,'x',16);
    expect(defense(edit,'CB-S').at.x).toBe(17);
    expect(passFrontIssue(edit)).toBeUndefined();
    const changed=setBall(edit,'left');
    expect(alignment(changed,'Z').at.x).toBe(16);
    const stale=structuredClone(play);
    defense(stale,'CB-S').at.x=18;
    const staleEdit=setAlignmentAxis(stale,id,'x',16);
    expect(defense(staleEdit,'CB-S').at.x).toBe(18);
    expect(passFrontIssue(staleEdit)).toMatch(/realign/i);
  });

  it('rejects covered or detached ends, bunched receivers, stale personnel and unsupported defensive calls',()=>{
    const p=setDefense(draft(),'cover-3');
    const te=alignment(p,'TE').id,h=alignment(p,'H').id;
    const covered=setOnLine(setOnLine(p,alignment(p,'Z').id,true),te,false);
    const brokenLine=setOnLine(setOnLine(p,alignment(p,'RT').id,false),alignment(p,'RB').id,true);
    for(const bad of [covered,brokenLine,setOnLine(p,h,true),setRole(p,te,'Y'),setAlignmentAxis(p,te,'x',8.5),
      setAlignmentAxis(p,h,'x',9),{...p,formation:{...p.formation,personnel:'10' as const}}]){
      expect(treyReceivers(bad)).toBeUndefined();
      expect(passFrontIssue(bad)).toMatch(/Trey/);
    }
    for (const bad of [setDefense(p,'cover-1'),setDefense(p,'cover-4'),setDefense(p,null),setDefensiveFront(p,'nickel-425'),
      {...p,defense:{...p.defense!,pressureIds:[defense(p,'MIKE').id]}}]){
      expect(passFrontIssue(bad)).toMatch(/Cover 2 or Cover 3/);
    }
    expect(canApplyProtection(p,{kind:'big-on-big',side:'right',pointId:defense(p,'MIKE').id})).toMatch(/six-man/);
  });
});

describe('Dragon Over from Trey, strong and weak boundary',()=>{
  it.each(looks)('keeps all 22 moving in bounds through the whistle, stock and each route +1 vs %s',shell=>{
    for(const hash of hashes){
      const install=installPass(setBall(setDefense(draft(),shell),hash),'dragon-over');
      const play=applyProtection(install,{kind:'half-slide',side:'right'});
      const ids=['TE','Z','H','X'].map(role=>alignment(play,role).id);
      const edits=ids.map((id,i)=>{
        const change=setRouteDepth(play,id,[6.5,7,4,6][i]);
        expect(installedRead(change)).toBeUndefined();
        expect(resolveLivePlay(change).finish).toBeUndefined();
        return confirmProgression(change,ids);
      });
      for(const source of [play,...edits])for(const p of [source,flipPlay(source)]){
        const m=resolveLivePlay(p),f=m.finish!;
        expect(installCheck(p).findings.filter(x=>x.pauses.includes('3d'))).toEqual([]);
        expect(f?.kind).toBe('pass');
        const jobs=allFilmJobs(p,m);
        expect(new Set(jobs.map(j=>j.side+':'+j.id)).size).toBe(22);
        expect(jobs.some(j=>j.job==='Coach Choice Needed')).toBe(false);
        const key=(role:string)=>jobs.find(j=>j.side==='defense'&&j.id===defense(p,role).id)?.key;
        expect(key('MIKE')).toBe('TE');
        expect(key('SAM')).toBe('Z');
        expect(key(shell==='cover-2'?'CB-S':'SS')).toBe('H');
        const mike=defense(p,'MIKE');
        const hook=m.liveMotion!(f.readAt).defense[mike.id];
        expect(Math.abs(hook.x)).toBeLessThan(1);
        if(shell==='cover-2')expect(hook.y).toBeGreaterThan(9);
        else expect(Math.abs(hook.y-5.5)).toBeLessThan(1);
        if(source!==play){
          expect(f.keyId).toBeUndefined();
          // A deeper Z alone never re-opens the sit in front of MIKE.
          if(source===edits[1]&&shell==='cover-3')expect(f.targetId).toBe(alignment(p,'Z').id);
        }
        if(source===play){
          expect(f.keyId).toBe(mike.id);
          expect(f.targetId).toBe(alignment(p,shell==='cover-2'?'TE':'Z').id);
        }

        const field=FIELD_PROFILES[p.fieldProfileId],mid=fieldCenterX(field,p.ball.hash);
        const engaged=new Set<string>(),moved=new Set<string>();
        const crew=[...p.players,...p.defense!.defenders];
        let clearance=Infinity,margin=Infinity;
        for(let i=0;i<=Math.ceil(f.whistle*60);i++){
          const t=Math.min(i/60,f.whistle),motion=m.liveMotion!(t);
          const ballSide=m.sample(t).positions;
          const points=[...p.players.map(q=>ballSide[q.id]),...p.defense!.defenders.map(q=>motion.defense[q.id])];
          if(t<f.release)for(const c of motion.contacts)engaged.add(c.defenseId);
          for(let j=0;j<points.length;j++){
            const a=points[j],start=crew[j].at;
            if(Math.hypot(a.x-start.x,a.y-start.y)>.1)moved.add(crew[j].id);
            margin=Math.min(margin,field.widthYd/2-Math.abs(a.x-mid));
            for(let k=0;k<j;k++){
              const b=points[k];
              clearance=Math.min(clearance,Math.hypot(a.x-b.x,a.y-b.y));
            }
          }
        }
        expect(engaged).toEqual(new Set(['DT-S','NT','DE-S','DE-W'].map(role=>defense(p,role).id)));
        expect(moved.size).toBe(22);
        expect(margin).toBeGreaterThanOrEqual(1);
        expect(clearance).toBeGreaterThanOrEqual(.84);
      }
    }
  });
});
