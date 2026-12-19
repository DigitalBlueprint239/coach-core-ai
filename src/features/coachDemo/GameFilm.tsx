import React,{useEffect,useImperativeHandle,useRef,useState} from 'react';
import {ArrowRight,Maximize,Pause,Play,RotateCcw} from 'lucide-react';
import type {Rep} from '../playbook2/v4/scene/pairSignals';
import {focus} from './practice';
import {durations,topics} from './lessonTopics';
import {handoff,block,tackle,pick,meshPoster,blockPoster,tacklePoster,pickPoster} from './filmAssets';

const game={
  teams:'Army vs. Navy',level:'College',credit:'Sgt. James Stanfield · Communication Directorate',
  source:'https://www.dvidshub.net/video/947000/125th-army-navy-football-game-b-roll',
};
const films={
  handoff:{...game,src:handoff,poster:meshPoster,name:'Handoff'},
  block:{src:block,poster:blockPoster,name:'Blocking',teams:'Kansas City practice',level:'Pro',
    credit:'Senior Airman Christina Carter · 509th Bomb Wing',
    source:'https://www.dvidshub.net/video/854987/kansas-city-chiefs-host-military-appreciation-day-during-training-camp'},
  tackle:{...game,src:tackle,poster:tacklePoster,name:'Tackling'},
  catch:{src:pick,poster:pickPoster,name:'Interception',teams:'Army vs. Duke',level:'College',
    credit:'Carmine Cocchia and Richard Odell · West Point',
    source:'https://www.dvidshub.net/video/629067/army-football-b-roll-1'},
};
export function ClipList({rep,select}:{rep:Rep;select:(r:Rep)=>void}){
  return <aside className="clip-list" aria-label="Choose a clip">
    <label className="compact-chooser">Clip
      <select aria-label="Choose a clip" value={rep} onChange={e=>select(e.target.value as Rep)}>
        {(Object.keys(films) as Rep[]).map(id=><option key={id} value={id}>{films[id].name} · {films[id].teams}</option>)}
      </select>
    </label>
    <h2>Clips</h2>
    <div>{(Object.keys(films) as Rep[]).map(id=>{
      const c=films[id];
      return <button key={id} aria-label={c.name} aria-pressed={id===rep} onClick={()=>select(id)}>
        {c.poster&&<img alt="" src={c.poster}/>}<span><strong>{c.name}</strong><small>{c.teams}</small></span>
      </button>;
    })}</div>
  </aside>;
}

