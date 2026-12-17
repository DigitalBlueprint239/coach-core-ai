import React, {useState} from 'react';
import {evidence} from '../../../football-core/filmEvidence';
import {families,kindFor,policyHolds,presetNames,reasonFor,rulesByKind,setOption,starter,
  type FilmKind,type Rule,type StaffInstallPolicy} from '../../../football-core/filmInstall';
import type {PlayDocV4} from '../../../football-core/playDocumentV4';
import {setFilmPolicy} from '../../../football-core/staffRulebook';
import {useInstall} from './useInstall';
import './filmRules.css';

type Edit=(fn:(p:PlayDocV4)=>PlayDocV4)=>void;
export function applies(rule:Rule,label:string) {
  return rule.roles.some(r=>r===label||(r.endsWith('*')&&label.startsWith(r.slice(0,-1))));
}
export function SourceNotes({refs}:{refs:string[]}) {
  return <details className="fi-evidence"><summary>Film notes · Draft — Coach Verify</summary>
    <p>Gemini sampled frames and available transcripts. These are synthetic reps. Film cannot establish a coach’s call or exact timing. Links open YouTube separately.</p>
    {Array.from(new Set(refs)).map(id=>{
      const rep=evidence[id],source=rep.source?evidence[rep.source]:rep;
      return <div key={id}><a href={'https://www.youtube.com/watch?v='+source.video+(rep.seconds.length?'&t='+rep.seconds[0]+'s':'')}
        target="_blank" rel="noopener noreferrer">{id} · {rep.source??'Clinic'} · {source.origin}</a>
        {rep.observed?.length?' · '+rep.observed.length+' roles observed':''}
        {!!rep.unknown?.length&&<span> · Off screen or unknown · {rep.unknown.join(', ')}</span>}</div>;
    })}
  </details>;
}
function CueEditor({policy,rule,save}:{policy:StaffInstallPolicy;rule:Rule;save:(p:StaffInstallPolicy)=>void}){
  const option=policy.install_options[rule.key];
  const [en,english]=useState(option.custom_cue_en??'');
  const [es,spanish]=useState(option.custom_cue_es??'');
  return <details><summary>Custom staff cue</summary>
    <p>Your wording changes the lesson. Choose the movement above. Never include athlete names.</p>
    <label>English cue<input maxLength={180} value={en} onChange={e=>english(e.target.value)}/></label>
    <label>Spanish cue<input lang="es" maxLength={180} value={es} onChange={e=>spanish(e.target.value)}/></label>
    <button type="button" onClick={()=>save(setOption(policy,rule.key,{selected:option.selected,
      ...(en.trim()&&{custom_cue_en:en.trim()}),...(es.trim()&&{custom_cue_es:es.trim()})}))}>Save wording</button>
  </details>;
}
export function FilmRules({play,kind=kindFor(play),edit,focusRole,stop,expanded=false}:{
  play:PlayDocV4;kind?:FilmKind;edit?:Edit;focusRole?:string;stop?:()=>void;expanded?:boolean
}){
  const book=useInstall(play);
  const [feedback,report]=useState('');
  const [chosen,pick]=useState('');
  if(!kind||book.damaged)return null;
  const local=play.installPolicy?.kind===kind?play.installPolicy:undefined;
  const fixed=!!local&&!edit;
  const prior=local??book.staff.filmPolicies?.[kind];
  const policy=prior??starter(kind,3);
  const rules=rulesByKind[kind];
  const selected=rules.find(r=>r.key===chosen)??rules.find(r=>focusRole&&applies(r,focusRole))??rules[0];
  const value=policy.install_options[selected.key];
  const holds=prior?policyHolds(policy):[];
  const choice=selected.options.find(item=>item.id===value.selected);
  function save(next?:StaffInstallPolicy){
    if(!kind||fixed)return;
    stop?.();
    const lost=policy.install_options.sf_mfo_and_inside_help_rule?.selected==='checkdown_to_rb'&&
      next?.install_options.sf_protection_package?.selected==='full_slide_no_rb_checkdown';
    if(edit){
      edit(p=>{
        const copy={...p};
        if(next)copy.installPolicy=next;
        else delete copy.installPolicy;
        return copy;
      });
    } else if(!book.saveBook(setFilmPolicy(book.staff,kind,next))){
      report('Could not save. Check browser storage or reload the latest rulebook.');return;
    }
    report(lost?'Coach Choice Needed · The back stays in. Pick a new outlet.':
      edit?'Play updated. Save this copy to keep your changes.':'Team calls saved in this browser.');
    if(lost)pick('sf_mfo_and_inside_help_rule');
  }
  const content=<div className="fi-controls">
    <p>{fixed?'This revision has its own calls. Edit the drawing to change them.':edit?
      'Change this play only. Your team calls stay unchanged.':
      'Changes apply to '+families[kind]+' for this team and competition. Each preset is a draft example.'}</p>
    {!fixed&&<div className="fi-picks" aria-label="Starter examples">
      {presetNames.map((name,i)=><button key={name} type="button" onClick={()=>{pick('');save(starter(kind,i));}}>{name}</button>)}
    </div>}
    <div className="fi-picks">{rules.map(r=><button type="button" key={r.key} aria-pressed={selected===r}
      onClick={()=>pick(r.key)}>{r.label}{holds.some(h=>h.rule===r)?' · ?':''}</button>)}</div>
    <label>{selected.label}
      <select aria-label={'Call · '+selected.label} value={value.selected??''} disabled={fixed}
        onChange={e=>save(setOption(policy,selected.key,{selected:e.target.value||null}))}>
        <option value="">Coach Choice Needed</option>
        {selected.options.map(o=>{
          const hold=reasonFor(kind,selected,o.id,policy);
          return <option key={o.id} disabled={!!hold} value={o.id}>{o.label}{hold?' · unavailable':''}</option>;
        })}
      </select>
    </label>
    {choice&&value.custom_cue_en&&<p>{value.custom_cue_en}</p>}
    {selected.options.filter(o=>reasonFor(kind,selected,o.id,policy)).map(o=>
      <small key={o.id}>{o.label} · {reasonFor(kind,selected,o.id,policy)}</small>)}
    {holds.length>0&&<small className="fi-hold">Coach Choice Needed · {holds.map(h=>h.rule.label).join(' / ')}</small>}
    {!!feedback&&<p role="status">{feedback}</p>}
    {!fixed&&<CueEditor key={JSON.stringify([selected.key,value])} policy={policy} rule={selected} save={save}/>}
    <SourceNotes refs={selected.refs}/>
    {!fixed&&((edit&&local)||(!edit&&prior))&&<button type="button" onClick={()=>save()}>{edit?'Use team calls':'Return to base example'}</button>}
  </div>;
  return expanded?content:<details className="fi-panel"><summary>Teaching rules · {families[kind]}{local?' · This play':prior?' · Team':''}</summary>{content}</details>;
}
