import React, { useState } from 'react';
import { ArrowUpRight, ChevronDown, GitFork, Route, Shield, ShieldCheck } from 'lucide-react';
import { COVERAGES } from '../../../football-core/content/defense.43';
import {confirmLookChange} from './confirmPlayChange';
import { setDefense } from '../../../football-core/playEditsV4';
import { inspectPlayV4 } from '../../../football-core/checksV4';
import type { PlayDocV4 } from '../../../football-core/playDocumentV4';
import {supportsFrontCoverage} from '../../../football-core/defense';
import { hotAnswer, lookName, pressureBackers, pressureLook, rushers, setHot, setRotation, shortOptions, togglePressure } from '../../../football-core/pressure';
import type { CoverageId } from '../../../football-core/types';
import { ClimbPanel } from './ClimbPanel';
import { PassInstallPanel } from './PassInstallPanel';
import { ProtectionPanel } from './ProtectionPanel';
import './offense.css';

type Pane = 'Routes'|'Defense'|'Protection'|'Climbs';
type Props = {
  play: PlayDocV4;
  onChange:(p:PlayDocV4)=>void;
  selected?:string;
  onSelect?:(id:string)=>void;
  initial?:Pane;
};

function DefensePanel({play,onChange}:Props) {
  const changeLook=(next:PlayDocV4)=>{if(next!==play&&confirmLookChange(play,next))onChange(next);};
  const [pending, draft] = useState<{play:PlayDocV4; threat:string; receiver:string}>();
  const {qb,protection}=inspectPlayV4(play);
  const rush=rushers(play);
  const d=play.defense;
  const short=shortOptions(play,qb);
  const active=pending?.play===play ? pending : undefined;
  const hot=hotAnswer(play,qb);
  const threat=active?.threat ?? (hot && play.hot?.defenderId) ?? rush.find(r=>protection?.freeIds.includes(r.id))?.id ?? rush[0]?.id ?? '';
  const receiver=active?.receiver ?? (hot ? play.hot?.playerId : '') ?? '';
  return <section aria-label="Defensive adjustments" className="oc-defense">
    <div className="oc-fields">
      <label>Pre-snap look
        <select aria-label="Pre-snap look" disabled={!!d?.packageId} className="pb2-select" value={d?.coverageId ?? ''} onChange={e=>changeLook(setDefense(play,(e.target.value || null) as CoverageId|null))}>
          <option value="">No defense</option>
          {COVERAGES.filter(c=>!d||supportsFrontCoverage(d.frontId,c.id)).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <label>Post-snap coverage
        <select aria-label="Post-snap coverage" className="pb2-select" disabled={d?.frontId!=='43-over'||!!d.packageId} value={d?.rotation ?? ''} onChange={e=>changeLook(setRotation(play,e.target.value as CoverageId || undefined))}>
          <option value="">Stay in {d ? lookName(d.coverageId) : 'look'}</option>
          {COVERAGES.filter(c=>c.id!==d?.coverageId).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      {d?.frontId==='43-over' && !d.packageId && <div><strong>Extra rushers</strong>
        <div className="oc-rush">{pressureBackers(play).map(lb=>
          <button key={lb.id} type="button" aria-label={'Rush '+lb.role} aria-pressed={!!d.pressureIds?.includes(lb.id)}
            onClick={()=>changeLook(togglePressure(play,lb.id))}>{lb.role}<ArrowUpRight size={13} aria-hidden/></button>)}</div>
      </div>}
    </div>
    <p>{d ? 'The field shows the alignment before the snap. Confirm rotation and pressure after the snap.' :
      'Choose a pre-snap look to test a coverage change or extra rushers.'}</p>
    {rush.length>0 && !d?.packageId && <div className="oc-hot">
      <strong>Hot answer</strong>
      {short.length>0 ? <>
        <p>Choose a short route to check if the rusher comes free. Confirm timing and leverage with your QB.</p>
        <div className="oc-fields">
          <label>Pressure key
            <select aria-label="Pressure key" className="pb2-select" value={threat} onChange={e=>draft({play,threat:e.target.value,receiver:''})}>
              {rush.map(r=><option key={r.id} value={r.id}>{r.role}{protection?.freeIds.includes(r.id) ? ' · free' : ''}</option>)}
            </select>
          </label>
          <label>Hot receiver
            <select aria-label="Hot receiver" className="pb2-select" value={receiver} onChange={e=>draft({play,threat,receiver:e.target.value})}>
              <option value="">Choose route</option>
              {short.map(o=><option key={o.id} value={o.id}>{o.role} · {o.name} · {o.side}</option>)}
            </select>
          </label>
          <button type="button" className="pb2-btn pb2-primary" disabled={!threat || !receiver || (!!hot && !active)}
            onClick={()=>onChange(setHot(play,threat,receiver))}>Set hot answer</button>
        </div>
      </> : <p>No eligible short route here. Review the drawing, adjust protection or add a quick route.</p>}
      {play.hot && <button type="button" className="pb2-btn" onClick={()=>onChange(setHot(play))}>Clear hot answer</button>}
    </div>}
  </section>;
}

const tabs = { Routes: Route, Defense: Shield, Protection: ShieldCheck, Climbs: GitFork };
export function OffensePanel(props:Props) {
  const {play,initial}=props;
  const [pane,open] = useState<Pane|undefined>(initial);
  const {qb,zone,protection}=inspectPlayV4(play);
  const run=!!zone;
  const choices:Pane[] = run ? ['Climbs'] : ['Routes','Defense','Protection'];
  if (run && !zone.combos.length && !play.releases?.length) return null;
  const answer=hotAnswer(play,qb);
  const waiting = !run && !play.defense?.packageId && rushers(play).length>0 && !answer;
  const summary = run ? (play.releases?.length ?? 0)+' of '+zone.combos.length+' releases set' :
    [pressureLook(play),protection?.title].filter(Boolean).join('  ·  ');
  return <section className="oc-panel" aria-label="Offensive system">
    <div className="oc-head">
      <div className="oc-tabs">{choices.map(name=>{
        const Icon=tabs[name];
        return <button key={name} type="button" aria-expanded={pane===name} onClick={()=>open(pane===name?undefined:name)}>
          <Icon size={16} aria-hidden/>{name}<ChevronDown size={13} aria-hidden/>
        </button>;
      })}</div>
      <div className="oc-summary" aria-live="polite">{summary}</div>
    </div>
    {pane && choices.includes(pane) && <div className="oc-body">
      {pane==='Routes' && <PassInstallPanel {...props}/>}
      {pane==='Protection' && <ProtectionPanel {...props}/>}
      {pane==='Defense' && <DefensePanel {...props}/>}
      {pane==='Climbs' && <ClimbPanel {...props}/>}
    </div>}
    {(answer || waiting || !!play.hot || (pane!=='Protection' && !!protection?.warnings.length)) &&
      <div className="oc-checks" aria-live="polite">
        {pane!=='Protection' && protection?.warnings.map(w=><p key={w}>{w}</p>)}
        {answer ? <p><strong>Hot · </strong>{answer}</p> : (waiting || play.hot) &&
          <p>{play.hot ? 'Recheck the saved hot answer.' : 'No hot answer set.'} Open Defense to check quick routes.</p>}
      </div>}
  </section>;
}
