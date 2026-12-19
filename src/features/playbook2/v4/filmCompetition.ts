import {puntRushPermission} from '../../../football-core/jurisdiction';
import {jurisdictionOptions} from '../../../football-core/profileEdits';
import type {PlayDocV4} from '../../../football-core/playDocumentV4';

type TeamCompetition = {id?:string; unavailable:boolean};

// A default for new drawings may restrict a classroom example, but it never
// rewrites an existing drawing or imports calls from a different rulebook.
export function filmCompetition(play:PlayDocV4, team:TeamCompetition) {
  const options = jurisdictionOptions(play);
  const profileId = play.ruleProfileId;
  const find = (id:string) => options.find(o => o.id === id);
  const current = find(profileId);
  const saved = team.id && find(team.id);
  const missing = !current || team.unavailable || (!!team.id && !saved);
  const mismatch = !!team.id && team.id !== profileId;
  const synthetic = profileId === 'eleven-player@1' && !mismatch && !missing;
  // The team default may restrict an example. It cannot grant permission
  // to a drawing that lacks its own explicitly supported competition.
  const bound = puntRushPermission(profileId);
  const combined = puntRushPermission(profileId,team.id);
  const liveHold = missing ? 'Competition unavailable. Choose a supported competition in Staff Rulebook.' :
    combined.status==='prohibited' ? 'No live rush for this competition.' :
    mismatch ? 'The play and the team default use different competitions. Live rush is off.' :
    bound.status!=='allowed'||combined.status!=='allowed' ? 'Live rush is off until the competition rules are confirmed.' :
    undefined;
  return {
    playName: current?.name ?? 'Unavailable',
    teamName: saved ? saved.name : team.unavailable || team.id ? 'Unavailable' : undefined,
    synthetic, liveHold,
    puntHold(mode:string|undefined) {
      if (missing) return liveHold;
      if (!liveHold || mode === 'special_teams_disabled' || mode === 'protected_no_rush_punt') return;
      return liveHold + ' Select Protected punt, no rush for coverage. Punt block stays off.';
    },
  };
}
