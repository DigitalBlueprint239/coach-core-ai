import { TechniqueSettings } from './TechniquePanel';
import {PositionCue} from './PositionCue';
import {FilmBoard} from './FilmBoard';
import {FilmRules} from './FilmRules';
import React, { useContext, useId, useState } from 'react';
import type { PlayDocV4 } from '../../../football-core/playDocumentV4';
import { jurisdictionOptions, setJerseyNumber, setJurisdiction, setMotionTiming } from '../../../football-core/profileEdits';
import { validMotionTiming, type MotionTiming } from '../../../football-core/jurisdiction';
import { receiverSplitSummary, setBall, setMotion } from '../../../football-core/playEditsV4';
import { passOptions } from '../../../football-core/passInstall';
import { setPlayVariation, variationLabel } from '../../../football-core/installCheck';
import { RULE_NODES } from '../../../football-core/ruleNode';
import { exportStaffRulebook, importStaffRulebook, setStaffDecision, setStaffTerm, type SideOfBall } from '../../../football-core/staffRulebook';
import { labelFor } from '../../../football-core/terminology';
import { legacyDemoBook, StaffAccount, useTeamProfile } from './staffStorage';
import { useInstall, type readInstall } from './useInstall';
import './staffPanel.css';

type Edit = (change: (p:PlayDocV4) => PlayDocV4) => void;
type Props = { play:PlayDocV4; edit:Edit };
type Book = ReturnType<typeof readInstall>;

export function HashPicker({play,edit,id}:Props & {id?:string}) {
  return <select id={id} aria-label="Ball hash" className="pb2-select" value={play.ball.hash} onChange={e => {
    const hash=e.target.value as PlayDocV4['ball']['hash'];
    edit(p => setBall(p,hash,'fit-library'));
  }}><option value="left">Left hash</option><option value="middle">Middle</option><option value="right">Right hash</option></select>;
}

export function SplitNote({play}:{play:PlayDocV4}) {
  const note=receiverSplitSummary(play);
  const issue=play.install && passOptions(play).findings?.find(f=>f.callId===play.install?.id);
  return note||issue ? <p className="cc-splits" role="status">{[note,issue?.message].filter(Boolean).join('. ')}</p> : null;
}

