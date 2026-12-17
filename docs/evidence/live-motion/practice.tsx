import React, { useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowRight, FlipHorizontal2 } from 'lucide-react';
import '../../../src/features/playbook2/theme.css';
import '../../../src/features/playbook2/v4/playbook4.css';
import PairStudio from '../../../src/features/playbook2/v4/PairStudio';
import { RehearsalDialog } from '../../../src/features/playbook2/v4/RehearsalDialog';
import { newZoneRehearsal, setZoneRelease } from '../../../src/football-core/zoneRehearsal';
import { flipPlay, setDefense } from '../../../src/football-core/playEditsV4';
import { installPass } from '../../../src/football-core/passInstall';
import { createPlayDocV4 } from '../../../src/football-core/playDocumentV4';
import { SPREAD_FORMATIONS } from '../../../src/football-core/content/formations.spread';
import '../live-athletes/live.css';

const run = newZoneRehearsal('offline');
const doubles = SPREAD_FORMATIONS.find(f => f.id === 'doubles')!;
const route = installPass(setDefense(createPlayDocV4('offline', doubles, 'Curl-flat'), 'cover-3'), 'curl-flat');
const climb = setZoneRelease(run,'d2','p3','d6');
const reps = [
  { label: 'Quarterback', cue: 'Receive the snap', play: run, role: 'QB', camera: 'player', time: .3 },
  { label: 'Handoff', cue: 'Watch the exchange', play: run, role: 'RB', camera: 'exchange', time: .77 },
  { label: 'Right guard', cue: 'Watch the double team', play: run, role: 'RG', camera: 'line', time: .66 },
  { label: 'Center release', cue: 'Follow the climb to MIKE', play: climb, role: 'C', camera: 'line', time: 1.12 },
  { label: 'Receiver', cue: 'Watch the curl break', play: route, role: 'X', camera: 'player', time: 1.91 },
  { label: 'Open stride', cue: 'Follow the heel recovery', play: route, role: 'X', camera: 'feet', time: .606 },
  { label: 'Footwork', cue: 'Step between plants', play: run, role: 'RB', camera: 'feet', time: .42 },
] as const;

declare const PAIR_STUDY:boolean;
function Practice() {
  const [paired,showPairs]=useState(typeof PAIR_STUDY!=='undefined' && PAIR_STUDY);
  const [index, choose] = useState(0);
  const [flipped, flip] = useState(false);
  const [open, show] = useState(true);
  const chosen = useRef<HTMLButtonElement>(null);
  const rep = reps[index];
  const player = rep.play.players.find(p => p.role === rep.role)!;
  const play = flipped ? flipPlay(rep.play) : rep.play;
  useLayoutEffect(() => { if (!open) chosen.current?.focus(); }, [open]);

  if(paired) return <PairStudio label="Choose rep" onClose={()=>{showPairs(false);show(false);}}/>;
  return open ? <RehearsalDialog cinema initialFit={rep.play !== route} play={play} context={flipped ? 'Offline · Flipped' : 'Offline practice'}
    initialCamera={rep.camera} initialTime={rep.time} initialPlayer={player.id}
    menuLabel="Choose rep" onClose={() => show(false)} /> :
    <main className="practice">
      <header><strong>Coach Core</strong>Offline practice</header>
      <div className="choose"><h1>Choose a rep</h1>
        <button type="button" aria-pressed={flipped} onClick={() => flip(!flipped)}>
          <FlipHorizontal2 size={18} aria-hidden />Flip play
        </button>
      </div>
      <button type="button" className="rep" onClick={()=>showPairs(true)}><strong>Paired motion</strong><span>Catch, tackle, block and handoff</span><ArrowRight aria-hidden size={20}/></button>
      {reps.map((r, i) => <button type="button" className="rep" key={r.label} ref={i === index ? chosen : null}
        onClick={() => { choose(i); show(true); }}>
        <strong>{flipped && r.role === 'RG' ? 'Left guard' : r.label}</strong>
        <span>{r.cue}</span><ArrowRight aria-hidden size={20}/>
      </button>)}
      <p>Use Film reference to jump to the movement cue. Each rep opens paused at quarter speed. Turn off Illustrative fit to hold the defense in place on Inside Zone.</p>
    </main>;
}

createRoot(document.getElementById('root')!).render(<Practice />);
