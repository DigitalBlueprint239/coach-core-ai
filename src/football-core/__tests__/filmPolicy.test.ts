// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { SPREAD_FORMATIONS } from '../content/formations.spread';
import { activeChoices, families, filmChoice, kindFor, policyHolds, presetNames, rulesByKind,
  setOption, starter, validPolicies, validPolicy, type FilmKind } from '../filmInstall';
import { filmUnit } from '../filmUnits';
import { installCheck, installedQuestionNodeId, isPaused, resolveStaffPlay } from '../installCheck';
import { jurisdictionForPlay } from '../jurisdiction';
import { installPass } from '../passInstall';
import { createPlayDocV4, validatePlayDocV4, type PlayDocV4 } from '../playDocumentV4';
import { flipPlay, setDefense, setRoutePoints } from '../playEditsV4';
import { setJurisdiction } from '../profileEdits';
import { applyProtection } from '../protection';
import { RULE_NODES } from '../ruleNode';
import { createStaffRulebook, exportStaffRulebook, importStaffRulebook, restoreStaffRulebook, setFilmPolicy } from '../staffRulebook';
import { newZoneRehearsal, zoneReview } from '../zoneRehearsal';

const familiesList=Object.keys(families) as FilmKind[];
const play=newZoneRehearsal('staff');
const base=createStaffRulebook(play.teamId,play.ruleProfileId);
const climber='iz_combo_climber_rule';
const mark='iz_rb_aiming_landmark';
const protection='sf_protection_package';
const outlet='sf_mfo_and_inside_help_rule';
const preset=starter('inside-zone',2);
const staff=setFilmPolicy(base,'inside-zone',preset);
const check=(p:PlayDocV4,book=base)=>installCheck(p,{staff:book,jurisdiction:jurisdictionForPlay(p)});
function quickGame(){
  const doubles=SPREAD_FORMATIONS.find(f=>f.id==='doubles')!;
  const draft=setDefense(createPlayDocV4('staff',doubles),'cover-3');
  return applyProtection(installPass(draft,'slant-flat'),{kind:'half-slide',side:'right'});
}

