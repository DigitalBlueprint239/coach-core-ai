import React,{useId,useLayoutEffect,useRef,useState} from 'react';
import type {PlayDocV4} from '../../../football-core/playDocumentV4';
import {callName,callParts,composeCall,defensiveCalls,isGame,packageHint,startingShell,supportsCall,type CallParts} from '../../../football-core/callRules';
import {setDefensiveCall} from '../../../football-core/defensiveCalls';
import {protectionReview} from '../../../football-core/protection';
import {zoneReview} from '../../../football-core/zoneRehearsal';
import {frontRushRoles} from '../../../football-core/passFront';
import './frontPicker.css';

// Show the assignments that will actually be rehearsed, even after a mirror.
// On a run, a player left unblocked belongs in the teaching cue.
function Pickups({play}:{play:PlayDocV4}){
  const d=play.defense;
  const parts=callParts(d?.packageId);
  if(!d||(!parts.opposite&&parts.pressure!=='double-fire'))return null;
  const run=play.concept?.family==='run';
  const zone=run?zoneReview(play):undefined;
  const pass=run?undefined:protectionReview(play);
  if(run?(!zone||zone.paused):!pass?.valid)return <small>Check the blocking assignments before rehearsal.</small>;
  const roles=['LT','LG','C','RG','RT',...(!run?['RB']:[])];
  const rows=roles.map(role=>{
    const player=play.players.find(p=>p.role===role);
    const key=player&&pass?.jobs[player.id]?.targetId;
    const target=player&&zone?zone.jobs[player.id]?.target:d.defenders.find(x=>x.id===key)?.role;
    return {role,target};
  });
  const free=run?[...frontRushRoles(d.frontId),'MIKE','WILL'].filter(role=>
    !rows.some(row=>row.target===role)&&!Object.values(zone!.jobs).some(j=>j.secondTarget===role)):
    d.defenders.filter(p=>pass?.freeIds.includes(p.id)).map(p=>p.role);
  return <div className="pb-pickups">
    <b>{run?'Run blocks':'Protection'}{parts.game?' · after the exchange':' · six rushers'}</b>
    <dl>{rows.map(({role,target})=><div key={role}><dt>{role}</dt><dd>{target??(role==='RB'?'Scan':'Help')}</dd></div>)}</dl>
    {free.length>0&&<strong>{run?'Unblocked in the box':'Free rushers'} · {free.join(', ')}</strong>}
  </div>;
}

type Props={play:PlayDocV4;change:(id:string)=>void;onPending?:(active:boolean)=>void};
const choices=[
  ['pressure','Pressure','Blitz','No blitz'],
  ['game','Line games','Line stunt','Straight rush'],
  ['disguise','Disguise','Coverage rotation','No rotation'],
] as const;

