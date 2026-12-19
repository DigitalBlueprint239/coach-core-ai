import React from 'react';
import {customRunChoices, customRunProblem, designCustomRun, editCustomRun} from '../../football-core/customRun';
import type {GapKind} from '../../football-core/gapIdentity';
import type {PlayDocV4} from '../../football-core/playDocumentV4';
import {setAlignmentAxis} from '../../football-core/playEditsV4';

type Props={play:PlayDocV4;edit:(apply:(p:PlayDocV4)=>PlayDocV4)=>void};

export function CustomRunJobs({play,edit}:Props){
  const call=customRunChoices(play);
  if(!call)return null;
  const {kind,first,alternate,climb,stay,puller,lineman,hip}=call;
  const issue=customRunProblem(play);
  const lead=kind==='iso';
  const kick=kind==='power'?'FB':puller;
  const wrap=kind==='power'?puller:'FB';
  const rb=play.players.find(p=>p.role==='RB');
  const depth=rb&&-rb.at.y;
  return <fieldset style={{margin:0,minWidth:0,border:'1px solid currentColor',borderRadius:10,padding:12}}>
    <legend>Run assignments</legend>
    <div style={{display:'grid',gap:8,gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,180px),1fr))'}}>
      <label>Blocking call
        <select value={kind} onChange={event=>{
          const next=event.currentTarget.value as GapKind;
          edit(p=>designCustomRun(p,next));
        }}>
          <option value="power">Power O · I</option>
          <option value="counter">Counter GF · Weak I</option>
          <option value="iso">Lead Iso · Strong I</option>
        </select>
      </label>
      <label>Climb to WILL
        <select value={climb} onChange={event=>{
          const switchClimb=event.currentTarget.value===alternate;
          edit(p=>editCustomRun(p,{switchClimb}));
        }}>
          <option value={first}>{first} climbs · {alternate} stays</option>
          <option value={alternate}>{alternate} climbs · {first} stays</option>
        </select>
      </label>
      <label>RB landmark
        <select value={hip?'hip':'gap'} onChange={event=>{
          const useHip=event.currentTarget.value==='hip';
          edit(p=>editCustomRun(p,{hip:useHip}));
        }}>
          <option value="gap">{lead?'B':'C'} gap</option>
          <option value="hip">{lead?'Guard':'Tackle'} outside hip</option>
        </select>
      </label>
      {rb&&<label>RB depth
        <select value={depth} onChange={event=>{
          const yards=Number(event.currentTarget.value);
          edit(p=>setAlignmentAxis(p,rb.id,'y',-yards));
        }}>
          {Array.from(new Set([6,6.5,7,depth])).map(d=><option key={d} value={d}>{d} yards</option>)}
        </select>
      </label>}
    </div>
    <p role="status">{issue??<>
      {lead?'FB leads to MIKE.':kick+' kicks DE-S. '+wrap+' wraps to MIKE.'}{' '}
      {climb} and {stay} double {lineman}. {stay} takes over as {climb} climbs to WILL.
    </>}</p>
    {issue&&<button type="button" onClick={()=>edit(p=>designCustomRun(p,kind))}>Restore blocking call</button>}
    <small>Staff run · 21 personnel against 4-3 Over. Changing the call resets the blocks and moves the fullback.</small>
  </fieldset>;
}
