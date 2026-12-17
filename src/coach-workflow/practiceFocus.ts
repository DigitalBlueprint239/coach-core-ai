/** A plan keeps only the reference. Its own teamId scopes the lookup. Legacy v3 links have no revision. */
type PlayLink = { playId: string; playName: string };
export type PinnedPracticePlay = PlayLink & { schemaVersion: 4; revision: number };
export type StoredPracticePlayFocus = (PlayLink & { schemaVersion: 3 }) | PinnedPracticePlay;
export type PracticePlayFocus = StoredPracticePlayFocus & { teamId: string };

export function isStoredPracticeFocus(raw: unknown): raw is StoredPracticePlayFocus {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const f = raw as Record<string, unknown>;
  return typeof f.playId === 'string' && Boolean(f.playId.trim()) && !f.playId.includes('/') &&
    f.playId !== '.' && f.playId !== '..' && typeof f.playName === 'string' && f.playName.length <= 120 &&
    (f.schemaVersion === 3 || (f.schemaVersion === 4 && Number.isSafeInteger(f.revision) && Number(f.revision) > 0));
}

export function focusBelongsToTeam(focus: PracticePlayFocus | null | undefined, teamId: string | undefined): focus is PracticePlayFocus {
  return Boolean(focus && teamId && focus.teamId === teamId && isStoredPracticeFocus(focus));
}

export function storedPracticeFocus(focus: StoredPracticePlayFocus): StoredPracticePlayFocus {
  const { playId, playName } = focus;
  return focus.schemaVersion === 4
    ? { playId, playName, schemaVersion: 4, revision: focus.revision }
    : { playId, playName, schemaVersion: 3 };
}
