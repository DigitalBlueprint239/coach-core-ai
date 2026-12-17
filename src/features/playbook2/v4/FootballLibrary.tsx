import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { BookOpen, ChevronDown, ExternalLink, Search, X } from 'lucide-react';
import type { PlayDocV4 } from '../../../football-core/playDocumentV4';
import { coachingCards, coachingSources, searchCoaching, sourcesFor, topics, type CoachingCard } from '../../../football-core/knowledge';
import './footballLibrary.css';

type LibraryProps = { play?: PlayDocV4; trends?: React.ReactNode };
const linked = new Set(coachingCards.flatMap(card => card.links));
const batch = 10;

// These IDs describe the template and staff calls. Never infer them from free text
// or reinterpret a coach's edits as validation of the original progression.
function playReferences(play?: PlayDocV4) {
  if (!play) return [];
  const defense = play.defense;
  const ids = [
    play.install?.id, play.concept?.id, play.protection?.kind, defense?.coverageId,
    defense?.rotation, defense?.frontId, play.formation.sourceId,
  ];
  return [...new Set(ids)].filter((id): id is string => !!id && linked.has(id)).map(id => {
    let label = id.replace(/-/g, ' ').replace(/^./, first => first.toUpperCase());
    if (id === '43-over') label = '4–3 Over';
    if (id === 'inside-zone@1') label = 'Inside zone';
    if (id === 'trips-right' || id === 'trey-right') label = id === 'trips-right' ? 'Trips' : 'Trey';
    if (id === defense?.rotation && id !== defense.coverageId) label += ' rotation';
    return { id, label };
  });
}

