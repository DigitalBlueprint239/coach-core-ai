import React,{useId,useLayoutEffect,useRef,useState} from 'react';
import {liveFronts,supportsFrontCoverage} from '../../../football-core/defense';
import type {PlayDocV4} from '../../../football-core/playDocumentV4';
import './frontPicker.css';

type Props={play:PlayDocV4;change:(frontId:string)=>void;preview?:boolean;onPending?:(active:boolean)=>void};

export function FrontPicker({play,change,preview,onPending}:Props){
  const id=useId();
  const selector=useRef<HTMLSelectElement>(null);
  const [request,ask]=useState<{play:PlayDocV4;id:string}>();
  const proposed=request?.play===play?liveFronts.find(f=>f.id===request.id):undefined;
  const current=liveFronts.find(f=>f.id===play.defense?.frontId);
  const coverage=play.defense?.coverageId;
  useLayoutEffect(()=>{
    if(request&&!proposed)ask(undefined);
    onPending?.(!!proposed);
  },[request,proposed,onPending]);
  if(!coverage)return null;
  const adjusted=!!(play.hot||play.defense?.rotation||play.defense?.pressureIds?.length);
  const local=!!(play.installPolicy||play.releases?.length||play.staffOverrides||play.coachingCues?.some(c=>c.side==='defense'));
  const needsRead=play.read.some(r=>r.focus.startsWith('Target '));
  function choose(frontId:string){
    if(frontId===current?.id){ask(undefined);return;}
    if(play.reaction||play.defense?.packageId||adjusted||local||play.coachingCues?.length||needsRead||!supportsFrontCoverage(frontId,coverage)){
      ask({play,id:frontId});
      return;
    }
    ask(undefined);
    change(frontId);
  }
  const confirm=(apply:boolean)=>{
    ask(undefined);
    if(apply&&proposed)change(proposed.id);
    selector.current?.focus();
  };
  return <div className="pb-front">
    <label htmlFor={id}>Defensive front</label>
    <select id={id} className="pb2-select" ref={selector} value={current?.id??''}
      aria-describedby={id+'-help'} onChange={e=>choose(e.target.value)}>
      {!current&&<option value="" disabled>Choose a front</option>}
      {liveFronts.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}
    </select>
    <div aria-live="polite" id={id+'-help'}>
      {proposed?<div className="pb-front-confirm">
        <p>Switch to {proposed.name}?
          {!supportsFrontCoverage(proposed.id,coverage)&&' This changes '+coverage.replace('cover-','Cover ')+' to Cover 3.'}
          {play.defense?.packageId&&' This resets the defensive call to base.'}
          {play.reaction&&' This resets the motion response to Hold.'}
          {adjusted&&' Recheck pressure, rotation and the hot answer.'}
          {local&&' This clears play-specific staff choices, releases and defensive cues.'}
          {play.coachingCues?.some(c=>c.side==='offense')&&' Recheck your saved offensive cues against the new front.'}
          {needsRead&&' Confirm the QB read again.'}
        </p>
        <button type="button" onClick={()=>confirm(true)}>Switch front</button>
        <button type="button" onClick={()=>confirm(false)}>Keep current look</button>
      </div>:current&&<small>{current.summary}{preview?' Basic 11-player preview. Edit a copy to check your team rules.':''}</small>}
    </div>
  </div>;
}
