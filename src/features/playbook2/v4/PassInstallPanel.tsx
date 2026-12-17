import React, { useState } from 'react';
import { installPass, passOptions } from '../../../football-core/passInstall';
import type { PlayDocV4 } from '../../../football-core/playDocumentV4';
import { ROUTES } from '../../../football-core/routes';
import './passInstall.css';

type Props = { play: PlayDocV4; onChange: (next: PlayDocV4) => void };

export function PassInstallPanel({play, onChange}: Props) {
  const [selection, setSelection] = useState<{source:PlayDocV4; id:string}>();
  if (play.concept?.family === 'run') return null;
  const {choices, reason} = passOptions(play);
  const pending = selection?.source === play ? choices.find(o => o.call.id === selection.id) : undefined;
  const active = choices.find(o => o.call.id === play.install?.id);
  return <section className="cc-pass" aria-label="Passing concepts">
    <div className="cc-pass-line">
      <strong>Pass concept</strong>
      {choices.length > 0 && <select className="pb2-input" aria-label="Pass concept" value={pending?.call.id ?? ''}
        onChange={e => setSelection({source:play, id:e.currentTarget.value})}>
        <option value="">{active ? 'Change concept' : 'Choose routes'}</option>
        {choices.map(({call}) => <option key={call.id} value={call.id}>{call.name}</option>)}
      </select>}
    </div>
    {reason && <p>{reason}</p>}
    {pending && <div aria-live="polite">
      <ul>{pending.routes.map(({template}, i) => {
        const p = pending.receivers[i];
        return <li key={p.id}><b>{p.role}</b>
          <span>{ROUTES[template!.routeId].name}{template?.depth ? ' · ' + template.depth + ' yd' : ''}
            <small>{p.at.x > 0 ? 'Right' : 'Left'}</small>
          </span></li>;
      })}</ul>
      <p>Replace the four receiver routes and reset QB reads and hot calls. Keep the line and back assignments.</p>
      <div className="cc-pass-line">
        <button className="pb2-btn" type="button" onClick={() => setSelection(undefined)}>Cancel</button>
        <button className="pb2-btn cc-pass-apply" type="button" onClick={() => {
          setSelection(undefined);
          onChange(installPass(play,pending.call.id));
        }}>Apply routes</button>
      </div>
    </div>}
  </section>;
}
