// Team terminology (spec §5.0): map our baseline words to the team's once; the whole screen speaks them.
// Substitution only (applyTerminology), never AI. Level select is spec §5.4 (vocabulary swap is phase 3).
import React, { useId, useState } from 'react';
import { LEVEL_ORDER, ROUTES, applyTerminology, publishedLibrary } from '../../../football-core';
import type { Level, RouteId } from '../../../football-core';
import type { TeamPlaybookSettings } from '../playModel';

export type TerminologyPanelProps = { settings: TeamPlaybookSettings; onChange(s: TeamPlaybookSettings): void };

type Row = { term: string; meaning: string };

const POSITIONS: Row[] = [
  { term: 'X', meaning: 'split end' },
  { term: 'Z', meaning: 'flanker' },
  { term: 'H', meaning: 'slot receiver' },
  { term: 'Y', meaning: 'inside receiver' },
  { term: 'F', meaning: 'H-back' },
  { term: 'TE', meaning: 'tight end' },
  { term: 'RB', meaning: 'running back' },
  { term: 'QB', meaning: 'quarterback' },
];

const DEFENDERS: Row[] = [
  { term: 'CB-S', meaning: 'strong-side corner' },
  { term: 'CB-W', meaning: 'weak-side corner' },
  { term: 'SS', meaning: 'strong safety' },
  { term: 'FS', meaning: 'free safety' },
  { term: 'SAM', meaning: 'strong-side linebacker' },
  { term: 'MIKE', meaning: 'middle linebacker' },
  { term: 'WILL', meaning: 'weak-side linebacker' },
];

const ROUTE_ROWS: Row[] = (Object.keys(ROUTES) as RouteId[]).map(id => ({ term: id, meaning: 'route' }));
const CONCEPT_ROWS: Row[] = publishedLibrary().concepts.map(c => ({ term: c.name, meaning: 'play' }));

/** Uses a position, a route and the words "hit" and "hash", which must never be renamed by mistake. */
const PREVIEW = 'Watch the cornerback. He sits on the hitch: hit H on the corner, between the hash and the sideline.';

const LEVEL_NAME: Record<Level, string> = { youth: 'Youth', jv: 'JV', varsity: 'Varsity' };

export const TerminologyPanel: React.FC<TerminologyPanelProps> = ({ settings, onChange }) => {
  const ids = useId();
  // Keep the active input separate from committed values. A previous blur may
  // finish while the coach is typing the next word, including a remote edit.
  const [draft, setDraft] = useState<{ term: string; value: string; original?: string } | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);
  const live = { ...settings.terminology };
  if (draft) {
    const value = draft.value.trim();
    if (!value || value === draft.term) delete live[draft.term];
    else live[draft.term] = value;
  }

  const commit = () => {
    if (!draft) return;
    setDraft(null);
    const previous = settings.terminology[draft.term];
    if (live[draft.term] === previous) return;
    if (draft.original !== previous) {
      setConflict(`Another device changed the same word. “${draft.value}” was not saved. Review the current word for ${draft.term}.`);
      return;
    }
    onChange({ ...settings, terminology: live });
  };

  const section = (title: string, rows: Row[]) => (
    <fieldset className="pb2-term-group">
      <legend>{title}</legend>
      {rows.map(r => (
        <div key={r.term} className="pb2-term-row">
          <span className="pb2-term-ours">
            <strong>{r.term}</strong> <span className="pb2-muted">{r.meaning}</span>
          </span>
          <span aria-hidden="true" className="pb2-term-arrow">
            →
          </span>
          <input
            className="pb2-input"
            aria-label={`Your word for ${r.term} (${r.meaning})`}
            placeholder={r.term}
            maxLength={24}
            value={draft?.term === r.term ? draft.value : settings.terminology[r.term] ?? ''}
            onChange={e => {
              setConflict(null);
              setDraft({
                term: r.term,
                value: e.target.value,
                original: draft?.term === r.term ? draft.original : settings.terminology[r.term],
              });
            }}
            onBlur={commit}
            onKeyDown={e => {
              if (e.key === 'Enter') commit();
            }}
          />
        </div>
      ))}
    </fieldset>
  );

  return (
    <section className="pb2-terminology" aria-labelledby={`${ids}-title`}>
      <h2 id={`${ids}-title`} className="pb2-library-title">
        Your words
      </h2>
      <p className="pb2-muted">Our word on the left, yours on the right. Leave a row empty to keep ours.</p>

      {conflict && <p role="alert">{conflict}</p>}
      <div className="pb2-term-preview">
        <span className="pb2-muted">Preview</span>
        <p data-testid="terminology-preview">{applyTerminology(PREVIEW, live)}</p>
      </div>

      <label className="pb2-field pb2-term-level">
        <span>Level</span>
        <select
          className="pb2-select"
          value={settings.level}
          onChange={e => onChange({ ...settings, level: e.target.value as Level })}
        >
          {LEVEL_ORDER.map(l => (
            <option key={l} value={l}>
              {LEVEL_NAME[l]}
            </option>
          ))}
        </select>
      </label>

      <div className="pb2-term-groups">
        {section('Positions', POSITIONS)}
        {section('Defenders', DEFENDERS)}
        {section('Routes', ROUTE_ROWS)}
        {section('Plays', CONCEPT_ROWS)}
      </div>
    </section>
  );
};
