import React from 'react';
import {RotateCcw} from 'lucide-react';
import {focus,type Day} from './practice';
import type {Rep} from '../playbook2/v4/scene/pairSignals';
import {lesson,markedPlayers,observations,observePlayer} from './training';
import {topics} from './lessonTopics';
import './fieldChecks.css';

// Ask the player to show the skill before offering the saved cue.
const prompts:Record<Rep,readonly [string,string,string]>={
  handoff:['Show where the quarterback presents the ball.','Show where the two players meet.','After the exchange, point out who has the ball.'],
  block:['Point out the matchup before the snap.','Show where the two players first meet.','Describe how the matchup changes after contact.'],
  tackle:['Trace the runner’s path before contact.','Point to the first defender to reach the runner.','Show when the second defender arrives.'],
  catch:['Trace the path of the pass.','Show where the hands first meet the pass.','Show how the player brings the ball down.'],
};

export function FieldChecks({day,change}:{day:Day;change:(day:Day)=>void}){
  const roster=markedPlayers(day);
  if(!roster.length)return null;
  const left=roster.filter(p=>lesson(day,p.number).field!=='Independent').length;
  return <details className="field-checks">
    <summary>Film follow-up <span>{left?left+' to check':'All independent'}</span></summary>
    {roster.map(({number,name,present,status})=>{
      const a=lesson(day,number),i=a.moment!;
      const history=a.fieldHistory??(a.field?[a.field]:[]);
      const out=!present&&status==='Out';
      const record=(value:typeof observations[number]|'Undo')=>change(observePlayer(day,number,a.edition,value));
      return <div key={number} role="group" aria-label={'Practice check for '+name}>
        <strong>#{number} {name}</strong>
        <small>{focus[a.rep].title} · {topics[a.rep].moments[i][1]}</small>
        <p>{prompts[a.rep][i]}</p>
        {out?<small>Marked out. Check the player in to record a rep.</small>:
          <div className="hub-tabs">{observations.map(field=>
            <button key={field} onClick={()=>record(field)}>{field}</button>)}</div>}
        <div className="hub-line"><small role="status">{history.length?
          history.length+' rep'+(history.length===1?'':'s')+' · '+history.slice(-3).join(' → '):'Waiting for an observation'}</small>
          {history.length>0&&<button className="hub-link" aria-label={'Undo last observation for '+name}
            onClick={()=>record('Undo')}><RotateCcw/>Undo</button>}</div>
      </div>;
    })}
  </details>;
}
