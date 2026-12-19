import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {LIMITS,type PlayDocV4,type PlayPlayerV4} from '../../football-core/playDocumentV4';
import {
  applyTemplateToSavedDrafts,
  listCoachConcepts,
  listCoachFormations,
  previewCoachConcept,
  previewCoachFormation,
  previewTemplateAcrossDrafts,
  readLatestDraftTargets,
  saveCoachConcept,
  saveCoachFormation,
  type DraftTarget,
  type MultiDraftApplyCallback,
} from './coachFormations';
import './formationPicker.css';

export type FormationPickerProps={
  play:PlayDocV4;
  edit:(change:(play:PlayDocV4)=>PlayDocV4)=>void;
  /** Optional explicit list of other saved drafts for opt-in multi-play reuse. */
  savedDrafts?:DraftTarget[];
  /** Optional explicit persistence callback for Codex/host multi-play wiring. */
  onApplyDrafts?:MultiDraftApplyCallback;
  /** Optional ID of the currently open draft so it is not duplicated in the other-drafts checklist. */
  currentDraftId?:string;
};

const message=(error:unknown)=>error instanceof Error?error.message:'Template unavailable. Check this tab’s storage.';
function formationLibrary(){
  try{return {rows:listCoachFormations(),error:''};}
  catch(error){return {rows:[],error:message(error)};}
}
function conceptLibrary(){
  try{return {rows:listCoachConcepts(),error:''};}
  catch(error){return {rows:[],error:message(error)};}
}

function alignment({at,onLine}:PlayPlayerV4){
  const split=at.x===0?'Center':Math.abs(at.x)+' yd '+(at.x<0?'left':'right');
  return split+' · '+Math.abs(at.y)+' yd deep · '+(onLine?'on line':'off line');
}