describe('Staff film policy integration',()=>{
  it.each(familiesList)('keeps the same %s rulebook for a repeated policy or absent removal',kind=>{
    const policy=starter(kind,0);
    const first=setFilmPolicy(base,kind,policy);
    expect(first.version).toBe(base.version+1);
    expect(first.filmPolicies?.[kind]).not.toBe(policy);
    expect(setFilmPolicy(first,kind,policy)).toBe(first);
    const reversed={install_options:Object.fromEntries(Object.entries(policy.install_options).reverse()),kind};
    expect(setFilmPolicy(first,kind,reversed)).toBe(first);
    const cleared=setFilmPolicy(first,kind);
    expect(cleared.version).toBe(first.version+1);
    expect(setFilmPolicy(cleared,kind)).toBe(cleared);
    expect(setFilmPolicy(base,kind)).toBe(base);
  });

  it('compares both cue languages and the selected option independently of field order',()=>{
    const option='def_single_high_run_fit';
    const call={selected:'uniform_box_force',custom_cue_en:'Box',custom_cue_es:'Encerrar'};
    const policy={kind:'lead' as const,install_options:{[option]:call}};
    const first=setFilmPolicy(base,'lead',policy);
    const apply=(fields:Partial<typeof call>)=>setFilmPolicy(first,'lead',{
      kind:'lead',install_options:{[option]:{custom_cue_es:'Encerrar',custom_cue_en:'Box',selected:'uniform_box_force',...fields}},
    });
    expect(apply({})).toBe(first);
    expect(apply({custom_cue_en:'Keep outside'}).version).toBe(first.version+1);
    expect(apply({custom_cue_es:'Mantener afuera'}).version).toBe(first.version+1);
    expect(apply({selected:'uniform_spill_overlap'}).version).toBe(first.version+1);
    expect(()=>apply({custom_cue_en:' '})).toThrow();
    expect(()=>setFilmPolicy(first,'lead',null as unknown as typeof policy)).toThrow();
    expect(()=>setFilmPolicy(first,'unknown' as FilmKind)).toThrow();
  });

  it('exposes all 18 choices across the seven separate examples, with a blank custom preset',()=>{
    expect(presetNames).toHaveLength(4);
    expect(familiesList).toHaveLength(7);
    expect(new Set(Object.values(rulesByKind).flat().map(r=>r.key)).size).toBe(18);
    for(const kind of familiesList){
      for(const index of [0,1,2,3]){
        const policy=starter(kind,index);
        expect(validPolicy(policy,kind)).toBe(true);
        expect(Object.keys(policy.install_options)).toEqual(rulesByKind[kind].map(r=>r.key));
        expect(policyHolds(policy)).toHaveLength(index===3?rulesByKind[kind].length:0);
        if(index===3)expect(activeChoices(policy)).toEqual({});
      }
      for(const rule of rulesByKind[kind]){
        expect(rule.refs.length).toBeGreaterThan(0);
        expect(rule.roles.length).toBeGreaterThan(0);
        expect(rule.options.every(o=>o.label.trim()&&o.es.trim())).toBe(true);
      }
    }
  });
  it('round-trips team and play choices, retaining bilingual cues without approval or rule promotion',()=>{
    const before=JSON.stringify(RULE_NODES);
    const local=setOption(preset,mark,{selected:'playside_a_gap',custom_cue_en:'Press A',custom_cue_es:'Ataca A'});
    const rb=setFilmPolicy(staff,'inside-zone',local);
    expect(rb.filmPolicies?.['inside-zone']).not.toBe(local);
    expect(rb.version).toBe(staff.version+1);
    expect(importStaffRulebook(exportStaffRulebook(rb),base)).toEqual(rb);
    const restored=restoreStaffRulebook(base,exportStaffRulebook(rb));
    expect(restored.filmPolicies).toEqual(rb.filmPolicies);
    expect(restored.version).toBeGreaterThan(rb.version);
    const p={...play,installPolicy:local};
    expect(validatePlayDocV4(JSON.parse(JSON.stringify(p)))).toEqual([]);
    expect(flipPlay(flipPlay(p)).installPolicy).toEqual(local);
    expect(check(p,rb).weakest).toBe('draft');
    expect(JSON.stringify(RULE_NODES)).toBe(before);
    expect(setFilmPolicy(rb,'inside-zone').filmPolicies).toEqual({});
    expect(base.filmPolicies).toBeUndefined();
  });
  it('rejects invented option IDs, claims of approval, incorrect families, malformed cues and incomplete backups',()=>{
    const options=preset.install_options;
    const opts=(entry:unknown)=>({...preset,install_options:{...options,[mark]:entry}});
    for(const invalid of [
      {...preset,approved:true},{...preset,install_options:{}},{...preset,kind:'slant-flat'},
      opts({selected:'invented'}),opts({selected:'crack_of_center',approved:true}),
      opts({selected:null,custom_cue_es:'  '}),opts({selected:null,custom_cue_en:'bad\ncues'}),
      opts({selected:null,custom_cue_es:'x'.repeat(181)}),opts(null),
    ]){
      expect(validPolicy(invalid,'inside-zone')).toBe(false);
      expect(validatePlayDocV4({...play,installPolicy:invalid})).not.toEqual([]);
      expect(()=>importStaffRulebook(JSON.stringify({...base,filmPolicies:{'inside-zone':invalid}}))).toThrow();
    }
    expect(validPolicies({constructor:preset})).toBe(false);
    expect(()=>setFilmPolicy(base,'slant-flat',preset)).toThrow();
    expect(()=>setOption(preset,mark,{selected:'unknown'})).toThrow();
  });
  it('separates teams and competitions, and never silently replaces an explicit play exception',()=>{
    const other={...play,teamId:'other'};
    const youth=setJurisdiction(play,'pw-11@2026');
    for(const p of [other,youth]){
      expect(resolveStaffPlay(p,staff).installPolicy).toBeUndefined();
      expect(()=>importStaffRulebook(exportStaffRulebook(staff),{teamId:p.teamId,jurisdictionId:p.ruleProfileId})).toThrow();
    }
    const override={...play,installPolicy:starter('inside-zone',1)};
    expect(filmChoice(resolveStaffPlay(override,staff),mark)).toBe('playside_a_gap');
    expect(filmChoice(resolveStaffPlay(play,staff),mark)).toBe('crack_of_center');
    expect(setJurisdiction(override,'pw-11@2026').installPolicy).toBeUndefined();
  });
  it('R004 lock makes DE-W explicit and leaves WILL as the RB key on both sides',()=>{
    for(const p of [play,flipPlay(play)]){
      const projected=resolveStaffPlay(p,staff);
      const jobs=zoneReview(projected)!.jobs;
      expect(jobs.p1.target).toBe('DE-W');
      expect(jobs.p3.secondTarget).toBe('MIKE');
      expect(jobs.p7.detail).toMatch(/WILL/);
      expect(check(p,staff).findings).toEqual([]);
      expect(installedQuestionNodeId(p,staff)).toBe('inside-zone-give@1');
      expect(p.releases).toBeUndefined();
      expect(p.installPolicy).toBeUndefined();
    }
  });
  it('keeps the three chosen rules in force while an unanswered landmark holds the player check',()=>{
    const partial=setOption(preset,mark,{selected:null});
    const p={...play,installPolicy:partial};
    const gate=check(p,staff);
    expect(gate.findings).toHaveLength(1);
    expect(gate.findings[0].message).toContain('Coach Choice Needed');
    expect(gate.findings[0].playerIds.sort()).toEqual(['p6','p7']);
    expect(isPaused(gate,'2d')).toBe(false);
    expect(isPaused(gate,'3d')).toBe(false);
    expect(installedQuestionNodeId(p,staff)).toBeUndefined();
    expect(filmChoice(resolveStaffPlay(p,staff),climber)).toBe('movement_triggered_hands_overtake');
    expect(zoneReview(resolveStaffPlay(p,staff))?.jobs.p1.target).toBe('DE-W');
  });
  it('invalidates the checkdown when the protection changes and preserves the original policy',()=>{
    const release=setOption(starter('slant-flat',0),outlet,{selected:'checkdown_to_rb',custom_cue_en:'Find the back'});
    const full=setOption(release,protection,{selected:'full_slide_no_rb_checkdown'});
    expect(activeChoices(release)[outlet]).toBe('checkdown_to_rb');
    expect(full.install_options[outlet]).toEqual({selected:null});
    expect(activeChoices(full)[outlet]).toBeUndefined();
    expect(policyHolds(full).map(h=>h.rule.key)).toEqual([outlet]);
    const p={...quickGame(),installPolicy:full};
    expect(resolveStaffPlay(p).protection?.kind).toBe('full-slide');
    expect(installedQuestionNodeId(p)).toBeUndefined();
    expect(isPaused(check(p),'3d')).toBe(false);
    // Loading an older backup bypasses the editor's setOption function.
    const stale={...p,installPolicy:{...release,install_options:{...release.install_options,
      [protection]:{selected:'full_slide_no_rb_checkdown'}}}};
    expect(filmChoice(stale,protection)).toBe('full_slide_no_rb_checkdown');
    expect(filmChoice(stale,outlet)).toBeUndefined();
    expect(resolveStaffPlay(stale).protection?.kind).toBe('full-slide');
    expect(installedQuestionNodeId(stale)).toBeUndefined();
  });
  it('holds separate read or RPO installs, preserving the base give and the rules warning',()=>{
    for(const [key,selected] of [
      ['iz_backside_end_rule','leave_unblocked_switch_to_zone_read'],
      ['iz_rpo_attachment_mode','behind_los_screen_rpo'],
      ['iz_rpo_attachment_mode','downfield_pass_rpo'],
    ]){
      const policy={...preset,install_options:{...preset.install_options,[key]:{selected}}};
      expect(activeChoices(policy)[key]).toBeUndefined();
      expect(policyHolds(policy)[0].reason).toMatch(selected==='downfield_pass_rpo'?/Official check needed/:/separate install/);
      const p={...play,installPolicy:policy};
      expect(filmChoice(p,key)).toBeUndefined();
      expect(installedQuestionNodeId(p)).toBeUndefined();
      expect(zoneReview(resolveStaffPlay(p))?.jobs.p6.detail).toMatch(/hand the ball/);
    }
  });
  it('keeps punt units distinct, holds protected rushes and prevents 13-personnel assignments on Power',()=>{
    const coverage=starter('punt-coverage',0);
    const rush=starter('punt-block',0);
    expect(()=>setOption(rush,'punt_coverage_contain_model',{selected:'arrival_2nd_man_outside_stop'})).toThrow();
    expect(()=>setOption(coverage,'punt_protection_overload_rule',{selected:'pro_style_man_slide'})).toThrow();
    const held=filmUnit('punt-block',activeChoices(rush),false,false);
    expect(held.roles.every(r=>r.job==='Alignment only')).toBe(true);
    const power=setOption(starter('power',0),'backside_gap_protection_rule',{selected:'c_back_lt_hinge_te_seal'});
    expect(policyHolds(power).map(h=>h.rule.key)).toEqual(['backside_gap_protection_rule']);
  });
  it('detaches a pass policy after installing a different concept or editing route geometry',()=>{
    const installed={...quickGame(),installPolicy:starter('slant-flat',0)};
    const swapped=installPass(installed,'mesh');
    expect(swapped.install?.id).toBe('mesh');
    expect(swapped.installPolicy).toBeUndefined();
    const edited=setRoutePoints(installed,'p8',[{x:0,y:3},{x:4,y:8}]);
    expect(edited.installPolicy).toBeUndefined();
    for(const p of [swapped,edited]){
      expect(kindFor(p)).toBeUndefined();
      expect(validatePlayDocV4(p)).toEqual([]);
    }
  });
  it('rejects a detached policy or malformed call before exposing any player check',()=>{
    const sf={...quickGame(),installPolicy:starter('slant-flat',0)};
    for(const invalid of [
      {...sf,concept:undefined},{...sf,concept:{id:'mesh',family:'pass'}},
      {...sf,install:{id:'slant-flat',version:2}},
      {...play,installPolicy:preset,install:sf.install},
      {...play,concept:{id:'inside-zone@1',family:'pass'},installPolicy:preset},
      {...sf,installPolicy:{kind:'slant-flat'}},
    ]){
      expect(validatePlayDocV4(invalid)).not.toEqual([]);
      expect(filmChoice(invalid as PlayDocV4,climber)).toBeUndefined();
      expect(filmChoice(invalid as PlayDocV4,protection)).toBeUndefined();
      expect(isPaused(check(invalid as PlayDocV4),'3d')).toBe(true);
      expect(installedQuestionNodeId(invalid as PlayDocV4)).toBeUndefined();
    }
  });
});
