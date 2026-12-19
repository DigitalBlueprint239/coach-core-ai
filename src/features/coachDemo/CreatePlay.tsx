import React,{useEffect,useId,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Plus,X} from 'lucide-react';
import {SPREAD_FORMATIONS} from '../../football-core/content/formations.spread';
import {createDrawing} from '../../football-core/createDrawing';
import {type GapKind} from '../../football-core/gapPlays';
import {LIMITS,type PlayDocV4} from '../../football-core/playDocumentV4';
import {useTeamProfile} from '../playbook2/v4/staffStorage';
import {CoachDrafts} from './CoachDrafts';
import {draftCallId} from './installedDrafts';
import type {Day} from './practice';
import './createPlay.css';

type Props=Pick<React.ComponentProps<typeof CoachDrafts>,'onInstall'|'onSavedRef'|'rehearse'>&{autoOpen:boolean;day:Day};
const calls={power:'Power O',counter:'Counter GF',iso:'Lead Iso'};
const examples={power:'Fullback kicks out. Backside guard wraps through.',counter:'Backside guard kicks out. Fullback wraps through.',iso:'Fullback leads downhill. Both guards stay home.'};

export function CreatePlay({day,autoOpen,...actions}:Props){
  const [setup,open]=useState(autoOpen);
  const [drawing,start]=useState<PlayDocV4>();
  const [family,choose]=useState<'pass'|'run'>('pass');
  const [formation,align]=useState('doubles');
  const [blocking,call]=useState<GapKind>('power');
  const [blank,clear]=useState(false);
  const defaults=useTeamProfile('local-example');
  const title=useId();
  const trigger=useRef<HTMLButtonElement>(null),modal=useRef<HTMLDialogElement>(null);
  const hasOpened=useRef(false);
  const pass=family==='pass',empty=formation==='empty';
  const example=SPREAD_FORMATIONS.find(f=>f.id===formation)!;
  useEffect(()=>{
    if(setup){
      hasOpened.current=true;
      const el=modal.current;
      el?.showModal?.();
      return ()=>el?.close?.();
    }
    if(!drawing&&hasOpened.current)trigger.current?.focus();
  },[setup,drawing]);
  return <>
    <button type="button" className="creator-open" aria-haspopup="dialog" ref={trigger}
      onClick={()=>open(true)}><Plus size={18} aria-hidden/> Create a play</button>
    {setup&&createPortal(<dialog className="creator-modal" aria-labelledby={title} ref={modal}
      onCancel={e=>{e.preventDefault();open(false);}}>
      <form onSubmit={e=>{
        e.preventDefault();
        const name=String(new FormData(e.currentTarget).get('playName')??'');
        start(createDrawing(family==='pass'?{family,formation,blank}:{family,blocking},name,defaults.id??undefined));
        open(false);
      }}>
        <header><h2 id={title}>Create a play</h2>
          <button type="button" aria-label="Close" onClick={()=>open(false)}><X aria-hidden size={21}/></button>
        </header>
        <div className="creator-type" role="group" aria-label="Play type">
          {(['pass','run'] as const).map(k=><button type="button" key={k} aria-pressed={family===k}
            onClick={()=>choose(k)}>{k==='pass'?'Pass':'Run'}</button>)}
        </div>
        {pass?<><label>Formation<select value={formation} onChange={e=>align(e.target.value)}>
          {SPREAD_FORMATIONS.map(f=><option key={f.id} value={f.id}>{f.name} · {f.personnel} personnel</option>)}
        </select></label>
        <label>Receivers<select value={blank?'blank':'sample'} onChange={e=>clear(e.target.value==='blank')}>
          <option value="sample">Start with editable routes</option>
          <option value="blank">Draw every route myself</option>
        </select></label></>:
        <label>I formation · 21 personnel<select value={blocking} onChange={e=>call(e.target.value as GapKind)}>
          {Object.entries(calls).map(([k,label])=><option key={k} value={k}>{label}</option>)}
        </select></label>}
        <section className="creator-plan" aria-live="polite">
          <strong>{pass?empty?'Five out · Big on big, point MIKE':'Four out · Half slide right, RB protects':'Called handoff'}</strong>
          <p>{pass?(blank?'Pick each receiver to add a route. ':formation==='trey-right'?
            'X and Z curl, H hitches, TE releases outside and settles. ':
            'X and Z curl. '+(formation==='trips-right'?'H hitches, Y goes deep. ':empty?'Slots hitch, RB goes deep. ':'Both slots hitch. '))+
            'You choose the QB order.':examples[blocking]+' Choose the climber and RB landmark on the board.'}</p>
        </section>
        <label>Play name <input name="playName" autoComplete="off" maxLength={LIMITS.nameChars}
          placeholder={pass?example.name+' pass':calls[blocking]}/></label>
        <small>Draft — Coach Verify · Staff only<br/>Rehearse against 4–3 Over, Cover 2 or 3.</small>
        <button type="submit" className="creator-start">Start drawing</button>
      </form>
    </dialog>,document.body)}
    {drawing&&<CoachDrafts play={drawing} hideLauncher newDrawing {...actions}
      isInstalled={ref=>day.installed.includes(draftCallId(ref))} onDraftClose={()=>start(undefined)}/>}
  </>;
}
