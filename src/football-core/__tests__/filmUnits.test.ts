// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { filmUnit, type UnitKind, type UnitModel } from '../filmUnits';
import { twoEachSide } from '../filmUnitPunt';

const staff={
  jurisdictionId:'nfhs-11@2026',
  gap_edge_spill_response:'log_and_bounce',
  power_edge_pressure_override:'strict_inside_insert_by_rule',
  backside_gap_protection_rule:'c_back_lt_weak_b_flag_edge',
  mirror_puller_convention:'fixed_ol_positions',
  def_single_high_run_fit:'split_counter_spill_vs_lead_lever',
  punt_protection_overload_rule:'shield_red_black_mirror',
  punt_coverage_contain_model:'arrival_2nd_man_outside_stop',
  punt_arrival_tie_break:'outside_leverage_takes_contain',
  punt_unit_safety_mode:'live_rush_and_block',
};
function rep(kind:UnitKind,changes:Record<string,string>={},mirror=false,delayed=true){
  return filmUnit(kind,{...staff,...changes},mirror,delayed);
}
const job=(r:UnitModel,id:string)=>r.roles.find(p=>p.id===id)!;
const at=(r:UnitModel,id:string,t=r.duration)=>r.sample(t).positions[id];

describe('Synthetic unit examples',()=>{
  it.each<UnitKind>(['lead','counter','power','punt-coverage','punt-block'])('%s carries two complete units through the whistle',kind=>{
    for(const mirror of [true,false]){
      const model=rep(kind,{},mirror);
      expect(model.warnings).toEqual([]);
      expect(model.roles.filter(r=>r.side==='offense')).toHaveLength(11);
      expect(model.roles.filter(r=>r.side==='defense')).toHaveLength(11);
      const before=model.sample(0);
      const after=model.sample(model.duration);
      expect(new Set(Object.keys(before.positions)).size).toBe(22);
      for(const row of model.roles){
        expect([row.job,row.key,row.first,row.trigger,row.next,row.finish].every(Boolean)).toBe(true);
        expect(before.positions[row.id]).not.toEqual(after.positions[row.id]);
        if(row.replacement)expect(job(model,row.replacement)).toBeDefined();
      }
      for(let t=0;t<=model.duration;t+=1/30){
        const f=model.sample(t);
        expect(Object.values(f.positions).every(p=>Math.abs(p.x)<26.66&&p.y>=-15&&p.y<36)).toBe(true);
        expect(Number.isFinite(f.ball.z)&&f.ball.z>=0).toBe(true);
      }
      expect(model.sample(-1)).toEqual(before);
      expect(model.sample(100)).toEqual(after);
      expect(model.sample(1.3)).toEqual(rep(kind,{},mirror).sample(1.3));
    }
  });
  it('samples spacing and speed on clean, delayed, switched and mirrored branches',()=>{
    const examples=[
      rep('counter'),rep('counter',{gap_edge_spill_response:'stay_tight_inside'}),
      rep('counter',{def_single_high_run_fit:'uniform_box_force'}),
      rep('counter',{backside_gap_protection_rule:'center_pull_switch_vs_over'}),
      rep('counter',{backside_gap_protection_rule:'c_back_lt_hinge_te_seal'},true),
      rep('lead'),rep('power'),rep('power',{power_edge_pressure_override:'allow_outside_bend_if_lb_sealed'},true),
      rep('power',{backside_gap_protection_rule:'center_pull_switch_vs_over'}),
      rep('punt-block'),rep('punt-block',{punt_protection_overload_rule:'pro_style_man_slide'}),
      ...[false,true].flatMap(delay=>[
        rep('punt-coverage',{},false,delay),
        rep('punt-coverage',{punt_coverage_contain_model:'designated_role_contain'},true,delay),
        rep('punt-coverage',{punt_coverage_contain_model:'arrival_3rd_man_contain'},false,delay),
        rep('punt-coverage',{punt_unit_safety_mode:'protected_no_rush_punt'},true,delay),
      ]),
    ];
    for(const model of examples){
      let previous=Object.values(model.sample(0).positions);
      let closest=Infinity,fastest=0;
      for(let i=1;i<=Math.ceil(model.duration*30);i++){
        const players=Object.values(model.sample(i/30).positions);
        for(const [n,a] of players.entries()){
          fastest=Math.max(fastest,30*Math.hypot(a.x-previous[n].x,a.y-previous[n].y));
          for(let j=0;j<n;j++)closest=Math.min(closest,Math.hypot(a.x-players[j].x,a.y-players[j].y));
        }
        previous=players;
      }
      expect(closest).toBeGreaterThan(.54);
      expect(fastest).toBeLessThan(9.1);
    }
  });
  it('R001/R006 separates Counter spill and Lead lever with no Lead puller',()=>{
    const bounce=rep('counter');
    const tight=rep('counter',{gap_edge_spill_response:'stay_tight_inside'});
    const box=rep('counter',{def_single_high_run_fit:'uniform_box_force'});
    const lead=rep('lead');
    expect(job(bounce,'D-DE-R').job).toMatch(/spill/i);
    expect(job(box,'D-DE-R').job).toMatch(/box/i);
    for(const role of ['O-LG','O-H','O-RB','D-LB-L','D-FS'])expect(at(bounce,role)).not.toEqual(at(tight,role));
    expect(job(lead,'D-LB-R').job).toMatch(/lever/);
    expect(at(lead,'O-LG').x).toBeLessThan(0);
    expect(at(lead,'O-FB').y).toBeGreaterThan(0);
  });
  it('R007 distinguishes a pressure exception from the base insert and rejects a missing TE',()=>{
    expect(rep('power',{backside_gap_protection_rule:'c_back_lt_hinge_te_seal'}).warnings.join()).toMatch(/no backside tight end/);
    const bend=rep('power',{power_edge_pressure_override:'allow_outside_bend_if_lb_sealed'});
    expect(at(bend,'O-LG').x).toBeGreaterThan(at(rep('power'),'O-LG').x+3);
    expect(at(bend,'D-DE-R')).not.toEqual(at(rep('power'),'D-DE-R'));
    expect(rep('power',{power_edge_pressure_override:'qb_or_rpo_solves_edge'}).warnings.join()).toMatch(/separate install/);
    expect(at(rep('counter',{backside_gap_protection_rule:'center_pull_switch_vs_over'}),'O-C').x).toBeGreaterThan(3);
  });
  it('mirrors the puller by position or athlete and round-trips the full assignment set',()=>{
    for(const convention of ['fixed_ol_positions','traveling_puller_athlete']){
      const option={mirror_puller_convention:convention};
      const base=rep('counter',option);
      const mirrored=rep('counter',option,true);
      const id=convention==='fixed_ol_positions'?'O-RG':'O-LG';
      expect(job(mirrored,id).job).toBe(job(base,'O-LG').job);
      expect(at(mirrored,id).x).toBe(-at(base,'O-LG').x);
      const restored=rep('counter',option,false);
      expect(restored.roles).toEqual(base.roles);
      expect(restored.sample(2.6)).toEqual(base.sample(2.6));
    }
  });
  it('R011 delay changes only the affected side and an unchosen rule carries a warning',()=>{
    const second=rep('punt-coverage');
    const third=rep('punt-coverage',{punt_coverage_contain_model:'arrival_3rd_man_contain'});
    expect(job(second,'K-02').job).toBe('Stop outside');
    expect(job(second,'K-03').job).toBe('Fit the alley');
    expect(job(third,'K-03').job).toBe('Edge contain');
    expect(job(third,'K-02').job).toBe('Force');
    expect(job(third,'K-G-L').replacement).toBe('K-03');
    expect(at(second,'K-G-L',2.08).y).toBeCloseTo(at(second,'K-G-R',2.08).y-6);
    for(const id of ['K-01','K-02','K-03'])expect(at(second,id)).not.toEqual(at(third,id));
    for(const id of ['K-G-R','K-07','K-08','K-09','R-03']){
      expect(at(second,id)).toEqual(at(third,id));
      expect(job(second,id)).toEqual(job(third,id));
    }
    expect(job(rep('punt-coverage',{},false,false),'K-G-L').replacement).toBeUndefined();
    expect(rep('punt-coverage',{punt_coverage_contain_model:''}).warnings.join()).toMatch(/Coach Choice Needed/);
    expect(rep('punt-coverage',{punt_arrival_tie:'yes',punt_arrival_tie_break:'pause_for_coach_review'}).warnings.join()).toMatch(/tied/);
  });
  it('R002 keeps shield players in protection until kick and isolates units',()=>{
    const shield=rep('punt-block');
    expect(shield.roles).toEqual(rep('punt-block',{punt_coverage_contain_model:''}).roles);
    expect(rep('punt-coverage').roles).toEqual(rep('punt-coverage',{punt_protection_overload_rule:''}).roles);
    for(const id of ['K-PP-L','K-PP-M','K-PP-R'])for(let t=0;t<2.08;t+=.1)expect(at(shield,id,t).y).toBeLessThan(-6);
    const slide=rep('punt-block',{punt_protection_overload_rule:'pro_style_man_slide'});
    expect(at(slide,'R-04',2.08).y).toBeGreaterThan(at(shield,'R-04',2.08).y);
    const protections:Record<string,string>[]=[{punt_unit_safety_mode:'protected_no_rush_punt'},{punt_unit_safety_mode:'special_teams_disabled'},
        {jurisdictionId:'rookie-tackle-7@2026'}];
    for(const choice of protections){
      const held=rep('punt-block',choice);
      expect(held.warnings.length).toBeGreaterThan(0);
      expect(held.sample(0)).toEqual(held.sample(2));
    }
    expect(twoEachSide([{x:-1,y:0},{x:1,y:0}])).toBe(false);
    expect(twoEachSide([-2,-1,0,1,2].map(x=>({x,y:0})))).toBe(true);
    expect(twoEachSide([0,1,2,3,4].map(x=>({x,y:0,number:51+x})))).toBe(true);
  });
});
