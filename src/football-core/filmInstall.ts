import type { PlayDocV4 } from './playDocumentV4';

// The diagram, staff instruction and approval are distinct. These options are
// teaching examples derived from the research index, never platform verification.
export const families = {
  'slant-flat':'Slant Flat', 'inside-zone':'Inside Zone', counter:'Counter', lead:'Lead', power:'Power',
  'punt-coverage':'Punt coverage', 'punt-block':'Punt block',
} as const;
export type FilmKind = keyof typeof families;
export type FilmOption = {
  selected:string|null;
  custom_cue_en?:string;
  custom_cue_es?:string;
};
export type StaffInstallPolicy = {
  kind:FilmKind;
  install_options:Record<string,FilmOption>;
};
export type Rule = {
  key:string; label:string; roles:string[]; refs:string[];
  options: {id:string;label:string;es:string;hold?:string}[];
};
type Choice = [string,string,string,string?];
const rule=(key:string,label:string,roles:string,refs:string,...choices:Choice[]):Rule=>({
  key,label,roles:roles.split(' '),refs:refs.split(' '),
  options:choices.map(([id,label,es,hold])=>({id,label,es,...(hold&&{hold})})),
});
const separate='Create a separate install for this variation. Keep the current drawing intact.';
const gap=rule('gap_edge_spill_response','When the edge spills','O-LG O-RG O-H O-RB D-DE-R D-FS','R001 R005',
  ['stay_tight_inside','Stay tight behind the down blocks','Seguir por dentro detrás de los bloqueos'],
  ['log_and_bounce','Seal inside and bounce out','Sellar adentro y salir por fuera']);
const power=rule('power_edge_pressure_override','Pressure outside the tight end','O-LG O-RG O-RT O-TE-R D-DE-R D-LB-R','R007',
  ['strict_inside_insert_by_rule','Keep the pull inside','Mantener el bloqueo por dentro'],
  ['allow_outside_bend_if_lb_sealed','Bend outside only if the linebacker is sealed','Salir solo si el apoyador está bloqueado'],
  ['qb_or_rpo_solves_edge','Separate QB or RPO answer','Respuesta del QB o RPO',separate]);
const back=rule('backside_gap_protection_rule','Who protects the backside?','O-LT O-LG O-C O-TE-L D-NT D-DE-L','R001 R005',
  ['c_back_lt_hinge_te_seal','Center back, tackle hinge, tight end seal','Centro atrás, tackle gira, ala cerrada sella'],
  ['c_back_lt_weak_b_flag_edge','Check weak B and flag the edge','Revisar B débil y avisar del borde libre'],
  ['center_pull_switch_vs_over','Center pulls, guard stays','Sale el centro, se queda el guardia']);
const pull=rule('mirror_puller_convention','When the call flips','O-LG O-RG','R001 R007',
  ['fixed_ol_positions','Keep guards on their sides','Mantener a los guardias en su lado'],
  ['traveling_puller_athlete','Same athlete travels to pull','El mismo jugador cambia de lado y sale']);
const fit=rule('def_single_high_run_fit','Single-high run fit','D-DE-R D-LB-R D-LB-M D-LB-L D-FS D-S','S001 R001 R006',
  ['uniform_box_force','Box the edge on both runs','Mantener el borde exterior'],
  ['split_counter_spill_vs_lead_lever','Spill Counter, lever Lead','Forzar Counter afuera y encerrar Lead'],
  ['uniform_spill_overlap','Spill and overlap','Forzar afuera y cubrir por encima']);
const punt=rule('punt_unit_safety_mode','Competition format','K-* R-*','S029 R002',
  ['protected_no_rush_punt','Protected punt, no rush','Despeje protegido sin presión'],
  ['live_rush_and_block','Live rush example','Presión en vivo'],
  ['special_teams_disabled','Special teams disabled','Equipos especiales desactivados']);
