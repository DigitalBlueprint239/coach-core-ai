import React, {useState} from 'react';
import {evidence} from '../../../football-core/filmEvidence';
import {families,kindFor,policyHolds,presetNames,reasonFor,rulesByKind,setOption,starter,validPolicy,
  type FilmKind,type Rule,type StaffInstallPolicy} from '../../../football-core/filmInstall';
import type {PlayDocV4} from '../../../football-core/playDocumentV4';
import {setFilmPolicy} from '../../../football-core/staffRulebook';
import {teachingPolicyFor} from '../../../football-core/teachingPolicy';
import {filmChanges,withPreset} from './filmChanges';
import {StaffAccount} from './staffStorage';
import {useInstall,type readInstall} from './useInstall';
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
  if(!option.selected)return <small>Choose a call here before adding staff wording.</small>;
  // Saving words cannot resolve or clear other choices in an imported play.
  const next={...policy,install_options:{...policy.install_options,[rule.key]:{
    selected:option.selected,...(en.trim()&&{custom_cue_en:en.trim()}),...(es.trim()&&{custom_cue_es:es.trim()}),
  }}};
  const valid=validPolicy(next,policy.kind);
  return <details><summary>Custom staff cue</summary>
    <p>Your wording changes the lesson. Choose the movement above. Never include athlete names.</p>
    <label>English cue<input maxLength={180} value={en} onChange={e=>english(e.target.value)}/></label>
    <label>Spanish cue<input lang="es" maxLength={180} value={es} onChange={e=>spanish(e.target.value)}/></label>
    {!valid&&<small role="alert">Use up to 180 characters per cue. Remove tabs or control characters.</small>}
    <button type="button" disabled={!valid} onClick={()=>save(next)}>Save wording</button>
  </details>;
}
type FilmProps={
  play:PlayDocV4; kind?:FilmKind; edit?:Edit; focusRole?:string; initialRule?:string; stop?:()=>void; expanded?:boolean; livePuntHold?:string
};
type Change={next?:StaffInstallPolicy; stamp:string};
type Preview=Change & {title:string; changes:ReturnType<typeof filmChanges>};

function ChangePreview({preview,apply,cancel}:{preview:Preview;apply:()=>void;cancel:()=>void}){
  const panel=React.useRef<HTMLElement>(null);
  React.useEffect(()=>{panel.current?.focus();},[]);
  return <section ref={panel} aria-label="Review changes" className="fi-review" tabIndex={-1}>
    <strong>Review changes · {preview.title}</strong>
    <p>{preview.next?'Nothing saved yet. Review the calls and wording below.':
      preview.title==='Use team calls'?'Remove this play’s custom calls and follow team changes.':
      'Remove the team’s teaching rules for this play family. Install answers stay in place.'}</p>
    <ul>{preview.changes.map(({label,call,cues})=><li key={label}>
      <b>{label}</b>
      {call&&<div>{call.before} → {call.after}</div>}
      {cues.map(c=><div key={c.lang}>
        {c.after?c.before?'Replace':'Add':'Remove'} {c.label} cue
        {c.before&&<> “<span lang={c.lang}>{c.before}</span>”</>}
        {c.after&&<>{c.before?' → ': ' '}“<span lang={c.lang}>{c.after}</span>”</>}
      </div>)}
    </li>)}</ul>
    <div className="fi-picks">
      <button type="button" onClick={cancel}>Cancel</button>
      <button type="button" className="fi-apply" onClick={apply}>Apply changes</button>
    </div>
  </section>;
}

export function FilmRules(props:FilmProps){
  const {play,kind=kindFor(play),edit,livePuntHold}=props;
  const book=useInstall(play);
  const account=React.useContext(StaffAccount);
  if(!kind||book.damaged)return null;
  const scope=JSON.stringify([account,play.teamId,play.ruleProfileId,play.name,play.revision,kind,!!edit,livePuntHold]);
  return <RuleControls key={scope} {...props} kind={kind} book={book}/>;
}

