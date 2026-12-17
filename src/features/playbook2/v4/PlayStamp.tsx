import React, { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import type { PlayDocV4 } from '../../../football-core';

const today = () => {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth()+1).padStart(2,'0'), String(now.getDate()).padStart(2,'0')].join('-');
};

export function PlayStamp({ play, badge, staffVersion, latestRevision }: {
  play: PlayDocV4; badge: string; staffVersion: number | undefined; latestRevision?: number;
}) {
  const [date, setDate] = useState(today);
  // A tab can stay open overnight. Refresh before the browser snapshots the print layout.
  useEffect(() => {
    const refresh = () => flushSync(() => setDate(today()));
    window.addEventListener('beforeprint', refresh);
    return () => window.removeEventListener('beforeprint', refresh);
  }, []);
  return <footer className="pb4-stamp">
    {play.name} · rev {play.revision} · {play.fieldProfileId}/{play.ruleProfileId} · {badge} · printed {date}
    {latestRevision !== undefined && latestRevision > play.revision && <strong> · Superseded — reprint</strong>}
    {staffVersion!==undefined&&<span> · Staff v{staffVersion}</span>}
  </footer>;
}
