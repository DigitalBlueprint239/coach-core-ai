import React, { useState } from 'react';
import sample from '../../../football-core/tendencies.json';
type SeasonTotals = Record<'season' | 'games' | 'third' | 'thirdAttempts' | 'fourth' | 'fourthAttempts' |
  'complete' | 'passes' | 'yards' | 'first' | 'rush' | 'excluded', number>;
type CollegeTotals = { rows: SeasonTotals[]; games: number; source: string; license: string };
import { aggregate, formatRate, type Situation } from '../../../football-core/trends';
import './situationalTrends.css';

const years = [...sample.seasons].sort((a, b) => b - a);
const [latest] = years;
const first = years[years.length - 1];
const every = first + '–' + latest;
const initial = { season: 'recent', down: '3', distance: '3-5', zone: '' };
const number = (n: number) => n.toLocaleString('en-US');
const menus: [keyof Situation, string, string[][]][] = [
  ['season', 'Season', [['recent', Math.max(first, latest - 4) + '–' + latest], ['', every], ...years.map(y => [String(y), String(y)])]],
  ['down', 'Down', [['', 'All downs'], ['1', '1st down'], ['2', '2nd down'], ['3', '3rd down'], ['4', '4th down']]],
  ['distance', 'Distance', [['', 'Any distance'], ['1-2', '1–2 yards'], ['3-5', '3–5 yards'], ['6-10', '6–10 yards'], ['11+', '11+ yards']]],
  ['zone', 'Field position', [['', 'Entire field'], ['own-20', 'Own 1–20'], ['midfield', 'Own 21–50'], ['plus', 'Opp. 49–21'], ['red-zone', 'Opp. 20–1']]],
];

function Result({ call, count, success, conversions, yards }: {
  call: string; count: number; success: number; conversions: number; yards: number;
}) {
  return <tr>
    <th scope="row">{call}</th><td>{number(count)}</td>
    <td>{formatRate(conversions, count)}</td><td>{formatRate(success, count)}</td>
    <td>{count ? (yards / count).toFixed(1) : '—'}</td>
  </tr>;
}

