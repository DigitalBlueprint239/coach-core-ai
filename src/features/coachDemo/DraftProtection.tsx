import React, { useLayoutEffect, useRef, useState } from 'react';
import { isGame } from '../../football-core/callRules';
import { inspectPlayV4 } from '../../football-core/checksV4';
import { resolveStaffPlay } from '../../football-core/installCheck';
import { LINE_SLOTS } from '../../football-core/model';
import type { PlayDocV4 } from '../../football-core/playDocumentV4';
import { applyProtection, canApplyProtection, protectionReview, type ProtectionCall, type ProtectionReview } from '../../football-core/protection';
import { slantPlan } from '../../football-core/slantPolicy';
import { useInstall } from '../playbook2/v4/useInstall';
import './draftProtection.css';

type Props = {
  play: PlayDocV4;
  edit: (change: (play: PlayDocV4) => PlayDocV4) => void;
  onPending?: (active: boolean) => void;
};

const slides: ProtectionCall[] = [
  {kind:'half-slide',side:'left'}, {kind:'half-slide',side:'right'},
  {kind:'full-slide',side:'left'}, {kind:'full-slide',side:'right'},
];
const label = (call?: ProtectionCall) => !call ? 'Choose a call' :
  call.kind === 'big-on-big' ? 'Big on big · 5' : (call.kind === 'full-slide' ? 'Full' : 'Half') + ' slide ' + call.side;
const same = (a: ProtectionCall, b?: ProtectionCall) => a.kind === b?.kind && a.side === b.side;

// Keep the protection on the actual install, including the post-stunt exchange.
// A gap, scan or help job without a named rusher is still an assignment.
function Pickups({play, current, next}: {play: PlayDocV4; current?: ProtectionReview; next?: ProtectionReview}) {
  const pickup = (id: string, review?: ProtectionReview) => {
    const job = review?.valid && review.jobs[id];
    if (!job) return 'Review';
    return play.defense?.defenders.find(d => d.id === job.targetId)?.role ?? job.title;
  };
  return <table aria-label="Protection assignments">
    <thead><tr><th scope="col">Blocker</th><th scope="col">Now</th>{next && <th scope="col">Preview</th>}</tr></thead>
    <tbody>{[...LINE_SLOTS, 'RB'].map(role => {
      const id = play.players.find(p => p.role === role)!.id;
      const before = pickup(id, current), after = pickup(id, next);
      return <tr key={role}>
        <th scope="row">{role}</th><td>{before}</td>
        {next && <td>{after === before ? after : <strong>{after}</strong>}</td>}
      </tr>;
    })}</tbody>
  </table>;
}

export function DraftProtection(props: Props) {
  const {play} = props;
  if (play.concept?.family === 'run' || !(play.protection || play.concept?.family === 'pass' || play.install)) return null;
  return <PassSlides {...props}/>;
}

function PassSlides({play, edit, onPending}: Props) {
  const panel = useRef<HTMLDetailsElement>(null);
  const {staff, projected, damaged} = useInstall(play);
  const [choice, choose] = useState<{original: PlayDocV4; projection: PlayDocV4; call: ProtectionCall}>();
  // A preview belongs to a single drawing and its staff decisions. Undo must
  // never resurrect an unapplied choice after a mirror or a change of look.
  const active = choice?.original === play && choice.projection === projected;
  if (choice && !active) choose(undefined);
  const call = active ? choice.call : undefined;
  useLayoutEffect(() => {
    if (!active) return;
    onPending?.(true);
    return () => onPending?.(false);
  }, [active, onPending]);

  const protection = projected.protection;
  const current = protectionReview(projected);
  const blocked = damaged ? 'Restore the Staff Rulebook before changing protection.' :
    protection?.kind === 'big-on-big' || play.protection?.kind === 'big-on-big'
      ? 'Five-man protection is set. Review the RB release in your play or Staff Rulebook before using six.'
      : canApplyProtection(play, slides[0]);
  const candidate = call && !blocked ? applyProtection(play, call) : play;
  const shown = candidate !== play ? resolveStaffPlay(candidate, staff) : projected;
  const mismatch = call && !same(call, shown.protection);
  const next = call && !mismatch && !blocked ? protectionReview(shown) : undefined;
  const review = call ? next : current;
  const warnings = review?.warnings ?? [];
  const reset = call && play.read.length > 0 && !candidate.read.length;
  const recheck = call && !reset && inspectPlayV4(shown).qb.kind === 'review';
  const canApply = next?.valid && !next.freeIds.length && candidate !== play;
  function close() {
    choose(undefined);
    if (panel.current) {
      panel.current.open = false;
      panel.current.querySelector('summary')?.focus();
    }
  }

  return <details className="draft-protection" ref={panel} onToggle={e => {
    if (!e.currentTarget.open) choose(undefined);
  }}>
    <summary>Pass protection · {label(protection)}</summary>
    {blocked ? <p>{blocked}</p> : <>
      <div className="draft-slides" role="group" aria-label="Six-man protection">
        {slides.map(option => <button key={label(option)} type="button" aria-pressed={same(option,call ?? protection)}
          onClick={() => choose(same(option,protection) ? undefined : {original:play,projection:projected,call:option})}>
          {label(option)}
        </button>)}
      </div>
      <div aria-live="polite">
        {call && <p><b>Preview · {label(call)}</b></p>}
        {mismatch ? <p className="draft-protection-alert">Your staff call sets {label(shown.protection)}. Review Protection and back in the Staff Rulebook.</p> : <>
          {review?.valid && <>
            <p>{shown.protection?.kind === 'full-slide'
              ? 'All five linemen slide. The back stays in.'
              : 'The center, guard and tackle slide together. The other guard and tackle start man-to-man.'}
              {isGame(shown.defense?.packageId) && ' Pickups shown after the exchange.'}</p>
            <Pickups play={shown} current={current} next={next}/>
            {slantPlan(shown)?.protection === 'six_man_half_slide_check_release' &&
              <p>The back can release only after a clear scan.</p>}
          </>}
          {warnings.map(w => <p key={w} className="draft-protection-alert">{w}</p>)}
          {canApply && call && play.hot && <p className="draft-protection-alert">Applying clears your hot answer. Recheck the free rusher.</p>}
          {canApply && reset && <p className="draft-protection-alert">Applying clears your QB order. Confirm the read again before teaching.</p>}
          {canApply && recheck && <p>Review the QB read before teaching.</p>}
        </>}
      </div>
      {call && <div className="draft-slides">
        <button type="button" className="draft-cta" disabled={!canApply} onClick={() => {
          if (!canApply) return;
          close();
          edit(p => p === play ? candidate : p);
        }}>Apply protection</button>
        <button type="button" aria-label="Cancel protection change" onClick={close}>Cancel</button>
      </div>}
    </>}
  </details>;
}
