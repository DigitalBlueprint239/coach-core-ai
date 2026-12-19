import {zoneLandmark} from '../../../football-core/filmZone';
import {FilmRules} from './FilmRules';
import { labelFor } from '../../../football-core/terminology';
import React, { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight, Box, ChevronLeft, ChevronRight, Eye, EyeOff, Focus, Maximize, Minimize,
  StepBack, StepForward, Pause, Play, Repeat2, RotateCcw, Target, X,
  PenLine, Map as MapIcon, Scan, Aperture, ArrowUpRight, Film, Square, LocateFixed, Layers, Shirt, Video, Download,
} from 'lucide-react';
import type { PlayDocV4 } from '../../../football-core';
import { inspectPlayV4 } from '../../../football-core/checksV4';
import { hotAnswer, pressureLook } from '../../../football-core/pressure';
import { isFiveStudy } from '../../../football-core/fiveStudy';
import { resolveLivePlay } from '../../../football-core/livePlay';
import { breakdown, cameraNames, cutTime, isolate, type Cut, type Isolation } from './studio';
import { useWhistle } from './useWhistle';
import { useStudioVideo } from './useStudioVideo';
import { photographSheet, type ReviewFrame } from './reviewFrame';
import { ReviewPad, Thumb } from './ReviewPad';
import { syntheticNumber } from './scene/uniform';
import { teachingMotion } from '../../../football-core/teachingMotion';
import type { View as Camera } from './scene/space';
import type { SwingWindow } from './scene/plants';
import { compareRevisions } from '../../../football-core/rehearsalChanges';
import { RehearsalField } from './RehearsalField';
import { FilmReference } from './FilmReference';
import {defensiveLook} from './defensiveLook';
import {frontName} from '../../../football-core/defense';
import {checks,readPrompt} from './scene/fiveGaze';
import {StudyPanel} from './StudyPanel';
import {dlTechniques} from '../../../football-core/dlTechniques';
import {FrontStrip,useTechniqueStyle} from './TechniquePanel';
import {shortTechniqueCode} from './techniqueLabels';
import {coverName,isCalledRun,scenarios,teachingModel,type Pause as TeachingPause} from './executionStudy';
import './rehearsal.css';
import './studyPanel.css';
import './prepareLesson.css';
import './rehearsalTechniques.css';
import { installedBlockingNodeId, installedQuestionNodeId } from '../../../football-core/installCheck';
import { AnswerCheck } from './AnswerCheck';
import { useInstall } from './useInstall';
import { InstallNotice } from './InstallNotice';

const PairStudio = lazy(() => import('./PairStudio'));
// The field already has a loading indicator and a first-frame callback.
// Mount as soon as the module arrives, without a second Suspense reveal delay.
function useFieldScene(three: boolean, onFailure: () => void) {
  // Keep the loaded component for this rehearsal when switching to 2D.
  // No WebGL context or renderer survives the switch.
  const [Scene, setScene] = useState<typeof import('./scene/FieldScene').default>();
  useEffect(() => {
    if (!three || Scene) return;
    let active = true;
    import('./scene/FieldScene').then(
      module => { if (active) setScene(() => module.default); },
      () => { if (active) onFailure(); },
    );
    return () => { active = false; };
  }, [three, Scene, onFailure]);
  return Scene;
}

type Props = {
  play: PlayDocV4;
  context: string;
  newer?: PlayDocV4;
  initialPlayer?: string;
  initialTime?: number;
  menuLabel?: string;
  cinema?: boolean;
  simple?: boolean;
  read?: { nodeId?: string; question: string; answer: string };
  staffControls?: boolean;
  initialCamera?: Camera;
  initialFit?: boolean;
  resume?: TeachingPause;
  pinError?:string;
  onPin?:(pause:TeachingPause)=>void;
  onClose: (selected: string, cursor: number) => void;
};
class SceneBoundary extends React.Component<{ failed: () => void; children: React.ReactNode }, { error: boolean }> {
  state = { error: false };
  static getDerivedStateFromError() { return { error: true }; }
  componentDidCatch() { this.props.failed(); }
  render() { return this.state.error ? null : this.props.children; }
}

const beforeSnap = { t: -1, label: 'Pre-snap', detail: 'Check the alignment and the defensive look before the snap.' };
const findFocus = (play: PlayDocV4) => play.players.find(p => p.role === 'RB' && play.concept?.family === 'run')?.id ??
  play.assignments[0]?.playerId ?? play.players[0]?.id ?? '';

import {staffDrawing} from '../../../football-core/staffDrawing';

