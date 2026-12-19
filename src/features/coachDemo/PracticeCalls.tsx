import React,{useLayoutEffect,useRef,useState} from 'react';
import {kindFor,policyHolds} from '../../football-core/filmInstall';
import {teachingPolicyFor} from '../../football-core/teachingPolicy';
import type {PlayDocV4} from '../../football-core/playDocumentV4';
import {applies,FilmRules} from '../playbook2/v4/FilmRules';
import {InstallNotice} from '../playbook2/v4/InstallNotice';
import {useInstall} from '../playbook2/v4/useInstall';

// Only mounted by the head coach for a catalog call. Never rewrite a saved
// play, answer a choice for the coach, or refresh an existing lesson here.
export function PracticeCalls({play,position,onDecision}:{play:PlayDocV4;position?:string;onDecision?:()=>void}){
  const {staff,check,damaged}=useInstall(play);
  const kind=kindFor(play);
  const missing=kind&&policyHolds(teachingPolicyFor(play,staff,kind));
  const [active,pick]=useState('');
  const editor=useRef<HTMLDivElement>(null);
  const pending=position&&missing?missing.filter(({rule})=>applies(rule,position)):[];
  useLayoutEffect(()=>{
    if(!active)return;
    const target=editor.current?.querySelector('select');
    target?.focus({preventScroll:true});
    target?.scrollIntoView?.({block:'center'});
  },[active]);

  return <div className="practice-calls">
    {check.findings.length>0&&<InstallNotice play={play} onDecision={onDecision}/>}
    {kind&&!damaged&&(position&&!play.installPolicy&&(pending.length>0||active)?<>
      {!!pending.length&&<div className="pending-calls" role="group" aria-label={'Missing '+position+' calls'}>
        <strong>Choose {position} calls</strong>
        {pending.map(({rule})=><button type="button" key={rule.key} aria-pressed={active===rule.key}
          onClick={()=>{if(active===rule.key)editor.current?.querySelector('select')?.focus();else pick(rule.key);}}>
          {rule.label}
        </button>)}
      </div>}
      {active&&<div ref={editor}><FilmRules key={active} play={play} initialRule={active} expanded/></div>}
    </>:<>
      {!!missing?.length&&<p>Before approving a player lesson, open Teaching rules. Choose a staff example or set your own calls.</p>}
      <FilmRules play={play} focusRole={position}/>
    </>)}
  </div>;
}
