import {customRunJobs,customRunProblem,isCustomRun} from '../../../football-core/customRun';
import {inspectPlayV4} from '../../../football-core/checksV4';
import { fiveStudyNames } from '../../../football-core/fiveStudy';
import {gapKind,gapJobs,gapProblem} from '../../../football-core/gapPlays';
import { motionPaths } from '../../../football-core/preSnapPath';
import { movementCue } from './preSnapCue';
import type { PlayDocV4 } from '../../../football-core';
import { describeJob } from '../../../football-core/playEditsV4';
import { resolveRehearsal, type ZoneReview } from '../../../football-core/zoneRehearsal';
import { LINE_SLOTS } from '../../../football-core/model';
import { protectionReview } from '../../../football-core/protection';

export function usesPassSheet(play:PlayDocV4) {
  return play.concept?.id==='custom-pass@1'||!!fiveStudyNames(play) || ['concept-dagger','scissors','double-post','dragon-over'].includes(play.concept?.id??'');
}

// Assignment tables share the same reviewed projection. A recorded read is
// never displayed as a player job without checking the whole play.
export function coachingRows(play: PlayDocV4, zone?: ZoneReview) {
  if(play.concept?.id==='counter-gt@1'){
    const rep=resolveRehearsal(play);
    return play.players.map(p=>{
      const j=rep.jobs[p.id];
      return {id:p.id,label:p.label&&p.label!==p.role?p.role+' · '+p.label:p.role,
        primary:!!j,open:!j,text:j?j.title:rep.warnings[0]};
    });
  }
  const movements = motionPaths(play);
  const protection = protectionReview(play);
  const gap=gapKind(play);
  const gapSheet=isCustomRun(play)&&!customRunProblem(play)?customRunJobs(play):
    gap&&!gapProblem(play,gap)?gapJobs(play,gap):undefined;
  const custom=play.concept?.id==='custom-pass@1'?inspectPlayV4(play).qb:undefined;
  // A confirmed coach progression replaces the installed read, but the concept stays.
  const showPassQb = usesPassSheet(play);
  const film = !custom && (play.installPolicy || showPassQb) ? resolveRehearsal(play) : undefined;
  const useFilm = film && (film.zone || film.pass);
  return play.players.map(p => {
    const label = p.label && p.label !== p.role ? p.role + ' · ' + p.label : p.role;
    if(custom&&p.role==='QB'){
      const ready=custom.kind==='coach';
      const text=ready?'QB order · '+custom.orderedIds.map(id=>play.players.find(r=>r.id===id)?.role).join(' → ')+' · Hold if covered.':'Confirm the QB order.';
      return {id:p.id,label,text,open:!ready,primary:true};
    }
    const move = movements.find(m => m.playerId === p.id);
    const raw = play.assignments.filter(a => a.playerId === p.id && a.kind !== 'read' && (!move || a.kind !== 'motion'));
    const open = zone?.openJobs[p.id];
    const filmJob = useFilm && (play.installPolicy || p.role==='QB') ? film.jobs[p.id] : undefined;
    const resolved = gapSheet?.[p.id] ?? filmJob ?? zone?.jobs[p.id] ?? protection?.jobs[p.id];
    const saved = raw.map(a => describeJob(play, a)).join('; ');
    const paused = protection && !protection.valid && raw.some(a => a.kind === 'protect');
    const job = gapSheet?.[p.id] ? gapSheet[p.id].title+' · '+gapSheet[p.id].detail : paused ? protection.title : open ? open.title + (saved ? ' · recorded ' + saved : '') :
      filmJob && (p.role==='RB' || (p.role==='QB' && showPassQb) || (film?.pass && ['X','H','Y','Z','TE'].includes(p.role))) ?
        filmJob.title+' · '+filmJob.detail : resolved ? resolved.title : saved;
    const text = move ? [movementCue(move), job].filter(Boolean).join(' ') : job;
    return { id: p.id, label, text, open: !!open || !!paused, primary: !!(open || resolved || raw.some(a => a.kind !== 'motion')) };
  });
}

export function protectionGaps(play: PlayDocV4) {
  return LINE_SLOTS.filter(role => {
    const player = play.players.find(p => p.role === role);
    return !player || !play.assignments.some(a => a.playerId === player.id &&
      a.kind === 'protect' && a.rule !== 'unspecified');
  });
}
