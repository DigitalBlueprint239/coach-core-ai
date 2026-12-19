import React, { useEffect, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { Printer } from 'lucide-react';
import type { PlayDocV4 } from '../../../football-core';
import { jurisdictionForPlay, sidelineOutputs } from '../../../football-core/jurisdiction';
import {customRunChoices,customRunJobs,customRunProblem} from '../../../football-core/customRun';
import { inspectPlayV4 } from '../../../football-core/checksV4';
import { PlayCard, type CardProps } from './PlayCard';
import { PlayStamp } from './PlayStamp';
import { defensiveLook } from './defensiveLook';
import { useInstall } from './useInstall';
import { preSnapCall } from './preSnapCue';
import { FieldSheetV4 } from './FieldSheetV4';
import './playbook4.css';
import './outputCards.css';

const formats = { play: 'Play card', scout: 'Scout card', wristband: 'Wristband', 'belt-card': 'Belt card' } as const;
export type PrintFormat = keyof typeof formats;

function useOutput(play: PlayDocV4, format: PrintFormat) {
  const install = useInstall(play);
  const output = format === 'play' || format === 'scout' ? 'print' : format;
  const pause = install.check.findings.find(f => f.pauses.includes(output));
  if (install.paused(output)) return { ...install, reason: pause?.question || 'Review the install before printing.' };
  if (output !== 'print') {
    const allowed = sidelineOutputs(jurisdictionForPlay(play));
    if (output === 'wristband' ? !allowed.wristband : !allowed.beltCard) {
      return { ...install, reason: 'The selected rules do not allow this card.' };
    }
  }
  return { ...install, reason: '' };
}

export function PrintActions({ play, format, choose, print, demo }: {
  play: PlayDocV4; format: PrintFormat; choose: (format: PrintFormat) => void; print: () => void; demo?: boolean;
}) {
  const { reason } = useOutput(play, format);
  const label = 'Print ' + formats[format].toLowerCase();
  return <div className="pb4-print-actions">
    <select aria-label="Card format" value={format} onChange={e => choose(e.target.value as PrintFormat)}>
      {Object.entries(formats).map(([id,name]) => <option key={id} value={id}>{name}</option>)}
    </select>
    <button type="button" className="pb2-btn" aria-label={label} title={reason || label}
      disabled={!!reason} onClick={print}><Printer size={18} aria-hidden/>{demo && 'Print / PDF'}</button>
    {demo && reason && <small>{reason}</small>}
  </div>;
}

/** The print DOM enforces the same gate as the toolbar, including Ctrl+P. */
function ScoutKeys({play}:{play:PlayDocV4}){
  const run=customRunChoices(play);
  if(run&&!customRunProblem(play)){
    const jobs=customRunJobs(play);
    const title=(role:string)=>jobs[play.players.find(p=>p.role===role)!.id].title;
    return <p><b>Called handoff</b> · RB {title('RB')} · FB {title('FB')}
      {run.kind!=='iso'&&' · '+run.puller+' '+title(run.puller)}
      <br/>{run.climb} climbs to WILL once {run.stay} secures {run.lineman}.</p>;
  }
  if(play.concept?.id!=='custom-pass@1')return null;
  const {qb,protection}=inspectPlayV4(play);
  return <p><b>QB</b> · {qb.kind==='coach'?
    qb.orderedIds.map(id=>play.players.find(p=>p.id===id)?.role).join(' → '):'Confirm the read'}
    {protection&&' · '+protection.title}</p>;
}

export function PrintOutput({ format, ...props }: CardProps & { format: PrintFormat }) {
  const { reason, projected: play, badge, staff } = useOutput(props.play, format);
  const { latestRevision, draft, teamName } = props;
  const movement = preSnapCall(play, format==='play'||format==='scout');
  const { qb, zone } = inspectPlayV4(play);
  return <div className="pb4-print" aria-hidden="true">
    {reason ? <p>Printing paused. {reason}</p> : format === 'play' ? <PlayCard {...props}/> :
      <article className={'pb4-output pb4-' + format} aria-label={formats[format]}>
        <header>{teamName} · {formats[format]}{draft && ' · Unsaved draft'}</header>
        <h2>{play.name}</h2>
        <p>{play.formation.name} · strength {play.formation.strength} · {play.ball.hash} hash{play.defense&&' · vs '+defensiveLook(play)}</p>
        {movement && <p><b>Before the snap</b> · {movement}</p>}
        {format === 'scout' && <FieldSheetV4 play={play} readOrder={qb.orderedIds} zone={zone} readOnly/>}
        {format==='scout'&&<ScoutKeys play={play}/>}
        <PlayStamp play={play} staffVersion={staff.version} badge={badge} latestRevision={latestRevision}/>
      </article>}
  </div>;
}

/** Only the chosen card gets a print surface. The offline library may show several plays at once. */
export function DemoPrintCards({ play, latestRevision, draft, catalogPreview }: Omit<CardProps, 'teamName'> & {catalogPreview?:boolean}) {
  const [format, choose] = useState<PrintFormat>('play');
  const [active, show] = useState(false);
  useEffect(() => {
    const stop = () => show(false);
    window.addEventListener('afterprint', stop);
    return () => window.removeEventListener('afterprint', stop);
  }, []);
  return <>
    <PrintActions play={play} format={format} choose={choose} demo print={() => {
      flushSync(() => show(true));
      window.print();
    }}/>
    {active && createPortal(<PrintOutput play={play} format={format} latestRevision={latestRevision}
      teamName={catalogPreview?'Harbor Falcons · Catalog preview · Check team install separately':'Harbor Falcons'} draft={draft}/>, document.body)}
  </>;
}
