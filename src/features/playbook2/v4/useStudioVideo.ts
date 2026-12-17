import { useCallback, useEffect, useRef, useState } from 'react';
import { createRecorder, supportsRecording } from './studioRecorder';

type Recorder = ReturnType<typeof createRecorder>;
type FileLink = { url: string; extension: string; description: string };

export function useStudioVideo(stop: () => void) {
  const [supported] = useState(supportsRecording);
  const session = useRef<{ recorder: Recorder; description: string } | undefined>(undefined);
  const [status,setStatus] = useState<'idle' | 'recording' | 'encoding'>('idle');
  const [video,setVideo] = useState<FileLink>();
  const [error,setError] = useState('');
  useEffect(() => () => {
    const active = session.current;
    session.current = undefined;
    active?.recorder.cancel();
  },[]);
  useEffect(() => () => { if (video) URL.revokeObjectURL(video.url); },[video]);

  const cancel = useCallback((reason?: string) => {
    const active = session.current;
    if (!active) return;
    session.current = undefined;
    active.recorder.cancel();
    setStatus('idle');
    setError(reason ?? '');
    stop();
  },[stop]);

  useEffect(() => {
    if (status !== 'recording') return;
    const pause = () => { if (document.hidden) cancel('Recording stopped. Keep this tab visible while recording.'); };
    document.addEventListener('visibilitychange',pause);
    return () => document.removeEventListener('visibilitychange',pause);
  },[cancel,status]);

  function begin(description: string) {
    if (session.current) return false;
    try {
      session.current = {recorder:createRecorder(),description};
      setError('');
      setStatus('recording');
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to start the video.');
      return false;
    }
  }

  function paint(...args: Parameters<Recorder['paint']>) {
    try { session.current?.recorder.paint(...args); }
    catch (e) { cancel(e instanceof Error ? e.message : 'Unable to record this view.'); }
  }

  const finish = useCallback(async () => {
    const active = session.current;
    if (!active) return;
    setStatus('encoding');
    try {
      const file = await active.recorder.finish();
      if (active !== session.current) return;
      setVideo({url:URL.createObjectURL(file),extension:file.type==='video/mp4' ? 'mp4' : 'webm',description:active.description});
      session.current = undefined;
      setStatus('idle');
    } catch (e) {
      if (session.current === active) cancel(e instanceof Error ? e.message : 'Unable to save the video.');
    }
  },[cancel]);

  return { supported, begin, paint, finish, cancel, status, video, error };
}
