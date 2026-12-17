import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowDown, ArrowUp, ArrowUpRight, Check, ChevronsLeftRight, FlipHorizontal2, Pause, Play, RotateCcw, Route } from 'lucide-react';
import '@fontsource/public-sans/latin-900.css';
import '../../../../src/features/playbook2/theme.css';
import '../../../../src/features/playbook2/v4/playbook4.css';
import { FootballLibrary } from '../../../../src/features/playbook2/v4/FootballLibrary';
import { SituationalTrends } from '../../../../src/features/playbook2/v4/SituationalTrends';
import { FieldSheetV4 } from '../../../../src/features/playbook2/v4/FieldSheetV4';
import { coachingRows } from '../../../../src/features/playbook2/v4/coachingSheet';
import { createPlayDocV4, flipPlay, renamePlay, setDefense, type CoverageId, type PlayDocV4 } from '../../../../src/football-core';
import { PASS_INSTALLS, installPass, installedRead } from '../../../../src/football-core/passInstall';
import { SPREAD_FORMATIONS } from '../../../../src/football-core/content/formations.spread';
import { COVERAGES } from '../../../../src/football-core/content/defense.43';
import { applyProtection } from '../../../../src/football-core/protection';
import { inspectPlayV4 } from '../../../../src/football-core/checksV4';
import { newZoneRehearsal, resolveRehearsal, setZoneRelease } from '../../../../src/football-core/zoneRehearsal';
import { coachingCards, coachingSources, sourcesFor } from '../../../../src/football-core/knowledge';
import sample from '../../../../src/football-core/tendencies.json';
import './study.css';

declare const STUDIO: { portrait: string; portraitFinished: boolean; base: string; finish: string | null };

const zoneID = 'inside-zone@1';
const prompts: Record<string, string> = {
  'slant-flat': 'slant-flat-window', 'curl-flat': 'curl-return', smash: 'smash-height',
  mesh: 'mesh-cross', stick: 'stick-order', 'four-verticals': 'vertical-spacing',
  flood: 'flood-levels', [zoneID]: 'zone-pair',
};

function staffExample(id: string, coverage: CoverageId) {
  if (id === zoneID) return setZoneRelease(newZoneRehearsal('offline'), 'd2', 'p3', 'd6');
  const call = PASS_INSTALLS.find(item => item.id === id)!;
  const trips = call.formation === 'trips';
  const formation = SPREAD_FORMATIONS.find(item => item.id === (trips ? 'trips-right' : 'doubles'))!;
  const play = installPass(setDefense(createPlayDocV4('offline', formation), coverage), id);
  return renamePlay(applyProtection(play, { kind: trips ? 'full-slide' : 'half-slide', side: 'right' }), call.name);
}

