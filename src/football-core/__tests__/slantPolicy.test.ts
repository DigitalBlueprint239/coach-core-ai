// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { coachingRows } from '../../features/playbook2/v4/coachingSheet';
import { inspectPlayV4 } from '../checksV4';
import { SPREAD_FORMATIONS } from '../content/formations.spread';
import { withFilmChoices } from '../filmInstall';
import { resolveLivePlay } from '../livePlay';
import { passDecision } from '../passDecision';
import { installPass } from '../passInstall';
import { createPlayDocV4, validatePlayDocV4, type PlayDocV4 } from '../playDocumentV4';
import { flipPlay, setBall, setDefense, setRouteDepth } from '../playEditsV4';
import { togglePressure } from '../pressure';
import { setJerseyNumber, setJurisdiction } from '../profileEdits';
import { applyProtection } from '../protection';
import { projectSlantPolicy } from '../slantPolicy';
import { teachingMotion } from '../teachingMotion';
import type { CoverageId } from '../types';
import { resolveRehearsal } from '../zoneRehearsal';

const six='six_man_half_slide_check_release';
const five='five_man_free_rb_release';
const full='full_slide_no_rb_checkdown';
const rb='checkdown_to_rb';
const protect='throwaway_protect_ball';
const sample=(coverage:CoverageId='cover-2',hash:PlayDocV4['ball']['hash']='middle')=>{
  const drawing=createPlayDocV4('example',SPREAD_FORMATIONS.find(f=>f.id==='doubles')!);
  return applyProtection(installPass(setDefense(setBall(drawing,hash),coverage),'slant-flat'),{kind:'half-slide',side:'right'});
};
const install=(play:PlayDocV4,protection=six,answer='work_flat_or_checkdown',extra:Record<string,string>={})=>
  projectSlantPolicy(withFilmChoices(play,{
    sf_protection_package:protection,sf_mfo_and_inside_help_rule:answer,
    sf_receiver_press_stem_rule:'fixed_depth_landmark',sf_qb_press_timing_rule:'gun_catch_and_throw',
    sf_concept_variant:'plain_doubles_slant_flat',...extra,
  }));
const player=(p:PlayDocV4,role:string)=>p.players.find(a=>a.role===role)!;
const decide=(p:PlayDocV4)=>passDecision(p,resolveRehearsal(p));
const card=(p:PlayDocV4,role:string)=>coachingRows(p).find(r=>r.id===player(p,role).id)!.text;

