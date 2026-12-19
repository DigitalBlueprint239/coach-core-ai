// Play / pause / scrub for the shared timeline. It only reports a time; it never edits the play.
import React, { useEffect, useRef, useState } from 'react';
import type { PlayTimeline } from '../../../football-core';

export type PlaybackBarProps = {
  timeline: Pick<PlayTimeline, 'duration' | 'preSnap'>;
  run?: boolean;
  /** Seconds relative to the snap, or null while editing. */
  time: number | null;
  onTime(time: number | null): void;
};

export const PlaybackBar: React.FC<PlaybackBarProps> = ({ timeline, time, onTime, run }) => {
  const [playing, setPlaying] = useState(false);
  const report = useRef(onTime);
  report.current = onTime;
  const from = useRef(0);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let started: number | null = null;
    const tick = (now: number) => {
      started ??= now;
      const t = from.current + (now - started) / 1000;
      report.current(Math.min(t, timeline.duration));
      if (t >= timeline.duration) setPlaying(false);
      else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, timeline]);

  // Leaving playback (or editing the play) stops it.
  useEffect(() => {
    if (time === null) setPlaying(false);
  }, [time]);

  const opening = timeline.preSnap?.start ?? 0;
  if (timeline.duration <= opening) return null;
  const seek = (cursor:number) => { setPlaying(false); onTime(cursor); };
  const start = () => {
    from.current = time === null || time >= timeline.duration ? opening : time;
    report.current(from.current);
    setPlaying(true);
  };
  return (
    <div className="pb4-inline pb4-playback" role="group" aria-label="Playback">
      <button type="button" className="pb2-btn" onClick={playing ? () => setPlaying(false) : start}>{playing ? 'Pause' : 'Play'}</button>
      <input
        type="range"
        aria-label="Playback position"
        min={opening}
        max={timeline.duration}
        step="any"
        value={time ?? opening}
        onChange={e => seek(Number(e.target.value))}
      />
      {timeline.preSnap && <>
        <span className="pb2-muted">{(time ?? opening)<0 ? (-(time ?? opening)).toFixed(2)+' s to snap' :
          time===0 ? 'Snap' : time?.toFixed(2)+' s after snap'}</span>
        {time !== null && time !== opening && <button type="button" className="pb2-btn" onClick={()=>seek(opening)}>Back to start</button>}
        <button type="button" className="pb2-btn" onClick={()=>seek(0)}>Go to snap</button>
      </>}
      {time !== null && <button type="button" className="pb2-btn" onClick={() => onTime(null)}>Back to editing</button>}
      {!timeline.preSnap && <span className="pb2-muted">{run ? 'Teaching pace · Release only after the down defender is secure.' : 'Same speed for every player; not real timing.'}</span>}
    </div>
  );
};
