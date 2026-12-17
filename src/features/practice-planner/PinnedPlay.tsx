import React, { useEffect, useState } from 'react';
import type { PinnedPracticePlay } from '../../coach-workflow/practiceFocus';
import type { PlayDocV4 } from '../../football-core';
import { loadPlayDocV4, loadPlayRevisionV4 } from '../playbook2/playStoreV4';
import '../playbook2/theme.css';
import { RehearsalDialog } from '../playbook2/v4/RehearsalDialog';
import { ArrowLeftRight, Box } from 'lucide-react';
import { PlayCard } from '../playbook2/v4/PlayCard';
import { useInstall } from '../playbook2/v4/useInstall';
import './pinnedPlay.css';

type Props = { teamId: string; teamName: string; focus: PinnedPracticePlay };
type Result = { play: PlayDocV4 } | { message: string } | null;

// Firestore can return the same stored map in different key orders. Keep array order significant.
const contents = (play: PlayDocV4) => JSON.stringify(play, (_, value) =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)))
    : value);

/** The key at the call site changes for every distinct link. Never replace a missing pin with a newer play. */
const PinnedPlay: React.FC<Props> = ({ teamId, teamName, focus }) => {
  const { playId, revision, playName } = focus;
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result>(null);
  const [dialog, setDialog] = useState<{ newer?: PlayDocV4 } | null>(null);
  const [pending, setPending] = useState(false);
  const [latestRevision, setLatestRevision] = useState<number>();
  const [comparison, setComparison] = useState('');
  const compare = async () => {
    if (pending || !result || !('play' in result)) return;
    setPending(true);
    setComparison('');
    try {
      const current = await loadPlayDocV4(playId, teamId);
      if (!current) throw new Error('Play unavailable');
      const { id, sourceSchemaVersion, ...latest } = current;
      if (id !== playId || sourceSchemaVersion !== 4 ||
          latest.teamId !== teamId || latest.revision < revision) throw new Error('Revision unavailable');
      // Validate both historical documents, including the contents seen when the practice card was opened.
      const pinned = loadPlayRevisionV4(teamId, playId, revision);
      const [original, newer] = await Promise.all([
        pinned, latest.revision === revision ? pinned : loadPlayRevisionV4(teamId, playId, latest.revision),
      ]);
      if (contents(original) !== contents(result.play) || contents(newer) !== contents(latest)) {
        throw new Error('Revision mismatch');
      }
      setLatestRevision(latest.revision);
      if (latest.revision === revision) {
        setComparison('The playbook is still on revision ' + revision + '.');
        return;
      }
      setDialog({ newer });
    } catch {
      setComparison('Couldn’t compare revisions. Check access and reconnect to try again. The practice link is unchanged.');
    } finally {
      setPending(false);
    }
  };
  useEffect(() => {
    let active = true;
    void loadPlayRevisionV4(teamId, playId, revision).then(play => {
      if (!active) return;
      setResult(play.name === playName ? { play } : { message: 'The play name does not match this saved link.' });
    }, (reason: unknown) => {
      if (!active) return;
      const code = reason && typeof reason === 'object' && 'code' in reason ? reason.code : null;
      if (code === 'permission-denied' || code === 'unauthenticated') {
        setResult({ message: 'Access could not be verified. Check the selected team and account. The revision may have expired.' });
      } else if (code === 'invalid-revision') {
        setResult({ message: 'The revision may have expired or the play may have been deleted.' });
      } else {
        setResult({ message: 'Check your connection and try again.' });
      }
    });
    return () => { active = false; };
  }, [teamId, playId, revision, playName, attempt]);

  if (!result) return <p role="status">Loading revision {revision}…</p>;
  if ('message' in result) {
    return (
      <div role="alert" className="mt-3 rounded border border-amber-300 bg-amber-50 p-3">
        <p>Revision {revision} is unavailable. {result.message}</p>
        <button className="min-h-11 underline" type="button"
          onClick={() => { setResult(null); setAttempt(n => n + 1); }}>Retry revision {revision}</button>
      </div>
    );
  }
  return (
    <div className="pb2" style={{ display: 'contents' }}>
      <div className="ccr-pin" role="group" aria-label={`Practice review for revision ${revision}`}>
        <button className="pb2-btn" type="button" onClick={() => setDialog({})} disabled={pending}><Box size={17} />Rehearse practice play</button>
        <button className="pb2-btn" type="button" onClick={() => void compare()} disabled={pending}>
          <ArrowLeftRight size={17} />{pending ? 'Checking revisions…' : 'Compare with playbook'}</button>
        {comparison && <p role="status">{comparison}</p>}
      </div>
      {dialog && <RehearsalDialog play={result.play} context={'Practice · Rev ' + revision} newer={dialog.newer} onClose={() => setDialog(null)} />}
      <section className="pb2 practice-pin" aria-label={`Pinned play revision ${revision}`}>
        <p className="practice-pin-label">Pinned play · Read only</p>
        <PinnedCard play={result.play} teamName={teamName} latestRevision={latestRevision} />
      </section>
    </div>
  );
};

// Preserve the read-only pin. Learning a newer revision via Compare must not replace its content.
function PinnedCard(props: React.ComponentProps<typeof PlayCard>) {
  const { paused } = useInstall(props.play);
  return <div className={paused('print') ? 'practice-print-paused' : undefined}>
    {paused('print') && <p>Printing paused. Review the install with your staff.</p>}
    <PlayCard {...props}/>
  </div>;
}

export default PinnedPlay;