export function CallPicker({play,change,onPending}:Props){
  const name=useId(),select=useRef<HTMLSelectElement>(null);
  const [pending,ask]=useState<{play:PlayDocV4;id:string}>();
  const [draft,edit]=useState<{play:PlayDocV4;parts:CallParts}>();
  const restoreFocus=useRef(false);
  // The quick selector is disabled while the preview is open. Focus it only
  // after React has closed the preview and re-enabled the field.
  useLayoutEffect(()=>{
    if(restoreFocus.current){
      restoreFocus.current=false;
      select.current?.focus();
    }
  },[draft]);
  const d=play.defense;
  const options=defensiveCalls.filter(c=>supportsCall(play,c.id));
  const current=d?.packageId??'base';
  const combined=current.includes('+')||current==='double-fire';
  const doubles=supportsCall(play,'double-fire');
  const odd=d?.frontId==='34-base';
  const next=pending?.play===play?pending.id:undefined;
  const parts=draft?.play===play?draft.parts:undefined;
  const candidate=parts?(composeCall(parts)??'base'):undefined;
  const changed=candidate&&candidate!==current;
  useLayoutEffect(()=>{
    if(draft&&draft.play!==play)edit(undefined);
    if(pending&&pending.play!==play)ask(undefined);
    onPending?.(!!next||!!changed);
  },[play,draft,pending,next,changed,onPending]);
  if(!d?.coverageId||!options.length)return null;
  const preview=changed?setDefensiveCall(play,candidate):play;
  const custom=play.read.some(s=>s.focus.startsWith('Target '));
  const staff=!!(play.releases?.length||play.installPolicy||Object.keys(play.staffOverrides?.choices??{}).some(k=>k.startsWith('inside-zone-')));
  const prior=!!(play.hot||(!d.packageId&&(d.rotation||d.pressureIds?.length)));
  const notes=play.coachingCues;
  const warning=play.reaction||custom||staff||prior||notes?.length?<>
    {play.reaction&&' This resets the motion response to Hold.'}
    {custom&&' Confirm the QB progression again.'}
    {staff&&' This clears the previous play-specific blocking and film choices.'}
    {prior&&' This replaces custom pressure, rotation and any hot answer.'}
    {notes?.some(c=>c.side==='defense')&&' Defensive notes will clear.'}
    {notes?.some(c=>c.side==='offense')&&' Review your offensive cues.'}
  </>:null;
  function apply(id?:string){
    if(parts)restoreFocus.current=true;
    else select.current?.focus();
    edit(undefined);
    ask(undefined);
    if(id)change(id);
  }
  function choose(id:string){
    edit(undefined);
    if(current===id){ask(undefined);return;}
    if(warning){ask({play,id});return;}
    apply(id);
  }
  const summary=packageHint(play);
  const fields=choices.filter(([,group])=>options.some(c=>c.group===group));
  return <div className="pb-front pb-call">
    <div className="pb-call-head">
      <label htmlFor={name}>Defensive call</label>
      {fields.length>1&&!next&&<button type="button" className="pb-mix-toggle" aria-expanded={!!parts}
        onClick={()=>edit(parts?undefined:{play,parts:callParts(current)})}>
        {parts?'Close builder':combined?'Edit combination':'Combine calls'}
      </button>}
    </div>
    <select id={name} disabled={!!parts} className="pb2-select" ref={select} value={current}
      aria-describedby={name+'-help'} onChange={e=>choose(e.target.value)}>
      <option value="base">{prior?'Custom adjustments':'Base defense'}</option>
      {combined&&<option value={current}>{callName(current)}</option>}
      {fields.map(([,group])=><optgroup key={group} label={group}>
        {options.filter(c=>c.group===group).map(c=><option value={c.id} key={c.id}>{c.name}
          {c.group==='Pressure'||isGame(c.id)&&startingShell(play,c.id)!==d.coverageId?' · Cover 3':''}
        </option>)}
      </optgroup>)}
    </select>
    {parts&&<div className="pb-mix" role="group" aria-label="Build a defensive call">
      <div className="pb-mix-settings">
        {fields.map(([key,group,title,empty])=><React.Fragment key={key}>
          <div>
            <label htmlFor={name+key}>{title}</label>
            <select id={name+key} value={parts[key]??''} onChange={e=>{
              const value=e.target.value||undefined;
              const updated={...parts,[key]:value};
              if(key==='game'&&!value)delete updated.opposite;
              edit({play,parts:updated});
            }}>
              <option value="">{empty}</option>
              {options.filter(c=>c.group===group).map(c=><option value={c.id} key={c.id}>{c.name}</option>)}
              {key==='pressure'&&doubles&&<option value="double-fire">MIKE + WILL</option>}
            </select>
            {key==='game'&&doubles&&<small>{odd?'Weak · DE-W and JACK':'Strong · DT-S and DE-S'}</small>}
          </div>
          {key==='game'&&doubles&&<div>
            <label htmlFor={name+'opposite'}>Opposite stunt</label>
            <select id={name+'opposite'} disabled={!parts.game} aria-describedby={name+'-pair'}
              value={parts.opposite??''} onChange={e=>edit({play,parts:{...parts,opposite:e.target.value as CallParts['opposite']||undefined}})}>
              <option value="">Straight rush</option>
              <option value="tex">T–E twist</option>
              <option value="et">E–T twist</option>
            </select>
            <small id={name+'-pair'}>{!parts.game?'Choose a line stunt first.':odd?'Strong · NT and DE-S':'Weak · NT and DE-W'}</small>
          </div>}
        </React.Fragment>)}
      </div>
      {!fields.some(([key])=>key==='disguise')&&<small>Run and youth combinations use Cover 3.</small>}
      <div aria-live="polite" aria-atomic="true">
        {changed?<><strong>Preview · {callName(candidate==='base'?undefined:candidate)}
          {!parts.disguise&&' · Cover '+preview.defense?.coverageId?.slice(-1)}</strong>
          <small>{packageHint(preview)}</small>
          {warning&&<div className="pb-front-confirm">{warning}</div>}
        </>:<small>Change one or more settings to preview the call.</small>}
      </div>
      <Pickups play={preview}/>
      <div className="pb-mix-actions">
        <button type="button" disabled={!changed} onClick={()=>apply(candidate)}>Apply call</button>
        <button type="button" onClick={()=>apply()}>Cancel</button>
      </div>
    </div>}
    {!parts&&!next&&combined&&<Pickups play={play}/>}
    <div id={name+'-help'} aria-live="polite">
      {next?<div className="pb-front-confirm">
        <p>Use {next==='base'?'base defense':callName(next)}?{warning}</p>
        <button type="button" onClick={()=>apply(next)}>Use this call</button>
        <button type="button" onClick={()=>apply()}>Keep current call</button>
      </div>:summary&&!parts&&<small>{combined&&<strong>{callName(current)}. </strong>}{summary}
        {!combined&&' Choose Base defense to change coverage.'}</small>}
    </div>
  </div>;
}