function Field({ play, id }: { play: PlayDocV4; id: string }) {
  const { qb, zone } = useMemo(() => inspectPlayV4(play), [play]);
  const model = useMemo(() => resolveRehearsal(play), [play]);
  const rows = useMemo(() => coachingRows(play, zone), [play, zone]);
  const [selected, select] = useState<string | undefined>();
  const [time, seek] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [start, setStart] = useState(0);
  const frame = time > 0 ? model.sample(time) : undefined;
  const focus = rows.find(row => row.id === selected);
  const playRead = installedRead(play);
  const card = coachingCards.find(item => item.id === prompts[id])!;
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const from = performance.now();
    const tick = (ms: number) => {
      const t = Math.min(model.duration, start + Math.max(0, ms - from) / 1000);
      seek(t);
      if (t >= model.duration) setPlaying(false);
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [model, playing, start]);
  const jump = (t: number) => { setPlaying(false); seek(t); };
  const step = [...model.events].reverse().find(event => event.t <= time);
  return (
    <div className="lesson-grid">
      <div className="film">
        <div className="field-cap">
          <b>{play.formation.name}</b>
          <span>4–3 Over · Cover {play.defense?.coverageId?.slice(-1)}</span>
        </div>
        <FieldSheetV4 play={play} zone={zone} readOrder={qb.orderedIds} selected={selected}
          onSelect={select} positions={frame?.positions} ball={frame?.ball} />
        <div className="transport">
          <button aria-label={playing ? 'Pause' : 'Play'} onClick={() => {
            setStart(time >= model.duration ? 0 : time);
            setPlaying(!playing);
          }}>{playing ? <Pause /> : <Play />}</button>
          <input aria-label="Playback position" type="range" value={time} min={0} max={model.duration} step="any"
            onChange={e => jump(+e.target.value)} />
          <span>{time.toFixed(2)} s</span>
          <button aria-label="Reset playback" onClick={() => jump(0)}><RotateCcw /></button>
        </div>
        <div className="focus">
          <select value={selected ?? ''} aria-label="Focus player" onChange={e => select(e.target.value || undefined)}>
            <option value="">Player</option>
            {rows.map(row => <option key={row.id} value={row.id}>{row.label}</option>)}
          </select>
          <span aria-live="polite">{focus
            ? focus.text || (focus.label === 'QB' ? 'Check the read beside the field.' : 'No saved assignment.')
            : 'Select an offensive player to see the assignment.'}</span>
        </div>
      </div>
      <aside className="lesson-notes">
        <span className="kicker">{zone ? 'Run game' : 'Quarterback read'}</span>
        <h3>{play.name}</h3>
        <p className="read-intro">{playRead?.lines[0] ?? card.context}</p>
        <div className="watch">
          <b>{zone ? 'Before the snap' : 'Coverage key'}</b>
          <p>{playRead?.lines[1] ?? card.pre}</p>
          <b>Ask the room</b>
          <p>{card.question}</p>
          <details>
            <summary>Reveal coaching cue</summary>
            <p>{playRead?.lines[2] ?? card.post}</p>
            <p><b>{card.cue}</b></p>
            <p className="limit">{card.caution}</p>
            {sourcesFor(card).map(source => <a key={source.id} href={source.url} target="_blank" rel="noopener noreferrer">
              {source.publisher} <ArrowUpRight size={14} aria-hidden="true" />
            </a>)}
          </details>
        </div>
        {zone && (
          <div className="points">
            {model.events.map(event => (
              <button key={event.label} aria-pressed={step === event} onClick={() => jump(event.t)}>{event.label}</button>
            ))}
            <p>{step?.detail}</p>
          </div>
        )}
        <p className="fine">{zone
          ? 'Teaching pace. The climb depends on securing the down defender.'
          : 'Teaching pace. Routes move at a common speed and the defense stays in its starting look.'}</p>
      </aside>
    </div>
  );
}

function Studio() {
  const [split, setSplit] = useState(50);
  return (
    <section className="studio" id="studio" aria-labelledby="studio-title">
      <div className="wrap studio-grid">
        <div className="studio-text">
          <span className="kicker">02 / Player studio</span>
          <h2 id="studio-title">Inside the render</h2>
          <p>{STUDIO.finish
            ? 'Drag the divider across the helmet, shoulder pads and gloves. Compare the shapes, surface detail and highlights in each pass.'
            : 'Inspect the shape of the helmet, shoulder pads and gloves under the studio lights. This is the base pass.'}</p>
          {STUDIO.finish && (
            <div className="split-buttons" role="group" aria-label="Compare renders">
              {[[100, 'Base'], [50, 'Split'], [0, 'Finish']].map(([value, label]) => (
                <button key={label} aria-pressed={split === value} onClick={() => setSplit(Number(value))}>{label}</button>
              ))}
            </div>
          )}
          <div className="studio-note">
            <b>Blender Cycles · Studio lighting</b>
            <p>These stills show a studio render. The interactive field above uses the app’s 2D play diagram.</p>
          </div>
        </div>
        <figure className="compare">
          <img src={STUDIO.base} alt="Base material pass on the quarterback’s helmet, chest and gloves" />
          {STUDIO.finish && <>
            <img className="finish" src={STUDIO.finish} alt="Finish pass under Cycles studio lighting"
              style={{ clipPath: 'inset(0 0 0 ' + split + '%)' }} />
            <div className="divider" style={{ left: split + '%' }} aria-hidden="true"><ChevronsLeftRight size={23} /></div>
            <input type="range" aria-label="Base image percentage" min={0} max={100} value={split}
              onChange={event => setSplit(+event.target.value)} />
          </>}
          <figcaption>
            {split > 0 && <span>Base · Cycles</span>}
            {STUDIO.finish && split < 100 && <span>Finish · Cycles</span>}
          </figcaption>
        </figure>
      </div>
    </section>
  );
}

