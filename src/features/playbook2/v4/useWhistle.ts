import {useCallback,useEffect,useRef,useState} from 'react';

// A quiet, optional end cue. Only create audio on a user gesture. Seeking,
// inspecting a checkpoint and exporting a reel never make sound.
export function useWhistle() {
  const audio=useRef<AudioContext|undefined>(undefined);
  const [enabled,enable]=useState(false);
  const [unavailable,disable]=useState(false);
  const stop=useCallback(()=>{
    const context=audio.current;
    audio.current=undefined;
    if(context && context.state!=='closed')void context.close().catch(()=>{});
  },[]);
  useEffect(()=>stop,[stop]);
  const toggle=()=>{
    if(enabled){enable(false);stop();return;}
    try {
      const context=new AudioContext();
      audio.current=context;
      enable(true);
      void context.resume().catch(()=>{
        if(audio.current===context){stop();disable(true);enable(false);}
      });
    } catch {stop();disable(true);enable(false);}
  };
  const signal=useCallback(()=>{
    const audioContext=audio.current;
    if(audioContext?.state!=='running')return;
    const now=audioContext.currentTime;
    const gain=audioContext.createGain();
    gain.connect(audioContext.destination);
    gain.gain.setValueAtTime(0,now);
    gain.gain.linearRampToValueAtTime(.024,now+.021);
    gain.gain.linearRampToValueAtTime(.019,now+.14);
    gain.gain.linearRampToValueAtTime(0,now+.23);
    for(const pitch of [2670,2744]){
      const tone=audioContext.createOscillator();
      tone.connect(gain);
      tone.frequency.setValueAtTime(pitch-230,now);
      tone.frequency.linearRampToValueAtTime(pitch,now+.04);
      tone.frequency.linearRampToValueAtTime(pitch-102,now+.23);
      tone.start(now);
      tone.stop(now+.24);
    }
  },[]);
  return {enabled,toggle,signal,unavailable};
}
