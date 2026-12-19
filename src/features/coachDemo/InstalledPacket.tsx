import React,{useEffect,useId,useMemo,useState} from 'react';
import {createPortal,flushSync} from 'react-dom';
import {ChevronDown,ChevronUp,Printer} from 'lucide-react';
import {inspectPlayV4} from '../../football-core/checksV4';
import {sidelineOutputs} from '../../football-core/jurisdiction';
import type {PlayDocV4} from '../../football-core';
import {preSnapCall} from '../playbook2/v4/preSnapCue';
import {FieldSheetV4} from '../playbook2/v4/FieldSheetV4';
import {defensiveLook} from '../playbook2/v4/defensiveLook';
import {readInstall} from '../playbook2/v4/useInstall';
import {installedName,isDraftCall,resolveInstalledDraft} from './installedDrafts';
import type {Day} from './practice';
import '../playbook2/v4/playbook4.css';
import '../playbook2/v4/outputCards.css';
import './installedPacket.css';

const layouts={
  '4':'Diagrams · 4 per sheet',
  '6':'Diagrams · 6 per sheet',
  wristband:'Wristbands · 2 copies per call',
} as const;
type Layout=keyof typeof layouts;
type Entry={id:string;title:string;play:PlayDocV4;staffVersion:number;badge:string;newer?:number;showOrder:boolean};
type Check={card:Entry;reason?:never}|{reason:string;card?:never};
type Packet={layout:Layout;cards:Entry[]};

// A set never substitutes the newest save or the base drawing. Recheck the
// exact installed revision and output-specific gates at the print gesture.
function checkCall(day:Day,id:string,layout:Layout):Check {
  const {play,reason,newer}=resolveInstalledDraft(day,id);
  if(!play||reason)return {reason:reason||'Check the saved revision.'};
  const install=readInstall(play);
  const output=layout==='wristband'?'wristband':'print';
  if(install.paused(output)){
    const hold=install.check.findings.find(f=>f.pauses.includes(output));
    return {reason:hold?.question||'Review the install before printing.'};
  }
  if(output==='wristband'&&!sidelineOutputs(install.jurisdiction).wristband)
    return {reason:'The selected rules do not allow wristbands.'};
  return {card:{id,title:installedName(day,id),play:install.projected,staffVersion:install.staff.version,
    badge:install.badge,newer,showOrder:!install.paused('player-check')}};
}

function Card({row,number,band}:{row:Entry;number:number;band:boolean}){
  const {play}=row;
  const review=band?undefined:inspectPlayV4(play);
  const movement=preSnapCall(play,!band);
  return <article className={'pb4-output packet-card'+(band?' pb4-wristband':'')} data-revision={play.revision}>
    <h2 className={row.title.length>46?'packet-long':''}>{number}. {row.title}</h2>
    <p>{play.formation.name} · strength {play.formation.strength} · {play.ball.hash} hash<br/>{defensiveLook(play)}{movement&&<><br/><b>{movement}</b></>}</p>
    {review&&<FieldSheetV4 play={play} zone={review.zone}
      readOrder={row.showOrder?review.qb.orderedIds:[]} readOnly/>}
    <footer>{row.badge} · Staff v{row.staffVersion} · {play.ruleProfileId}
      {row.newer&&<> · Rev {row.newer} also saved</>}
    </footer>
  </article>;
}

function Sheets({layout,cards}:Packet){
  const band=layout==='wristband';
  const size=band?5:Number(layout);
  return <div className="pb4-print installed-packet" aria-hidden="true" data-layout={layout}>
    {Array.from({length:Math.ceil(cards.length/size)},(_,page)=>
      <div key={page} className="packet-page">
        {cards.slice(page*size,(page+1)*size).map((row,i)=>
          <React.Fragment key={row.id}>
            <Card row={row} number={page*size+i+1} band={band}/>
            {band&&<Card row={row} number={page*size+i+1} band/>}
          </React.Fragment>)}
      </div>)}
  </div>;
}