export function SituationalTrends({ college }: { college?: CollegeTotals } = {}) {
  const [filter, setFilter] = useState<Situation>(initial);
  const [collegeView, switchLevel] = useState(false);
  const [season, setSeason] = useState(college?.rows[college.rows.length - 1]?.season);
  const c = aggregate(sample.rows, filter, latest);
  const n = c.pass + c.rush;
  const passRate = formatRate(c.pass, n);
  const seasonData = college?.rows.find(r => r.season === season);
  const levels = <div role="group" aria-label="Competition" className="fbt-levels">
    <button type="button" aria-pressed={!collegeView} onClick={() => switchLevel(false)}>NFL plays</button>
    <button type="button" aria-pressed={collegeView} onClick={() => switchLevel(true)}>College games</button>
  </div>;
  if (collegeView) {
    if (!college || !seasonData) return <section className="fbt">{levels}
      <p>College totals are unavailable in this review build pending provider review.</p></section>;
    const r = seasonData;
    const stats: [string, number, number][] = [
      ['Third down', r.third, r.thirdAttempts],
      ['Fourth down', r.fourth, r.fourthAttempts],
      ['Completions', r.complete, r.passes],
    ];
    return <section className="fbt" aria-label="College team totals">
      {levels}
      <div className="fbt-title"><strong>College team results</strong>
        <span>2004–2025 · {number(college.games)} paired games</span></div>
      <div className="fbt-controls">
        <label>College season<select value={season} onChange={event => setSeason(Number(event.target.value))}>
          {[...college.rows].reverse().map(row => <option key={row.season}>{row.season}</option>)}
        </select></label>
      </div>
      <div aria-live="polite">
        <div className="fbt-split">
          <span><b>{(r.yards / (2 * r.games)).toFixed(1)}</b> Yards per team</span>
          <span><b>{(r.first / (2 * r.games)).toFixed(1)}</b> First downs per team</span>
        </div>
        <p>{number(r.games)} games in {r.season} · {number(2 * r.games)} team performances</p>
        <table aria-label="College outcomes">
          <thead><tr>{['Result', 'Made', 'Attempts', 'Rate'].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
          <tbody>{stats.map(([label, made, attempts]) => <tr key={label}>
            <th scope="row">{label}</th><td>{number(made)}</td><td>{number(attempts)}</td><td>{formatRate(made, attempts)}</td>
          </tr>)}</tbody>
        </table>
        <p>{number(r.rush)} reported rush attempts · {number(r.passes)} pass attempts · {number(r.excluded)} games excluded</p>
      </div>
      <div className="fbt-notes">
        <p>Review how your team reaches third down before comparing conversion rates. Fourth-down attempts are selective. The rate alone cannot tell you when to go for it.</p>
        <p>Each retained game contributes both teams. Missing or invalid team totals exclude the pair. These box scores cover a sample of college games. They do not have NFL play-level fields, protection calls or route assignments.</p>
        <p>Source · <a href={college.source} target="_blank" rel="noreferrer">SportsDataverse / cfbfastR via ESPN</a> · <a href={college.license} target="_blank" rel="noreferrer">CC BY 4.0</a> · Paired and summarized by Coach Core.</p>
      </div>
    </section>;
  }
  return (
    <section className="fbt" aria-label="NFL situation explorer">
      {levels}
      <div className="fbt-title"><strong>NFL play tendencies</strong>
        <span>{every} · {number(sample.totalPlays)} plays · {number(sample.totalGames)} games</span>
      </div>
      <div className="fbt-controls">
        {menus.map(([key, label, options]) => <label key={key}>
          {label}
          <select aria-label={label} value={filter[key]} onChange={event => setFilter({ ...filter, [key]: event.target.value })}>
            {options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
        </label>)}
      </div>
      <div aria-live="polite" aria-atomic="true">
        {n > 0 ? <>
          <div className="fbt-split">
            <span><b>{passRate}</b> Dropbacks</span>
            <span><b>{formatRate(c.rush, n)}</b> Runs</span>
          </div>
          <div aria-hidden="true" className="fbt-bar"><div style={{ width: passRate }} /></div>
          <p>{number(n)} matching plays · {number(c.sacks)} sacks ({formatRate(c.sacks, c.pass)} of dropbacks)</p>
          <table aria-label="Results by play type">
            <thead><tr><th scope="col">Play</th><th scope="col">Reps</th><th scope="col">1st / TD</th><th scope="col">EPA &gt; 0</th><th scope="col">Yds/play</th></tr></thead>
            <tbody>
              <Result call="Dropback" count={c.pass} conversions={c.passConversions} success={c.passSuccess} yards={c.passYards} />
              <Result call="Run" count={c.rush} conversions={c.rushConversions} success={c.rushSuccess} yards={c.rushYards} />
            </tbody>
          </table>
          {Math.min(c.pass, c.rush) < 30 && <p className="fbt-warn">Small sample. At least one play type has fewer than 30 plays. Widen the filters before comparing rates.</p>}
        </> : <p className="fbt-warn">No matching plays. Try a longer period or a different field position.</p>}
      </div>
      <div className="fbt-notes">
        <p>Dropbacks include sacks and scrambles. “1st / TD” counts a first down or an offensive touchdown. “EPA &gt; 0” means the play increased expected points. A dash means no observations.</p>
        <p>Historical NFL context only. Check your team’s film before changing a call. Personnel, score and opponent can change the split. These averages cannot predict a youth, school or college defense.</p>
        <details>
          <summary>How the sample was built</summary>
          <p>Regular season and playoff runs and passes with a valid situation and outcome. Excludes penalties, kneels, spikes, two-point attempts and incomplete records. Fourth down omits kicks and punts. Field position is measured from the offense’s goal line.</p>
          <p>Three completed games are missing from the play files. The gaps are Baltimore at St. Louis in 1999, and San Diego at Kansas City and Buffalo at Miami in 2000. No plays were estimated for them.</p>
          <p>Rates use pooled play counts. Each outcome rate uses only the plays in its own row. Yards per play includes losses. The 30-play flag is a review reminder, not a statistical test.</p>
        </details>
        <p>Source · <a href={sample.source} target="_blank" rel="noreferrer">nflverse via nflfastR</a> · <a href={sample.license} target="_blank" rel="noreferrer">CC BY 4.0</a> · Filtered and grouped by Coach Core.</p>
      </div>
    </section>
  );
}
