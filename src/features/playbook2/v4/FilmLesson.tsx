import type {RoleCue} from '../../../football-core/playDocumentV4';
import React,{useId,useState} from 'react';
import {localizeFamilyPrompt,type FilmRoleRow} from '../../../football-core/filmBilingual';
import type {lessonText} from './filmLessonLanguage';
import {activeChoices,families,rulesByKind,type StaffInstallPolicy} from '../../../football-core/filmInstall';
import {teachingHoldsRole} from '../../../football-core/teachingPolicy';
import type {UnitRole} from '../../../football-core/filmUnits';
import {applies} from './FilmRules';

export function JobNotes({row,es=false}:{row:FilmRoleRow;es?:boolean}){
  return <div className="fi-job" lang={es?'es':'en'}>
    <strong>{row.label} · {row.job}</strong>
    <dl>{[[es?'Clave':'Key',row.key],[es?'Primer paso':'First step',row.first],
      [es?'Señal':'Trigger',row.trigger],[es?'Siguiente paso':'Next',row.next],
      [es?'Final':'Finish',row.finish],[es?'Intercambio':'Exchange',row.replacement]].map(([title,value])=>value&&
        <React.Fragment key={title}><dt>{title}</dt><dd>{value}</dd></React.Fragment>)}</dl>
  </div>;
}

export function FilmLesson({policy,row,hold,stamp,wording,alignmentOnly,text,es,language,mirror}:{
  text:ReturnType<typeof lessonText>;es:boolean;language:(value:boolean)=>void;mirror:boolean;
  wording?:RoleCue;policy:StaffInstallPolicy;row:UnitRole;hold:boolean;stamp:string;alignmentOnly?:boolean
}){
  const [answer,say]=useState('');
  const [show,reveal]=useState(false);
  const [preview,setPreview]=useState('');
  const scopeId=useId();
  const role=policy.kind==='slant-flat'||policy.kind==='inside-zone'?row.label:row.id;
  const rules=rulesByKind[policy.kind].filter(rule=>applies(rule,role));
  const locked=hold||text.incomplete||teachingHoldsRole(policy,role);
  const cues=rules.flatMap(r=>{
    const item=policy.install_options[r.key],v=r.options.find(o=>o.id===item.selected);
    if(!v)return [];
    return [es?item.custom_cue_es??v.es:item.custom_cue_en??v.label];
  });
  const personal=es?wording?.es:wording?.en;
  if(personal)cues.unshift(personal);
  const signature=JSON.stringify([stamp,row,policy,es,wording]);
  const visible=!locked&&preview===signature;
  return <section className="fi-lesson" tabIndex={-1} aria-label="Coach review">
    <JobNotes row={text} es={es}/>
    <label>Lesson language{es&&<span lang="es" aria-hidden="true">Idioma de la lección</span>}<select aria-label="Lesson language" value={es?'es':'en'} onChange={e=>{language(e.target.value==='es');setPreview('');say('');reveal(false);}}>
      <option value="en">English</option><option value="es">Español</option>
    </select></label>
    <small lang={es?'es':'en'}>{text.reviewMarker} · <span lang="en">{families[policy.kind]}</span></small>
    {!alignmentOnly&&cues.map((cue,i)=><p lang={es?'es':'en'} key={i}>{cue}</p>)}
    {locked?<p className="fi-hold" lang={es?'es':'en'}>{es?
      (alignmentOnly?'Solo formación. Vista previa desactivada.':text.incomplete?'Traducción pendiente. Revisa la tarea en inglés.':'El entrenador debe confirmar la tarea.') :
      (alignmentOnly?'Alignment only. Player preview is off.':'Coach Choice Needed · Hold this answer key.')}</p>:
      <><small id={scopeId}>{es?'Vista previa local. No se aprueba ni se envía nada.':'Local preview only. Nothing is approved or sent.'}</small>
        <button type="button" aria-describedby={scopeId} aria-expanded={visible}
          onClick={()=>{setPreview(visible?'':signature);say('');reveal(false);}}>
          {es?(visible?'Cerrar vista previa':'Vista del jugador'):(visible?'Close preview':'Preview as player')}</button></>}
    {visible&&<div lang={es?'es':'en'} className="fi-student">
      <b>{es?'Jugador · 60 segundos':'Player · 60 seconds'} · {row.label}</b>
      <label>{es?'¿Qué lees y qué haces después?':'What is your key and your next move?'}
        <input value={answer} maxLength={150} onChange={e=>{say(e.target.value);reveal(false);}}/></label>
      <button type="button" disabled={!answer.trim()} onClick={()=>reveal(true)}>{es?'Comparar':'Compare my answer'}</button>
      {show&&<p>{[text.key,text.next,...cues].filter(Boolean).join(' · ')}</p>}
      <p><b>{es?'Familia':'Family'}</b> · {localizeFamilyPrompt(policy.kind,activeChoices(policy),es?'es':'en',mirror)}</p>
      <small>{es?'Vista previa local. No se envía.':'Local preview only. Nothing is sent.'}</small>
    </div>}
  </section>;
}
