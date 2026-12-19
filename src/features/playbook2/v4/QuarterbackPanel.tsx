import React, { useLayoutEffect, useState } from 'react';
import { ArrowRight, ClipboardCheck, ListOrdered, TriangleAlert } from 'lucide-react';
import type { PlayDocV4 } from '../../../football-core';
import type { Quarterback } from '../../../football-core/quarterback';
import { protectionGaps } from './coachingSheet';

export type ReadDraft = {play: PlayDocV4; ids: string[]};
export function toggleRead(ids: string[], id: string) {
  return ids.includes(id) ? ids.filter(target => target !== id) : [...ids, id];
}

type Props = {
  picker?: {
    draft?: ReadDraft;
    set: (draft?: ReadDraft) => void;
    showField: () => void;
  };
  play: PlayDocV4;
  qb: Quarterback;
  onConfirm: (ids: string[]) => void;
  onPending?: (active:boolean) => void;
};

export function QuarterbackPanel({play, qb, onConfirm, onPending, picker}: Props) {
  // A selection in progress cannot be confirmed against a different drawing.
  const [local, setLocal] = useState<ReadDraft>();
  const draft = picker ? picker.draft : local;
  const setDraft = picker ? picker.set : setLocal;
  const first = React.useRef<HTMLButtonElement>(null);
  const start = React.useRef<HTMLButtonElement>(null);
  const returnFocus = React.useRef(false);
  const pending = draft?.play === play && qb.kind !== 'none' ? draft.ids : undefined;
  useLayoutEffect(() => {
    if (draft && !pending) setDraft(undefined);
    onPending?.(!!pending);
  }, [draft, pending, onPending, setDraft]);
  useLayoutEffect(() => {
    // Only move focus on an explicit mode change. Keep it on the chosen target while picking.
    if (returnFocus.current) {
      returnFocus.current = false;
      (pending ? first : start).current?.focus();
    }
  }, [pending]);
  if (qb.kind === 'none') return null;
  const review = qb.kind === 'review';
  const gaps = protectionGaps(play);
  const stepName = (id: string) => qb.options.find(o => o.id === id)?.role;
  const needsReplacement = play.assignments.some(a => a.kind === 'read');
  return <section className="qb-panel" aria-label="Quarterback guidance" data-review={review}>
    <div className="qb-summary">
      {review ? <TriangleAlert size={20} aria-hidden="true"/> : <ClipboardCheck size={20} aria-hidden="true"/>}
      <div aria-live="polite">
          <h3>{review ? 'QB review required' : qb.kind === 'coach' ? 'QB progression · Coach selected' : 'Quarterback read · ' + (qb.title ?? 'Smash')}</h3>
        {!pending && <p>{qb.reason}</p>}
      </div>
      {!pending && qb.options.length > 0 &&
        <button ref={start} className="pb2-btn" type="button" onClick={() => {
          returnFocus.current = true;
          setDraft({ play, ids: qb.orderedIds });
        }}>
          <ListOrdered size={16} aria-hidden="true"/>{qb.kind === 'coach' ? 'Edit QB progression' : 'Set QB progression'}
        </button>}
    </div>
    {pending ? <div className="qb-confirm">
      <p>Choose targets in read order. Tap again to remove one.</p>
      {picker && <button className="pb2-btn" type="button" onClick={picker.showField}>Pick on drawing</button>}
      <div className="qb-targets">
        {qb.options.map((o,i) => {
          const index = pending.indexOf(o.id);
          return <button ref={i === 0 ? first : undefined} type="button" key={o.id} aria-pressed={index >= 0}
            aria-label={index >= 0 ? 'Remove ' + o.role + ' from progression' : 'Add ' + o.role + ' to progression'}
            onClick={() => setDraft({ play, ids: toggleRead(pending, o.id) })}>
            <b>{index < 0 ? '+' : index + 1}</b><span>{o.role} · {o.name}<small>{o.side}</small></span>
          </button>;
        })}
      </div>
      {needsReplacement && <p>Confirming replaces the imported QB cue with these targets.</p>}
      <div className="qb-actions">
        <strong aria-live="polite">{pending.map(stepName).join(' → ') || 'No targets yet'}</strong>
        <button type="button" className="pb2-btn" onClick={() => {returnFocus.current = true; setDraft(undefined);}}>Cancel</button>
        <button type="button" className="pb2-btn pb2-primary" disabled={!pending.length} onClick={() => {
          returnFocus.current = !picker;
          onConfirm(pending);
          setDraft(undefined);
        }}>Confirm progression <ArrowRight size={16}/></button>
      </div>
    </div> : qb.lines.length > 0 && <ol className="qb-lines">
      {qb.lines.map((text, i) => <li key={i}><b>{i + 1}</b>{text}</li>)}
    </ol>}
    {gaps.length > 0 && <p className="qb-protection">Protection still open · {gaps.join('  ·  ')}</p>}
  </section>;
}
