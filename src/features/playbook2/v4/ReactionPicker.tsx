import React, {useMemo} from 'react';
import type {DefensiveReaction,PlayDocV4} from '../../../football-core/playDocumentV4';
import type {MotionPath} from '../../../football-core/preSnapPath';
import {reactionOptions,reactionUnavailable,type ReactionPlan} from '../../../football-core/reactionPlan';

type Props={
  play:PlayDocV4;
  moves:MotionPath[];
  response:ReactionPlan;
  change:(call?:DefensiveReaction)=>void;
};
const labels={bump:'Bump',rock:'Rock',travel:'Travel'};
const details={
  bump:'Two underneath defenders slide with the move.',
  rock:'Both safeties shift their leverage. The coverage stays the same.',
  travel:'The matched defender moves with the receiver in man coverage.',
};
const samePair=(a:DefensiveReaction,b:DefensiveReaction)=>
  a.defenderId===b.defenderId&&a.partnerId===b.partnerId;

export function ReactionPicker({play,moves,response,change}:Props) {
  const call=play.reaction;
  const eligible=useMemo(()=>moves.map(m=>({
    ...m,
    role:play.players.find(p=>p.id===m.playerId)!.role,
    choices:reactionOptions(play,m.playerId)
  })),[play,moves]);
  const first=eligible.find(m=>m.timing.inMotionAtSnap&&m.choices.length)||eligible.find(m=>m.choices.length)||eligible[0];
  const trigger=eligible.find(m=>m.playerId===call?.moverId)??first;
  const choices=trigger.choices;
  const name=(option:DefensiveReaction)=>[option.defenderId,option.partnerId].filter(Boolean)
    .map(id=>play.defense?.defenders.find(d=>d.id===id)?.role).join(' + ');
  const selected=call?choices.filter(c=>c.kind===call.kind):[];
  const options=[...new Set(eligible.flatMap(m=>m.choices.map(c=>c.kind)))];
  return <section className="move-response" aria-label="Defensive response">
    <div className="move-resp-title"><strong>Defense before snap</strong><small>Staff example</small></div>
    <div className="move-checks" role="group" aria-label="Choose a response">
      <button type="button" aria-pressed={!call} onClick={()=>{if(call)change()}}>Hold</button>
      {options.map(k=><button key={k} type="button" aria-pressed={call?.kind===k}
        onClick={()=>{
          if(call?.kind===k&&response.status==='ready')return;
          const next=choices.find(c=>c.kind===k)??eligible.flatMap(m=>m.choices).find(c=>c.kind===k);
          if(next)change(next);
        }}>{labels[k]}</button>)}
    </div>
    {call&&response.status==='ready'&&<>
      <div className="move-response-pair">
        {moves.length>1&&<label>React to
          <select value={trigger.playerId} onChange={e=>{
            const pick=eligible.find(m=>m.playerId===e.target.value)?.choices.filter(c=>c.kind===call.kind);
            const choice=pick?.find(c=>samePair(c,call))??pick?.[0];
            if(choice)change(choice);
          }}>
            {eligible.map(m=><option key={m.playerId} value={m.playerId} disabled={!m.choices.some(c=>c.kind===call.kind)}>
              {m.role} · {m.kind}</option>)}
          </select>
        </label>}
        {selected.length>1&&<label>Lead + partner
          <select value={selected.findIndex(c=>samePair(c,call))} onChange={e=>change(selected[Number(e.target.value)])}>
            {selected.map((c,i)=><option key={i} value={i}>{name(c)}</option>)}
          </select>
        </label>}
      </div>
      <p>{details[call.kind]} Finish in the drawn alignment.</p>
    </>}
    <p role="note" className={response.status==='blocked'?'move-note':undefined}>
      {response.status==='blocked'?'Choose Hold or another available response.':
        call?response.message:options.length?'Stay set until the snap, or choose a response to '+trigger.role+'’s '+trigger.kind+'.':
          reactionUnavailable(play,trigger.playerId)}
    </p>
  </section>;
}
