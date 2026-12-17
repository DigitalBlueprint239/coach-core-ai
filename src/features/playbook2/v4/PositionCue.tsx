import React,{useState} from 'react';
import {roleCue,setRoleCue,type PlayDocV4} from '../../../football-core/playDocumentV4';

type Props={play:PlayDocV4;edit:(fn:(play:PlayDocV4)=>PlayDocV4)=>void};
export function PositionCue({play,edit}:Props){
  const items=[...play.players.map(p=>({...p,side:'offense' as const})),
    ...(play.defense?.defenders??[]).map(p=>({...p,side:'defense' as const}))];
  const [pinned,pick]=useState('');
  const key=(p:typeof items[number])=>p.side+'/'+p.id;
  const person=items.find(p=>key(p)===pinned)??items[0];
  if(!person)return null;
  const cue=roleCue(play,person.side,person.id);
  return <details className="fi-panel">
    <summary>Coach a position · {play.coachingCues?.length??0} cues</summary>
    <p>Attach your words to this player on this play. Save the play, then approve the lesson in Practice. Text alone cannot change movement.</p>
    <label>Position to coach<select value={key(person)} onChange={e=>pick(e.target.value)}>
      {items.map(p=><option key={key(p)} value={key(p)}>{p.role} · {p.side}</option>)}
    </select></label>
    <div>
      {(['en','es'] as const).map(lang=><label key={lang}>{lang==='en'?'Player cue':'Indicación en español'}
        <input maxLength={180} lang={lang} value={cue?.[lang]??''}
          onChange={e=>{
            const val=e.currentTarget.value;
            edit(p=>setRoleCue(p,person.side,person.id,lang,val));
          }}/>
      </label>)}
    </div>
  </details>;
}