function download(book: Book) {
  const link=document.createElement('a');
  const url=URL.createObjectURL(new Blob([exportStaffRulebook(book.staff)],{type:'application/json'}));
  link.href=url;
  link.download='staff-rulebook-v'+book.staff.version+'.json';
  link.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function Timing({play,edit,playerId,timing}:Props & {playerId:string;timing?:MotionTiming}) {
  const [start,from]=useState(timing ? String(-timing.startsAt) : '');
  const [end,to]=useState(timing ? String(-timing.endsAt) : '');
  const [kind,setKind]=useState(!timing?'':timing.inMotionAtSnap ?
    (timing.forwardAtSnap===false ? 'lateral' : timing.forwardAtSnap?'forward':'') : 'set');
  const moving=kind!=='set';
  const proposed:MotionTiming={startsAt:-Number(start),endsAt:moving?0:-Number(end),inMotionAtSnap:moving,
    ...(moving?{forwardAtSnap:kind==='forward'}:{})};
  const valid=!!kind && !!start && (moving || !!end) && validMotionTiming(proposed);
  return <fieldset><legend>{play.players.find(p=>p.id===playerId)?.role} movement</legend>
    <p>Use the final position at the snap. Enter seconds before the snap.</p>
    <div className="cc-staff-row">
      <label>At the snap<select value={kind} onChange={e=>setKind(e.target.value)}>
        <option value="">Choose</option><option value="set">Set after shifting</option>
        <option value="lateral">Moving sideways or back</option><option value="forward">Moving forward</option>
      </select></label>
      <label>Starts<input type="number" min="0" step=".1" value={start} onChange={e=>from(e.target.value)}/></label>
      {!moving&&<label>Stops<input type="number" min="0" step=".1" value={end} onChange={e=>to(e.target.value)}/></label>}
      <button type="button" disabled={!valid} onClick={()=>edit(p=>setMotionTiming(p,playerId,proposed))}>Apply timing</button>
      {timing&&<button type="button" onClick={()=>edit(p=>setMotionTiming(p,playerId,undefined))}>Remove timing</button>}
    </div>
  </fieldset>;
}

function Glossary({play,book,save}:{play:PlayDocV4;book:Book;save:(action:()=>boolean)=>void}) {
  const [side,chooseSide]=useState<SideOfBall>('offense');
  const {staff,jurisdiction}=book;
  const season=jurisdiction.season;
  const labels=side==='offense'?play.players.map(p=>p.role):side==='defense'?
    (play.defense?.defenders.map(d=>d.role)??['MIKE','WILL','SAM','SS','FS']):['K','P','LS','Holder','Gunner','Returner'];
  const items=Array.from(new Set([...labels,...Object.values(staff.seasons[season]?.terminology[side]??{}).map(e=>e.canonicalId)]));
  const [selected,select]=useState('');
  const role=items.includes(selected)?selected:items[0];
  const existing=role && labelFor(role,staff,season,side);
  const [name,rename]=useState('');
  if(!role)return null;
  return <fieldset><legend>Team terms</legend>
    <div className="cc-staff-row">
      <label>Unit<select value={side} onChange={e=>{chooseSide(e.target.value as SideOfBall);select('');rename('');}}>
        <option value="offense">Offense</option><option value="defense">Defense</option><option value="special-teams">Special teams</option>
      </select></label>
      <label>Position<select value={role} onChange={e=>{select(e.target.value);rename('');}}>
        {items.map(item=><option key={item} value={item}>{item}</option>)}
      </select></label>
      <label>Team name for {role}<input maxLength={32} autoComplete="off" value={name} placeholder={existing}
        onChange={e=>rename(e.target.value)}/></label>
      <button type="button" disabled={!name.trim()||name.trim()===existing}
        onClick={()=>save(()=>book.saveBook(setStaffTerm(staff,season,side,role,name)))}>Save term</button>
      {role!==existing&&<button type="button" onClick={()=>save(()=>book.saveBook(setStaffTerm(staff,season,side,role,'')))}>Use {role}</button>}
    </div>
    <p>{role} displays as <b>{existing}</b>. Names apply only to this unit and season.</p>
  </fieldset>;
}

const points=Object.values(RULE_NODES).flatMap(node=>node.decisionPoint?[node.decisionPoint]:[]);
function DecisionSettings({play,edit,book,save}:Props & {book:Book; save:(action:()=>boolean)=>void}) {
  return <details><summary>Team calls and play exceptions</summary>
    <p>Team calls apply to this competition. A play exception travels with the saved play. Explicit assignments on the drawing take priority.</p>
    {points.map(point=>{
      const choice=book.staff.decisions[point.id];
      const value=!choice?'':('variationId' in choice?choice.variationId:'ask');
      const current=play.staffOverrides?.choices[point.id]??'';
      const relevant=point.id.startsWith('inside-zone-')?play.concept?.id==='inside-zone@1'&&play.defense?.frontId==='43-over'&&!play.defense.packageId:play.install?.id==='slant-flat';
      const options=point.variations.map(item=><option key={item.id} value={item.id}>{variationLabel(play,point.id,item)}</option>);
      return <fieldset key={point.id}><legend>{point.question}</legend>
        <div className="cc-staff-row">
          <label>Team call<select aria-label={'Team call · '+point.question} value={value} onChange={e=>{
            const next=e.target.value;
            save(()=>book.saveBook(setStaffDecision(book.staff,point.id,next||undefined)));
          }}><option value="">Undecided</option>{options}<option value="ask">Ask each time</option></select></label>
          {(relevant||current)&&<label>This play only<select aria-label={'This play only · '+point.question} value={current}
            onChange={e=>{const next=e.target.value;edit(p=>setPlayVariation(p,point.id,next||undefined));}}>
            <option value="">Use team call</option>{options}
          </select></label>}
        </div>
      </fieldset>;
    })}
  </details>;
}

function StaffTools({play,edit,book}:Props & {book:Book}) {
  const [feedback,report]=useState<{bad:boolean;text:string}>();
  const [pending,preview]=useState<{json:string;count:number;version:number}>();
  const account=useContext(StaffAccount);
  const legacy=!account&&!book.saved&&!book.damaged&&legacyDemoBook(play.teamId,play.ruleProfileId);
  const fail=(err:unknown)=>report({bad:true,text:err instanceof Error?err.message:'Check the rulebook and try again.'});
  const save=(action:()=>boolean)=>{
    try {
      if(!action())throw Error('Not saved. Check browser storage or reopen the latest team decisions.');
      preview(undefined);
      report({bad:false,text:'Staff Rulebook saved in this browser.'});
    } catch(err){fail(err);}
  };
  const review=(json:string)=>{
    try {
      const imported=importStaffRulebook(json,{teamId:play.teamId,jurisdictionId:play.ruleProfileId});
      preview({json,count:Object.keys(imported.decisions).length,version:book.staff.version});
      report(undefined);
    }catch(err){fail(err);}
  };
  return <>
    {!book.damaged&&<>
      <DecisionSettings {...{play,edit,book,save}}/>
      <TechniqueSettings play={play}/>
      <Glossary key={book.staff.version} {...{play,book,save}}/>
    </>}
    <details open={book.damaged||undefined}><summary>Backup and restore</summary>
      <p>Rulebooks stay in this browser. Export a copy before changing devices. Restore replaces this team's calls and terms for the selected competition only.</p>
      <div className="cc-staff-row">
        {!book.damaged&&<button type="button" onClick={()=>download(book)}>Export Staff Rulebook</button>}
        <label>Import Staff Rulebook<input type="file" accept=".json,application/json" onChange={async e=>{
          const file=e.target.files?.[0];e.target.value='';preview(undefined);
          if(!file)return;
          try {
            if(file.size>512*1024)throw Error('Choose a rulebook under 512 KB.');
            review(await file.text());
          }catch(err){fail(err);}
        }}/></label>
        {legacy&&<button type="button" onClick={()=>review(legacy)}>Review previous tab choices</button>}
        {book.damaged&&<button type="button" onClick={()=>{
          if(window.confirm('Clear this damaged rulebook? Other team settings will be kept.'))save(book.clearDamaged);
        }}>Clear damaged copy</button>}
      </div>
      {pending&&<div role="group" aria-label="Confirm rulebook restore">
        <p>Replace current terms and team calls with the selected file ({pending.count} decisions)?</p>
        <button type="button" disabled={pending.version!==book.staff.version} onClick={()=>save(()=>book.restore(pending.json))}>Replace rulebook</button>
        <button type="button" onClick={()=>preview(undefined)}>Cancel import</button>
      </div>}
    </details>
    {feedback&&<p role={feedback.bad?'alert':'status'}>{feedback.text}</p>}
  </>;
}

export function StaffPanel({play,edit}:Props) {
  const book=useInstall(play);
  const team=useTeamProfile(play.teamId);
  const [failed,error]=useState(false);
  const motions=play.assignments.filter(a=>a.kind==='motion');
  const options=jurisdictionOptions(play);
  const selected=options.find(option=>option.id===play.ruleProfileId);
  const id=useId();
  return <details className="cc-staff" open={book.damaged||undefined}>
    <summary>Staff Rulebook <span>{selected?.name??'Check competition'} · v{book.staff.version}</span></summary>
    <div className="cc-staff-row">
      <label>Competition rules<select value={play.ruleProfileId} aria-describedby={id}
        onChange={e=>{const target=e.target.value; edit(p=>setJurisdiction(p,target));}}>
        {options.map(option=><option key={option.id} value={option.id}>{option.name}</option>)}
      </select></label>
      {selected&&selected.fieldProfileId!==play.fieldProfileId&&<button type="button"
        onClick={()=>edit(p=>setJurisdiction(p,p.ruleProfileId))}>Apply matching field</button>}
      {team.id!==play.ruleProfileId?<button type="button" disabled={!selected}
        onClick={()=>error(!team.save(play.ruleProfileId))}>Use for new plays</button>:
        <button type="button" onClick={()=>error(!team.reset())}>Remove default for new plays</button>}
    </div>
    <p id={id}>{selected?.note} Changing competition rechecks the field, reads and team choices. Earlier revisions stay intact.</p>
    {team.id&&<p>New plays use {options.find(o=>o.id===team.id)?.name??team.id}.</p>}
    {team.unavailable&&<p role="alert">The saved competition is unavailable. Choose one for new plays.</p>}
    {failed&&<p role="alert">Could not save the default in this browser.</p>}
    {selected?.numberingEnforced&&<fieldset><legend>Jersey numbers</legend>
      <p>Enter sample numbers only. Check five linemen numbered 50–79 and confirm the receivers.</p>
      <div className="cc-jerseys">{play.players.map(p=><label key={p.id}>{p.role}
        <input aria-label={p.role+' jersey number'} type="text" inputMode="numeric" maxLength={2}
          value={p.jerseyNumber??''} autoComplete="off" onChange={e=>{
            const value=e.target.value;
            if(/^\d{0,2}$/.test(value))edit(current=>setJerseyNumber(current,p.id,value?Number(value):undefined));
          }}/>
      </label>)}</div>
    </fieldset>}
    {motions.map((a,i)=>{
      if(motions.findIndex(m=>m.playerId===a.playerId)!==i)return null;
      if(motions.some((m,j)=>j>i&&m.playerId===a.playerId)){
        const role=play.players.find(p=>p.id===a.playerId)?.role;
        return <fieldset key={a.playerId}><legend>{role} movement</legend>
          <p>Two or more motions were saved for {role}. Clear them before setting a single motion.</p>
          <button type="button" onClick={()=>edit(p=>setMotion(p,a.playerId,null))}>Clear {role} motions</button>
        </fieldset>;
      }
      if(a.path && a.timing) return <p key={a.playerId}>{a.playerId} · {a.timing.inMotionAtSnap ? a.motion : 'shift'} · Use Motion &amp; shifts to edit the path and timing.</p>;
      return <Timing key={a.playerId+JSON.stringify(a.timing)} play={play} edit={edit} playerId={a.playerId} timing={a.timing}/>;
    })}
    {play.defense&&(play.defense.frontId!=='43-over'||play.defense.packageId)
      ?<p>Front-specific staff example. The 4-3 Over film and climb choices stay in your rulebook for that front.</p>
      :<><FilmRules play={play} edit={edit}/><FilmBoard play={play} edit={edit}/></>}
    <PositionCue play={play} edit={edit}/>
    <StaffTools key={play.teamId+'|'+play.ruleProfileId} {...{play,edit,book}}/>
  </details>;
}
