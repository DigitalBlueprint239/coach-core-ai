import React, { useState } from 'react';
import { minimumRouteDepth } from '../../../football-core/routes';
import type { RouteId } from '../../../football-core/types';

type Props = { id: string; routeId: RouteId; depth: number; onChange: (depth: number) => void };
type Draft = { routeId: RouteId; base: number; value: string | null };
const max = 40;

export function RouteDepth({ id, routeId, depth, onChange }: Props) {
  const min = minimumRouteDepth(routeId);
  // Keep incomplete typing out of the play, undo stack and saved QB progression.
  // A null draft value means an invalid attempt was reverted on blur or Enter.
  const [draft, setDraft] = useState<Draft>();
  const pending = draft?.base === depth && draft.routeId === routeId ? draft : undefined;
  const valid = (n: number) => n >= min && n <= max && Number.isInteger(n * 2);
  const invalid = pending?.value != null || !valid(depth);
  const restore = () => {
    if (pending?.value != null) setDraft({ ...pending, value: null });
  };
  return <div className="pb4-row">
    <label htmlFor={id}>Depth (yards)</label>
    <input id={id} className="pb2-input" type="number" inputMode="decimal"
      min={min} max={max} step={0.5} value={pending?.value ?? depth}
      aria-invalid={invalid} aria-describedby={id + '-range'}
      onChange={e => {
        const { value, valueAsNumber } = e.currentTarget;
        if (!valid(valueAsNumber)) {
          setDraft({ routeId, base: depth, value });
          return;
        }
        setDraft(undefined);
        if (valueAsNumber !== depth) onChange(valueAsNumber);
      }}
      onBlur={restore}
      onKeyDown={e => {
        if (e.key === 'Escape') {
          e.preventDefault();
          setDraft(undefined);
        } else if (e.key === 'Enter') {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }} />
    <small id={id + '-range'} className={invalid || pending ? 'pb4-danger' : 'pb2-muted'} aria-live="polite">
      {pending?.value === null && 'Route unchanged. '}
      {invalid || pending ? 'Enter ' : ''}{min}–{max} yd in half-yard steps.
    </small>
  </div>;
}
