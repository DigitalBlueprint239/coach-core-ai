// A draft belongs to an editing session, not to the last play a coach happened to open.
// Independent keys also keep two tabs editing the same saved revision from replacing one another.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { validatePlayDocV4, type PlayDocV4 } from '../../../football-core';
import type { EditorSource } from './editorReducerV4';

export type DraftV4 = { play: PlayDocV4; source: EditorSource };
export type Recovery = DraftV4 & { key: string; raw: string; updatedAt: number };
export const draftKey = (uid: string, teamId: string) => `pb4:draft:${uid}:${teamId}`; // previous single-slot format
const prefix = (uid: string, teamId: string) => `pb4:recovery:1:${encodeURIComponent(uid)}:${encodeURIComponent(teamId)}:`;
export const newDraftKey = (uid: string, teamId: string) => prefix(uid, teamId) + crypto.randomUUID();

function validId(id: unknown): id is string {
  return typeof id === 'string' && id.trim().length > 0 && id.length <= 1500 && !id.includes('/') && id !== '.' && id !== '..';
}

function decode(key: string, raw: string, uid: string, teamId: string): Recovery | null {
  try {
    const data = JSON.parse(raw);
    const legacy = key === draftKey(uid, teamId);
    if (legacy) {
      // A colon in either identifier makes the old, unescaped scope ambiguous.
      if (uid.includes(':') || teamId.includes(':') || ('uid' in data && data.uid !== uid) ||
          ('teamId' in data && data.teamId !== teamId)) return null;
    } else if (!key.startsWith(prefix(uid, teamId)) || data.uid !== uid || data.teamId !== teamId ||
      data.version !== 1 || !Number.isSafeInteger(data.updatedAt)) return null;
    const { play, source } = data;
    if (play.teamId !== teamId || validatePlayDocV4(play).length) return null;
    if (source.kind === 'stored') {
      if (!validId(source.id) || source.revision !== play.revision || !Number.isSafeInteger(source.revision)) return null;
    } else if (source.kind === 'new') {
      const converted = source.convertedFrom;
      if (converted !== undefined && (!validId(converted.id) || ![2, 3].includes(converted.schemaVersion))) return null;
    } else return null;
    return { key, raw, play, source, updatedAt: legacy ? 0 : data.updatedAt };
  } catch {
    return null;
  }
}

type Shelf = { drafts: Recovery[]; unreadable: number; unavailable: boolean };
export function readDrafts(uid: string, teamId: string): Shelf {
  const shelf: Shelf = { drafts: [], unreadable: 0, unavailable: false };
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !(key.startsWith(prefix(uid, teamId)) || key === draftKey(uid, teamId))) continue;
      const raw = localStorage.getItem(key);
      if (raw === null) continue;
      const item = decode(key, raw, uid, teamId);
      if (item) shelf.drafts.push(item);
      else shelf.unreadable++;
    }
    shelf.drafts.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    shelf.unavailable = true;
  }
  return shelf;
}

function removeUnchanged(item: Pick<Recovery, 'key' | 'raw'>) {
  const stored = localStorage.getItem(item.key);
  if (stored === null) return;
  if (stored !== item.raw) throw new Error('The draft changed in another tab.');
  localStorage.removeItem(item.key);
}

export function useDraftV4(uid: string, teamId: string, key: string | null, current: DraftV4, dirty: boolean) {
  const [shelf, setShelf] = useState(() => readDrafts(uid, teamId));
  const [failed, setFailed] = useState(false);
  const [cleanupFailed, setCleanupFailed] = useState(false);
  const lastWrite = useRef<Pick<Recovery, 'key' | 'raw'> | null>(null);
  const refresh = useCallback(() => setShelf(readDrafts(uid, teamId)), [uid, teamId]);
  const write = useCallback((slot: string, draft: DraftV4) => {
    try {
      // Never replace a readable backup with a structurally invalid intermediate edit.
      if (!slot.startsWith(prefix(uid, teamId)) || draft.play.teamId !== teamId ||
          validatePlayDocV4(draft.play).length) throw new Error('Invalid local draft');
      const stored = localStorage.getItem(slot);
      if (stored !== null && (lastWrite.current?.key !== slot || lastWrite.current.raw !== stored)) {
        throw new Error('The draft changed in another tab.');
      }
      const raw = JSON.stringify({ version: 1, uid, teamId, updatedAt: Date.now(), play: draft.play, source: draft.source });
      localStorage.setItem(slot, raw);
      lastWrite.current = { key: slot, raw };
      setFailed(false);
      return true;
    } catch {
      setFailed(true);
      return false;
    }
  }, [uid, teamId]);

  // Commit discrete edits immediately. Pointer motion is a preview until release. Selection, scrub,
  // print and other presentation changes retain the same memoized draft and never trigger a write.
  useLayoutEffect(() => {
    if (key && dirty) write(key, current);
    else setFailed(false);
  }, [key, dirty, write, current]);

  // Another tab can restore or discard an open draft. Never claim that edits have
  // a local backup after those bytes are gone, or replace a changed slot on save.
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key !== null && !event.key.startsWith(prefix(uid, teamId)) && event.key !== draftKey(uid, teamId)) return;
      if (dirty && key && (event.key === null || event.key === key)) {
        try {
          if (localStorage.getItem(key) !== lastWrite.current?.raw) setFailed(true);
        } catch {
          setFailed(true);
        }
      }
      refresh();
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [key, dirty, uid, teamId, refresh]);

  useEffect(() => {
    if (!failed || !dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [failed, dirty]);

  const clear = useCallback((slot: string) => {
    try {
      if (slot.startsWith(prefix(uid, teamId)) && lastWrite.current?.key === slot) {
        removeUnchanged(lastWrite.current);
        lastWrite.current = null;
      }
      setCleanupFailed(false);
    } catch {
      setCleanupFailed(true);
    }
    refresh();
  }, [refresh, uid, teamId]);

  const discard = useCallback((item: Recovery) => {
    try {
      removeUnchanged(item);
      setCleanupFailed(false);
    } catch {
      setCleanupFailed(true);
    }
    refresh();
  }, [refresh]);

  // Copy first. A stale offer, unavailable storage or quota failure must never destroy the original.
  const recover = (item: Recovery, slot: string) => {
    try {
      if (localStorage.getItem(item.key) !== item.raw || !write(slot, item)) {
        refresh();
        return false;
      }
      discard(item);
      return true;
    } catch {
      refresh();
      return false;
    }
  };

  return { ...shelf, drafts: shelf.drafts.filter(item => item.key !== key), failed, cleanupFailed, refresh, clear, discard, recover };
}