// A video description is an alternative way to observe the play. Keep the
// coach's interpretation and answer key out of the pre-answer description.
const descriptions:Record<Rep,string>={
  handoff:'The quarterback in white extends the ball. A teammate crosses in front of him. The two separate. The ball is tucked against the player moving to the right as #11 drops his hands.',
  block:'Before the snap, #92 in white lines up across from a player in red. The two jerseys meet and move together. The red jersey stays between #92 and the backfield.',
  catch:'Number 23 looks up at the pass. With both feet off the turf, he reaches above his helmet. His gloves close around the ball and move down as #3 arrives.',
  tackle:'The runner approaches a defender. The defender wraps both arms around him. Number 7 in the same dark uniform arrives as the runner goes down.',
};
export function FilmCredit({rep,showTeams=false}:{rep:Rep;showTeams?:boolean}){
  const c=films[rep];
  return <div className="film-credit">{showTeams&&<strong>{c.level} · {c.teams} · </strong>}<a href={c.source} target="_blank" rel="noreferrer">DVIDS footage</a> · {c.credit}
      <small>The appearance of U.S. Department of War (DoW) visual information does not imply or constitute DoW endorsement.</small>
    </div>;
}
type FilmProps={
  rep:Rep;onAssign?:(moment?:number)=>void;onWatch?:()=>void;onCue?:(index:number)=>void;replay?:number;
  learner?:{prompt:React.ReactNode;retry:React.Ref<()=>void>};
};
// Whether the clip for this rep ships in this build. The review build ships none.
export const filmAvailable=(rep:Rep)=>!!films[rep]?.src;
export function GameFilm(props:FilmProps){
  // A new clip starts paused at its own poster, with no stale clock or playback errors.
  // The learner prompt (prior feedback, acknowledgment or a paused notice) stays visible.
  if (!filmAvailable(props.rep)) return <article className="game-film">
    {props.learner?.prompt}
    <h2>{films[props.rep].name}</h2>
    <p>Sample film is unavailable in this review build. Playback and film assignments require approved footage.</p>
    <FilmCredit rep={props.rep} showTeams/>
  </article>;
  return <Clip key={props.rep} {...props}/>;
}
function Clip({rep,onAssign,onWatch,onCue,replay,learner}:FilmProps){
  const [endAt,stopAt]=useState<number>();
  const player=useRef<HTMLVideoElement>(null);
  const [playing,play]=useState(false),[time,mark]=useState(0),[speed,rate]=useState(1);
  const [error,fail]=useState(false),[moment,show]=useState<number>();
  const [expanded,expand]=useState(false);
  useEffect(()=>{
    const sync=()=>expand(document.fullscreenElement===player.current?.parentElement);
    const exit=(e:KeyboardEvent)=>{
      if(e.key!=='Escape')return;
      if(document.fullscreenElement===player.current?.parentElement)void document.exitFullscreen().catch(sync);
      else expand(false);
    };
    document.addEventListener('fullscreenchange',sync);
    document.addEventListener('keydown',exit);
    return ()=>{document.removeEventListener('fullscreenchange',sync);document.removeEventListener('keydown',exit);};
  },[]);
  const {moments,goal}=topics[rep],c=films[rep],length=durations[rep];
  // The player initiates playback. Stop on the saved source time even if
  // the device missed a frame or the tab was briefly in the background.
  useEffect(()=>{
    if(!playing)return;
    let tick=0;
    const check=()=>{
      const v=player.current,i=endAt;
      if(v&&i!==undefined&&v.currentTime>=moments[i][0]){
        stopAt(undefined);
        v.pause();v.currentTime=moments[i][0];mark(v.currentTime);show(i);return;
      }
      tick=requestAnimationFrame(check);
    };
    if(endAt!==undefined)check();
    return ()=>cancelAnimationFrame(tick);
  },[playing,moments,endAt]);
  const playCue=(i:number)=>{
    const v=player.current!;
    show(undefined);stopAt(i);
    v.currentTime=Math.max(0,moments[i][0]-.8);v.playbackRate=.5;
    v.play().catch(e=>{if(e.name!=='AbortError')fail(true);});
  };
  const start=()=>{
    stopAt(undefined);
    const v=player.current!;
    if(!v.paused){v.pause();return;}
    if(v.ended||v.currentTime>=length-.01)v.currentTime=0;
    show(undefined);
    v.playbackRate=speed;
    v.play().catch(e=>{if(e.name!=='AbortError')fail(true);});
  };
  const seek=(t:number,i?:number)=>{
    stopAt(undefined);
    const v=player.current!;
    v.pause();v.currentTime=t;mark(t);show(i);
    if(i!==undefined)onWatch?.();
  };
  const playButton=useRef<HTMLButtonElement>(null);
  useImperativeHandle(learner?.retry??null,()=>()=>{
    const v=player.current!;
    stopAt(undefined);show(undefined);rate(.5);
    v.currentTime=0;v.playbackRate=.5;
    playButton.current?.focus({preventScroll:true});
    v.parentElement?.scrollIntoView({block:'center'});
    v.play().catch(e=>{if(e.name!=='AbortError')fail(true);});
  },[]);
  const label=playing?'Pause clip':time>=length-.01?'Replay clip':'Play clip';
  const title=learner?c.teams:focus[rep].title;
  return <article className="game-film" aria-label={title}>
    {learner?learner.prompt:<>
    <div className="clip-heading"><div aria-live="polite">
      <small>{c.level} · {c.teams}</small><h2>{focus[rep].title}</h2></div>
      {onAssign&&<button className="hub-primary" onClick={()=>onAssign(moment)}>Assign clip <ArrowRight/></button>}
    </div>
    <p className="clip-goal">{goal}</p></>}
    <div className={'clip-player'+(expanded?' clip-full':'')}>
      <video aria-label={title+' · Silent clip'} aria-describedby={learner?'clip-details':'clip-transcript'}
        ref={player} src={c.src} poster={learner?undefined:c.poster} playsInline muted preload={learner?'auto':'metadata'}
        onPlay={()=>{play(true);onWatch?.();}} onPause={()=>{play(false);stopAt(undefined);}} onEnded={()=>play(false)}
        onError={()=>fail(true)} onTimeUpdate={e=>mark(e.currentTarget.currentTime)}
        onClick={start}/>
      <div className="clip-controls">
        <button ref={playButton} onClick={start} aria-label={label}>{playing?<Pause fill="currentColor"/>:time>=length-.01?<RotateCcw/>:<Play fill="currentColor"/>}
          <span>{label.split(' ')[0]}</span></button>
        <input type="range" min="0" max={length} step=".001" aria-label="Clip time"
          aria-valuetext={time.toFixed(2)+' of '+length.toFixed(2)+' seconds'} value={time}
          onKeyDown={e=>{
            if(['ArrowRight','ArrowLeft'].includes(e.key)){
              e.preventDefault();
              seek(Math.min(length,Math.max(0,time+(e.key==='ArrowRight'?1:-1)/30)));
            }
          }} onChange={e=>seek(e.target.valueAsNumber)}/>
        <span>{time.toFixed(1)} / {length.toFixed(1)}s</span>
        <select value={playing&&endAt!==undefined ? .5 : speed} aria-label="Playback speed" onChange={e=>{
          const s=Number(e.target.value);stopAt(undefined);rate(s);player.current!.playbackRate=s;
        }}><option value="1">1×</option><option value="0.5">½×</option><option value="0.25">¼×</option></select>
        <button aria-label={expanded?'Exit full screen':'Full screen'} onClick={async()=>{
          const box=player.current!.parentElement!;
          if(expanded){if(document.fullscreenElement===box)await document.exitFullscreen();expand(false);return;}
          try{await box.requestFullscreen();}catch{expand(true);}
        }}><Maximize/></button>
      </div>
    </div>
    {replay!==undefined&&<button className="marked-replay" onClick={()=>playCue(replay)}>
      <RotateCcw/>Coach’s replay · {moments[replay][1]}<span>½×</span></button>}
    {error&&<p role="alert">This browser couldn’t play the clip. Try Chrome or use the moments below to read the play.</p>}
    <div className="clip-moments" role="group" aria-label="Pause at a key moment">
      <strong>Pause at</strong>{moments.map(([t,name],i)=><button key={name} aria-pressed={moment===i}
        onClick={()=>{seek(t,i);onCue?.(i);}}>{name}</button>)}
    </div>
    <p role="status" className="clip-cue">{moment!==undefined&&moments[moment][2]}</p>
    {learner?<details className="player-description" onToggle={e=>{if(e.currentTarget.open)onWatch?.();}}>
      <summary id="clip-details">Read clip description</summary>
      <p>{descriptions[rep]}</p>
    </details>:<div id="clip-transcript" className="clip-transcript">{descriptions[rep]}</div>}
    {!learner&&<FilmCredit rep={rep}/>}
  </article>;
}
