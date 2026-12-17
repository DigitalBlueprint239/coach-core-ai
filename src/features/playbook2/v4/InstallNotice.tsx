import React, { useState } from 'react';
import type { PlayDocV4 } from '../../../football-core/playDocumentV4';
import { RULE_NODES } from '../../../football-core/ruleNode';
import { useInstall } from './useInstall';
import './installNotice.css';

export function InstallNotice({play, readOnly = false}: {play:PlayDocV4; readOnly?:boolean}) {
  const {check, staff, paused, answer, reconsider, damaged} = useInstall(play);
  const [failed, setFailed] = useState(false);
  if (check.weakest === 'rejected') return <p role="status">This look is unavailable.</p>;
  const decisions = Object.entries(staff.decisions);
  if (readOnly) return check.findings.length ? <p role="status">Coach review needed before the next step.</p> : null;
  if (!check.findings.length && !decisions.length) return null;
  return <section className="cc-install" aria-label="Coach decisions">
    {check.findings.length > 0 && <>
      <strong>{paused('3d') ? 'Before you run this play' : 'Before you teach this play'}</strong>
      {check.findings.map((finding, i) => <div key={finding.gate + i}>
        <p>{finding.message}</p>
        <b>{finding.question}</b>
        {finding.options?.map(option => <button type="button" key={option}
          disabled={damaged} onClick={() => setFailed(!answer(finding, option))}>{option}</button>)}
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
