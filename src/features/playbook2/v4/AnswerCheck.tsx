import React, { useState } from 'react';
import './answerCheck.css';

/** A private self-check. Never persist, transmit or auto-grade the player's text. */
export function AnswerCheck({ nodeId, question, answer, onFocus }: {
  nodeId: string; question: string; answer: string; onFocus?: () => void;
}) {
  const [attempt, setAttempt] = useState('');
  const [checked, setChecked] = useState(false);
  if (!nodeId.trim()) return null;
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
  </form>;
}
