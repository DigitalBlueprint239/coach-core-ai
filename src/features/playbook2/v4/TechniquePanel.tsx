import React, {useId, useState} from 'react';
import type {PlayDocV4} from '../../../football-core/playDocumentV4';
import {dlTechniques, techniqueGuide, type TechniqueStyle} from '../../../football-core/dlTechniques';
import {setTechniqueStyle, techniqueStyle} from '../../../football-core/staffRulebook';
import {labelFor} from '../../../football-core/terminology';
import {shortTechniqueCode} from './techniqueLabels';
import {useInstall} from './useInstall';
import './techniquePanel.css';

export function useTechniqueStyle(play?:PlayDocV4): TechniqueStyle {
  const book=useInstall(play);
  return book ? techniqueStyle(book.staff,book.jurisdiction.season) : 'classic';
}

export function TechniqueSettings({play}:{play:PlayDocV4}){
  const {staff,jurisdiction,damaged,saveBook}=useInstall(play);
  const [error,fail]=useState(false);
  const [saved,report]=useState<number>();
  const style=techniqueStyle(staff,jurisdiction.season);
  return <details className="dl-settings">
    <summary>Defensive line numbering</summary>
    <p>Choose how this staff names the inside shoulder, head up and outside shoulder of an attached tight end.</p>
    <label>Tight end techniques
      <select disabled={damaged} value={style} onChange={e=>{
        try{
          const next=setTechniqueStyle(staff,jurisdiction.season,e.target.value as TechniqueStyle);
          const ok=saveBook(next);
          fail(!ok);
          report(ok?next.version:undefined);
        }catch{fail(true);report(undefined);}
      }}>
        <option value="classic">7 · 6 · 9</option>
        <option value="sequential">6i · 6 · 7</option>
      </select>
    </label>
    <p>Saves for this team and competition. Players keep their positions and assignments.</p>
    {error&&<p role="alert">Could not save the numbering. Check storage or reopen the Staff Rulebook.</p>}
    {saved===staff.version&&<p role="status">Defensive line numbering saved.</p>}
  </details>;
}

function NumberGuide({style}:{style:TechniqueStyle}){
  const [selection,pick]=useState('1');
  const guide=techniqueGuide(style);
  const current=guide.find(g=>g.code===selection)??guide[1];
  const groups=[
    {name:'Center',roles:['0','1']},
    {name:'Guard',roles:['2i','2','3']},
    {name:'Tackle',roles:['4i','4','5']},
    {name:'Tight end',roles:style==='classic'?['7','6','9']:['6i','6','7']},
    {name:'Wing',roles:style==='classic'?['8']:['8i','8','9']},
    {name:'Wide',roles:['Wide 9']},
  ];
  const row=groups.findIndex(group=>group.roles.includes(current.code));
  const column=groups[row].roles.indexOf(current.code);
  const anchor=row===5 ? 3 : row;
  const marker=row===5 ? 274 : 28+anchor*54+(row===0?column:column-(groups[row].roles.length===3?1:0))*16;
  return <details className="dl-key">
    <summary>See all techniques</summary>
    <p>Choose a number to see the alignment on the offense’s right side. This example leaves your play unchanged.</p>
    <div className="dl-key-board">
      <svg aria-hidden="true" viewBox={row===5?'0 0 320 88':row===4?'0 0 276 88':'0 0 220 88'}>
        <path d="M8 45H312" stroke="#668497" strokeDasharray="4 4"/>
        {(row===4?['C','G','T','TE','W']:['C','G','T','TE']).map((letter,i)=><g key={letter} transform={'translate('+(28+i*54)+' 65)'}>
          <rect x="-17" y="-15" width="34" height="30" rx="5" fill={i===anchor?'#c9f9f2':'#28465b'}/>
          <text textAnchor="middle" y="5" fontWeight="700" fontSize="14" fill={i===anchor?'#0a2a38':'white'}>{letter}</text>
        </g>)}
        <g transform={'translate('+marker+' 23)'}>
          <circle r="16" fill="#ffab62"/><text textAnchor="middle" y="5" fontSize="14" fontWeight="800" fill="#102035">{row===5?'W9':current.code}</text>
        </g>
      </svg>
      <p role="status"><b>{current.code}</b> · {current.description}</p>
    </div>
    {groups.map(group=><div className="dl-group" key={group.name}>
      <span>{group.name}</span>
      {group.roles.map(code=><button type="button" key={code} aria-pressed={current.code===code}
        aria-label={'Show '+code+' technique'} onClick={()=>pick(code)}>{code}</button>)}
    </div>)}
    <p>Inside means toward the center. A 1 shades the center in the A gap. A 2i shades the guard in that same gap.</p>
    <p>Tight end numbers follow Staff Rulebook → Defensive line numbering. Wing numbers are a teaching reference only.</p>
  </details>;
}

// Keep every down player available, even when the 3D camera crops the edge
// or two labels collide. Reading this row never changes the game clock.
export function FrontStrip({play,style,selected,onPick}:{
  play:PlayDocV4;style:TechniqueStyle;selected?:string;onPick?:(id:string)=>void;
}){
  const [preview,set]=useState<{play:PlayDocV4;id:string}>();
  const rows=dlTechniques(play,style);
  if(!rows.length)return null;
  const current=onPick?selected:preview?.play===play?preview.id:undefined;
  const chosen=rows.find(r=>r.id===current);
  return <div className="dl-strip">
    <div role="group" aria-label="Defensive line at the snap" className="dl-markers"
      style={{gridTemplateColumns:'repeat('+rows.length+', minmax(0,1fr))'}}>
      {rows.map(row=><button type="button" key={row.id} aria-pressed={current===row.id}
        aria-label={row.role+' · '+row.code+' · '+row.description}
        onClick={()=>onPick?onPick(row.id):set({play,id:row.id})}>
        <span>{row.role}</span><b>{shortTechniqueCode(row.code)}</b>
      </button>)}
    </div>
    <div aria-live="polite" className="dl-caption">At the snap · {chosen?chosen.description:'Choose a lineman'}</div>
  </div>;
}

type Props={play:PlayDocV4;active:boolean;onToggle:(value:boolean)=>void};
export function TechniquePanel({play,active,onToggle}:Props){
  const id=useId();
  const {staff,jurisdiction}=useInstall(play);
  const style=techniqueStyle(staff,jurisdiction.season);
  if(!play.defense)return null;
  const rows=active?dlTechniques(play,style):[];
  return <div className="dl-panel">
    <button type="button" className="dl-toggle" aria-pressed={active} aria-controls={id} onClick={()=>onToggle(!active)}>
      <span>DL techniques</span><span aria-hidden="true">{active?'On':'Off'}</span>
    </button>
    <div id={id} hidden={!active}>
      {active&&<>
        <p className="dl-eyebrow">At the snap · Offense’s left to right</p>
        {rows.length?<ul aria-label="Defensive line alignments" aria-live="polite">
          {rows.map(row=><li key={row.id}>
            <span>{labelFor(row.role,staff,jurisdiction.season,'defense')}</span>
            <strong className={row.ambiguous?'dl-gap':undefined}>{row.code}</strong>
            <span>{row.description}</span>
          </li>)}
        </ul>:<p role="status">Check the five offensive linemen and the defensive front before numbering this look.</p>}
        <p>{rows.some(row=>row.ambiguous)?'A, B and C mark gaps. Edge means wide of a tackle without an attached tight end. ':''}The number shows where a defender starts. The call determines his job.</p>
        <NumberGuide key={style} style={style}/>
      </>}
    </div>
  </div>;
}
