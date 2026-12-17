import React, {useState,useMemo} from 'react';
import {createRoot} from 'react-dom/client';
import {ArrowUp, FlipHorizontal2, Printer, RotateCcw, Route, TriangleAlert, MousePointer2} from 'lucide-react';
import '../../../src/features/playbook2/theme.css';
import '../../../src/features/playbook2/v4/playbook4.css';
import {FieldSheetV4} from '../../../src/features/playbook2/v4/FieldSheetV4';
import {PlayCard} from '../../../src/features/playbook2/v4/PlayCard';
import {QuarterbackPanel} from '../../../src/features/playbook2/v4/QuarterbackPanel';
import {coachingRows} from '../../../src/features/playbook2/v4/coachingSheet';
import {confirmProgression,inspectPlayV4} from '../../../src/football-core/checksV4';
import {newZoneRehearsal,resolveRehearsal,setZoneRelease} from '../../../src/football-core/zoneRehearsal';
import {
  ROUTES, assignRoute, setBall, flipPlay, setDefense, createPlayDocV4, routeOf,
  renamePlay, isLineSlot, type PlayDocV4, type RouteId
} from '../../../src/football-core';
import {installPass,PASS_INSTALLS} from '../../../src/football-core/passInstall';
import {applyProtection} from '../../../src/football-core/protection';
import {setHot,setRotation,togglePressure} from '../../../src/football-core/pressure';
import {OffensePanel} from '../../../src/features/playbook2/v4/OffensePanel';
import {PlaybackBar} from '../../../src/features/playbook2/v4/PlaybackBar';
import {SPREAD_FORMATIONS} from '../../../src/football-core/content/formations.spread';

