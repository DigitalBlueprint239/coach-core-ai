import React, { useState } from 'react';
import type { PlayDocV4 } from '../../../football-core/playDocumentV4';
import { RULE_NODES } from '../../../football-core/ruleNode';
import { useInstall } from './useInstall';
import './installNotice.css';

export function InstallNotice({play, readOnly = false, readEditor = false, onDecision}: {play:PlayDocV4; readOnly?:boolean; readEditor?:boolean; onDecision?:()=>void}) {
  const {check, staff, paused, answer, reconsider, damaged} = useInstall(play);
  const [failed, setFailed] = useState(false);
  if (check.weakest === 'rejected') return <p role="status">This look is unavailable.</p>;
  const decisions = Object.entries(staff.decisions);
  if (readOnly) return check.findings.length ? <p role="status">Coach review needed before the next step.</p> : null;
  // In the editor the QB panel already explains this gate and provides its controls.
  const visible = check.findings.filter(f => !readEditor || f.gate !== 'G-read-cleared' || f.options?.length);
  if (!visible.length && !decisions.length) return null;
  return <section className="cc-install" aria-label="Coach decisions">
    {visible.length > 0 && <>
      <strong>{paused('3d') ? 'Before you run this play' : 'Before you teach this play'}</strong>
      {visible.map((finding, i) => <div key={finding.gate + i}>
        <p>{finding.message}</p>
        <b tabIndex={onDecision?-1:undefined} data-before-run={onDecision&&finding.pauses.includes('3d')?'true':undefined}>{finding.question}</b>
        {finding.options?.map(option => <button type="button" key={option}
          disabled={damaged} onClick={() => {
            const saved=answer(finding, option);
            setFailed(!saved);
            if(saved)onDecision?.();
          }}>{option}</button>)}
      </div>)}
      <small>Keep editing in 2D. Answers apply to this team and competition in this browser.</small>
    </>}
    {decisions.length > 0 && <details>
      <summary>Saved team decisions ({decisions.length})</summary>
      {decisions.map(([id, choice]) => <div key={id}>
        {RULE_NODES[id]?.decisionPoint?.question ?? id} {'variationId' in choice
          ? RULE_NODES[id]?.decisionPoint?.variations.find(v => v.id === choice.variationId)?.label : 'Ask each time'}
        <button type="button" onClick={() => setFailed(!reconsider(id))}>Reconsider</button>
      </div>)}
    </details>}
    {failed && <p role="alert">This choice was not saved. Check browser storage or reload the latest decisions.</p>}
  </section>;
}
