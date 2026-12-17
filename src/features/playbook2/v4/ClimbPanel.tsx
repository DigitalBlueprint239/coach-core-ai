import React, { useState } from 'react';
import type { PlayDocV4 } from '../../../football-core/playDocumentV4';
import { canClimb, type ZoneCombo } from '../../../football-core/zoneCalls';
import { clearZoneRelease, setZoneRelease, zoneReview } from '../../../football-core/zoneRehearsal';
import './climb.css';

type Props = { play: PlayDocV4; onChange:(next:PlayDocV4)=>void };

function ComboChoice({play,pair,onChange}: Props & {pair: ZoneCombo}) {
  const { defender, players, release, linebackers } = pair;
  const [draft,setDraft] = useState<{play:PlayDocV4; playerId:string; linebackerId:string}>();
  // A pending edit belongs to the exact revision displayed. A new drawing,
  // Undo or flip cannot accidentally apply a half-finished selection.
  const pending = draft?.play === play ? draft : undefined;
  const playerId = pending?.playerId ?? release?.playerId ?? '';
  const linebackerId = pending?.linebackerId ?? release?.linebackerId ?? '';
  const changed = playerId !== release?.playerId || linebackerId !== release?.linebackerId;
  const enabled = changed && canClimb(play,pair,playerId,linebackerId);
  const who = players.find(p=>p.id === release?.playerId);
  const hold = players.find(p=>p.id === release?.partnerId);
  const lb = linebackers.find(d=>d.id === release?.linebackerId);
  const available = (id:string) => linebackers.filter(d=>canClimb(play,pair,id,d.id));
  const empty = !players.some(p=>available(p.id).length);
  return <fieldset className="cc-climb-pair">
    <legend>{players.map(p=>p.role).join(' + ')} · {defender.role}</legend>
    {who && hold && lb && <p className="cc-climb-call" role="status">{who.role} → {lb.role} · {hold.role} stays on {defender.role}</p>}
    {empty ? <p>No clear path to an available box linebacker. Review the front and other climb.</p> :
      <div className="cc-climb-controls">
        <label>Release
          <select aria-label={'Release from '+defender.role} value={playerId} onChange={e=>{
            const id = e.currentTarget.value;
            setDraft({play,playerId:id,linebackerId:available(id).some(d=>d.id===linebackerId) ? linebackerId : ''});
          }}>
            <option value="">Choose</option>
            {players.map(p=><option value={p.id} key={p.id} disabled={!available(p.id).length}>
              {p.role}{p.label && p.label!==p.role ? ' · '+p.label : ''}
            </option>)}
          </select>
        </label>
        <label>Linebacker
          <select aria-label={'Linebacker for '+defender.role} disabled={!playerId} value={linebackerId}
            onChange={e=>setDraft({play,playerId,linebackerId:e.currentTarget.value})}>
            <option value="">Choose</option>
            {available(playerId).map(d=><option value={d.id} key={d.id}>{d.role}</option>)}
          </select>
        </label>
        <button type="button" className="cc-climb-apply" disabled={!enabled} aria-label={'Set climb for '+defender.role}
          onClick={()=>onChange(setZoneRelease(play,defender.id,playerId,linebackerId))}>
          {release ? 'Update' : 'Set climb'}
        </button>
        {release && <button type="button" aria-label={'Clear climb for '+defender.role}
          onClick={()=>onChange(clearZoneRelease(play,defender.id))}>Clear</button>}
      </div>}
  </fieldset>;
}

export function ClimbPanel({play,onChange}: Props) {
  const review = zoneReview(play);
  if (!review?.combos.length && !play.releases?.length) return null;
  return <section className="cc-climb" aria-label="Second-level blocking">
    <h3>Second-level blocking</h3>
    {review?.combos.length ? <>
      <p>Choose who climbs once the down defender is secure. The partner stays. In live play, read linebacker flow before releasing.</p>
      {review.combos.map(pair=><ComboChoice key={pair.defender.id} pair={pair} play={play} onChange={onChange}/>)}
    </> : <>
      <p>Review the front and assignments before rehearsing these climbs.</p>
      <button type="button" onClick={()=>onChange(clearZoneRelease(play))}>Clear saved climbs</button>
    </>}
  </section>;
}
