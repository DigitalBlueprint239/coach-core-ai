import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Printer} from 'lucide-react';
import type {PlayDocV4} from '../../football-core/playDocumentV4';
import {compareRevisions} from '../../football-core/rehearsalChanges';
import {defensiveLook} from '../playbook2/v4/defensiveLook';
import {SavedPlayCheck} from './SavedPlayCheck';
import {BatchPrintPanel} from './BatchPrintPanel';
import {CoachDrafts} from './CoachDrafts';
import {listDrafts,readDraft,type DraftRef} from './coachDraftStore';
import {draftCallId,draftInstallIssue,resolveInstalledDraft,staffHold} from './installedDrafts';
import type {Day} from './practice';
import './savedPlays.css';

type Props={
  day:Day;
  recent?:DraftRef;
  onSavedRef:(ref:DraftRef)=>void;
  rehearse:(play:PlayDocV4,time?:number,selected?:string)=>void;
  onInstall:(ref:DraftRef)=>void;
};
function Changes({before,after}:{before:PlayDocV4;after:PlayDocV4}){
  const diff=useMemo(()=>{
    try{return compareRevisions(before,after);}
    catch{return undefined;}
  },[before,after]);
  if(!diff)return <p>These versions cannot be compared. Check the drawings in the editor.</p>;
  return <details className="saved-diff">
    <summary>What changed since Rev {before.revision} · {diff.roles.length} {diff.roles.length===1?'player':'players'}</summary>
    {!!diff.team.length&&<p>{diff.team.join(' · ')}</p>}
    {defensiveLook(before)!==defensiveLook(after)&&<p>{defensiveLook(before)} → {defensiveLook(after)}</p>}
    {diff.roles.map(role=><div key={role.id}>
      <strong>{role.name}</strong> {role.changes.join(' · ')}
      {role.before!==role.after&&<small>{role.before} → {role.after}</small>}
    </div>)}
    {!diff.roles.length&&!diff.team.length&&<p>No diagram or assignment changes.</p>}
  </details>;
}

