// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {SPREAD_FORMATIONS} from '../content/formations.spread';
import {activeChoices,starter,withFilmChoices} from '../filmInstall';
import {allFilmJobs} from '../filmJobs';
import {resolveLivePlay} from '../livePlay';
import {passDecision} from '../passDecision';
import {installPass} from '../passInstall';
import {createPlayDocV4,type PlayDocV4} from '../playDocumentV4';
import {flipPlay,setBall,setDefense} from '../playEditsV4';
import {applyProtection} from '../protection';
import {projectSlantPolicy} from '../slantPolicy';
import {teachingMotion} from '../teachingMotion';
import {gap} from '../throwFlight';
import {resolveRehearsal} from '../zoneRehearsal';

const hashes=['left','middle','right'] as const;
const mirrors=[false,true];
const youth=activeChoices(starter('slant-flat',0));
const college=activeChoices(starter('slant-flat',1));
const pro=activeChoices(starter('slant-flat',2));
const reset={sf_mfo_and_inside_help_rule:'reset_backside_slant_flat'};
const split={sf_concept_variant:'dragon_lion_split'};
function install(cov:'cover-1'|'cover-2'|'cover-4',hash:PlayDocV4['ball']['hash'],
  mirror:boolean,choices:Record<string,string>){
  const drawing=createPlayDocV4('test',SPREAD_FORMATIONS.find(f=>f.id==='doubles')!);
  const play=applyProtection(installPass(setDefense(setBall(drawing,hash),cov),'slant-flat'),
    {kind:'half-slide',side:'right'});
  return projectSlantPolicy(withFilmChoices(mirror?flipPlay(play):play,choices));
}

describe('Slant Flat read and arrival regression cases',()=>{
  it('progresses to H on the 16 closed Cover 4 lanes and preserves the eight boundary controls',()=>{
    let closed=0;
    const variants=[college,{...youth,...reset},{...youth,...reset,...split},
      {...youth,...split,sf_mfo_and_inside_help_rule:'switch_to_lion_side_vs_2high'}];
    for(const choices of variants)for(const hash of hashes)for(const mirror of mirrors){
      const play=install('cover-4',hash,mirror,choices);
      const base=resolveRehearsal(play),samples:number[]=[];
      const decision=passDecision(play,{...base,liveMotion(t){
        samples.push(t);
        return teachingMotion(play,base,t,true);
      }})!;
      expect(Math.max(...samples)).toBe(decision.readAt);
      const live=resolveLivePlay(play);
      expect(live.finish?.targetId).toBe(decision.targetId);
      const role=play.players.find(p=>p.id===decision.targetId)!.role;
      if(hash!=='left'){
        expect(role).toBe('H');
        closed++;
      }else expect(role).toBe(choices.sf_concept_variant==='dragon_lion_split'?'H':'X');
      expect(gap(decision.aim,live.sample(decision.arrival).positions[decision.targetId])).toBeLessThan(1e-9);
    }
    expect(closed).toBe(16);
  });

  it('retains the first lane check when a slower release would lead X past a wall',()=>{
    for(const hash of ['middle','right'] as const)for(const mirror of mirrors){
      const play=install('cover-4',hash,mirror,{...pro,...reset,sf_concept_variant:'plain_doubles_slant_flat'});
      const live=resolveLivePlay(play);
      expect(live.finish?.targetId).toBe(play.players.find(p=>p.role==='H')!.id);
    }
  });

  it('limits MIKE through release after spacing on all 36 five- and six-man controls',()=>{
    for(const preset of [youth,college,pro])for(const hash of hashes)for(const mirror of mirrors)
      for(const mode of ['five_man_free_rb_release','six_man_half_slide_check_release']){
        const play=install('cover-1',hash,mirror,{...preset,sf_protection_package:mode});
        const live=resolveLivePlay(play),release=live.finish!.release;
        const id=play.defense!.defenders.find(d=>d.role==='MIKE')!.id;
        let max=0,min=Infinity;
        let prev=live.liveMotion!(0).defense[id],prior=0;
        for(let frame=1;frame<=Math.ceil(release*60);frame++){
          const t=Math.min(release,frame/60);
          const now=live.liveMotion!(t).defense[id];
          max=Math.max(max,gap(now,prev)/(t-prior));
          for(const p of Object.values(live.sample(t).positions))min=Math.min(min,gap(now,p));
          prev=now;prior=t;
        }
        expect(max).toBeLessThanOrEqual(6.6+1e-9);
        expect(min).toBeGreaterThan(.8);
      }
  });

  it('finishes all 22 jobs without sharing the QB decision on the 12 intentional holds',()=>{
    for(const cov of ['cover-2','cover-4'] as const)for(const hash of hashes)for(const mirror of mirrors){
      const play=install(cov,hash,mirror,{...pro,sf_mfo_and_inside_help_rule:'throwaway_protect_ball'});
      const live=resolveLivePlay(play),jobs=allFilmJobs(play,live);
      expect(jobs).toHaveLength(22);
      const qb=jobs.find(j=>j.label==='QB')!;
      expect(live.sample(live.duration).carrier).toBe(qb.id);
      expect(live.events.find(e=>e.t===.25)?.label).toBe('Receive snap');
      expect(live.events.some(e=>['Throw','Catch','Breakup'].includes(e.label))).toBe(false);
      expect(live.pass!.staffNoThrow).toBe(true);
      expect(qb.next).toMatch(/Protect the ball/);
      expect(new Set([qb.first,qb.next,qb.finish]).size).toBe(3);
      for(const row of jobs){
        expect(row.finish).toContain('whistle');
        expect(row.finish).not.toEqual(live.pass!.heldReason);
        if(row.side==='defense')expect(row.finish).toContain(live.pass!.fits[row.id].task==='rush'?'rush lane':'coverage');
        else if(row!==qb)expect(row.finish).toContain(live.routes.some(r=>r.playerId===row.id)?'spacing':'protection');
      }
    }
  });
});