function Picker({day,ids}:{day:Day;ids:string[]}){
  const [layout,choose]=useState<Layout>('4');
  const [rows,update]=useState(()=>ids.map(id=>({id,selected:true})));
  const [packet,show]=useState<Packet>();
  const [failure,warn]=useState('');
  const calls=rows.filter(row=>row.selected);
  // Demo subscribes to the installed rulebooks. Resolve only the selected
  // calls while the picker is open so a rule change can pause this set.
  const checks=new Map(calls.map(({id})=>[id,checkCall(day,id,layout)]));
  const blocked=calls.some(({id})=>!!checks.get(id)?.reason);
  useEffect(()=>{
    const done=()=>show(undefined);
    window.addEventListener('afterprint',done);
    return ()=>window.removeEventListener('afterprint',done);
  },[]);
  function move(from:number,to:number){
    if(to<0||to>=rows.length)return;
    const next=rows.slice();
    next.splice(to,0,...next.splice(from,1));
    update(next);
  }
  function print(){
    if(!calls.length||blocked)return;
    const cards:Entry[]=[];
    for(const {id} of calls){
      const result=checkCall(day,id,layout);
      if(!result.card){warn(installedName(day,id)+' · '+result.reason);return;}
      cards.push(result.card);
    }
    try{
      flushSync(()=>{warn('');show({layout,cards});});
      window.print();
    }catch{
      show(undefined);
      warn('Printing could not start. Check your browser and try again.');
    }
  }
  return <div className="packet-picker" role="region" aria-label="Print set">
    <p>Choose saved calls for this printout. Practice order stays the same.</p>
    <label>Print layout<select value={layout} onChange={e=>{choose(e.target.value as Layout);warn('');}}>
      {Object.entries(layouts).map(([key,text])=><option key={key} value={key}>{text}</option>)}
    </select></label>
    <ol aria-label="Print order">
      {rows.map(({id,selected},index)=>{
        const title=installedName(day,id);
        const reason=checks.get(id)?.reason;
        return <li key={id}>
          <label className="hub-check">
            <input type="checkbox" checked={selected} onChange={()=>{
              update(rows.map(row=>row.id===id?{...row,selected:!selected}:row));warn('');
            }}/>
            <span>{title}</span>
          </label>
          <div className="packet-arrows">
            <button type="button" aria-label={'Move '+title+' up'} disabled={!index}
              onClick={()=>move(index,index-1)}><ChevronUp aria-hidden/></button>
            <button type="button" aria-label={'Move '+title+' down'} disabled={index===rows.length-1}
              onClick={()=>move(index,index+1)}><ChevronDown aria-hidden/></button>
          </div>
          {selected&&reason&&<small className="staff-wait">{reason}</small>}
        </li>;
      })}
    </ol>
    <small role="status">{!calls.length?'Choose at least one call.':blocked?
      'Review or uncheck the flagged calls to print.':
      calls.length+(calls.length===1?' call':' calls')+' selected · '+(layout==='wristband'?calls.length*2+' wristbands':'Print or save as PDF')}</small>
    {failure&&<p role="alert">{failure}</p>}
    <button type="button" className="hub-primary" disabled={!calls.length||blocked} onClick={print}>Print selected</button>
    {packet&&createPortal(<Sheets {...packet}/>,document.body)}
  </div>;
}

export function InstalledPacket({day}:{day:Day}){
  const [open,toggle]=useState(false);
  const panel=useId();
  const ids=useMemo(()=>day.installed.filter(isDraftCall),[day.installed]);
  if(!ids.length)return null;
  return <div className="packet-control">
    <button type="button" aria-expanded={open} aria-controls={panel} onClick={()=>toggle(!open)}>
      <Printer aria-hidden/>Print a set
    </button>
    <div id={panel} hidden={!open}>
      {open&&<Picker key={ids.join('/')} day={day} ids={ids}/>}
    </div>
  </div>;
}