export const rulesByKind:Record<FilmKind,Rule[]>={
  counter:[gap,back,pull,fit], lead:[fit],power:[power,back,pull,fit],
  'punt-coverage':[rule('punt_coverage_contain_model','Who owns outside contain?','K-G-L K-01 K-02 K-03','R008 R009 R010 R011',
    ['arrival_3rd_man_contain','Third arrival takes the edge','El tercero protege el borde'],
    ['arrival_2nd_man_outside_stop','Second arrival stops the outside return','El segundo cierra el exterior'],
    ['designated_role_contain','Keep the named contain player','Mantener al jugador asignado']),
    rule('punt_arrival_tie_break','If two arrive together','K-01 K-02 K-03','R008',
    ['outside_leverage_takes_contain','Outside player takes contain','El de afuera contiene'],
    ['vocal_point_call','Point and call the exchange','Señalar y avisar el cambio'],
    ['pause_for_coach_review','Pause for the coach','Pausar para revisar']),punt],
  'punt-block':[rule('punt_protection_overload_rule','Shield versus overload','K-LS K-PP-L K-PP-M K-PP-R K-P R-04','R002 R003',
    ['shield_red_black_mirror','Mirror the three-man shield','Invertir el escudo de tres'],
    ['pro_style_man_slide','Man and slide','Hombre y deslizamiento']),punt],
  'inside-zone':[
    rule('iz_combo_climber_rule','Who leaves the double team?','LT LG C RG RT MIKE WILL DT-S NT','R004 R012',
      ['fixed_named_climber','Name each climber','Nombrar quién sube en cada pareja'],
      ['movement_triggered_hands_overtake','Trade jobs as the tackle moves','Cambiar responsabilidades según el movimiento del tackle'],
      ['double_gate_center_vertical','Center vertical vs. two 3-techniques','Centro vertical contra dos técnicas 3','Requires two 3-techniques. This Over front has a nose.']),
    rule('iz_rb_aiming_landmark','Back’s first landmark','RB QB','R004 R012',
      ['playside_guard_outside_hip','Outside hip of the playside guard','Cadera exterior del guardia del lado de la jugada'],
      ['crack_of_center','Center’s midline','Centro de la espalda del centro'],
      ['playside_a_gap','Playside A gap','Hueco A del lado de la jugada']),
    rule('iz_backside_end_rule','Backside end','LT RT DE-W WILL RB QB','R004 R012 R013',
      ['unblocked_by_design','Leave the end free by design','Dejar libre al ala defensiva por diseño'],
      ['lock_emol_with_bst','Lock the end with the backside tackle','El tackle opuesto bloquea al ala defensiva'],
      ['split_zone_h_back_sift','Split zone with a sift block','Zona dividida',separate],
      ['leave_unblocked_switch_to_zone_read','Zone Read with a named key','Lectura de zona',separate]),
    rule('iz_rpo_attachment_mode','Quarterback decision','QB RB','R004 R013 R014',
      ['none_called_give','Called handoff only','Entrega obligatoria'],
      ['behind_los_screen_rpo','Screen RPO','RPO de pantalla',separate],
      ['downfield_pass_rpo','Downfield RPO','RPO con pase profundo','Official check needed. Install and verify a separate downfield RPO.'])],
  'slant-flat':[
    rule('sf_protection_package','Protection and back','C LG LT RG RT QB RB NT DT-S DE-S DE-W','R016 R017 S005',
      ['six_man_half_slide_check_release','Six-man check-release','Seis protegen y el corredor sale tras revisar'],
      ['full_slide_no_rb_checkdown','Full slide, back stays in','Deslizamiento total, el corredor protege'],
      ['five_man_free_rb_release','Five-man, back releases','Cinco protegen, el corredor sale']),
    rule('sf_mfo_and_inside_help_rule','If inside help closes the slant','QB Z Y X H RB SAM MIKE WILL SS','R015 R016 R017',
      ['work_flat_or_checkdown','Work the flat or eligible outlet','Buscar el pase al flat o una salida disponible'],
      ['checkdown_to_rb','Check down to the back','Pase de seguridad al corredor'],
      ['reset_backside_slant_flat','Reset to the opposite pair','Volver a leer el lado opuesto'],
      ['switch_to_lion_side_vs_2high','Lion against two high','Lion contra dos profundos'],
      ['throwaway_protect_ball','Protect the ball, no forced throw','Proteger el balón sin forzar el pase']),
    rule('sf_receiver_press_stem_rule','Receiver stem against press','X H Y Z CB-S CB-W SS WILL SAM','R016 S024',
      ['fixed_depth_landmark','Keep the drawn depth','Mantener la profundidad dibujada'],
      ['tighter_coverage_flatter_stem','Flatten the release against press','Acortar la salida contra cobertura cerrada']),
    rule('sf_qb_press_timing_rule','Quarterback footwork','QB X Z','S024 S005',
      ['gun_catch_and_throw','Catch and throw from gun','Recibir y lanzar desde escopeta'],
      ['three_step_no_hitch','Three steps, no hitch','Tres pasos sin paso extra'],
      ['three_and_sit_vs_press','Set and wait for the release','Plantar y esperar la salida']),
    rule('sf_concept_variant','Route combination','X H Y Z QB','R015 R016 R017',
      ['plain_doubles_slant_flat','Doubles Slant Flat','Slant Flat en formación doble'],
      ['dragon_lion_split','Dragon and Lion','Dragon y Lion'],
      ['tagged_3x1_dragon_spacing','Tagged Trips spacing','Espaciado en Trips',separate],
      ['dragon_over','Dragon Over','Dragon Over',separate])],
};

