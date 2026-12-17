import type {RoleCue} from '../../../football-core/playDocumentV4';
import React,{useState} from 'react';
import {families,policyHolds,rulesByKind,type StaffInstallPolicy} from '../../../football-core/filmInstall';
import type {UnitRole} from '../../../football-core/filmUnits';
import {applies} from './FilmRules';

export function JobNotes({row}:{row:UnitRole}){
  return <div className="fi-job">
    <strong>{row.label} · {row.job}</strong>
    <dl>{[['Key',row.key],['First step',row.first],['Trigger',row.trigger],['Next',row.next],
      ['Finish',row.finish],['Exchange',row.replacement]].map(([title,value])=>value&&
        <React.Fragment key={title}><dt>{title}</dt><dd>{value}</dd></React.Fragment>)}</dl>
  </div>;
}

const home={
  'inside-zone':['Watch how two blockers work together as the back approaches the line.','Fíjense en cómo dos bloqueadores trabajan juntos cuando se acerca el corredor.'],
  'slant-flat':['Watch which defender moves first and where the safe pass is.','Observen qué defensor se mueve primero y dónde está el pase seguro.'],
  counter:['Watch the runner change direction behind the pulling blocker.','Observen al corredor cambiar de dirección detrás del bloqueador.'],
  power:['Watch the guard cross the formation and find the opening.','Observen al guardia cruzar y encontrar el hueco.'],
  lead:['Watch the first back clear a path for the runner.','Observen al primer corredor abrir paso al segundo.'],
  'punt-coverage':['See who keeps the returner from getting outside.','Fíjense en quién evita que el jugador que devuelve salga por fuera.'],
  'punt-block':['Watch how the blockers protect the kicker.','Observen cómo protegen al pateador.'],
};
export function FilmLesson({policy,row,hold,stamp,wording}:{wording?:RoleCue;policy:StaffInstallPolicy;row:UnitRole;hold:boolean;stamp:string}){
  const [es,language]=useState(false);
  const [answer,say]=useState('');
  const [show,reveal]=useState(false);
  const [approved,approve]=useState('');
  const relates=(r:(typeof rulesByKind)['counter'][number])=>applies(r,row.id)||applies(r,row.label);
  const rules=rulesByKind[policy.kind].filter(relates);
  const missing=policyHolds(policy).filter(({rule})=>relates(rule));
  const locked=hold||!!missing.length;
  const cues=rules.flatMap(r=>{
    const item=policy.install_options[r.key],v=r.options.find(o=>o.id===item.selected);
    if(!v)return [];
    return [es?item.custom_cue_es??v.es:item.custom_cue_en??v.label];
  });
  const personal=es?wording?.es:wording?.en;
  if(personal)cues.unshift(personal);
  const signature=JSON.stringify([stamp,row,policy,es,wording]);
  const visible=!locked&&approved===signature;
  return <section className="fi-lesson" aria-label="Coach review">
    <JobNotes row={row}/>
    <label>Lesson language<select value={es?'es':'en'} onChange={e=>{language(e.target.value==='es');say('');reveal(false);}}>
      <option value="en">English</option><option value="es">Español</option>
    </select></label>
    <small>{es?'Borrador · Revisar con un entrenador bilingüe':'Draft — Coach Verify'} · {families[policy.kind]}</small>
    {cues.map((cue,i)=><p lang={es?'es':'en'} key={i}>{cue}</p>)}
    {locked?<p className="fi-hold">Coach Choice Needed · Hold this answer key.</p>:
      <button type="button" aria-pressed={visible} onClick={()=>{approve(visible?'':signature);say('');reveal(false);}}>
        {visible?'Withdraw preview':'Approve this lesson preview'}</button>}
    {visible&&<div lang={es?'es':'en'} className="fi-student">
      <b>{es?'Jugador · 60 segundos':'Player · 60 seconds'} · {row.label}</b>
      <label>{es?'¿Qué lees y qué haces después?':'What is your key and your next move?'}
        <input value={answer} maxLength={150} onChange={e=>{say(e.target.value);reveal(false);}}/></label>
      <button type="button" disabled={!answer.trim()} onClick={()=>reveal(true)}>{es?'Comparar':'Compare my answer'}</button>
      {show&&<p>{es?cues.join(' · ')||'Revisar con el entrenador.':row.key+' · '+row.next+' '+cues.join('. ')}</p>}
      <p><b>{es?'Familia':'Family'}</b> · {home[policy.kind][es?1:0]}</p>
      <small>{es?'Vista previa local. No se envía.':'Local preview only. Nothing is sent.'}</small>
    </div>}
  </section>;
}
