import React, { useState } from 'react';
import './answerCheck.css';

/** Check and Enter always stay private. Only the named lesson's separate button shares an answer. */
export function AnswerCheck({ nodeId, question, answer, onFocus, send }: {
  nodeId: string; question: string; answer: string; onFocus?: () => void;
  send?: (text:string)=>void;
}) {
  const [attempt, setAttempt] = useState('');
  const [checked, setChecked] = useState(false);
  if (!nodeId.trim()) return null;
  // Never accept an attempt without a visible question, and never reveal an empty comparison.
  if (!question?.trim() || !answer?.trim()) return <div className="cc-answer-check" data-node-id={nodeId} role="status">
    {!question?.trim() ? 'No question is attached to this moment yet. Ask your coach.'
      : 'The coach has not added the answer yet, so this check is closed.'}
  </div>;
  return <form className="cc-answer-check" data-node-id={nodeId} onSubmit={event => {
    event.preventDefault();
    if (!attempt.trim()) return;
    onFocus?.();
    setChecked(true);
  }}>
    <label><strong>{question}</strong>
      {!checked && <input aria-label="Your answer" type="text" autoComplete="off" maxLength={240}
        value={attempt} placeholder="Your answer" onFocus={onFocus} onChange={e => setAttempt(e.target.value)}/>}
    </label>
    {checked && <p role="status">You said “{attempt.trim()}”<br/><strong>Compare your answer</strong> · {answer}</p>}
    {checked ? <button type="button" onClick={() => { setAttempt(''); setChecked(false); }}>Try again</button> :
      <button type="submit" disabled={!attempt.trim()}>Check</button>}
    {send&&<button type="button" className="hub-primary" disabled={!attempt.trim()}
      onClick={()=>send(attempt.trim())}>Send answer to coach</button>}
  </form>;
}
