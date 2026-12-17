import React, { useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowRight, FlipHorizontal2 } from 'lucide-react';
import '../../../src/features/playbook2/theme.css';
import '../../../src/features/playbook2/v4/playbook4.css';
import { RehearsalDialog } from '../../../src/features/playbook2/v4/RehearsalDialog';
import { newZoneRehearsal } from '../../../src/football-core/zoneRehearsal';
import { flipPlay, setDefense } from '../../../src/football-core/playEditsV4';
import { installPass } from '../../../src/football-core/passInstall';
import { createPlayDocV4 } from '../../../src/football-core/playDocumentV4';
import { SPREAD_FORMATIONS } from '../../../src/football-core/content/formations.spread';
import './live.css';

const run = newZoneRehearsal('offline');
const doubles = SPREAD_FORMATIONS.find(f => f.id === 'doubles')!;
const route = installPass(setDefense(createPlayDocV4('offline', doubles, 'Four verticals'), 'cover-3'), 'four-verticals');
const reps = [
  { label: 'Quarterback', cue: 'Receive the snap', play: run, role: 'QB', camera: 'player', time: .3 },
  { label: 'Handoff', cue: 'Watch the exchange', play: run, role: 'RB', camera: 'exchange', time: .77 },
  { label: 'Right guard', cue: 'Check pad level', play: run, role: 'RG', camera: 'player', time: .4 },
  { label: 'Receiver', cue: 'Track the vertical stem', play: route, role: 'X', camera: 'player', time: .54 },
  { label: 'Footwork', cue: 'Find the first plant', play: run, role: 'RB', camera: 'feet', time: .42 },
] as const;

function Practice() {
  const [index, choose] = useState(0);
  const [flipped, flip] = useState(false);
  const [open, show] = useState(true);
  const chosen = useRef<HTMLButtonElement>(null);
  const rep = reps[index];
  const player = rep.play.players.find(p => p.role === rep.role)!;
  const play = flipped ? flipPlay(rep.play) : rep.play;
  useLayoutEffect(() => { if (!open) chosen.current?.focus(); }, [open]);

  return open ? <RehearsalDialog cinema play={play} context={flipped ? 'Offline · Flipped' : 'Offline practice'}
    initialCamera={rep.camera} initialTime={rep.time} initialPlayer={player.id}
    menuLabel="Choose rep" onClose={() => show(false)} /> :
    <main className="practice">
      <header><strong>Coach Core</strong>Offline practice</header>
      <div className="choose"><h1>Choose a rep</h1>
        <button type="button" aria-pressed={flipped} onClick={() => flip(!flipped)}>
          <FlipHorizontal2 size={18} aria-hidden />Flip play
        </button>
      </div>
      {reps.map((r, i) => <button type="button" className="rep" key={r.label} ref={i === index ? chosen : null}
        onClick={() => { choose(i); show(true); }}>
        <strong>{flipped && r.role === 'RG' ? 'Left guard' : r.label}</strong>
        <span>{r.cue}</span><ArrowRight aria-hidden size={20}/>
      </button>)}
      <p>Each rep opens paused. Press Play or use the frame controls to study the movement.</p>
    </main>;
}

createRoot(document.getElementById('root')!).render(<Practice />);