// Both the structural call and its installation must still match. A leftover
// pass ID on an edited drawing is never enough to reattach the old answers.
export function policyKind(concept:unknown,install:unknown):FilmKind|undefined {
  if(!object(concept))return;
  if(concept.id==='counter-gt@1'&&concept.family==='run'&&install===undefined)return 'counter';
  if(concept.id==='inside-zone@1'&&concept.family==='run'&&install===undefined)return 'inside-zone';
  if(concept.id==='slant-flat'&&concept.family==='pass'&&object(install)&&
      install.id==='slant-flat'&&install.version===1)return 'slant-flat';
}
export const kindFor=(play:PlayDocV4)=>play.defense?.packageId?undefined:policyKind(play.concept,play.install);
export function policyFrom(kind:FilmKind, choices:Record<string,string|null>):StaffInstallPolicy {
  const install_options:Record<string,FilmOption>={};
  for(const r of rulesByKind[kind])install_options[r.key]={selected:choices[r.key]??null};
  return {kind,install_options};
}
export function withFilmChoices(play:PlayDocV4,choices:Record<string,string|null>):PlayDocV4 {
  const kind=kindFor(play);
  return kind?{...play,installPolicy:policyFrom(kind,choices)}:play;
}
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
export function validPolicy(v:unknown,kind:unknown):v is StaffInstallPolicy {
  if(!object(v)||v.kind!==kind||typeof kind!=='string'||!Object.hasOwn(families,kind)||
     Object.keys(v).length!==2||!object(v.install_options))return false;
  const opts=v.install_options, rules=rulesByKind[kind as FilmKind];
  return Object.keys(opts).length===rules.length&&rules.every(r=>{
    const o=opts[r.key];
    return object(o)&&Object.keys(o).every(k=>['selected','custom_cue_en','custom_cue_es'].includes(k))&&
      (o.selected===null||r.options.some(item=>item.id===o.selected))&&
      [o.custom_cue_en,o.custom_cue_es].every(c=>c===undefined||
        (typeof c==='string'&&c.trim().length>0&&c.length<=180&&!/[\p{Cc}]/u.test(c)));
  });
}
export function validPolicies(v:unknown) {
  return object(v)&&Object.entries(v).every(([kind,p])=>validPolicy(p,kind));
}
export function filmChoice(play:PlayDocV4,key:string):string|undefined {
  const p=play.installPolicy;
  if(!p||!validPolicy(p,kindFor(play)))return;
  const rule=rulesByKind[p.kind].find(r=>r.key===key);
  if(!rule)return;
  const id=p.install_options[key].selected;
  // Re-check dependent choices on reload as well as at edit time. A backup
  // can legitimately have an old outlet, but a blocked back cannot run it.
  return id&&!reasonFor(p.kind,rule,id,p)?id:undefined;
}
export function reasonFor(kind:FilmKind, rule:Rule, id:string|null, policy:StaffInstallPolicy):string|undefined {
  if(!id)return 'Choose a staff rule before revealing this answer.';
  const option=rule.options.find(o=>o.id===id);
  if(!option)return 'Unknown staff call.';
  if(option.hold)return option.hold;
  const selected=(key:string)=>policy.install_options[key]?.selected;
  if(id==='checkdown_to_rb'&&!['six_man_half_slide_check_release','five_man_free_rb_release'].includes(selected('sf_protection_package')??''))
    return 'Choose a protection with a releasing back or another outlet.';
  if(id==='switch_to_lion_side_vs_2high'&&selected('sf_concept_variant')!=='dragon_lion_split')return 'Install Dragon and Lion first.';
  if(id==='c_back_lt_hinge_te_seal'&&kind!=='counter')return 'There is no inline backside tight end in this set.';
}
export function policyHolds(p:StaffInstallPolicy){
  return rulesByKind[p.kind].flatMap(rule=>{
    const reason=reasonFor(p.kind,rule,p.install_options[rule.key]?.selected, p);
    return reason?[{rule,reason}]:[];
  });
}
export function setOption(p:StaffInstallPolicy,key:string,choice:FilmOption):StaffInstallPolicy{
  const next={...p,install_options:{...p.install_options,[key]:choice}};
  if(!validPolicy(next,p.kind))throw Error('Check the choice or cue.');
  for(const rule of rulesByKind[p.kind]){
    const o=next.install_options[rule.key];
    if(o.selected&&reasonFor(p.kind,rule,o.selected,next))next.install_options[rule.key]={selected:null};
  }
  return next;
}
export const presetNames=['Youth / HS Simple','College Spread','Pro Style','Custom'] as const;
export function starter(kind:FilmKind,index:number){
  // Optional staff examples. Presets never grant approval or enable a live punt rush.
  const layout:Record<FilmKind,number[][]>={
    'slant-flat':[[0,0,0,0,0],[2,2,1,0,0],[0,3,1,1,1]],
    'inside-zone':[[0,0,0,0],[1,2,0,0],[1,1,1,0]],
    counter:[[0,0,0,0],[1,0,0,1],[1,0,1,2]],power:[[0,1,0,0],[1,1,0,1],[1,1,1,0]],lead:[[0],[1],[2]],
    'punt-coverage':[[0,2,0],[1,0,0],[0,1,0]],'punt-block':[[0,0],[0,0],[1,0]],
  };
  return policyFrom(kind,Object.fromEntries(rulesByKind[kind].map((r,i)=>
    [r.key,r.options[layout[kind][index]?.[i]]?.id??null])));
}
export function activeChoices(p:StaffInstallPolicy):Record<string,string>{
  return Object.fromEntries(rulesByKind[p.kind].flatMap(r=>{
    const id=p.install_options[r.key].selected;
    return id&&!reasonFor(p.kind,r,id,p)?[[r.key,id]]:[];
  }));
}
