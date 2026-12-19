// Staff-initiated changes only. Loading a drawing never refits its geometry,
// changes its jurisdiction or interprets a player label as a jersey number.
import {
  JURISDICTIONS, fieldForJurisdiction, validMotionTiming, type MotionTiming,
} from './jurisdiction';
import type { PlayDocV4, PlayerId } from './playDocumentV4';
import { refitFieldGeometry } from './playEditsV4';

const labels: Readonly<Record<string, string>> = Object.freeze({
  'eleven-player@1': '11-player · Basic alignment',
  'nfhs-11@2026': 'High school · NFHS 2026',
  'ncaa-11@2026': 'College · NCAA 2026',
  'tx-uil-11@2026': 'Texas · UIL 2026',
  'pw-11@2026': 'Pop Warner · 11-player 2026',
  'pw-8u@2026': 'Pop Warner · 8U 2026',
  'pw-9u@2026': 'Pop Warner · 9U 2026',
});

const options = Object.freeze(Object.values(JURISDICTIONS).flatMap(profile => {
  const field = fieldForJurisdiction(profile);
  const { id, verification } = profile;
  if (!field || verification.status === 'insufficient') return [];
  return [Object.freeze({
    id, name: labels[id] ?? id, fieldProfileId: field.id,
    numberingEnforced: profile.eligibility.numberingEnforced,
    note: verification.status === 'draft' ? verification.note : 'Confirm the competition rules with your staff.',
  })];
}));

/** An incomplete eleven-player drawing can still be repaired in the editor.
 * A different game format requires a supported field and formation of its own. */
export function jurisdictionOptions(play: PlayDocV4) {
  if (JURISDICTIONS[play.ruleProfileId]?.playersPerSide === 11) return options;
  return Object.freeze(options.filter(option => JURISDICTIONS[option.id].playersPerSide === play.players.length));
}

function reviewChanges(play: PlayDocV4): PlayDocV4 {
  const next = { ...play };
  delete next.hot;
  // A coach-selected order must be reconfirmed against the new drawing.
  // Keep imported instructions and the installed concept's authored read intact.
  if (next.read.some(step => step.focus.startsWith('Target '))) next.read = [];
  return next;
}

export function setJurisdiction(play: PlayDocV4, id: string): PlayDocV4 {
  const target = jurisdictionOptions(play).find(option => option.id === id);
  if (!target || (play.ruleProfileId === id && play.fieldProfileId === target.fieldProfileId)) return play;
  const fitted = play.fieldProfileId === target.fieldProfileId ? play : refitFieldGeometry(play, target.fieldProfileId);
  if (fitted.fieldProfileId !== target.fieldProfileId) return play;
  const next = reviewChanges(fitted);
  if (play.ruleProfileId !== id) { delete next.staffOverrides; delete next.installPolicy; }
  next.ruleProfileId = id;
  return next;
}

export function setJerseyNumber(play: PlayDocV4, playerId: PlayerId, number?: number): PlayDocV4 {
  const player = play.players.find(p => p.id === playerId);
  if (!player || number === player.jerseyNumber ||
      (number !== undefined && (!Number.isInteger(number) || number < 0 || number > 99))) return play;
  const changed = { ...player };
  if (number === undefined) delete changed.jerseyNumber;
  else changed.jerseyNumber = number;
  return { ...reviewChanges(play), players: play.players.map(p => p === player ? changed : p) };
}

/** Add a relative clock to an existing motion. The drawing shows the final spot. */
export function setMotionTiming(play: PlayDocV4, playerId: PlayerId, timing?: MotionTiming): PlayDocV4 {
  if (timing !== undefined && !validMotionTiming(timing)) return play;
  const motions = play.assignments.filter(a => a.kind === 'motion' && a.playerId === playerId);
  const motion = motions[0];
  if (motions.length !== 1 || motion.kind !== 'motion' || (motion.path && timing && timing.startsAt < -30)) return play;
  const before = motion.timing;
  if (before?.startsAt === timing?.startsAt && before?.endsAt === timing?.endsAt &&
      before?.inMotionAtSnap === timing?.inMotionAtSnap && before?.forwardAtSnap === timing?.forwardAtSnap) return play;
  const changed = { ...motion };
  if (!timing) delete changed.timing;
  else changed.timing = {
    startsAt: timing.startsAt, endsAt: timing.endsAt,
    ...(timing.inMotionAtSnap !== undefined && { inMotionAtSnap: timing.inMotionAtSnap }),
    ...(timing.forwardAtSnap !== undefined && { forwardAtSnap: timing.forwardAtSnap }),
  };
  const next = reviewChanges(play);
  if (!timing && next.reaction?.moverId===playerId) delete next.reaction;
  delete next.install;
  if (next.installPolicy?.kind==='slant-flat') delete next.installPolicy;
  next.assignments = play.assignments.map(a => a === motion ? changed : a);
  return next;
}