function readShelf(){
  try{return listDrafts();}catch{return null;}
}
// Track the latest version of a chosen play unless the coach explicitly picks
// an older drawing. A restore may replace a drawing without changing its number.
type Choice={id:string;pin?:PlayDocV4};
export function SavedPlays({day,recent,onSavedRef,rehearse,onInstall}:Props){
  const [rows,refresh]=useState(readShelf);
  const [selected,pick]=useState<Choice|undefined>(()=>recent&&{id:recent.id});
  const [edit,show]=useState<{ref:DraftRef;play:PlayDocV4}>();
  const [error,warn]=useState('');
  const [expanded,expand]=useState(!!recent);
  const trigger=useRef<HTMLButtonElement>(null);
  const printPanel=useRef<HTMLDetailsElement>(null);
  const showPrintOptions=()=>{
    expand(true);
    // Opening the shelf mounts the existing print controls. Use the same
    // order, exclusions and revision checks as the manual disclosure.
    requestAnimationFrame(()=>{
      const panel=printPanel.current;
      if(!panel)return;
      panel.open=true;
      panel.querySelector('summary')?.focus({preventScroll:true});
      panel.scrollIntoView?.({block:'start'});
    });
  };
  useEffect(()=>{
    const sync=()=>{
      const next=readShelf();
      refresh(next);
      if(next?.length===0)pick(undefined);
      warn('');
    };
    window.addEventListener('coachcore:drafts-change',sync);
    window.addEventListener('coachcore:staff-change',sync);
    return ()=>{
      window.removeEventListener('coachcore:drafts-change',sync);
      window.removeEventListener('coachcore:staff-change',sync);
    };
  },[]);
  const installed=(r:DraftRef)=>day.installed.includes(draftCallId(r));
  // Keep the editor mounted through a restore so unsaved changes can still be duplicated.
  const editor=edit&&<CoachDrafts key="editor" hideLauncher play={edit.play} initialDraft={edit.ref} isInstalled={installed}
    onInstall={onInstall} onSavedRef={onSavedRef} rehearse={rehearse}
    onDraftClose={()=>{show(undefined);trigger.current?.focus();}}/>;
  if(!rows)return <><p role="alert">Saved plays could not be read. Your stored data was left intact.</p>{editor}</>;
  if(!rows.length)return <>{null}{editor}</>;
  const row=selected?rows.find(r=>r.id===selected.id):rows[0];
  const pin=selected?.pin;
  const play=pin?row?.revisions[pin.revision-1]:row?.revisions.at(-1);
  if(!row||!play||(pin&&JSON.stringify(pin)!==JSON.stringify(play)))return <>
    <p role="alert">That saved version changed or is missing. <button type="button"
      onClick={()=>{pick({id:(row??rows[0]).id});warn('');expand(true);}}>Show latest saved version</button></p>
    {editor}
  </>;
  const ref={id:row.id,revision:play.revision};
  const id=draftCallId(ref);
  const live=installed(ref);
  const older=play.revision<row.revisions.length;
  const before=row.revisions.slice(0,play.revision-1).reverse();
  const previous=before.find(p=>installed({id:row.id,revision:p.revision}))??before[0];
  const issue=!expanded?undefined:live?resolveInstalledDraft(day,id).reason:draftInstallIssue(play);
  const exercise=!!issue&&!live&&staffHold(play);
  const act=(action:'install'|'rehearse'|'edit')=>{
    const exact=readDraft(ref.id,ref.revision);
    if(!exact||JSON.stringify(exact)!==JSON.stringify(play)||(!pin&&readDraft(ref.id)?.revision!==ref.revision)){
      refresh(readShelf());
      warn('That save has changed. Check the updated version and try again.');return;
    }
    warn('');
    if(action==='edit')show({ref,play:exact});
    else if(action==='install'){
      try{onInstall(ref);}catch(e){warn(e instanceof Error?e.message:'Could not install this version.');}
    }else rehearse(exact);
  };
  return <><div className="saved-shelf">
    <button type="button" className="saved-print" onClick={showPrintOptions}>
      <Printer size={17} aria-hidden="true"/>Print wristbands &amp; cards
    </button>
    <details className="saved-plays" open={expanded} onToggle={e=>expand(e.currentTarget.open)}>
    <summary>Saved plays ({rows.length}) <span>{play.name} · Rev {play.revision}</span></summary>
    {expanded&&<div className="saved-content">
      <div className="saved-choices">
        <label>Saved play<select value={row.id} onChange={e=>{
          const next=rows.find(r=>r.id===e.target.value)!;
          warn('');pick({id:next.id});
        }}>
          {rows.map((r,i)=>{
            const name=r.revisions.at(-1)!.name;
            const same=rows.filter(t=>t.revisions.at(-1)!.name===name).length>1;
            return <option key={r.id} value={r.id}>{name}{same?' · Copy '+(rows.length-i):''}</option>;
          })}
        </select></label>
        <label>Version<select value={play.revision} onChange={e=>{
          const revision=Number(e.target.value);
          warn('');pick({id:row.id,pin:revision<row.revisions.length?row.revisions[revision-1]:undefined});
        }}>
          {[...row.revisions].reverse().map(p=><option key={p.revision} value={p.revision}>
            Rev {p.revision}{installed({id:row.id,revision:p.revision})?' · Installed':''}
          </option>)}
        </select></label>
      </div>
      <p role="status">{play.formation.name} · Strength {play.formation.strength} · {play.ball.hash==='middle'?'Middle':play.ball.hash==='left'?'Left hash':'Right hash'} · {defensiveLook(play)}
        {live?' · In team install':older?' · Earlier version. Duplicate it to reuse.':previous&&installed({id:row.id,revision:previous.revision})?' · Practice keeps Rev '+previous.revision+'. Installing adds a separate call.':''}</p>
      {previous&&<Changes key={id} before={previous} after={play}/>}
      {issue&&<p>{issue}</p>}
      <div className="saved-actions">
        <button type="button" ref={trigger} aria-haspopup="dialog" onClick={()=>act('edit')}>Open in editor</button>
        {(!issue||exercise)&&<button type="button" onClick={()=>act('rehearse')}>Rehearse Rev {play.revision}</button>}
        {!live&&!older&&!issue&&<button className="saved-add" type="button" onClick={()=>act('install')}>Install Rev {play.revision}</button>}
      </div>
      <SavedPlayCheck key={id} play={play} held={exercise?undefined:issue}/>
      <BatchPrintPanel panelRef={printPanel} teamName="Harbor Falcons"/>
      {error&&<p role="alert">{error}</p>}
    </div>}
    </details>
  </div>{editor}</>;
}
