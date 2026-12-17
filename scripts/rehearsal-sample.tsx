// Private demonstration. Only synthetic inputs, no application providers or credentials.
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { RehearsalDialog } from '../src/features/playbook2/v4/RehearsalDialog';
import { newZoneRehearsal } from '../src/football-core/zoneRehearsal';
import { createPlayDocV4 } from '../src/football-core/playDocumentV4';
import { assignRoute, setAlignmentAxis, setDefense } from '../src/football-core/playEditsV4';
import { SPREAD_FORMATIONS } from '../src/football-core/content/formations.spread';
import '../src/features/playbook2/theme.css';

const regular = newZoneRehearsal('synthetic', 'strong');
const weak = newZoneRehearsal('synthetic', 'weak');
const guard = regular.players.find(p => p.role === 'RG')!;
const changed = { ...setAlignmentAxis(regular, guard.id, 'x', 3), revision: 2 };
const empty = createPlayDocV4('synthetic', SPREAD_FORMATIONS.find(f => f.id === 'doubles')!, 'Doubles · Slot adjustment');
const y = empty.players.find(p => p.role === 'Y')!.id;
const x = empty.players.find(p => p.role === 'X')!.id;
const z = empty.players.find(p => p.role === 'Z')!.id;
const pass = assignRoute(assignRoute(assignRoute(setDefense(empty, 'cover-3'), x, 'go'), z, 'hitch'), y, 'corner');
const adjusted = { ...assignRoute(pass, y, 'slant'), revision: 2 };
const samples = [
  { play: regular, newer: undefined, title: 'Strong side', detail: 'Play the four-angle walkthrough, then pause to mark a coaching frame.' },
  { play: weak, newer: undefined, title: 'Weak side', detail: 'Spot the unresolved block and decide who owns the back side.' },
  { play: regular, newer: changed, title: 'Move the guard', detail: 'Check who else has to adjust when the right guard lines up wider.' },
  { play: pass, newer: adjusted, title: 'Change a route', detail: 'Compare a slot corner with a slant on the same practice clock.' },
];
function Sample() {
  const [index, choose] = useState<number | null>(0);
  const active = index === null ? undefined : samples[index];
  return <div className="pb2 sample">
    {active ? <RehearsalDialog cinema={index === 0} initialTime={index === 0 ? .8 : undefined} play={active.play} newer={active.newer}
      context={active.newer ? 'Practice · Rev 1' : 'Offline sample · Rev 1'} onClose={() => choose(null)} menuLabel="Examples" />
    : <section className="sample-menu">
      <b>COACH CORE</b>
      <h1>Rehearse the next rep</h1>
      <p>Choose a sample to inspect assignments and compare changes in 2D or 3D.</p>
      <div>{samples.map((s, n) => <button key={s.title} type="button" onClick={() => choose(n)}>
        <em>{n < 2 ? 'INSIDE ZONE' : 'COMPARE REVISIONS'}</em>
        <strong>{s.title}</strong>
        {s.detail}
      </button>)}</div>
      <p>Private preview · Synthetic plays only · Unreviewed examples · Local exports only</p>
    </section>}
  </div>;
}
createRoot(document.getElementById('root')!).render(<Sample />);