describe('Draft Slant Flat install switches',()=>{
  it('keeps an outlet only with a free release or clear scan, never with full slide or an occupied back',()=>{
    const source=sample();
    const unchanged=JSON.stringify(source);
    const free=install(source,five,rb);
    const checked=install(source,six,rb);
    const firm=install(free,full,rb);
    const back=player(source,'RB');
    for(const play of [free,checked,firm]){
      expect(validatePlayDocV4(play)).toEqual([]);
      expect(projectSlantPolicy(play)).toEqual(play);
      expect(play.players).toEqual(source.players);
      expect(play.ruleProfileId).toBe(source.ruleProfileId);
    }
    expect(decide(free)?.targetId).toBe(back.id);
    expect(decide(checked)?.targetId).toBe(back.id);
    expect(resolveRehearsal(free).sample(.33).positions[back.id]).not.toEqual(back.at);
    expect(resolveRehearsal(checked).sample(.33).positions[back.id]).toEqual(back.at);
    expect(card(free,'RB')).toMatch(/Free release/);
    expect(card(checked,'RB')).toMatch(/Check and release/);
    expect(card(firm,'RB')).toMatch(/Left C gap/);
    expect(inspectPlayV4(firm).qb.lines.join(' ')).toContain('No checkdown');
    expect(resolveLivePlay(firm).routes.some(t=>t.playerId===back.id)).toBe(false);
    expect(decide(firm)).toBeUndefined();
    expect(resolveLivePlay(firm).pass?.heldReason).toContain('confirm a replacement');
    const cleared=withFilmChoices(firm,{sf_protection_package:full,sf_mfo_and_inside_help_rule:null});
    expect(decide(cleared)).toBeUndefined();
    const blitzer=source.defense!.defenders.find(d=>d.role==='WILL')!;
    const blitz=install(togglePressure(source,blitzer.id),six,rb);
    const model=resolveRehearsal(blitz);
    expect(model.jobs[back.id].target).toBe('WILL');
    expect(model.routes.some(t=>t.playerId===back.id)).toBe(false);
    expect(JSON.stringify(source)).toBe(unchanged);
  });

  it('checks number eligibility for the conditional release and never re-installs an edited route',()=>{
    const source=sample();
    const p=source.players.reduce((play,who,i)=>setJerseyNumber(play,who.id,i<5?50+i:who.role==='RB'?55:i),
      setJurisdiction(source,'nfhs-11@2026'));
    const blocked=install(p,six,rb);
    expect(resolveRehearsal(blocked).routes.some(r=>r.playerId===player(blocked,'RB').id)).toBe(false);
    expect(decide(blocked)).toBeUndefined();
    const edited=setRouteDepth(source,player(source,'Z').id,8);
    expect(decide(install(edited,five,rb))).toBeUndefined();
  });

  it('plays the appropriate two-high branch, including a real weak-side Lion route',()=>{
    const p=sample();
    const flat=install(p);
    const reset=install(p,six,'reset_backside_slant_flat');
    const lion=install(p,six,'switch_to_lion_side_vs_2high',{sf_concept_variant:'dragon_lion_split'});
    expect(decide(flat)?.targetId).toBe(player(p,'Y').id);
    expect(decide(reset)?.targetId).toBe(player(p,'X').id);
    expect(decide(lion)?.targetId).toBe(player(p,'H').id);
    expect(card(lion,'H')).toContain('Lion');
    expect(inspectPlayV4(lion).qb.lines.join(' ')).toContain('double slants weak');
    expect(resolveRehearsal(lion).paths[player(p,'H').id]).not.toEqual(resolveRehearsal(flat).paths[player(p,'H').id]);
    expect(lion.assignments).toEqual(p.assignments);
    expect(decide(install(sample('cover-3'),six,protect))?.targetId).toBe(player(p,'Z').id);
  });

  it('clears the rushing end before cutting inside on a compressed Lion split',()=>{
    const boundary=install(sample('cover-2','left'),six,'switch_to_lion_side_vs_2high',{sf_concept_variant:'dragon_lion_split'});
    for(const p of [boundary,flipPlay(boundary)]){
      const live=resolveLivePlay(p);
      const inside=player(p,'H').id;
      const end=p.defense!.defenders.find(d=>d.role==='DE-W')!.id;
      let gap=Infinity;
      for(let t=0;t<1;t+=1/60){
        const a=live.sample(t).positions[inside],b=teachingMotion(p,live,t,true).defense[end];
        gap=Math.min(gap,Math.hypot(a.x-b.x,a.y-b.y));
      }
      expect(gap).toBeGreaterThan(.9);
      expect(live.jobs[inside].detail).toContain('Clear the end');
    }
  });

  it('changes all four press jobs and timing with a shared three-step plant, preserving off-coverage depth',()=>{
    const press=sample('cover-1');
    const option={sf_receiver_press_stem_rule:'tighter_coverage_flatter_stem',sf_qb_press_timing_rule:'three_and_sit_vs_press'};
    const quick=resolveRehearsal(install(press));
    const wait=resolveRehearsal(install(press,six,protect,option));
    const noHitch=resolveRehearsal(install(press,six,protect,{...option,sf_qb_press_timing_rule:'three_step_no_hitch'}));
    const off=sample('cover-3');
    const space=resolveRehearsal(install(off,six,protect,option));
    expect(quick.pass!.plant).toBeLessThan(wait.pass!.plant);
    expect(wait.pass!.decision).toBeGreaterThan(noHitch.pass!.decision);
    const qb=player(press,'QB').id;
    expect(noHitch.sample(1.2).positions[qb].y).toBeCloseTo(noHitch.sample(1).positions[qb].y);
    for(const role of ['X','H','Y','Z']){
      const {id}=player(press,role);
      expect(quick.paths[id]).not.toEqual(wait.paths[id]);
      expect(wait.jobs[id].detail).not.toEqual(quick.jobs[id].detail);
      expect(space.paths[id]).toEqual(quick.paths[id]);
    }
  });

  it.each(['left','right','middle'] as const)('keeps the QB and all 22 active through a no-throw whistle from %s',hash=>{
    for(const coverage of ['cover-2','cover-4'] as const){
      const play=install(sample(coverage,hash),full,protect);
      for(const p of [play,flipPlay(play)]){
        const live=resolveLivePlay(p);
        expect(live.pass?.heldReason).toContain('Protect the ball');
        expect(live.finish).toBeUndefined();
        expect(live.events.at(-1)?.label).toBe('Whistle');
        expect(live.events.some(e=>e.label==='Throw')).toBe(false);
        const stop=live.sample(live.duration);
        const defense=teachingMotion(p,live,live.duration,true).defense;
        expect(stop.carrier).toBe(player(p,'QB').id);
        for(const a of p.players)expect(stop.positions[a.id]).not.toEqual(a.at);
        for(const d of p.defense!.defenders)expect(defense[d.id]).not.toEqual(d.at);
        live.sample(0);
        expect(live.sample(live.duration)).toEqual(stop);
      }
    }
  });
});