function RuleControls({play,kind,edit,focusRole,initialRule,stop,expanded=false,livePuntHold,book}:
    FilmProps & {kind:FilmKind;book:ReturnType<typeof readInstall>}){
  const [feedback,report]=useState('');
  const [chosen,pick]=useState(initialRule??'');
  const [preview,review]=useState<Preview>();
  const [undo,remember]=useState<Change>();
  const feedbackPanel=React.useRef<HTMLDivElement>(null);
  const finishingReview=React.useRef(false);
  React.useEffect(()=>{
    if(finishingReview.current&&!preview)feedbackPanel.current?.focus();
    finishingReview.current=!!preview;
  },[preview]);
  const local=play.installPolicy?.kind===kind?play.installPolicy:undefined;
  const fixed=!!local&&!edit;
  const team=book.staff.filmPolicies?.[kind];
  const prior=local??team;
  // Only authored choices go into a write. A resolved install answer is display-only.
  const policy=prior??starter(kind,3);
  const visible=teachingPolicyFor(play,book.staff,kind);
  const rules=rulesByKind[kind];
  const selected=rules.find(r=>r.key===chosen)??rules.find(r=>focusRole&&applies(r,focusRole))??rules[0];
  const value=visible.install_options[selected.key];
  const inherited=value.selected!==policy.install_options[selected.key].selected;
  const holds=prior?policyHolds(visible):[];
  const conflicts=kind==='inside-zone'?book.check.findings.filter(f=>
    f.nodeId&&(f.ruleLocator==='iz_combo_climber_rule'||f.ruleLocator==='iz_backside_end_rule')):[];
  const stampFor=(version:number,calls?:StaffInstallPolicy)=>JSON.stringify([
    version,calls,edit&&team,book.staff.decisions,play.staffOverrides,play.releases,play.formation.strength,play.ball.hash,
  ]);
  const authored=edit?local:team;
  const stamp=stampFor(book.staff.version,authored);
  // A second editor, import, or a gate decision can invalidate both actions.
  if((preview&&preview.stamp!==stamp)||(undo&&undo.stamp!==stamp)){
    review(undefined); remember(undefined); report('Calls changed elsewhere. Review the latest calls before making changes.');
  }
  function blockedLive(next?:StaffInstallPolicy){
    return !!livePuntHold&&next?.install_options.punt_unit_safety_mode?.selected==='live_rush_and_block'&&
      policy.install_options.punt_unit_safety_mode?.selected!=='live_rush_and_block';
  }
  function save(next?:StaffInstallPolicy,undoing=false){
    if(fixed||blockedLive(next))return;
    stop?.();
    const lost=policy.install_options.sf_mfo_and_inside_help_rule?.selected==='checkdown_to_rb'&&
      next?.install_options.sf_protection_package?.selected==='full_slide_no_rb_checkdown';
    review(undefined);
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
    remember(undoing?undefined:{next:authored,stamp:stampFor(book.staff.version+(edit?0:1),next)});
    report(undoing?edit?'Change undone. Save this copy to keep it.':'Change undone. Team calls restored.':
      lost?'Coach Choice Needed · The back stays in. Pick a new outlet.':
      edit?'Play updated. Save this copy to keep your changes.':'Team calls saved in this browser.');
    if(lost)pick('sf_mfo_and_inside_help_rule');
  }
  function propose(next?:StaffInstallPolicy,title?:string){
    if(blockedLive(next))return;
    const changes=filmChanges(policy,next??(edit?team:undefined)??starter(kind,3));
    if(next&&!changes.length&&prior){
      report('Already in use. No changes.');return;
    }
    if(!next||(title&&prior)||changes.some(change=>change.cues.some(c=>c.before))){
      review({title:title??selected.label,changes,stamp,next});
      return;
    }
    save(next);
  }
  function hold(id:string){
    return id==='live_rush_and_block'&&livePuntHold?livePuntHold:reasonFor(kind,selected,id,visible);
  }
  const reset=edit?'Use team calls':'Return to base example';
  const content=<div className="fi-controls">
    <p>{fixed?'This revision has its own calls. Edit the drawing to change them.':edit?
      'Change this play only. Your team calls stay unchanged.':
      'Changes apply to '+families[kind]+' for this team and competition. Each preset is a draft example.'}</p>
    {preview?<ChangePreview preview={preview} apply={()=>save(preview.next)} cancel={()=>{
      review(undefined); report('Cancelled. Your calls and wording are unchanged.');
    }}/>:<>
      {!fixed&&<div className="fi-picks" aria-label="Starter examples">
        {presetNames.map((name,i)=>{
          const preset=withPreset(policy,i,visible);
          return <button key={name} type="button"
            disabled={!!livePuntHold&&preset.install_options.punt_unit_safety_mode?.selected==='live_rush_and_block'}
            onClick={()=>propose(preset,name)}>{name}</button>;
        })}
      </div>}
      {(feedback||undo)&&<div className="fi-feedback" ref={feedbackPanel} tabIndex={-1}>
        <span role="status">{feedback}</span>
        {undo&&!blockedLive(undo.next)&&<button type="button" onClick={()=>save(undo.next,true)}>Undo change</button>}
      </div>}
      {conflicts.map(f=><small key={f.nodeId} className="fi-hold">{f.message} {f.question}</small>)}
      <div className="fi-picks fi-rule-options">{rules.map(r=><button type="button" key={r.key} aria-pressed={selected===r}
        onClick={()=>pick(r.key)}>{r.label}{holds.some(h=>h.rule===r)?' · ?':''}</button>)}</div>
      <label>{selected.label}
        <select aria-label={'Call · '+selected.label} value={value.selected??''} disabled={fixed}
          onChange={e=>{
            const id=e.target.value;
            if(id===value.selected||(id&&hold(id)))return;
            propose(setOption(policy,selected.key,{selected:id||null}));
          }}>
          <option value="" disabled={inherited}>Coach Choice Needed</option>
          {selected.options.map(o=><option key={o.id} disabled={!!hold(o.id)} value={o.id}>
            {o.label}{hold(o.id)?' · unavailable':''}</option>)}
        </select>
      </label>
      {selected.key==='iz_combo_climber_rule'&&<small>Choose how the double team works here. For a fixed climb, answer who goes to MIKE and WILL in the install questions.</small>}
      {inherited&&<small>From the install answer. Reopen that question to change it.</small>}
      {value.selected&&value.custom_cue_en&&<p>{value.custom_cue_en}</p>}
      {value.selected&&value.custom_cue_es&&<p lang="es">{value.custom_cue_es}</p>}
      {selected.options.filter(o=>hold(o.id)).map(o=><small key={o.id}>{o.label} · {hold(o.id)}</small>)}
      {holds.length>0&&<small className="fi-hold">Coach Choice Needed · {holds.map(h=>h.rule.label).join(' / ')}</small>}
      {!fixed&&!inherited&&<CueEditor key={JSON.stringify([selected.key,value])} policy={policy} rule={selected} save={propose}/>}
      <SourceNotes refs={selected.refs}/>
      {!fixed&&((edit&&local)||(!edit&&prior))&&<button type="button" onClick={()=>propose(undefined,reset)}>{reset}</button>}
    </>}
  </div>;
  return expanded?content:<details className="fi-panel"><summary>Teaching rules · {families[kind]}{local?' · This play':prior?' · Team':''}</summary>{content}</details>;
}