export function RehearsalDialog({ play: original, newer: revision, staffControls = true, context, initialPlayer, initialTime, menuLabel, cinema = false, initialCamera, initialFit = false, simple = false, resume, pinError, onPin, read, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [pairs,setPairs]=useState(false);
  const [later, setLater] = useState(false);
  const pinned = useInstall(original);
  const latest = useInstall(revision ?? original);
  const pin = pinned.projected;
  const newer = revision && latest.projected;
  const source = later && revision ? revision : original;
  const install = later && revision ? latest : pinned;
  const play = install.projected;
  const paused = install.paused('3d');
  const techniqueStyle = useTechniqueStyle(play);
  const [showTechniques,setShowTechniques] = useState(false);
  // Only the host for a working coach session grants onPin. Team installs
  // can be inspected even when the host disables editing the Staff Rulebook.
  const front = useMemo(()=>simple && onPin && !paused && !newer
    ? dlTechniques(play,techniqueStyle).map(t=>({
      ...t, name:labelFor(t.role,install.staff,install.jurisdiction.season,'defense'),
    })) : [],[simple,onPin,paused,newer,play,techniqueStyle,install.staff,install.jurisdiction.season]);
  const readId = useMemo(() => installedQuestionNodeId(source, install.staff), [source, install.staff]);
  const blockId = useMemo(() => installedBlockingNodeId(source, install.staff), [source, install.staff]);

  const { qb, zone, protection } = useMemo(() => inspectPlayV4(play), [play]);
  const answer = hotAnswer(play,qb);
  const [teaching,teach]=useState(!!resume?.teaching);
  const [panel,setPanel]=useState<'inspect'|'compare'|'lesson'|undefined>(resume?.defenderId?'inspect':undefined);
  const [lessonJump,jumpToLesson]=React.useReducer((n:number)=>n+1,0);
  const inspecting=panel==='inspect'||panel==='lesson';
  const [variantId,chooseVariant]=useState('cover-2');
  const [defense,pickDefense]=useState(resume?.defenderId??'');
  const [tactical,setTactical]=useState(!!resume?.tactical);
  const [instant,setInstant]=useState(false);
  const [lift,setLift]=useState(simple&&initialTime!==undefined&&!resume);
  const [backAngle,remember]=useState<Camera>();
  const live = useMemo(()=>resolveLivePlay(pin),[pin]);
  const versions = useMemo(() => [teaching?teachingModel(pin,live):live, newer && resolveLivePlay(newer)] as const, [pin, newer,live,teaching]);
  const comparing=panel==='compare';
  const variants=useMemo(()=>comparing&&!paused&&live.finish?scenarios(pin,pinned.staff,true):[],[comparing,paused,pin,live,pinned.staff]);
  const variant=variants.find(v=>v.id===variantId)??variants[0];
  const model = later && versions[1] ? versions[1] : versions[0];
  const outcome=model.finish;
  const steps=checks(model);
  const exploring=!!outcome||!!steps;
  const pressureStudy=isFiveStudy(play)&&!!(play.hot||play.defense?.pressureIds?.length);
  // Teach shows assignment tracks only. Changing views cannot bypass the
  // original rehearsal's staff-only guard on a pressure or no-throw rep.
  const custom=staffDrawing(play);
  const fiveStaffOnly=custom||pressureStudy||(isFiveStudy(play)&&(!live.finish||install.paused('player-check')));
  const run=isCalledRun(model);
  const handoff=run?model.events.find(e=>e.label==='Handoff')?.t:undefined;
  const {preSnap}=model;
  const response=preSnap?.reaction?.status==='ready'?preSnap.reaction:undefined;
  const earliest=preSnap?.start??-1;
  const replayStart=preSnap?.start??0;
  const canCheck = !fiveStaffOnly && !!readId && read?.nodeId === readId && !later && !install.paused('player-check')&&!model.pass?.heldReason;
  const readQuestion=play.installPolicy?.kind==='inside-zone'?'As the back crosses toward the '+zoneLandmark(play)+', what is your job at the mesh?':read?.question;
  const readAnswer=play.installPolicy?.kind==='slant-flat'&&outcome?outcome.reason:read?.answer;
  const diff = useMemo(() => newer ? compareRevisions(pin, newer) : null, [pin, newer]);
  const [selected, setSelected] = useState(resume?.selected || initialPlayer || diff?.roles[0]?.id || findFocus(play));
  const [requested3D, setThree] = useState(resume?.three??cinema);
  const three = requested3D && !paused;
  const [camera, setCamera] = useState<Camera>(resume?.camera??(initialCamera==='broadcast'&&!outcome ? 'qb' : initialCamera ?? (outcome ? 'broadcast' : cinema ? 'exchange' : 'coach')));
  const [cut, setCut] = useState(cinema ? 1 : 0);
  const [isolation,setIsolation] = useState<Isolation>('team');
  const [reel, setReel] = useState<{ shots: Cut[]; index: number }>();
  const [pad,setPad] = useState<ReviewFrame>();
  const [pins,setPins] = useState<ReviewFrame[]>([]);
  const [capture,setCapture] = useState<{id: number; done: (image: HTMLCanvasElement) => void}>();
  const [cameraError,setCameraError] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const sequence = useRef(0);
  const [fit, setFit] = useState(initialFit);
  const [clean, setClean] = useState(resume?.clean??(cinema && initialCamera !== 'feet' && !outcome && !simple));
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [wide, setWide] = useState(resume?.wide??(!!preSnap || !!outcome || !model.zone || !!newer));
  const [plants,setPlants]=useState<number[]>([]);
  const [swing,setSwing]=useState<SwingWindow>();
  const indexFeet=useCallback((times:number[],window?:SwingWindow)=>{
    setPlants(times);
    setSwing(window);
  },[]);
  const [footPaths,setFootPaths]=useState(false);
  const [hidden, setHidden] = useState(resume?.hidden??false);
  const [present, setPresent] = useState(simple);
  const minimal = simple && present;
  // Rotate the component key on each reset, including a second pause at the same time.
  const [attempt, setReveal] = React.useReducer((n: number, _reset: false) => n + 1, 0);
  const [speed, setSpeed] = useState(simple ? .5 : cinema ? .25 : run ? .5 : 1);
  const {signal,enabled:sound,toggle:toggleSound,unavailable:noAudio}=useWhistle();
  const [loop, setLoop] = useState(false);
  const [time, setTime] = useState(() => Math.max(earliest, Math.min(model.duration, resume?.time ?? initialTime ?? replayStart)));
  const [playing, setPlaying] = useState(false);
  const [quiz, setQuiz] = useState<{ active: boolean; answer?: string }>({ active: false });
  const progress = useRef(time);
  const [restartClock,restart] = React.useReducer((count:number)=>count+1,0);
  const events = useMemo(() => {
    const checkpoints = [{...beforeSnap,t:earliest},...model.events];
    if (preSnap) {
      // Players shifting together share a single checkpoint on the scrubber.
      const marks = new Map<number,string[]>();
      const mark = (at:number,label:string) => marks.set(at,[...(marks.get(at)??[]),label]);
      for (const move of preSnap.moves) {
        const role=play.players.find(p=>p.id===move.playerId)?.role??'Player';
        mark(move.timing.startsAt,role+' '+move.kind);
        if (move.timing.endsAt<0) mark(move.timing.endsAt,role+' set');
      }
      for (const [t,labels] of marks) {
        const label=labels.join(' + ');
        const detail=label+' · '+Math.abs(t).toFixed(2)+' seconds before the snap.';
        if (t===earliest) checkpoints[0]={t,label,detail};
        else checkpoints.push({t,label,detail});
      }
      checkpoints.sort((a,b)=>a.t-b.t);
    }
    const assist=model.finish?.assist;
    if(assist){
      const support=play.defense?.defenders.find(d=>d.id===assist.defenderId);
      checkpoints.push({t:assist.arrived,label:'Support',detail:(support?.role??'Second defender')+' joins after first contact and releases before the runner is down.'});
      checkpoints.sort((a,b)=>a.t-b.t);
    }
    const track = !model.zone && model.routes.find(t => t.playerId === selected);
    if (!model.finish && !model.pass?.staffNoThrow && track && track.endsAt<=model.duration && !checkpoints.some(c => Math.abs(c.t-track.endsAt)<1e-6)) {
      const role = play.players.find(p=>p.id===selected)?.role ?? 'Player';
      checkpoints.push({t:track.endsAt, label:role+' finish',
        detail:role+' reaches the end of the stored route. Compare the spacing with the other receivers.'});
      checkpoints.sort((a,b)=>a.t-b.t);
    }
    return checkpoints;
  }, [model,play,selected,preSnap,earliest]);
  const duration = paused ? 0 : outcome ? Math.max(outcome.whistle,variant?.model.duration??0) : Math.max(versions[0].duration, versions[1]?.duration ?? 0);
  // A saved shift may be the only movement on a formation. Let coaches
  // rehearse that approach up to the snap even without a post-snap route.
  const playable = !paused && duration > replayStart;
  const currentIndex = events.reduce((n, event, i) => time >= event.t ? i : n, 0);
  const event = events[currentIndex];
  const frame = useMemo(() => model.sample(time), [time, model]);
  const motion = useMemo(() => teachingMotion(play, model, time, fit && !quiz.active), [play, model, time, fit, quiz.active]);
  const other = newer ? later ? pin : newer : undefined;
  const alternate = later ? versions[0] : versions[1];
  const comparisonHeld = (later ? pinned : latest).paused('3d');
  const ghost = !paused && !comparisonHeld && other && alternate && diff?.roles.some(r => r.id === selected)
    ? { path: alternate.paths[selected], at: alternate.sample(time).positions[selected] } : undefined;
  const person = play.players.find(p => p.id === selected);
  const studyingLine = !!person && /^(C|LG|RG|LT|RT)$/.test(person.role);
  const showFilm = useMemo(()=> !studyingLine || (three && !quiz.active &&
    teachingMotion(play,model,.30,fit).contacts.some(c=>c.offenseId===selected && c.weight>0)),
    [studyingLine,three,quiz.active,play,model,fit,selected]);
  const carrier = play.players.find(p => p.id === frame.carrier);
  const job = zone?.openJobs[selected] ?? model.jobs[selected];
  // Gap jobs also name offensive partners. Only defender assignments can
  // be answered on the blocker quiz or framed by the line close-up.
  const blocksDefender=(id:string)=>!!play.defense?.defenders.some(d=>d.role===model.jobs[id]?.target);
  const blockers = play.players.filter(p => blocksDefender(p.id));
  const focusedBlock=blocksDefender(selected);
  const shots = useMemo(() => paused ? [] : breakdown(play,model,selected),[paused,play,model,selected]);
  const subset = useMemo(() => isolate(play,model,selected,isolation),[play,model,selected,isolation]);
  const activeShot = reel?.shots[reel.index];
  const stopVideo = useCallback(() => { setReel(undefined); setPlaying(false); },[]);
  const { supported, begin, paint, finish, cancel, status, video, error } = useStudioVideo(stopVideo);
  const busy = status !== 'idle';
  const cancelButton = useRef<HTMLButtonElement>(null);
  const recordButton = useRef<HTMLButtonElement>(null);
  const saveVideo = useRef<HTMLAnchorElement>(null);
  const wasBusy = useRef(false);
  const markers = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (busy) cancelButton.current?.focus({ preventScroll:true });
    else if (wasBusy.current) (saveVideo.current ?? recordButton.current)?.focus();
    wasBusy.current = busy;
  },[busy]);
  useLayoutEffect(() => {
    const strip = markers.current;
    if (!strip) return;
    const reveal = () => {
      const selected = strip.children[currentIndex];
      if (!selected) return;
      const bounds = strip.getBoundingClientRect(), button = selected.getBoundingClientRect();
      if (button.left < bounds.left || button.right > bounds.right) {
        strip.scrollLeft += (button.left + button.right - bounds.left - bounds.right) / 2;
      }
    };
    reveal();
    window.addEventListener('resize',reveal);
    return () => window.removeEventListener('resize',reveal);
  },[currentIndex,events,present]);
  const ask = quiz.active && !quiz.answer;
  const footView = three && camera==='feet';
  const previousPlant=plants.filter(t=>t<time-.00001).at(-1);
  const nextPlant=plants.find(t=>t>time+.00001);
  const hidePaths = ask || (footView ? !footPaths : hidden);
  const setCursor = (cursor: number) => { progress.current = cursor; setTime(cursor); };
  const seek = (cursor: number) => {
    setReel(undefined); setPlaying(false);
    if (paused) return;
    const mark=events.find(event=>Math.abs(cursor-event.t)<1e-6);
    setCursor(mark?.t??(Math.abs(cursor-duration)<1e-6?duration:cursor));
  };
  const close = () => onClose(selected, time);
  useLayoutEffect(() => {
    const el = dialog.current!;
    const initial = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    el.showModal?.();
    if (!el.open) el.setAttribute('open', '');
    return () => { document.body.style.overflow = initial; el.close?.(); };
  }, []);
  useEffect(() => {
    if (paused || !playing || (reel && !ready)) return;
    let raf = 0;
    let start: number | undefined;
    const from = progress.current;
    const tick = (now: number) => {
      start ??= now;
      if (reel) {
        const active = reel.shots[reel.index];
        const window = cutTime(active, now - start, speed);
        setCursor(window.time);
        if (window.done) {
          const i = reel.index + 1;
          const next = reel.shots[i];
          if (!next) { void finish(); setReel(undefined); setPlaying(false); return; }
          setSelected(next.player);
          setCamera(next.view);
          setClean(!next.diagram);
          if (next.diagram) { setHidden(false); setWide(true); }
          setCut(v => v + 1);
          setCursor(next.from);
          setReel({ shots:reel.shots, index:i });
          return;
        }
        raf = requestAnimationFrame(tick);
        return;
      }
      const next = from + speed * (now - start) / 1000;
      if (next >= duration && !loop) { if(outcome)signal(); setCursor(duration); setPlaying(false); return; }
      setCursor(next >= duration ? replayStart + (next-replayStart) % (duration-replayStart) : next);
      raf = requestAnimationFrame(tick);
    };
    const pause = () => { if (document.hidden) setPlaying(false); };
    document.addEventListener('visibilitychange', pause);
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', pause); };
  }, [paused, playing, speed, loop, duration, reel, ready, finish, outcome, signal, replayStart, restartClock]);
  useEffect(() => {
    if (paused) {
      setPlaying(false); setReel(undefined); setThree(false); setReady(false);
      progress.current = 0; setTime(0);
    }
    if (!blockId) setQuiz({ active:false });
  }, [paused, blockId]);
  const togglePlay = () => {
    if (!playable || ask || (three && !ready)) return;
    if (reel) { setPlaying(false); setReel(undefined); return; }
    if (!playing && time >= duration) setCursor(replayStart);
    setPlaying(b => !b);
  };
  const failScene = useCallback(() => { cancel(); setReel(undefined); setCapture(undefined); setPlaying(false); setThree(false); setReady(false); setFailed(true); }, [cancel]);
  const FieldScene = useFieldScene(three, failScene);
  const onReady = useCallback(() => setReady(true), []);
  const setView = (value: boolean) => {
    if (reel) { setPlaying(false); setReel(undefined); }
    if (value === three) return;
    if (!value) setCut(0);
    setLift(value&&!instant);
    setPlaying(false); setReady(false); setThree(value); setFailed(false);
  };
  const focus = (id: string) => {
    if (reel) seek(time);
    setQuiz({ active: false });
    if (isolation === 'defense') setIsolation('team');
    if (camera === 'receiver' && !model.routes.some(t=>t.playerId===id)) setCamera('coach');
    setSelected(id);
    pickDefense('');
    if(simple&&present&&!panel)setPanel('inspect');
    if (isolation === 'assignment' && camera !== 'feet') setCamera(blocksDefender(id) && (motion.available || motion.pass) ? 'line' : 'follow');
    if (Math.abs(play.players.find(p => p.id === id)?.at.x ?? 0) > 11) setWide(true);
  };
  const changePanel=(value?:typeof panel)=>{
    seek(Math.min(time,model.duration));
    if(!value)pickDefense('');
    setPanel(value);
  };
  const changeIntent=(next:boolean)=>{
    if(next===teaching)return;
    seek(replayStart);pickDefense('');teach(next);setPanel(undefined);setReveal(false);setCamera(next?'coach':live.finish?'broadcast':'qb');
    setIsolation('team');remember(undefined);setFit(!next);setCut(c=>c+1);
  };
  const startCheck = (id: string) => {
    setIsolation('team'); setView(false); setFit(false); setClean(false); setPresent(false); setHidden(false); seek(earliest); setWide(!!preSnap||!!model.liveMotion&&!model.zone);
    setSelected(id); setQuiz({ active: true });
    if (dialog.current) dialog.current.scrollTop = 0;
  };
  const choose = (role: string) => setQuiz({ active: true, answer: role });
  const changeVersion = (next: boolean) => {
    if (later === next) return;
    setReveal(false);
    if(alternate?.finish && time>alternate.duration)setCursor(alternate.duration);
    if(alternate && time<(alternate.preSnap?.start??-1))setCursor(alternate.preSnap?.start??-1);
    setReel(undefined); setIsolation('team'); setPlaying(false); setFit(false); setClean(false); setCamera('coach'); setQuiz({ active: false }); setLater(next);
  };
  const showCut = (view: Cut, tour: boolean) => {
    setView(true);
    setQuiz({active:false});
    setIsolation('team');
    setCamera(view.view);
    setClean(!view.diagram);
    if (view.diagram) { setHidden(false); setWide(true); }
    setSelected(view.player);
    setCut(v=>v+1);
    setCursor(tour ? view.from : view.to);
    setReel(tour ? {shots,index:0} : undefined);
    setPlaying(tour);
    if (tour) setSpeed(.25);
    if (dialog.current) dialog.current.scrollTop = 0;
  };
  const label = later ? 'Playbook · Rev ' + play.revision : simple ? context+' · Rev '+play.revision+' · '+(exploring?'Explore · rules':'Teach · assignments') : context;
  const freeze = async () => {
    if (capture || (three && !ready) || ask) return;
    seek(time);
    const id = ++sequence.current;
    setCameraError(false);
    const done = (image: HTMLCanvasElement) => {
      if (sequence.current !== id) return;
      setCapture(undefined);
      setPad({id, image, time, later, teaching,tactical, three, camera, selected, clean, wide, hidden:hidePaths, isolation, fit: motion.enabled,
        title: (play.name || 'Untitled play') + '  /  ' + event.label,
        angle: three ? cameraNames[camera] : '2D board',
        subtitle: ['Private staff review', label, person?.role, run ? 'Unreviewed example' : 'Coach draft',
          time<0&&response ? response.message : motion.pass ? 'Pass protection' : motion.enabled ? 'Illustrative fit' : play.defense?.defenders.length ? 'Held defense' : 'Offense only', 'Illustrative timing'].filter(Boolean).join('   ·   '),
        strokes: [], note:'' });
    };
    setCapture({id,done});
    if (!three) {
      try { done(await photographSheet(stage.current!.querySelector('svg.ccr-sheet')!)); }
      catch { setCameraError(true); setCapture(undefined); }
    }
  };
  const recall = (snapshot: ReviewFrame) => {
    setPad(undefined);
    teach(!!snapshot.teaching);setTactical(!!snapshot.tactical);
    setLater(snapshot.later);
    setSelected(snapshot.selected);
    setIsolation(snapshot.isolation);
    setView(snapshot.three);
    setCamera(snapshot.camera);
    setFit(snapshot.fit);
    setWide(snapshot.wide);
    if (snapshot.three && snapshot.camera==='feet') setFootPaths(!snapshot.hidden);
    else setHidden(snapshot.hidden);
    setClean(snapshot.clean);
    setCut(v=>v+1);
    seek(snapshot.time);
    if (dialog.current) dialog.current.scrollTop=0;
  };
  const step = (direction: number) => {
    const at = time + direction / 30;
    // At 24 ticks, accumulated floating-point error must not keep the ball on the QB.
    const mark = [...events.map(e => e.t), duration].find(t => Math.abs(t - at) < 1e-9);
    seek(mark ?? Math.min(duration, Math.max(earliest, at)));
  };
  const prev = [...events].reverse().find(e => e.t < time - 1e-7);
  const next = events.find(e => e.t > time + 1e-7);
  const warning = model.zone && !frame.ball;
  const selectedNumber = person && syntheticNumber(person.role,true);
  const stopTour = () => { if (reel) seek(time); };
  const upcoming=steps?.find(s=>s.at>time+1e-7);
  const scan=readPrompt(play,model,time);
  const receiver=play.players.find(p=>p.id===outcome?.targetId)?.role;
  const readKey=play.defense?.defenders.find(p=>p.id===outcome?.keyId)?.role;
  const atWhistle=!!outcome&&time>=outcome.whistle-1e-6;
  const flight=motion.football?.phase==='flight';
  const statusText=steps&&!outcome&&time>=duration?'Whistle · QB keeps possession':scan?.label??(outcome&&(atWhistle ? 'Whistle · '+model.events.at(-1)?.detail :
    time>=outcome.contact&&outcome.result==='tackle'?'Contact · '+receiver+(outcome.ground&&time>=outcome.ground.down?' down':'') :
    time>=outcome.arrival?(outcome.result==='incomplete'?'Pass broken up':outcome.kind==='run'?(time>=outcome.arrival+.55?'Run · RB':'Handoff · RB'):'Catch · '+receiver) :
    flight?'Throw to '+receiver :
    outcome.kind==='pass' && time>=outcome.readAt-.37?(qb.kind==='coach'&&!readKey?'QB read · Coach order':readKey?'QB reads '+readKey:'QB read'):time<0?(preSnap?event.label:'Pre-snap'):time<.25?'Snap':model.pass?.timing??'Mesh'));
  const ballLabel = frame.ball && (!subset || subset.showBall) ? 'Ball · ' + (carrier?.role ||
    (outcome?.result==='incomplete'&&time>=outcome.arrival?'Incomplete':flight?'In flight':'Snap')) : 'Teaching view';
  // The host grants drafting separately from permission to edit staff rules.
  // A comparison, recording or alternate revision must never supply a lesson.
  const pinMoment=!fiveStaffOnly&&play.concept?.id!=='counter-gt@1'&&minimal&&onPin&&!paused&&!newer&&!comparing&&isolation==='team'&&
    !quiz.active&&!busy&&!reel&&!capture&&!pad&&!pairs
    ?()=>onPin({time,selected,...(defense&&{defenderId:defense}),camera,three,teaching:!outcome,clean,hidden,tactical,wide})
    :undefined;
  // This display is local to rehearsal. A stunt, rush or fit never relabels
  // the starting technique. Leave the paused lesson and captured play alone.
  const allowTechniques=minimal&&front.length>0&&!quiz.active&&!busy&&!reel&&!capture&&!pad&&!pairs;
  const techniques=allowTechniques&&showTechniques?front:undefined;
  const snapTechniques=time<=0?techniques:undefined;
  const snapLabels=useMemo(()=>snapTechniques?Object.fromEntries(
    snapTechniques.map(t=>[t.id,shortTechniqueCode(t.code)])):undefined,[snapTechniques]);
  const inspectDefender=(id:string)=>{
    setPlaying(false);
    pickDefense(id);
    if(!inspecting&&!comparing)setPanel('inspect');
  };
  return (
    <dialog ref={dialog} className={minimal ? "ccr ccr-simple" : "ccr"} aria-label="Play rehearsal" onCancel={e => { e.preventDefault(); if (busy) cancel(); else close(); }}
      onKeyDown={e=>{
        if (busy || e.altKey || e.metaKey || e.ctrlKey || ask || pad || e.target instanceof HTMLSelectElement ||
          e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
        if (e.key === ',' || e.key === '.') { e.preventDefault(); if (playable) step(e.key === ',' ? -1 : 1); }
        if (e.key.toLowerCase() === 'k') { e.preventDefault(); if (!e.repeat) togglePlay(); }
      }}>
      <div className="ccr-content" inert={busy}>
        <header className="ccr-head">
          <div className="ccr-brand">
            <svg viewBox="0 0 40 40" width="34" height="34" fill="none" aria-hidden="true">
              <path d="M36 9L30 3H13L3 13v14l10 10h17l6-6M29 13l-3-3h-9l-6 6v8l6 6h9l3-3" stroke="currentColor" strokeWidth="4.6"/>
              <path d="M18 20h18m-5-5 5 5-5 5" stroke="currentColor" strokeWidth="3.6" />
            </svg>
            <span>Coach Core AI<small>Play studio</small></span>
          </div>
          <div className="ccr-title">
            <h2>{play.name || 'Untitled play'}</h2>
            <p>{label} · {play.defense?.packageId?defensiveLook(play):<>{play.defense&&play.defense.frontId!=='43-over'&&frontName(play.defense.frontId)+' · '}{simple?coverName(play):play.formation.name+(play.defense?.coverageId?' · '+play.defense.coverageId.replace('-', ' '):'')}</>}</p>
          </div>
          {!simple && three && !quiz.active && <button type="button" onClick={()=>{stopTour();setPlaying(false);setPairs(true);}}>Paired motion</button>}
          <span className="ccr-flag">{install.badge}</span>
          {pinMoment&&<button className="ccr-prepare" type="button" disabled={three&&!ready} onClick={()=>{
            setPlaying(false);
            setPanel('lesson');
            jumpToLesson();
          }}>Prepare lesson</button>}
          {simple ? <button type="button" disabled={quiz.active} onClick={()=>{
            changePanel(); setPresent(v=>!v); setReveal(false);
            if(!present){setIsolation('team');remember(undefined);}
          }}>{minimal?'More tools':'Fewer tools'}</button> :
          <button type="button" className="ccr-icon" aria-label={present ? 'Show coaching panel' : 'Presentation mode'}
            disabled={quiz.active} onClick={() => setPresent(v => !v)}>{present ? <Minimize /> : <Maximize />}</button>}
          {menuLabel ? <button type="button" onClick={close}>{menuLabel}</button>
            : <button type="button" className="ccr-icon" aria-label="Close rehearsal" onClick={close}><X /></button>}
        </header>
        {(!custom||paused||!minimal||install.damaged||install.check.findings.some(f=>f.options?.length))&&<InstallNotice play={source} readOnly={!staffControls}/>}
        {newer && <div className="ccr-compare">
          <ArrowLeftRight size={18} />
          <button type="button" aria-pressed={!later} onClick={() => changeVersion(false)}>Practice · Rev {pin.revision}</button>
          <button type="button" aria-pressed={later} onClick={() => changeVersion(true)}>Playbook · Rev {newer.revision}</button>
          <span>Read only · Practice stays on revision {pin.revision}</span>
        </div>}
        <div className={'ccr-layout' + (present&&!panel ? ' ccr-present' : '')+(comparing?' study-compare':'')}>
          <main className="ccr-main">
            <div className="ccr-top">
              <div className="ccr-toggle ccr-mode">
                <button type="button" aria-pressed={!three} onClick={() => setView(false)}><MapIcon size={16}/>2D</button>
                <button type="button" aria-pressed={three} onClick={() => setView(true)} disabled={paused || ask}><Box size={16} />3D</button>
              </div>
              {minimal&&!paused&&<>
                <div className="ccr-toggle study-modes" role="group" aria-label="Playback behavior">
                  <button type="button" aria-pressed={!exploring} onClick={()=>changeIntent(true)}>Teach</button>
                  <button type="button" aria-pressed={exploring} disabled={!live.finish&&!checks(live)} onClick={()=>changeIntent(false)}>Explore</button>
                </div>
                <button type="button" aria-pressed={inspecting} onClick={()=>changePanel(inspecting?undefined:'inspect')}>Inspect</button>
                <button type="button" aria-pressed={comparing} disabled={!outcome} onClick={()=>changePanel(comparing?undefined:'compare')}>Compare</button>
              </>}
              {three ? <select aria-label="Camera angle" value={camera} onChange={e => { stopTour(); remember(camera); setCamera(e.target.value as Camera); if (e.target.value === 'feet') { setClean(false); setFootPaths(false); } }}>
                {outcome&&isolation==='team'&&<option value="broadcast">Follow the play</option>}
                {outcome?.ground&&isolation==='team'&&<option value="contact">Tackle close-up</option>}
                <option value="coach">Coach angle</option><option value="top">Overhead</option><option value="side">Sideline</option>
                {isolation !== 'defense' && <option value="player">Player close-up</option>}
                {motion.available && (!subset || subset.showBall) && <option value="exchange">Handoff close-up</option>}
                {(motion.available || motion.pass) && blockers.length > 0 && isolation !== 'defense' && (isolation !== 'assignment' || focusedBlock) && <option value="line">Line close-up</option>}
                {isolation !== 'defense' && model.routes.some(t=>t.playerId===selected) && <option value="receiver">Receiver close-up</option>}
                {isolation !== 'defense' && person && <option value="feet">Footwork</option>}
                <option value="end">End zone</option>{isolation !== 'defense' && <option value="follow">Follow player</option>}
                {(!subset || subset.showBall) && play.players.some(p => p.role === 'QB') && <option value="qb">QB view</option>}
              </select> : run && isolation !== 'assignment' && <button type="button" aria-pressed={!wide} disabled={ask} onClick={() => setWide(x => !x)}><Focus size={17} />{wide ? 'Box view' : 'Full field'}</button>}
              {!quiz.active && <label className="ccr-filter" title="Isolate a group"><Layers size={15} />
                <select aria-label="Players shown" value={isolation} onChange={e=>{
                  stopTour();
                  const group = e.target.value as Isolation;
                  setIsolation(group);
                  if((camera==='broadcast'||camera==='contact')&&group!=='team')setCamera('coach');
                  if (group === 'defense') { setCamera('coach'); setWide(true); }
                  else if (group === 'assignment') {
                    if (Math.abs(person?.at.x ?? 0) > 11) setWide(true);
                    setCamera(focusedBlock && (motion.available || motion.pass) ? 'line' : 'follow');
                  }
                }}>
                  <option value="team">All players</option>
                  {person && <option value="assignment">My assignment</option>}
                  <option value="offense">Offense</option>
                  {!!play.defense?.defenders.length && <option value="defense">Defense</option>}
                </select>
              </label>}
              {!(three&&camera==='contact')&&<button type="button" className="ccr-paths" aria-label={(hidePaths || (three && clean)) ? 'Show paths' : 'Hide paths'} disabled={ask}
                onClick={() => { if (footView) { setFootPaths(clean || !footPaths); setClean(false); } else if (three && clean) { setClean(false); setHidden(false); } else setHidden(v => !v); }}>{hidePaths || (three && clean) ? <EyeOff size={18} /> : <Eye size={18} />}<span>Paths</span></button>}
              {three && camera!=='contact' && <button type="button" aria-pressed={clean} className="ccr-clean" aria-label="Clean view" onClick={() => setClean(v => !v)}
                title="Hide field graphics and labels"><Scan size={16}/><span>Clean view</span></button>}
              {!minimal && outcome && !quiz.active && <button type="button" aria-pressed={sound} disabled={noAudio} onClick={toggleSound}
                title="Sound a short whistle at the end of single-play playback">{noAudio?'Audio unavailable':'Whistle sound'}</button>}
              {!minimal && !outcome && !model.liveMotion && motion.available && !quiz.active && <button type="button" aria-pressed={motion.enabled}
                title="Show one possible defensive step and brace" onClick={() => setFit(v => !v)}>Illustrative fit</button>}
              {!quiz.active && <button className="ccr-draw" type="button" aria-label="Draw on frame"
                disabled={!!capture || (three && !ready) || pins.length>=10} title={pins.length>=10 ? 'Unpin a frame to make space' : 'Freeze this frame and draw'} onClick={freeze}><PenLine size={16}/>Draw</button>}
            </div>
            {minimal&&fiveStaffOnly&&<p className="ccr-notice" role="status">
              {custom?'Staff rehearsal only · No player lesson.':
                pressureStudy?'Blitz example · Staff only. Player lessons require a base rep with a throw.':
                live.finish?'Edited routes · Staff only. Restore the installed routes and full QB order for a player lesson.':
                'Read exercise · Staff only. Player lessons require a base rep with a throw.'}
            </p>}
            {minimal&&!live.finish&&!checks(live)&&<p className="ccr-notice" role="status">{live.pass?.heldReason??'Assignment playback only. Review the drawing, protection and read before exploring a finish.'}</p>}
            {pinError&&!(panel==='lesson'&&pinMoment)&&<p role="alert" className="ccr-notice">{pinError}</p>}
            {failed && <p role="alert" className="ccr-notice">3D is unavailable. Your play and time are still here in 2D.</p>}
            {warning && <p role="alert" className="ccr-notice">{model.warnings[0]}</p>}
            {cameraError && <p className="ccr-notice" role="alert">Unable to capture this frame. Your play is unchanged.</p>}
            <div ref={stage} className="ccr-stage" data-response={response&&!paused?play.reaction?.kind:undefined}
              data-front={play.defense?.frontId} data-call={play.defense?.packageId??'base'} data-post={play.defense?.rotation??play.defense?.coverageId} data-time={time} data-view={three ? '3d' : '2d'} data-selected={selected} data-mode={exploring?'explore':'teach'} data-look={play.defense?.coverageId}>
              {three ? <SceneBoundary failed={failScene}>
                {FieldScene && <FieldScene lift={lift&&!instant} tactical={tactical} onPlants={indexFeet} isolate={subset} cut={cut} capture={capture} ghost={!hidePaths && !clean && !subset ? ghost : undefined}
                    recordFrame={status === 'recording' && activeShot && reel ? (canvas,overlay) => paint(canvas, {
                      overlay: clean ? undefined : overlay, defense:!!play.defense?.defenders.length,
                      title: (play.name || 'Untitled play') + '  /  ' + label,
                      shot: (reel.index+1) + ' / ' + reel.shots.length + '    ' + activeShot.title,
                      cue: activeShot.diagram && ghost ? 'Gold shows the selected route. Teal shows the other revision.' : activeShot.cue,
                      time, fit: motion.enabled, pass:motion.pass, carrier:run || motion.pass ? ballLabel : person?.role || 'Route',
                      progress:(reel.index+(time-activeShot.from)/(activeShot.to-activeShot.from))/reel.shots.length,
                    }) : undefined}
                    unitLabels={clean||camera==='contact'?undefined:snapLabels}
                    model={model} motion={motion} defenderFocus={panel?defense:undefined} clean={clean||camera==='contact'} box={!wide} play={play} positions={frame.positions} paths={model.paths} ball={frame.ball}
                    headings={frame.headings} selected={selected} pickDefenders={minimal&&!comparing} onSelect={(id,fromDefense)=>{
                      if(minimal&&!comparing&&fromDefense)inspectDefender(id);
                      else focus(id);
                    }} camera={camera} time={time}
                    hidePaths={hidePaths} onFailure={failScene} onReady={onReady} />}
                {!ready && <p className="ccr-loading" role="status">Preparing the 3D field…</p>}
              </SceneBoundary> :
                <RehearsalField time={time} isolate={subset} motion={motion} play={play} model={model} frame={frame} selected={selected}
                  techniques={snapTechniques} inspectDefender={(techniques || (minimal&&response&&time<0))&&!comparing?inspectDefender:undefined}
                  onSelect={focus} box={!wide} hidePaths={hidePaths} ghost={!hidePaths && !clean && !subset ? ghost : undefined}
                  target={panel&&defense?play.defense?.defenders.find(d=>d.id===defense)?.role:hidePaths ? undefined : job?.target} pick={ask ? choose : undefined} />}
              {three && ready && <div className="ccr-lens" aria-hidden="true">
                <Aperture size={15}/>{activeShot ? '0'+((reel?.index ?? 0)+1)+' / 0'+shots.length : cameraNames[camera]}
              </div>}
              {three && ready && activeShot && <div className="ccr-lower"><strong>{activeShot.title}</strong>{activeShot.cue}</div>}
              <div className="ccr-ball">{ballLabel}</div>
              {statusText&&!reel&&!quiz.active&&<div className={'ccr-live-call'+(atWhistle?' stopped':'')} data-testid="live-call">{statusText}</div>}
            </div>
            {techniques&&!comparing&&isolation!=='offense'&&(!three||(!clean&&camera!=='contact'))&&
              <FrontStrip play={play} style={techniqueStyle} selected={defense} onPick={inspectDefender}/>}
            <div className="ccr-legend">
              <span>{three && camera==='feet' ? (clean ? 'Turn off Clean view to see foot contacts' : 'Simulated weight shift · Step between plants') : outcome && !ask ? 'Illustrative rep · '+(outcome.kind==='run'?'Run fit':model.pass?.timing) : motion.pass && !ask ? 'No confirmed throw. Check the route and protection.' : motion.enabled ? 'Illustrative fit · One possible reaction. No outcome predicted.' : ask ? 'Pick the first target for ' + person?.role : three ? (ghost && !clean && !hidePaths && !subset ? 'Dashed teal shows the other revision' : 'Drag to orbit · Scroll to zoom · Double-click to reset')
                : ghost && !hidePaths && !subset ? 'Dashed teal shows the other revision' : 'Select a player to inspect the assignment'}</span>
              {footView && ready && !ask && plants.length ? <div className="ccr-plants">
                <button type="button" disabled={previousPlant===undefined} onClick={()=>previousPlant!==undefined && seek(previousPlant)}><ChevronLeft size={14}/>Previous plant</button>
                <button type="button" disabled={nextPlant===undefined} onClick={()=>nextPlant!==undefined && seek(nextPlant)}>Next plant<ChevronRight size={14}/></button>
              </div> : <span>{three ? 'Practice field · Illustrative timing' : 'Illustrative timing'}</span>}
            </div>
            <div className="ccr-transport">
              <button type="button" className="ccr-play" aria-label={playing ? 'Pause rehearsal' : 'Play rehearsal'}
                disabled={!playable || ask || (three && !ready)} onClick={togglePlay}>{playing ? <Pause /> : <Play />}</button>
              <button type="button" className="ccr-icon" aria-label="Restart at snap" disabled={paused || ask} onClick={() => seek(0)}><RotateCcw /></button>
              <div className="ccr-toggle ccr-frames">
                <button type="button" className="ccr-icon" aria-label="Step back one frame" title="Back 1/30 s"
                  disabled={ask || !playable || time <= earliest} onClick={() => step(-1)}><StepBack size={17} /></button>
                <button type="button" className="ccr-icon" aria-label="Step forward one frame" title="Forward 1/30 s"
                  disabled={ask || !playable || time >= duration} onClick={() => step(1)}><StepForward size={17} /></button>
              </div>
              <input type="range" aria-label="Rehearsal time" disabled={ask || !playable} min={earliest} max={duration} step="any"
                style={{'--progress':(100*(time-earliest)/(duration-earliest))+'%'} as React.CSSProperties}
                value={time} onChange={e => seek(Number(e.target.value))} />
              <output>{time.toFixed(2)} s</output>
              <select value={speed} disabled={!!reel} aria-label="Rehearsal speed" onChange={e => setSpeed(Number(e.target.value))}>
                {[.125, .25, .5, 1, 1.5, 2].map(s => <option key={s} value={s}>{s}×</option>)}
              </select>
              <button type="button" aria-label="Loop rehearsal" disabled={!!reel} className="ccr-icon" aria-pressed={loop} onClick={() => setLoop(v => !v)}><Repeat2 /></button>
              {minimal&&!paused&&steps&&!panel&&!quiz.active&&!reel&&<button className="ccr-jump" type="button" disabled={three&&!ready}
                onClick={()=>seek((upcoming??steps[0]).at)}>{upcoming?'Next QB read':'First QB read'}</button>}
              {minimal && !paused && !steps && (handoff!==undefined || (outcome && read)) && !panel && <button className="ccr-jump" type="button" disabled={three&&!ready} onClick={()=>{
                seek(Math.min(duration,handoff??outcome!.readAt));
                setReveal(false);
              }}>{run?'Pause at handoff':'Pause for a read'}</button>}
            </div>
            {preSnap && !paused && !reel && !ask && <div role="group" aria-label="Pre-snap movement"
              style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center',padding:'4px 0'}}>
              <button type="button" disabled={!playable || (three&&!ready)} onClick={()=>{
                setCursor(replayStart); restart(); setPlaying(true);
              }}>Play from start</button>
              <button type="button" onClick={()=>seek(0)}>Go to snap</button>
              <span>Pre-snap · {[...preSnap.moves].sort((a,b)=>a.timing.startsAt-b.timing.startsAt).map(move=>
                (play.players.find(p=>p.id===move.playerId)?.role??'Player')+' '+move.kind).join(' + ')}</span>
              {response && <span>Defense · {response.message}</span>}
            </div>}
            {minimal && !outcome && <div className="ccr-decision"><div><strong>{event.label} · {steps?'Staff example':'Authored example'}</strong><p>{event.detail}</p></div></div>}
            {minimal && !paused && outcome && read && !panel && (canCheck || (atWhistle && outcome.ground && three)) && <div className="ccr-decision">
              {atWhistle&&outcome?.ground&&three?<div className="ccr-replay">
                <button type="button" disabled={!ready} onClick={()=>{
                  setCamera('contact');setIsolation('team');setCut(c=>c+1);
                  setCursor(Math.max(0,outcome.contact-.42));setLoop(false);setPlaying(true);
                }}><RotateCcw size={16}/>Replay tackle</button>
                <span role="status">See the wrap and landing up close.</span>
              </div>:canCheck && <AnswerCheck
                key={JSON.stringify([attempt,play.revision,readId,readQuestion,readAnswer,install.staff.version])}
                nodeId={readId} question={readQuestion??read.question} onFocus={()=>setPlaying(false)}
                answer={(readAnswer??read.answer)+(outcome.kind==='pass'&&!play.installPolicy?' This rep goes to '+(steps?receiver:outcome.reason.split(' · ')[1] || receiver)+'.':'')}/>}
            </div>}
            <div ref={markers} className="ccr-steps" role="group" aria-label="Teaching checkpoints">
              {events.map((e, i) => <button type="button" key={e.t} aria-pressed={i === currentIndex} disabled={paused || ask}
                onClick={() => seek(e.t)}><span>{e.label}</span><small aria-hidden="true">{e.t.toFixed(2)}</small></button>)}
            </div>
            <div className="ccr-caption">
              <button type="button" className="ccr-icon" aria-label="Previous checkpoint" disabled={paused || ask || !prev} onClick={() => prev && seek(prev.t)}><ChevronLeft /></button>
              <div><strong>{event.label}</strong><p>{event.detail}</p></div>
              <button type="button" className="ccr-icon" aria-label="Next checkpoint" disabled={paused || ask || !next} onClick={() => next && seek(next.t)}><ChevronRight /></button>
            </div>
          </main>
          {minimal&&!paused&&panel&&<StudyPanel play={play} model={model} motion={motion} time={time}
            techniques={techniques} techniqueStyle={techniqueStyle}
            selected={selected} focus={focus} defense={defense} pickDefense={pickDefense} comparing={comparing}
            variants={variants} variant={variant} choose={id=>{
              seek(Math.min(time,Math.max(model.duration,variants.find(v=>v.id===id)?.model.duration??0)));
              chooseVariant(id);
            }} events={events} index={currentIndex} seek={seek}
            lessonJump={panel==='lesson'&&pinMoment?lessonJump:undefined}
            pin={pinMoment} loading={three&&!ready} pinError={pinError}>
            {!comparing&&staffControls&&<FilmRules key={defense||selected} play={source}
              focusRole={play.defense?.defenders.find(d=>d.id===defense)?.role??person?.role}
              stop={()=>{setPlaying(false);seek(0);}}/>}
            <label>Field graphics<select value={clean?'clean':hidden?'labels':'paths'} onChange={e=>{
              setClean(e.target.value==='clean');setHidden(e.target.value!=='paths');setFootPaths(e.target.value==='paths');
            }}>
              <option value="paths">Assignments and labels</option><option value="labels">Labels only</option>
              <option value="clean">Clean 3D view</option>
            </select></label>
            {allowTechniques&&<div className="ccr-dl-view">
              <button type="button" aria-pressed={showTechniques} onClick={()=>setShowTechniques(value=>!value)}>DL techniques</button>
              {techniques&&<>
                {time>0&&<button type="button" onClick={()=>seek(0)}>View snap</button>}
                <p>{three&&clean?'Choose labels to see numbers on the field.':
                    three&&camera==='contact'?'Use the coach angle to see the numbers.':
                    isolation==='offense'?'Show all players to see the front.':
                    'Numbers show alignment at the snap. Choose a lineman under the field.'}</p>
                {techniques.some(t=>t.ambiguous)&&<p>Letters mark gaps. Edge means wide of a tackle with no attached tight end.</p>}
                <p role="status">{techniques.find(t=>t.id===defense)?.description}</p>
              </>}
            </div>}
            <button type="button" aria-pressed={tactical} onClick={()=>setTactical(v=>!v)}>Tactical 3D</button>
            <button type="button" aria-pressed={instant} onClick={()=>setInstant(v=>!v)}>Instant switch</button>
            {three&&backAngle&&<button type="button" onClick={()=>{setCamera(backAngle);remember(camera);}}>Previous angle</button>}
          </StudyPanel>}
          {!present && <aside className="ccr-side">
            {!quiz.active && shots.length > 0 && <section className="ccr-study">
              <div className="ccr-study-head"><h3><Film size={19}/>{simple?'Play angles':'Film study'}</h3><span>{shots.length} angles</span></div>
              <button className="ccr-primary ccr-tour" type="button" disabled={three && !ready}
                onClick={()=>reel ? seek(time) : showCut(shots[0],true)}>
                {reel ? <Square size={15} fill="currentColor"/> : <Play size={16} fill="currentColor"/>}
                {reel ? 'Stop walkthrough' : 'Play walkthrough'}
                <span>0.25×</span>
              </button>
              <div className="ccr-shots">
                {shots.map((s,i)=><button type="button" key={s.action} aria-label={s.action} title={s.cue}
                  aria-pressed={three && s.view===camera && (activeShot ? s.action===activeShot.action : Math.abs(time-s.to)<1e-6)}
                  onClick={()=>showCut(s,false)}>
                  <i aria-hidden="true">{(i+1).toString().padStart(2,'0')}</i>
                  <b>{s.title}</b><small>{s.to.toFixed(2)} s</small><ArrowUpRight size={16}/>
                </button>)}
              </div>
              {supported && <div className="ccr-export">
                <button type="button" ref={recordButton} disabled={!!reel || (three && !ready)}
                  title="Save a silent video on this device" onClick={()=>{
                    if (begin(label + (!run && person ? ' · ' + person.role : '') + (motion.pass ? ' · Pass protection' : motion.enabled ? ' · Illustrative fit' : play.defense?.defenders.length ? ' · Held defense' : ' · Offense only'))) showCut(shots[0],true);
                  }}><Video size={16}/>Record walkthrough</button>
                {video && <><a ref={saveVideo} aria-label="Save video" download={'Coach-Core-walkthrough.'+video.extension} href={video.url}>
                  <Download size={16}/>Save video · {video.extension.toUpperCase()}</a><small>{video.description} · Silent</small></>}
                {error && <p role="alert">{error}</p>}
              </div>}
            </section>}
            {three && !quiz.active && !ask && person && !simple && showFilm && <FilmReference role={person.role} zone={model.zone&&!!motion.football}
              route={model.routes.find(r=>r.playerId===person.id)} swing={footView ? swing : undefined} time={time} seek={seek}/>}
            {!quiz.active && pins.length > 0 && <section className="ccr-pins">
              <div className="ccr-kicker">Pinned frames · {pins.length} / 10</div>
              {pins.map(p => <div key={p.id}>
                <button type="button" className="ccr-pin-open" aria-label={'Open pinned frame '+p.id} onClick={()=>{seek(time);setPad(p);}}>
                  <Thumb frame={p}/><span>{p.note || p.angle}<small>{p.time.toFixed(2)} s · {p.angle}</small></span>
                </button>
                <button type="button" className="ccr-icon" aria-label={'Unpin frame '+p.id} onClick={()=>setPins(pins.filter(f=>f.id!==p.id))}><X/></button>
              </div>)}
              <small>Session only · Open a frame to save a PNG.</small>
            </section>}
            {diff && !ask && <section className="ccr-changes">
              <h3>{diff.roles.length} {diff.roles.length === 1 ? 'position' : 'positions'} changed</h3>
              {diff.team.length > 0 && <p>Also review {diff.team.join(', ').toLowerCase()}.</p>}
              {!diff.team.length && !diff.roles.length && <p>No changes to the compared coaching details.</p>}
              {diff.roles.map(d => <button type="button" key={d.id} aria-pressed={selected === d.id} onClick={() => focus(d.id)}>
                <b>{d.name}</b> {d.changes.join(' · ')}
                {d.before !== d.after && <small>{d.before} → {d.after}</small>}
              </button>)}
            </section>}
            {!ask && !run && qb.kind !== 'none' && <section aria-label="QB guidance">
              <div className="ccr-kicker">{qb.kind === 'review' ? 'QB review required' :
                qb.kind === 'coach' ? 'QB progression · Coach selected' : 'Quarterback read · ' + (qb.title ?? 'Smash')}</div>
              {!!(protection || play.defense?.rotation || play.defense?.pressureIds?.length) &&
                <p>{pressureLook(play)}{protection && ' · ' + protection.title}</p>}
              {answer && <p><strong>Hot · </strong>{answer}</p>}
              <p>{qb.reason}</p>
              {qb.lines.length > 0 && <ol>{qb.lines.map((line,i) => <li key={i}>{i + 1}. {line}</li>)}</ol>}
            </section>}
            <section className="ccr-focus">
              <div className="ccr-kicker">{ask ? 'Target check' : 'Position focus'}</div>
              <h3><span>{person?.role ?? '—'}</span>{ask ? 'Who is your first target?' : job?.title || (person ? 'No assignment' : 'Off this sheet')}</h3>
              {three && selectedNumber && <div className="ccr-number"><Shirt size={14}/>Sample jersey #{selectedNumber}</div>}
              {person?.label && person.label !== person.role && <p>{person.label}</p>}
              {quiz.answer && <p role="status" className="ccr-feedback">{quiz.answer === job?.target ? 'Correct for this draft.' : 'You picked ' + quiz.answer + '. This draft calls for ' + job?.target + '.'}</p>}
              {ask ? <div className="ccr-choices">{play.defense?.defenders.filter(d => (Math.abs(d.at.x) < 7 && d.at.y <= 7) || d.role===job?.target || (run&&!model.zone&&d.role.startsWith('CB')))
                .map(d => <button type="button" key={d.id} onClick={() => choose(d.role)}>{d.role}</button>)}</div>
                : <p>{job?.detail === job?.title ? 'From the assignment on this play.' : job?.detail ?? 'Check with the coach before teaching this position.'}</p>}
              {blockId && blockers.length > 0 && <div className="ccr-actions" data-node-id={blockId}>
                {!ask && <button type="button" className="ccr-check"
                  onClick={() => startCheck(quiz.answer ? blockers[(blockers.findIndex(p => p.id === selected) + 1) % blockers.length].id
                    : focusedBlock ? selected : blockers[0].id)}><Target size={16} />{quiz.answer ? 'Next blocker' : 'Check a blocker'}</button>}
                {quiz.active && <button type="button" onClick={() => setQuiz({ active: false })}>End check</button>}
              </div>}
            </section>
            {!ask && <section>
              <div className="ccr-kicker">Offense · {play.players.length}</div>
              <div className="ccr-roles">{play.players.map(p => <button type="button" key={p.id} aria-pressed={p.id === selected}
                title={p.label || p.role} onClick={() => focus(p.id)}>{p.label || labelFor(p.role,install.staff,install.jurisdiction.season,'offense')}</button>)}</div>
            </section>}
            {!quiz.active && time<0 && response ? <section className="ccr-assumption">
              <h4><LocateFixed size={16}/>Before the snap</h4>
              <p>The marked defenders reach their saved spots by the snap. Their called fits and coverage still apply.</p>
            </section> : !quiz.active && !outcome && !model.liveMotion && motion.available && <section className="ccr-assumption">
              <h4><LocateFixed size={16}/>{motion.enabled ? 'Illustrative response' : 'Saved defense'}</h4>
              <p>{motion.enabled ? 'The front braces and linebackers take a read step. The stored alignment stays unchanged.' :
                'Defenders hold their positions. Turn on Illustrative fit to compare one possible reaction.'}</p>
            </section>}
            {three && !quiz.active && <section className="ccr-assumption">
              <h4><Aperture size={16}/>Movement sources</h4>
              <p>Football film guides the heel lift, turns, braking, block and exchange. CMU motion supplies the running, receiving and bracing poses. The rig solves foot and hand contact for this play.</p>
              <small>Atlanta Falcons minicamp · CC BY 3.0 · DVIDS · CMU Graphics Lab</small>
            </section>}
            {!ask && model.warnings.length > 0 && <section>
              <div className="ccr-kicker">Coach review · {model.warnings.length}</div>
              <ul>{model.warnings.map((w, index) => <li key={index}>{w}</li>)}</ul>
            </section>}
            {!ask && play.notes && <section><div className="ccr-kicker">Coaching notes</div><p>{play.notes}</p></section>}
          </aside>}
        </div>
      </div>
      {busy && <div className="ccr-recording">
        <strong role="status">{status === 'encoding' ? 'Finishing video…' : 'Recording · ' + ((reel?.index ?? 0)+1) + ' / ' + shots.length}</strong>
        <span>Keep this tab open · No audio</span>
        <button type="button" ref={cancelButton} onClick={()=>cancel()}>Cancel recording</button>
      </div>}
      {pairs && <Suspense fallback={<div role="status">Loading paired motion…</div>}><PairStudio onClose={()=>setPairs(false)}/></Suspense>}
      {pad && <ReviewPad key={pad.id} initial={pad} pinned={pins.some(p=>p.id===pad.id)} onClose={()=>setPad(undefined)}
        onJump={recall} onSave={frame=>{
          setPins(prev=>[frame,...prev.filter(f=>f.id!==frame.id)]);
          setPad(undefined);
        }} />}
    </dialog>
  );
}