export function FormationPicker({play,edit,savedDrafts,onApplyDrafts,currentDraftId}:FormationPickerProps){
  const [name,rename]=useState('');
  const [saved,refresh]=useState(formationLibrary);
  const [selected,pick]=useState('');
  const [conceptName,renameConcept]=useState('');
  const [concepts,refreshConcepts]=useState(conceptLibrary);
  const [selectedConcept,pickConcept]=useState('');
  const [keepCustomRoutes,setKeepCustomRoutes]=useState(true);
  const [checkedDraftIds,setCheckedDraftIds]=useState<Set<string>>(()=>new Set());
  const library=useRef<HTMLDetailsElement>(null);
  const formationSelect=useRef<HTMLSelectElement>(null);
  const conceptSelect=useRef<HTMLSelectElement>(null);
  const [notice,tell]=useState('');
  const [applied,track]=useState<PlayDocV4>();
  const [error,warn]=useState('');
  const [heads,refreshHeads]=useState(()=>readLatestDraftTargets());

  const template=saved.rows.find(t=>t.name===selected);
  const concept=concepts.rows.find(c=>c.name===selectedConcept);
  const preview=useMemo(()=>template&&previewCoachFormation(play,template),[play,template]);
  const conceptPreview=useMemo(
    ()=>concept&&previewCoachConcept(play,concept,{preserveCustomRoutes:keepCustomRoutes}),
    [play,concept,keepCustomRoutes],
  );

  const otherDrafts=useMemo(
    ()=>(savedDrafts??heads).filter(row=>row.id!==currentDraftId),
    [savedDrafts,currentDraftId,heads],
  );

  const activeMultiKind=template?'formation':concept?'concept':null;
  const activeMultiTemplate=template??concept;
  const multiRows=useMemo(
    ()=>activeMultiKind&&activeMultiTemplate&&otherDrafts.length
      ?previewTemplateAcrossDrafts(activeMultiKind,activeMultiTemplate,otherDrafts,{preserveCustomRoutes:keepCustomRoutes})
      :[],
    [activeMultiKind,activeMultiTemplate,otherDrafts,keepCustomRoutes],
  );
  const readyMultiRows=multiRows.filter(r=>r.status==='ready');
  // Keep a confirmation tied to exactly the preview the coach inspected.
  const previewKey=multiRows.length?JSON.stringify([play,activeMultiTemplate,keepCustomRoutes,multiRows]):'';
  const [lastPreview,remember]=useState(previewKey);
  if(lastPreview!==previewKey){
    remember(previewKey);
    setCheckedDraftIds(new Set());
  }
  const selectedMultiRows=readyMultiRows.filter(r=>checkedDraftIds.has(r.id));

  function refreshAll(){
    refresh(formationLibrary());
    refreshConcepts(conceptLibrary());
    refreshHeads(readLatestDraftTargets());
  }

  const cancelPreview=useCallback(()=>{
    (concept?conceptSelect:formationSelect).current?.focus();
    pick('');
    pickConcept('');
    setKeepCustomRoutes(true);
    setCheckedDraftIds(new Set());
    warn('');
    tell('');
  },[concept]);

  function saveFormation(){
    tell('');warn('');track(undefined);
    try{
      const item=saveCoachFormation(play,name);
      refreshAll();rename('');pick('');
      tell('Saved “'+item.name+'” in this tab. Open another pass play to reuse it.');
    }catch(err){warn(message(err));}
  }

  function saveConcept(){
    tell('');warn('');track(undefined);
    try{
      const item=saveCoachConcept(play,conceptName);
      refreshAll();renameConcept('');pickConcept('');
      tell('Saved concept “'+item.name+'” ('+item.routes.length+' routes) in this tab.');
    }catch(err){warn(message(err));}
  }

  function applyFormation(){
    if(!preview?.next||!template)return;
    try{
      const current=listCoachFormations().find(t=>t.name===template.name);
      if(JSON.stringify(current)!==JSON.stringify(template)){
        refresh(formationLibrary());pick('');warn('The saved formation changed. Choose it again to preview the current alignment.');
        return;
      }
    }catch(err){warn(message(err));return;}
    const next=preview.next;
    edit(drawing=>drawing===play?next:drawing);
    cancelPreview();track(next);
    tell('Applied “'+template.name+'” to this drawing. Check the QB read before rehearsal. Undo restores the previous alignment.');
  }

  function applyConcept(){
    if(!conceptPreview?.next||!concept)return;
    try{
      const current=listCoachConcepts().find(c=>c.name===concept.name);
      if(JSON.stringify(current)!==JSON.stringify(concept)){
        refreshConcepts(conceptLibrary());pickConcept('');warn('The saved concept changed. Choose it again to preview the current routes.');
        return;
      }
    }catch(err){warn(message(err));return;}
    const next=conceptPreview.next;
    edit(drawing=>drawing===play?next:drawing);
    cancelPreview();track(next);
    tell('Applied concept “'+concept.name+'” to this drawing. Check the QB read before rehearsal. Undo restores the previous routes.');
  }

  function toggleDraft(id:string){
    setCheckedDraftIds(prev=>{
      const next=new Set(prev);
      if(next.has(id))next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function applyToSelectedDrafts(){
    if(!selectedMultiRows.length||!activeMultiTemplate)return;
    const items=selectedMultiRows.map(r=>({
      id:r.id,
      expectedRevision:r.revision,
      expected:r.expected!,
      name:r.name,
      next:r.next!,
    }));
    tell('');track(undefined);
    let result;
    try{
      const source=template?listCoachFormations():listCoachConcepts();
      const current=source.find(t=>t.name===activeMultiTemplate.name);
      if(JSON.stringify(current)!==JSON.stringify(activeMultiTemplate)){
        cancelPreview();refreshAll();warn('The saved template changed. Choose it again before updating any plays.');
        return;
      }
      result=(onApplyDrafts??applyTemplateToSavedDrafts)(items);
    }catch(err){setCheckedDraftIds(new Set());warn(message(err));return;}
    refreshAll();
    setCheckedDraftIds(new Set());
    if(result.failed.length){
      warn('Saved '+result.applied+'. Could not update '+result.failed.map(f=>f.name+' ('+f.reason+')').join(', '));
    }else{
      warn('');
      tell('Saved a new revision of '+result.applied+' selected play'+(result.applied===1?'':'s')+'. Practice and lessons are unchanged.');
    }
  }

  useEffect(()=>{
    const panel=library.current;
    if(!panel||!activeMultiTemplate)return;
    function escape(e:KeyboardEvent){
      if(e.key!=='Escape')return;
      e.preventDefault();
      e.stopPropagation();
      cancelPreview();
    }
    panel.addEventListener('keydown',escape);
    return ()=>panel.removeEventListener('keydown',escape);
  },[activeMultiTemplate,cancelPreview]);

  const renderMultiDraftPanel=()=>multiRows.length>0&&(
    <details className="draft-multi-apply">
      <summary>Other saved plays</summary>
      <div role="group" aria-label="Apply to selected saved plays">
      <small>Only checked plays get a new revision. Practice and approved lessons stay unchanged.</small>
      <ul>
        {multiRows.map(row=>(
          <li key={row.id} className={row.status==='blocked'?'draft-multi-blocked':undefined}>
            {row.status==='ready'?(
              <label>
                <input
                  type="checkbox"
                  checked={checkedDraftIds.has(row.id)}
                  onChange={()=>toggleDraft(row.id)}
                />
                <span>
                  <strong>{row.name}</strong> (Rev {row.revision} → Rev {row.revision+1}) · Affects {row.affectedRoles.join(', ')}
                  {row.skipped.length>0?' · Kept: '+row.skipped.map(s=>s.role+' ('+s.reason+')').join(', '):''}
                  {row.installed?' · Practice keeps Rev '+row.revision:''}
                </span>
              </label>
            ):(
              <span>
                <strong>{row.name}</strong> (Rev {row.revision}) · Skipped: {row.issue}
              </span>
            )}
          </li>
        ))}
      </ul>
      {readyMultiRows.length>0&&(
        <div className="draft-preview-actions">
          <button type="button" disabled={!selectedMultiRows.length} onClick={applyToSelectedDrafts}>
            Apply to {selectedMultiRows.length} selected {selectedMultiRows.length===1?'play':'plays'}
          </button>
        </div>
      )}
      </div>
    </details>
  );

  return <details ref={library} className="draft-formations" onToggle={e=>{if(e.currentTarget.open)refreshAll();}}>
    <summary><span>Save or reuse a formation</span> or concept</summary>
    <p>Save positions as a formation or routes as a concept. Use sample names. Both stay in this tab until reset.</p>

    <div>
      <label>Formation name
        <input value={name} maxLength={LIMITS.nameChars} placeholder="Tight splits" onChange={e=>{rename(e.target.value);tell('');warn('');}}/>
      </label>
      <button type="button" disabled={!name.trim()||!!saved.error} onClick={saveFormation}>Save formation</button>
    </div>
    {!!saved.rows.length&&<label>Saved formations
      <select ref={formationSelect} value={selected} onChange={e=>{pick(e.target.value);pickConcept('');setKeepCustomRoutes(true);setCheckedDraftIds(new Set());tell('');warn('');}}>
        <option value="">Choose a formation to preview</option>
        {saved.rows.map(t=><option key={t.name} value={t.name}>{t.name} · {t.scheme==='doubles'?'Doubles':'Trips'} {t.strength} · {t.hash} hash</option>)}
      </select>
    </label>}
    {preview?.issue&&<p role="status">{preview.issue}</p>}
    {preview?.next&&<>
      <section aria-label="Formation preview">
        <strong>Positions that will move</strong>
        <ul>{preview.changes.map(({before,after})=><li key={before.id}>
          <strong>{before.role}</strong><span>From {alignment(before)}<br/>To {alignment(after)}</span>
        </li>)}</ul>
        <p>Routes, protection and the defense stay with this play. {play.defense?.frontId!=='43-over'&&'Defenders realign to the new positions. '}Check the QB read{play.hot?' and hot answer':''} again. Saved plays and Practice stay unchanged until you save and install a new revision.</p>
        <div className="draft-preview-actions">
          <button type="button" onClick={applyFormation}>Apply formation</button>
          <button type="button" className="draft-cancel" onClick={cancelPreview}>Cancel</button>
        </div>
      </section>
    </>}
    {template&&renderMultiDraftPanel()}

    <div className="draft-concept-block">
      <label>Concept name
        <input value={conceptName} maxLength={LIMITS.nameChars} placeholder="Quick slant-flat" onChange={e=>{renameConcept(e.target.value);tell('');warn('');}}/>
      </label>
      <button type="button" disabled={!conceptName.trim()||!!concepts.error} onClick={saveConcept}>Save concept</button>
    </div>
    {!!concepts.rows.length&&<>
      <label>Saved concepts
        <select ref={conceptSelect} value={selectedConcept} onChange={e=>{pickConcept(e.target.value);pick('');setKeepCustomRoutes(true);setCheckedDraftIds(new Set());tell('');warn('');}}>
          <option value="">Choose a concept to preview</option>
          {concepts.rows.map(c=><option key={c.name} value={c.name}>{c.name} · {c.routes.length} routes · {c.scheme==='doubles'?'Doubles':'Trips'} {c.strength} · {c.hash} hash</option>)}
        </select>
      </label>
      {selectedConcept&&<label className="draft-check-inline">
        <input type="checkbox" checked={keepCustomRoutes} onChange={e=>setKeepCustomRoutes(e.target.checked)}/>
        Keep hand-drawn custom routes untouched
      </label>}
    </>}
    {conceptPreview?.issue&&<p role="status">{conceptPreview.issue}</p>}
    {conceptPreview?.next&&<>
      <section aria-label="Concept preview">
        <strong>Routes that will change</strong>
        <ul>{conceptPreview.changes.map(c=><li key={c.playerId}>
          <strong>{c.role}</strong><span>From {c.before}<br/>To {c.after}</span>
        </li>)}</ul>
        {conceptPreview.skipped.length>0&&(
          <p role="status">Kept unchanged: {conceptPreview.skipped.map(s=>s.role+' ('+s.reason+')').join(' · ')}</p>
        )}
        <p>Player IDs, alignments, pass protection and the defense stay with this play. Check the QB read{play.hot?' and hot answer':''} again. Saved plays and Practice stay unchanged until you save and install a new revision.</p>
        <div className="draft-preview-actions">
          <button type="button" onClick={applyConcept}>Apply concept</button>
          <button type="button" className="draft-cancel" onClick={cancelPreview}>Cancel</button>
        </div>
      </section>
    </>}
    {concept&&renderMultiDraftPanel()}

    {notice&&(!applied||applied===play)&&<p role="status">{notice}</p>}
    {(saved.error||concepts.error||error)&&<p role="alert">{saved.error||concepts.error||error}</p>}
  </details>;
}