const scenarios = {pass: 'Doubles', trips:'Trips', strong:'Strong zone', weak:'Weak zone'};
type Mode = keyof typeof scenarios;
function sample(mode:Mode) {
  if (mode==='weak') return newZoneRehearsal('offline', 'weak');
  if (mode==='strong') return setZoneRelease(newZoneRehearsal('offline'),'d2','p3','d6');
  const formation=SPREAD_FORMATIONS.find(f=>f.id===(mode==='trips'?'trips-right':'doubles'))!;
  const play=installPass(setDefense(createPlayDocV4('offline',formation),mode==='trips'?'cover-3':'cover-2'),
    mode==='trips'?'flood':'slant-flat');
  const pass=applyProtection(play,{kind:mode==='trips'?'full-slide':'half-slide',side:'right'});
  if(mode==='trips') return pass;
  return setHot(togglePressure(setRotation(pass,'cover-3'),'d5'),'d5','p11');
}
function Preview() {
  const [mode,setMode] = useState<Mode>('pass');
  const [play,commit] = useState(()=>sample('pass'));
  const [time,seek]=useState<number|null>(null);
  const [selected,select] = useState<string|undefined>('p11');
  const model=useMemo(()=>resolveRehearsal(play),[play]);
  const frame=time===null ? undefined : model.sample(time);
  const setPlay=(p:PlayDocV4)=>{
    seek(null);
    const title=PASS_INSTALLS.find(c=>c.id===p.install?.id)?.name;
    commit(title ? renamePlay(p,title) : p);
  };
  const {qb,zone,findings,protection} = inspectPlayV4(play);
  const rows = coachingRows(play,zone);
  const chosen = rows.find(r=>r.id===selected);
  const job = selected && (zone?.openJobs[selected] ?? model.jobs[selected]);
  const skill = play.players.filter(p=>routeOf(play,p.id)).sort((a,b)=>a.at.x-b.at.x);
  const front = play.players.filter(p=>isLineSlot(p.role)).sort((a,b)=>a.at.x-b.at.x);
  const backs = play.players.filter(p=>p.role==='QB'||p.role==='RB');
  const warnings = new Set(zone?.warnings || []);
  for (const finding of findings) if (finding.code!=='qb.review' && finding.message!==qb.reason) warnings.add(finding.message);
  const go = (doc:PlayDocV4)=>skill.every(p=>routeOf(doc,p.id)?.template?.routeId==='go');
  const change = (doc:PlayDocV4,id?:string)=>{
    setPlay(renamePlay(doc,go(doc)?'Four Go routes':inspectPlayV4(doc).qb.kind==='smash'?'Smash':'Custom routes'));
    select(id);
  };
  const open = (next:Mode)=>{
    const doc=sample(next);
    setPlay(doc);
    setMode(next);
    const z=inspectPlayV4(doc).zone;
    select(z ? Object.keys(z.openJobs)[0] ?? doc.players.find(p=>p.role==='C')?.id : doc.hot?.playerId);
  };
  return <div className="pb2 pb4 sample">
    <style>{style}</style>
    <div className="screen">
      <header><div className="wrap row">
        <h1 className="brand"><Route size={26} strokeWidth={2.5}/>Coach Core</h1>
        <span className="tag">Offensive system</span>
        <button className="action print" onClick={()=>window.print()} aria-label="Print card"><Printer size={16}/><span>Print card</span></button>
      </div></header>
      <main className="wrap">
        <div className="row tools">
          <nav aria-label="Sample plays">{(Object.keys(scenarios) as Mode[]).map(k=>
            <button key={k} aria-pressed={mode===k} onClick={()=>{if(k!==mode)open(k)}}>{scenarios[k]}</button>)}</nav>
          <div className="row commands">
            <button className="action flip" onClick={()=>setPlay(flipPlay(play))}><FlipHorizontal2 size={17}/>Flip play</button>
            <button className="action" onClick={()=>open(mode)}><RotateCcw size={15}/>Reset</button>
          </div>
        </div>
        <div className="desk">
          <section className="paper field" aria-label="Play diagram">
            <div className="row title">
              <div><h2>{play.name}</h2>
                <p>{play.formation.name} · {play.formation.strength} strength · 4–3 Over</p></div>
              <label className="hash">Ball hash
                <select aria-label="Ball hash" value={play.ball.hash} onChange={e=>setPlay(setBall(play,e.target.value as PlayDocV4['ball']['hash']))}>
                  <option value="left">Left</option><option value="middle">Middle</option><option value="right">Right</option>
                </select>
              </label>
            </div>
            <FieldSheetV4 play={play} selected={selected} onSelect={select} readOrder={qb.orderedIds} zone={zone} positions={frame?.positions} ball={frame?.ball}/>
            <PlaybackBar timeline={model} time={time} onTime={seek} run={!!zone}/>
            {!!zone && <div className="moments">{model.events.map(e=><button key={e.label} type="button"
              aria-pressed={time===e.t} onClick={()=>seek(e.t)}>{e.label}</button>)}</div>}
            {time!==null && zone && <p>{[...model.events].reverse().find(e=>e.t<=time)?.detail}</p>}
            <div className="inspect" aria-live="polite">{chosen ?
              <><strong>{chosen.label} · {job ? job.title : chosen.text || (chosen.label==='QB' ? (qb.kind==='review'?'Review required':'See quarterback read'):'Assignment open')}</strong>
                {job && job.title!==job.detail && <p>{job.detail}</p>}</>:
              <div className="row"><MousePointer2 size={17}/>Select an offensive player to inspect the assignment.</div>}
            </div>
          </section>
          <aside>
            <OffensePanel key={mode} play={play} onChange={setPlay} selected={selected} onSelect={select} initial={zone?'Climbs':'Routes'}/>
            {!zone ? <>
              <QuarterbackPanel play={play} qb={qb} onConfirm={ids=>setPlay(confirmProgression(play,ids))}/>
              <section className="paper menu">
                <div className="row">
                  <h2>Receiver routes</h2>
                  <button className="action go" disabled={go(play)} onClick={()=>change(skill.reduce((doc,p)=>assignRoute(doc,p.id,'go'),play))}><ArrowUp size={15}/>All routes to Go</button>
                </div>
                <div className="choices">{skill.map(p=><label key={p.id} data-active={selected===p.id}>
                  <b>{p.role}</b>
                  <select aria-label={p.role+' route'} value={routeOf(play,p.id)?.template?.routeId}
                    onFocus={()=>select(p.id)} onChange={e=>change(assignRoute(play,p.id,e.target.value as RouteId),p.id)}>
                    {Object.entries(ROUTES).map(([id,r])=><option key={id} value={id}>{r.name}</option>)}
                  </select>
                </label>)}</div>
              </section>
            </>:<section className="paper menu">
              <h2>Blocking assignments</h2>
              <p className="explain">Unreviewed draft. Select a lineman to check his job against this front.</p>
              <div className="jobs">{[...front,...backs].map(p=>{
                const task=zone.openJobs[p.id] ?? zone.jobs[p.id];
                return <button key={p.id} aria-pressed={selected===p.id} aria-label={'Inspect '+p.role} data-open={!!zone.openJobs[p.id]} onClick={()=>select(p.id)}>
                  <b>{p.role}</b><span>{task?.title || 'Assignment open'}</span>{zone.openJobs[p.id] && <TriangleAlert size={16}/>}
                </button>
              })}</div>
            </section>}
            {warnings.size>0 && <section className="paper review" aria-live="polite">
              <h2 className="row"><TriangleAlert size={17}/>Coach review</h2>
              <ul>{[...warnings].map(message=><li key={message}>{message}</li>)}</ul>
            </section>}
          </aside>
        </div>
        <footer>Offline staff examples · Each formation starts with a sample call. Switching examples or reloading clears changes.</footer>
      </main>
    </div>
    <div className="pb4-print"><PlayCard play={play} teamName="Coach Core sample" draft/></div>
  </div>;
}
const style=`
body {margin:0}
@media screen {
  .sample.pb2 {min-height:100vh;overflow-x:visible;border-radius:0;background:#edf2f7}
  .screen {font-size:14px;line-height:1.45;color:#182d45}
  .screen :is(h1,h2) {margin:0;line-height:1.22;font-size:18px;letter-spacing:-.4px}
  .screen p {margin-bottom:0}
  .screen button,.screen select {cursor:pointer;font-family:inherit}
  .screen :is(button,select):focus-visible {outline:3px solid #399bff;outline-offset:3px}
  .screen button:disabled {cursor:default;opacity:.6}
  .screen .wrap {width:min(1210px,94%);margin:auto}
  .screen .row,.action,.brand,.choices label,.jobs button,.hash {display:flex;align-items:center;gap:9px}
  .screen header {background:#0d2744;color:#fff}
  .screen header .row {min-height:64px;gap:20px}
  .screen .brand {font-family:var(--pb-font-display);text-transform:uppercase;letter-spacing:.055em;font-weight:400;font-size:24px}
  .brand svg {color:var(--pb-signal)}
  .tag {color:#bbd1e6;border-left:1px solid #47647e;padding-left:18px;font-size:13px}
  .action,.screen nav button,.jobs button,.screen select {font-size:14px;font-weight:600;background:white;color:#173957;border:1px solid #cdd9e5;border-radius:8px;padding:0 14px;min-height:41px}
  .action:not(:disabled):hover,.jobs button:hover,.screen nav button[aria-pressed=false]:hover {background:#e2ecf7}
  .screen .print {margin-left:auto;background:#1f3e60;color:white;border-color:#47647e;min-height:35px}
  .screen .print:hover:not(:disabled),.screen .flip:hover:not(:disabled) {background:#295682}
  .screen .tools {margin:20px 0;justify-content:space-between;flex-wrap:wrap}
  .screen nav {display:flex;gap:4px;padding:4px;border:1px solid #d4dee8;border-radius:11px;background:white}
  .screen nav button {border:0;background:transparent;min-height:35px}
  .screen nav [aria-pressed=true],.screen .flip {background:#123b6d;color:white;border-color:#123b6d}
  .screen .desk {display:grid;grid-template-columns:minmax(0,1.51fr) minmax(0,1fr);gap:18px;align-items:start}
  .paper {background:white;border:1px solid #d8e0e9;border-radius:14px;box-shadow:0 3px 8px #152d4f08;padding:18px}
  .field {padding:14px}
  .field .title {justify-content:space-between;padding:3px 4px 14px}
  .field h2 {font-size:23px}
  .field p,.explain {margin:4px 0 0;color:#53677c;font-size:13px}
  .field .pb2-sheet {box-shadow:none;touch-action:pan-y}
  .hash {font-size:13px;font-weight:600}
  .hash select {padding:0 7px;min-height:36px}
  .inspect {padding:14px 4px 2px;font-size:14px}
  .inspect .row {color:#465e78}
  .inspect svg {flex-shrink:0}
  .screen aside {display:grid;gap:14px;grid-template-columns:minmax(0,1fr)}
  .menu .row {justify-content:space-between;flex-wrap:wrap}
  .screen .go {background:#ffdfbf;color:#722d04;border-color:#ffc38c;font-size:13px;gap:6px;min-height:35px;padding:0 10px}
  .screen .go:hover:not(:disabled) {background:#ffcca2}
  .choices {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));margin-top:14px;gap:10px 16px}
  .choices b,.jobs b {display:grid;place-items:center;background:#e7eff9;color:#123b6d;width:30px;height:30px;border-radius:50%;flex-shrink:0}
  .choices select {width:100%;min-width:0;padding:0 5px}
  .choices [data-active=true] b,.jobs [aria-pressed=true] b {background:var(--pb-signal);color:#251d16}
  .screen .qb-panel {margin:0;padding:17px;border-radius:12px;font-size:14px}
  .screen .qb-summary>div {flex-basis:75%}
  .screen .qb-summary p {margin:4px 0 0}
  .screen .qb-confirm p {margin-top:0}
  .screen .qb-lines {grid-template-columns:1fr}
  .screen .qb-targets {grid-template-columns:repeat(2,minmax(0,1fr))}
  .screen .qb-actions strong {flex-basis:100%}
  .jobs {margin-top:12px;display:grid;gap:5px}
  .jobs button {text-align:left;padding:6px 12px;justify-content:flex-start}
  .jobs button[data-open=true] {background:#fff1e2;color:#923a06}
  .jobs button[aria-pressed=true] {outline:2px solid #123b6d;outline-offset:-2px}
  .jobs button[aria-pressed=true]:focus-visible {box-shadow:0 0 0 3px #399bff}
  .review {background:#fffbf2;color:#703b08;border-color:#f3d59e}
  .review h2 {font-size:16px}
  .review ul {padding-left:20px;margin:9px 0 0;font-size:13px}
  .review li+li {margin-top:6px}
  .screen footer {padding:17px 2px 24px;color:#53677c;font-size:13px}
  .sample .oc-panel {margin:0;box-shadow:0 3px 8px #152d4f08;border-radius:14px}
  .sample .oc-panel .qb-panel {padding:0;border:none}
  .sample .oc-body .cc-climb {padding:0;border:none}
  .sample .screen .field .pb4-playback{margin:10px 0 0;background:none;box-shadow:none;padding:0;flex-wrap:wrap}
  .sample .pb4-playback input {min-width:5rem;accent-color:#154477}
  .screen .moments {display:flex;gap:4px;flex-wrap:wrap;margin-top:10px}
  .moments button {padding:6px 9px;border-radius:7px;color:#173957;background:white;border:1px solid #cdd9e5;font-weight:600}
  .moments button[aria-pressed=true] {background:#173957;color:white}
  .sample .screen .desk {grid-template-columns:minmax(0,1.36fr) minmax(0,1fr)}
  @media(min-width:891px) and (min-height:850px){.screen .field{position:sticky;top:10px}}
  @media(max-width:890px) {
    .sample .screen .desk {grid-template-columns:minmax(0,1fr);gap:12px}
    .screen .wrap {max-width:665px}
    .screen nav {flex:1 1 100%}
    .screen nav button {flex:1;padding:4px}
    .screen .tools {margin:12px 0}
    .commands {margin-left:auto}
  }
  @media(max-width:550px) {
    .screen .brand {font-size:18px;gap:5px}
    .brand svg {width:20px}
    .screen header .row {gap:10px;min-height:52px}
    .tag {padding-left:9px;font-size:11px}
    .screen .print {padding:0 10px}
    .print span {display:none}
    .screen nav button {font-size:12px;line-height:1.25}
    .screen nav {gap:1px}
    .screen nav button {padding:2px}
    .screen .tools {gap:6px}
    .screen .commands button {min-height:35px}
    .screen .commands {width:100%}
    .commands button {flex:1;justify-content:center}
    .field {padding:8px}
    .field h2 {font-size:17px}
    .field p,.inspect {font-size:12px}
    .field .title {padding-bottom:9px}
    .hash {flex-direction:column;align-items:flex-start;gap:2px;font-size:11px}
    .hash select {min-height:32px}
    .paper:not(.field),.screen .qb-panel {padding:13px}
    .menu h2 {font-size:16px}
    .choices {gap:8px 10px}
    .choices label {gap:5px}
    .screen .qb-summary>div {flex-basis:70%}
    .screen .qb-targets button {padding:6px}
  }
  @media(max-width:365px) {
    .choices,.screen .qb-targets {grid-template-columns:1fr}
  }
}`;
createRoot(document.getElementById('root')!).render(<Preview/>);