function CardDetail({ card }: { card: CoachingCard }) {
  const [before, after] = card.topic === 'Film study' ? ['Tag first', 'Review the clip']
    : card.topic === 'Practice' || card.topic === 'Special teams' ? ['Set up the rep', 'Review the rep']
    : ['Before the snap', 'After the snap'];
  return (
    <div className="fbl-detail">
      <p className="fbl-context"><b>{card.level}</b> · <span>{card.context}</span></p>
      <dl className="fbl-keys">
        <div><dt>{before}</dt><dd>{card.pre}</dd></div>
        <div><dt>{after}</dt><dd>{card.post}</dd></div>
      </dl>
      <div className="fbl-cue">
        <b>Coaching cue</b>
        <p>{card.cue}</p>
        <p>{card.question}</p>
      </div>
      <p className="fbl-limit"><b>What to check</b> · <span>{card.caution}</span></p>
      <ul className="fbl-sources" aria-label="Sources">
        {sourcesFor(card).map(source => (
          <li key={source.id}>
            <a href={source.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
              {source.title} <ExternalLink size={13} aria-hidden="true" />
              <span className="pb2-sr"> (opens in a new tab)</span>
            </a>
            <span>{[source.byline, source.publisher, source.published?.slice(0, 4)].filter(Boolean).join(' · ')}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function CoachingCards({ play }: Pick<LibraryProps, 'play'>) {
  const uid = useId();
  const [query, setQuery] = useState('');
  const [topic, setTopic] = useState('');
  const [link, setLink] = useState('');
  const [limit, setLimit] = useState(batch);
  const [expanded, setExpanded] = useState('');
  const current = useRef<HTMLLIElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const refs = playReferences(play);
  const active = refs.find(ref => ref.id === link);
  const matches = searchCoaching(query, topic).filter(card => !active || card.links.includes(active.id));
  if (!active && refs.length && !query.trim()) {
    const rank = (card: CoachingCard) => {
      const index = refs.findIndex(ref => card.links.includes(ref.id));
      return index < 0 ? refs.length : index;
    };
    matches.sort((a, b) => rank(a) - rank(b));
  }

  useLayoutEffect(() => {
    if (expanded) current.current?.scrollIntoView?.({ block: 'nearest' });
  }, [expanded]);
  useLayoutEffect(() => {
    if (limit > batch) list.current?.children[limit - batch]?.querySelector('button')?.focus();
  }, [limit]);

  const resetList = () => { setExpanded(''); setLimit(batch); };
  const clear = () => { setQuery(''); setTopic(''); setLink(''); resetList(); search.current?.focus(); };
  return (
    <div className="fbl-study">
      <div className="fbl-filters">
        <label className="fbl-search">
          <Search size={18} aria-hidden="true" />
          <input ref={search} className="pb2-input" aria-label="Search coaching cards" type="search"
            placeholder="Try Mesh, half slide or Cover 3" value={query}
            onChange={event => { setQuery(event.target.value); resetList(); }} />
        </label>
        <select aria-label="Topic" className="pb2-select" value={topic}
          onChange={event => { setTopic(event.target.value); resetList(); }}>
          <option value="">All topics</option>
          {topics.map(name => <option key={name}>{name}</option>)}
        </select>
      </div>
      {refs.length > 0 && (
        <div className="fbl-linked" role="group" aria-label="Play references">
          <span>From this play</span>
          {refs.map(ref => (
            <button key={ref.id} type="button" aria-pressed={ref.id === active?.id}
              onClick={() => { setLink(active?.id === ref.id ? '' : ref.id); resetList(); }}>
              {ref.label}
            </button>
          ))}
        </div>
      )}
      <div className="fbl-results">
        <span role="status">{matches.length} {matches.length === 1 ? 'card' : 'cards'}
          {active ? ' · ' + active.label : !topic && !query && ' · ' + coachingSources.length + ' sources'}</span>
        {(query || topic || active) && <button type="button" onClick={clear}>Clear filters</button>}
      </div>
      {!matches.length && <p className="fbl-empty">No matching cards. Try another term or clear the filters.</p>}
      <ul className="fbl-list" ref={list} aria-label="Coaching cards">
        {matches.slice(0, limit).map(card => {
          const open = card.id === expanded;
          const id = uid + '-' + card.id;
          return (
            <li key={card.id} ref={open ? current : undefined}>
              <button type="button" className="fbl-summary" aria-expanded={open} aria-controls={id}
                onClick={() => setExpanded(open ? '' : card.id)}>
                <span>{card.topic}</span>
                <strong>{card.title}</strong>
                <ChevronDown size={18} aria-hidden="true" />
              </button>
              <div id={id} hidden={!open}>{open && <CardDetail card={card} />}</div>
            </li>
          );
        })}
      </ul>
      {matches.length > limit && (
        <button type="button" className="pb2-btn fbl-next" onClick={() => setLimit(limit + batch)}>
          Show {Math.min(batch, matches.length - limit)} more cards
        </button>
      )}
      <p className="fbl-note">Use these examples to review your staff’s calls. Check edited routes, assignments and local rules before teaching a play.</p>
    </div>
  );
}

const tabs = ['Coaching cards', 'Situational trends'];

function LibraryDialog({ play, trends, close }: LibraryProps & { close: () => void }) {
  const uid = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState(0);
  const hasTrends = trends != null;
  const showTrends = hasTrends && tab === 1;

  useLayoutEffect(() => {
    const el = dialog.current!;
    const initial = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    el.showModal?.();
    if (!el.open) el.setAttribute('open', '');
    el.querySelector<HTMLInputElement>('input[type="search"]')?.focus({ preventScroll: true });
    return () => { el.close?.(); document.body.style.overflow = initial; };
  }, []);

  return (
    <dialog ref={dialog} className="fbl-dialog" aria-labelledby={uid + '-title'}
      onCancel={event => { event.preventDefault(); close(); }}>
      <div className="fbl-head">
        <BookOpen size={22} aria-hidden="true" />
        <h2 id={uid + '-title'}>Football library</h2>
        <button type="button" aria-label="Close football library" onClick={close}><X size={19} aria-hidden="true" /></button>
      </div>
      {hasTrends && (
        <div className="fbl-tabs" role="tablist" aria-label="Library sections">
          {tabs.map((label, i) => (
            <button key={label} type="button" role="tab" id={uid + '-tab' + i}
              aria-controls={uid + '-panel' + i} tabIndex={tab === i ? 0 : -1} aria-selected={tab === i}
              onClick={() => setTab(i)}
              onKeyDown={event => {
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                event.preventDefault();
                const next = event.key === 'Home' ? 0 : event.key === 'End' ? 1 : 1 - i;
                setTab(next);
                document.getElementById(uid + '-tab' + next)?.focus();
              }}>
              {label}
            </button>
          ))}
        </div>
      )}
      <div className="fbl-scroll" id={uid + '-panel0'} hidden={showTrends}
        role={hasTrends ? 'tabpanel' : undefined} aria-labelledby={hasTrends ? uid + '-tab0' : undefined}>
        <CoachingCards play={play} />
      </div>
      {hasTrends && (
        <div className="fbl-scroll" role="tabpanel" id={uid + '-panel1'} aria-labelledby={uid + '-tab1'} hidden={!showTrends}>
          {showTrends && trends}
        </div>
      )}
    </dialog>
  );
}

export function FootballLibrary({ play, trends }: LibraryProps) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="pb2-btn fbl-open" ref={trigger} aria-haspopup="dialog" aria-expanded={open}
        onClick={() => setOpen(true)}>
        <BookOpen size={17} aria-hidden="true" /> Football library
      </button>
      {open && <LibraryDialog play={play} trends={trends} close={() => { setOpen(false); trigger.current?.focus(); }} />}
    </>
  );
}
