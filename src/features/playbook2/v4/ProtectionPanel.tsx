import React, { useState } from 'react';
import { ShieldCheck, TriangleAlert } from 'lucide-react';
import { LINE_SLOTS } from '../../../football-core/model';
import type { PlayDocV4 } from '../../../football-core/playDocumentV4';
import {
  applyProtection, canApplyProtection, clearProtection, pointOptions, protectionReview, type ProtectionCall,
} from '../../../football-core/protection';
import './protection.css';

type Props = {
  play: PlayDocV4;
  onChange: (next: PlayDocV4) => void;
  selected?: string;
  onSelect?: (id: string) => void;
};

export function ProtectionPanel({ play, onChange, selected, onSelect }: Props) {
  const [pending, setPending] = useState<{ original: PlayDocV4; call: ProtectionCall }>();
  const current = protectionReview(play);
  if (!play.defense && !current) return (
    <section aria-label="Pass protection" className="qb-panel pro-call">
      <h3>Pass protection</h3><p>Add a defensive look to set the protection.</p>
    </section>
  );
  const call = (pending?.original === play ? pending.call : play.protection) ??
    { kind: 'half-slide', side: play.formation.strength };
  const choose = (next: ProtectionCall) => setPending({ original: play, call: next });
  const points = pointOptions(play);
  const five = call.kind === 'big-on-big';
  const conflict = canApplyProtection(play, call);
  const next = conflict ? play : applyProtection(play, call);
  const preview = next !== play;
  const shown = conflict ? undefined : preview ? protectionReview(next) : current;
  const selectedJob = selected && shown?.jobs[selected];
  const alert = !!(conflict || shown?.freeIds.length || (current && !current.valid));
  const replaceBack = five && play.assignments.some(a => a.kind === 'protect' &&
    play.players.some(p => p.role === 'RB' && p.id === a.playerId));
  const apply = (doc: PlayDocV4) => {
    setPending(undefined);
    onChange(doc);
  };

  return <section className="qb-panel pro-call" aria-label="Pass protection" data-review={alert}>
    <div className="qb-summary">
      {alert ? <TriangleAlert aria-hidden size={19}/> : <ShieldCheck aria-hidden size={19}/>}
      <div>
        <h3>Pass protection</h3>
        <p>{current?.title ?? 'Choose a call against the front on the field.'}</p>
      </div>
      {current && <button className="pb2-btn" type="button" onClick={() => apply(clearProtection(play))}>Clear protection</button>}
    </div>
    {current && !current.valid && <p className="pro-warning">{current.warnings[0]}</p>}
    <div className="pro-settings">
      <label>Protection call
        <select aria-label="Protection call" className="pb2-select" value={call.kind} onChange={e => {
          const kind = e.target.value as ProtectionCall['kind'];
          choose(kind === 'big-on-big' ? { kind, side: call.side, pointId: points[0]?.id } : { kind, side: call.side });
        }}>
          <option value="half-slide">Half slide · 6</option>
          <option value="full-slide">Full slide · 6</option>
          <option value="big-on-big">Big on big · 5</option>
        </select>
      </label>
      {five ? <label>Point linebacker
        <select aria-label="Point linebacker" className="pb2-select" value={call.pointId ?? ''} onChange={e => choose({ ...call, pointId: e.target.value })}>
          {!points.some(p => p.id === call.pointId) && <option value="">Choose an inside LB</option>}
          {points.map(d => <option key={d.id} value={d.id}>{d.role}</option>)}
        </select>
      </label> : <label>Slide direction
        <select aria-label="Slide direction" className="pb2-select" value={call.side} onChange={e => choose({ ...call, side: e.target.value as ProtectionCall['side'] })}>
          <option value="left">Left</option>
          <option value="right">Right</option>
        </select>
      </label>}
      <button className="pb2-btn pb2-primary" type="button" disabled={!preview} onClick={() => apply(next)}>Apply protection</button>
    </div>
    <div aria-live="polite">
      {preview && shown && <p className="pro-preview">Preview · {shown.title}</p>}
      {preview && replaceBack && <p className="pro-warning">Applying five will remove the RB protection job.</p>}
      {conflict && conflict !== current?.warnings[0] && <p className="pro-warning">{conflict}</p>}
      {shown?.warnings.map(w => <p key={w} className="pro-warning">{w}</p>)}
    </div>
    {shown?.valid && <>
      <div className="pro-front">
        {[...LINE_SLOTS, 'RB'].map(role => {
          const player = play.players.find(p => p.role === role);
          const job = player && shown.jobs[player.id];
          if (!job || !player) return null;
          const tile = <><b>{role}</b>{job.title}</>;
          return !preview && onSelect
            ? <button key={player.id} type="button" aria-label={role + ' · ' + job.title}
              aria-pressed={selected === player.id} onClick={() => onSelect(player.id)}>{tile}</button>
            : <div key={player.id}>{tile}</div>;
        })}
      </div>
      {selectedJob && !preview && <p className="pro-detail">{selectedJob.detail}</p>}
      <p className="pro-note">Assumes straight rush lanes. Recheck stunts and late pressure.</p>
    </>}
  </section>;
}