function Preview() {
  const [id, choose] = useState('slant-flat');
  const [coverage, setCoverage] = useState<CoverageId>('cover-3');
  const [mirrored, mirror] = useState(false);
  const play = useMemo(() => {
    const next = staffExample(id, coverage);
    return mirrored ? flipPlay(next) : next;
  }, [coverage, id, mirrored]);
  return (
    <div className="pb2 pb4 study" id="top">
      <header className="mast">
        <div className="wrap">
          <a className="brand" href="#top"><Route size={25} strokeWidth={2.6} aria-hidden="true" />Coach Core</a>
          <nav aria-label="Sections"><a href="#study">Play study</a><a href="#studio">Player studio</a></nav>
          <FootballLibrary play={play} trends={<SituationalTrends />} />
        </div>
      </header>
      <main>
        <section className="hero" aria-labelledby="hero-title">
          <div className="wrap hero-inner">
            <div className="hero-copy">
              <span className="kicker">Football study room</span>
              <h1 id="hero-title">See the play.<br />Coach the read<span>.</span></h1>
              <p>Walk through a play. Open the library for coaching cues, college results and NFL trends from {Math.min(...sample.seasons)} to {Math.max(...sample.seasons)}.</p>
              <a href="#study" className="begin">Start a play study <ArrowDown size={18} aria-hidden="true" /></a>
              <dl className="stats">
                {[[sample.totalPlays.toLocaleString('en-US'), 'NFL plays'], [coachingCards.length, 'Study cards'], [coachingSources.length, 'Sources']].map(([n, name]) => (
                  <div key={name}><dt>{name}</dt><dd>{n}</dd></div>
                ))}
              </dl>
            </div>
            <figure className="portrait">
              <img src={STUDIO.portrait} alt="Quarterback number 12 in a white and blue uniform mid-stride" />
              <figcaption>QB 12 · Cycles studio {STUDIO.portraitFinished ? 'finish' : 'base'}</figcaption>
            </figure>
          </div>
        </section>
        <section className="wrap playroom" id="study" aria-labelledby="study-heading">
          <div className="section-top">
            <div>
              <span className="kicker">01 / Interactive field</span>
              <h2 id="study-heading">Play study</h2>
            </div>
            <div className="picks">
              <label>Sample play
                <select aria-label="Sample play" value={id} onChange={event => { choose(event.target.value); mirror(false); }}>
                  {PASS_INSTALLS.map(call => <option key={call.id} value={call.id}>{call.name}</option>)}
                  <option value={zoneID}>Inside Zone</option>
                </select>
              </label>
              <label>Coverage
                <select aria-label="Coverage" disabled={id === zoneID} value={play.defense?.coverageId}
                  onChange={event => setCoverage(event.target.value as CoverageId)}>
                  {COVERAGES.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
              <button aria-pressed={mirrored} onClick={() => mirror(!mirrored)}>
                <FlipHorizontal2 size={17} aria-hidden="true" />Flip play
              </button>
            </div>
          </div>
          <Field play={play} id={id} key={id + coverage + mirrored} />
          <p className="fine bottom-note">Staff examples for review. The library follows the selected call. Reload to reset the study.</p>
        </section>
        <Studio />
      </main>
      <footer className="wrap colophon">
        <span><Check size={16} aria-hidden="true" />Offline study · Source links require internet access.</span>
        <a href="#top">Back to top <ArrowUp size={15} aria-hidden="true" /></a>
      </footer>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Preview />);
