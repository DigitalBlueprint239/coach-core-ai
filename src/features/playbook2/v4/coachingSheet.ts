import type { PlayDocV4 } from '../../../football-core';
import { describeJob } from '../../../football-core/playEditsV4';
import { resolveRehearsal, type ZoneReview } from '../../../football-core/zoneRehearsal';
import { LINE_SLOTS } from '../../../football-core/model';
import { protectionReview } from '../../../football-core/protection';

// Assignment tables share the same reviewed projection. A recorded read is
// never displayed as a player job without checking the whole play.
export function coachingRows(play: PlayDocV4, zone?: ZoneReview) {
  const protection = protectionReview(play);
  const film = play.installPolicy && resolveRehearsal(play);
  const useFilm = film && (film.zone || film.pass);
  return play.players.map(p => {
    const label = p.label && p.label !== p.role ? p.role + ' · ' + p.label : p.role;
    const raw = play.assignments.filter(a => a.playerId === p.id && a.kind !== 'read');
    const open = zone?.openJobs[p.id];
    const filmJob = useFilm ? film.jobs[p.id] : undefined;
    const resolved = filmJob ?? zone?.jobs[p.id] ?? protection?.jobs[p.id];
    const saved = raw.map(a => describeJob(play, a)).join('; ');
    const paused = protection && !protection.valid && raw.some(a => a.kind === 'protect');
    const text = paused ? protection.title : open ? open.title + (saved ? ' · recorded ' + saved : '') :
      filmJob && (p.role==='RB' || (film?.pass && ['X','H','Y','Z'].includes(p.role))) ?
        filmJob.title+' · '+filmJob.detail : resolved ? resolved.title : saved;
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
