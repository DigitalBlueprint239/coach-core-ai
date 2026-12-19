import React,{useMemo,useState} from 'react';
import {buildFiveStudy,type FiveInput} from '../../football-core/fiveBuilder';
import {fiveRoles,type FiveId} from '../../football-core/fiveStudy';
import {confirmProgression} from '../../football-core/checksV4';
import {setHot,togglePressure} from '../../football-core/pressure';
import {fiveClock} from '../../football-core/fiveProgression';
import type {ReadStep} from '../../football-core/finishTypes';
import {resolveLivePlay} from '../../football-core/livePlay';
import {installCheck,isPaused} from '../../football-core/installCheck';
import type {PlayDocV4} from '../../football-core/playDocumentV4';
import './StudyOptions.css';

type Rush='None'|'MIKE'|'SAM'|'WILL';
type Config=Pick<FiveInput,'id'|'profile'|'hash'|'look'|'flip'>;
const example:Record<FiveId,string[]>={hank:['TE','Z','H','X','RB'],'air-96':['RB','Z','Y','X','H']};
const hotRole=(id:FiveId,rush:Rush)=>rush==='SAM'?(id==='hank'?'H':'Y'):rush==='WILL'?(id==='hank'?'RB':'H'):undefined;
export function prepareFive(config:Config,rush:Rush,order:string[],confirmed:boolean){
  const result=buildFiveStudy({...config,order,approveHankRelease:confirmed,approveBoundary:confirmed});
  const {holds,details}=result;
  let play=result.play;
  const role=hotRole(config.id,rush);
  if(!confirmed)return {details,holds,play:undefined};
  if(rush!=='None'&&!holds.length){
    const id=play.defense?.defenders.find(p=>p.role===rush)?.id;
    if(!id)return {details,holds:['Restore the original defensive look.'],play:undefined};
    play=togglePressure(play,id);
    if(role){
      play=setHot(play,id,play.players.find(p=>p.role===role)?.id);
      if(!play.hot)holds.push(role+' has no confirmed short route here. Change the ball spot or remove the blitz.');
    }
    if(!play.defense?.pressureIds?.includes(id))holds.push('Review the pressure call.');
    if(!holds.length)play=confirmProgression(play,order.map(r=>play.players.find(p=>p.role===r)!.id));
  }
  let steps:ReadStep[]|undefined;
  let keep:string|undefined;
  if(!holds.length){
    const model=resolveLivePlay(play),check=installCheck(play);
    steps=model.pass?.readSteps;
    if(model.pass?.staffNoThrow&&steps?.length&&model.liveMotion)keep=model.pass.heldReason;
    if(isPaused(check,'3d')||(!keep&&(!model.finish||model.pass?.heldReason)))holds.push(model.pass?.heldReason??
      check.findings.find(f=>f.pauses.includes('3d'))?.message??'Review the route order and protection.');
  }
  return {details,holds,steps,keep,play:holds.length?undefined:play};
}
export function useFiveSetup(id:FiveId|undefined,flip:boolean,stop:()=>void){
  const [hash,spot]=useState<FiveInput['hash']>('middle');
  const [look,cover]=useState<FiveInput['look']>('cover-3');
  const [profile,field]=useState<FiveInput['profile']>('hs-11@1');
  const [rush,blitz]=useState<Rush>('None');
  const [custom,pick]=useState<string[]>();
  const [approved,confirm]=useState<string>();
  const order=id?custom??example[id]:[];
  const key=JSON.stringify([id,flip,hash,look,profile,rush,order]);
  const confirmed=approved===key;
  const chosen=useMemo(()=>id?prepareFive({id,profile,hash,look,flip},rush,custom??example[id],confirmed):undefined,
    [id,profile,hash,look,flip,rush,custom,confirmed]);
  const reset=()=>{stop();confirm(undefined);};
  if(!id||!chosen)return;
  const hot=hotRole(id,rush);
  const reads=chosen.steps;
  const name=(pid:string)=>chosen.play?.players.find(p=>p.id===pid)?.role;
  const controls=<section className="study-options" aria-label="Coach the five routes">
    <strong>Set the QB read</strong>
    <p>{id==='hank'?'Two curls, two flats and the tight end sitting over the ball.':'Three curls at different depths with a shoot to each side.'} All five release. The line accounts for MIKE.</p>
    <div className="study-fields">
      <label>Field markings<select value={profile} onChange={e=>{reset();field(e.target.value as FiveInput['profile']);}}>
        <option value="hs-11@1">High school</option><option value="ncaa-11@1">College</option></select></label>
      <label>Ball spot<select value={hash} onChange={e=>{reset();spot(e.target.value as FiveInput['hash']);}}>
        <option value="left">Left hash</option><option value="middle">Middle</option><option value="right">Right hash</option></select></label>
      <label>Defense in 3D<select value={look} onChange={e=>{reset();cover(e.target.value as FiveInput['look']);}}>
        <option value="cover-2">Cover 2</option><option value="cover-3">Cover 3</option></select></label>
      <label>Blitz<select value={rush} onChange={e=>{reset();blitz(e.target.value as Rush);}}>
        {(['None','MIKE','SAM','WILL'] as const).map(r=><option key={r}>{r}</option>)}</select></label>
    </div>
    <div className="study-order"><span>{custom?'Your order':'Staff example'}</span>
      <strong>{order.length?order.join(' → '):'Choose your first receiver'}</strong>
      <button type="button" onClick={()=>{reset();pick(custom?undefined:[]);}}>{custom?'Use example':'Change order'}</button>
    </div>
    {custom&&<div className="study-order">{fiveRoles(id).map(r=><button type="button" key={r} disabled={order.includes(r)}
      onClick={()=>{reset();pick([...order,r]);}}>{r}</button>)}
      <button type="button" disabled={!custom.length} onClick={()=>{reset();pick(order.slice(0,-1));}}>Undo</button></div>}
    <p>{chosen.details.join(' ')} {hot?'If '+rush+' comes free, confirm '+hot+' as the hot answer.':rush==='MIKE'?'Check the MIKE pickup.':'This is your progression. Verify each window after the snap.'}</p>
    {!chosen.play&&<button type="button" className="hub-primary" disabled={order.length!==5||confirmed}
      onClick={()=>{stop();confirm(key);}}>{hot?'Confirm read and hot to '+hot:'Confirm read and routes'}</button>}
    {confirmed&&<p role="status">{chosen.holds.length?chosen.holds[0]:chosen.keep?'Ready for 3D. No throw. Staff review only.':'Ready for 3D. '+(rush!=='None'?'Blitz examples are for staff review only.':'Edit a copy to save this read.')}</p>}
    {chosen.play&&reads?.length&&<details className="study-windows">
      <summary>Why this decision?</summary>
      <p>Staff example · Release by {(rush==='MIKE'?fiveClock.addedRush:fiveClock.base).toFixed(2)} s in this rep.</p>
      <ol>{reads.map(r=><li key={r.playerId}>
        <span>{r.at.toFixed(2)} s</span>
        <div><strong>{name(r.playerId)}</strong> {r.reason}</div>
      </li>)}</ol>
      {chosen.keep&&<p>{chosen.keep}</p>}
    </details>}
  </section>;
  return {controls,play:chosen.play as PlayDocV4|undefined,hash,reset};
}