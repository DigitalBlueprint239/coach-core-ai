import {PlaybookBackup} from './PlaybookBackupDialog';
import {LessonLanguage} from './LessonLanguage';
import {useLessonLanguage} from '../playbook2/v4/useLessonLanguage';
import {TeachPlayMenu} from './TeachPlayMenu';
import {bookKey,clearDemoStaff,readStored,subscribeStaff} from '../playbook2/v4/staffStorage';
import React,{useCallback,useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {House,ArrowRight,ArrowLeft,BookOpen,CalendarDays,ClipboardCheck,Clapperboard,MapPin,Printer,RotateCcw,UsersRound} from 'lucide-react';
import type {PlayDocV4} from '../../football-core';
import type {Pause} from '../playbook2/v4/executionStudy';
import {canReplay,card,familyLessons,pinLesson,recordLessonAction,restoreMoments,saveMoments,type Moment} from './studioLesson';
import {pendingPlayFollowUps} from './playFollowUp';
import {PlayerMoment,PrintedMoments,StudioPractice} from './StudioPractice';
import {clearCoachConcepts,clearCoachFormations} from './coachFormations';
import {draftRef,clearDrafts,type DraftRef} from './coachDraftStore';
import {draftCallId,installDraft,installedDraft,resolveInstalledDraft} from './installedDrafts';
import {RehearsalDialog} from '../playbook2/v4/RehearsalDialog';
import type {Rep} from '../playbook2/v4/scene/pairSignals';
import '../playbook2/theme.css';
import '../playbook2/v4/playbook4.css';
import './demo.css';
import {FieldSheet} from './FieldSheet';
import {Family,Manager} from './Families';
import {Oversight} from './Oversight';
import {Plan} from './Staff';
import {Roster,type Filter} from './Team';
import {CoachHome} from './CoachHome';
import {FilmLibrary,useFilmLibrary} from './FilmLibrary';
import {demoRead,practicePlay} from './rehearsal';
import {plays} from './catalog';
import {Study} from './Study';
import {Player} from './Player';
import {CoachLesson,ReviewQueue} from './Lessons';
import {ClipList,GameFilm} from './GameFilm';
import {chooseAthlete,lesson} from './training';
import {canReviewFilm,filmReady} from './filmReadiness';
import type {FilmKind} from '../../football-core/filmInstall';
import {ClassroomBoard} from '../playbook2/v4/FilmBoard';
import {topics} from './lessonTopics';
import {clearManagerDraft,familyFor,storedPublishedRevision} from './logistics';
import {clockText,current,endOf,freshDay,locations,roles,type Role,type Day} from './practice';
import {restore,save} from './session';
import './development.css';
import './simple.css';
import {cleanDesk,freshDesk,setDraft,type Desk} from './coachDesk';
import {useCompact} from './compact';
import './ease.css';
import {TeamBrand} from './TeamBrand';
import './brand/teamBrand.css';

const smallRole:Record<Role,string>={Coach:'Head coach',Player:'Player',Parent:'Parent',Manager:'Manager',
  Coordinator:'Coordinator',Assistant:'Assistant',Owner:'Owner',Reviewer:'Reviewer',Operator:'Operator'};
const pages={Home:House,Roster:UsersRound,Practice:CalendarDays,Playbook:BookOpen,'Film room':Clapperboard};
type Screen=keyof typeof pages|'Replies'|'Assign'|'Review';
const landing=(r:Role):Screen=>r==='Coordinator'?'Playbook':r==='Assistant'?'Practice':'Home';
const next:Record<Role,Role>={Coach:'Player',Player:'Parent',Parent:'Manager',Manager:'Assistant',Assistant:'Coordinator',
  Coordinator:'Coach',Owner:'Reviewer',Reviewer:'Operator',Operator:'Coach'};
// Give a presenter one relevant handoff while keeping every role directly available.
function nextStep(day:Day,role:Role,screen:Screen):[Role,string,Screen?]{
  const a=lesson(day),name=current(day).name.split(' ')[0];
  if(role==='Player'&&canReviewFilm(a))return ['Coach','Review as coach','Review'];
  if(role==='Player'&&a.shared)return ['Parent','Open family question'];
  if(role==='Parent'&&familyFor(day,day.selected).ride&&!familyFor(day,day.selected).reviewed)return ['Manager','Review ride request'];
  if(role==='Parent'&&a.discussed)return ['Coach','See coach update','Review'];
  if(role==='Coach'&&screen==='Practice'&&day.installed.length)return ['Assistant','Run a station'];
  if(role==='Coach'&&screen==='Playbook'&&day.oversight.reviews.some(r=>r.staff&&!r.decision))return ['Reviewer','Review flagged rule'];
  if(role==='Coach'&&screen==='Review')return ['Player',a.feedback?'Read as '+name:'Study as '+name];
  if(role==='Assistant'&&day.staff.report)return ['Coach','Read station report','Practice'];
  if(role==='Coordinator'&&day.proposed)return ['Coach','Review as head coach','Practice'];
  return [next[role],roles[next[role]]+' view'];
}


// The optional study uses fresh fictional data and never reads or writes a demo session.
type TrialView={day:Day;role:Role;observe:(day:Day)=>void};
export function Demo({trial}:{trial?:TrialView}={}){
  const [initial]=useState<ReturnType<typeof restore>>(()=>trial?{day:trial.day,role:trial.role}:restore());
  const [day,setDay]=useState(initial.day);
  const [desk,update]=useState<Desk>(()=>initial.desk??freshDesk());
  const compact=useCompact();
  const library=useFilmLibrary();
  const [filter,setFilter]=useState<Filter>('Every player');
  const change=(next:Day)=>{
    setDay(next);
    update(value=>cleanDesk(next,value));
  };
  const [previewCall]=useState(()=>{
    if(trial || initial.role!=='Coach' || typeof window==='undefined')return;
    const call=plays.find(c=>window.location.hash==='#play/'+c.id);
    const play=call&&practicePlay(call);
    return play?{id:call!.id,play}:undefined;
  });
  const [role,as]=useState<Role>(initial.role),[screen,preview]=useState<Screen>(previewCall?'Playbook':initial.role==='Coach'&&desk.resume?desk.resume:landing(initial.role));
  const {film,drafts}=desk;
  const selectFilm=(rep:Rep)=>update(value=>value.film===rep?value:{...value,film:rep,plan:undefined});
  const [focusInstall,focusCall]=useState<string|true>();
  const [focusMoment,setFocusMoment]=useState<string|undefined>();
  const [classroom,teach]=useState<FilmKind>();
  const [homePass,pickPass]=useState<string>();
  const [team,showTeam]=useState<PlayDocV4|undefined>(previewCall?.play);
  const [openAt,setOpenAt]=useState<{time?:number;selected?:string;resume?:Pause;history?:Moment}>({});
  const rehearse=(play:PlayDocV4,time?:number,selected?:string,resume?:Pause,history?:Moment)=>{
    report('');setOpenAt({time,selected,resume,history});showTeam(play);
  };
  const [initialCards]=useState(()=>{
    try{return {rows:trial?[]:restoreMoments(),failed:false};}
    catch{return {rows:[],failed:true};}
  });
  const [unreadable,blocked]=useState(initialCards.failed);
  const [moments,put]=useState<Moment[]>(initialCards.rows);
  const currentRef=team&&draftRef(team);
  const currentCall=currentRef&&screen==='Practice'&&!openAt.history&&
    installedDraft(day,draftCallId(currentRef))?draftCallId(currentRef):undefined;
  // An edit in another tab must dismiss stale answers even if the player
  // or family view is already open. Subscribe only to this demo's books.
  useSyncExternalStore(subscribeStaff,()=>JSON.stringify([
    ...moments.map(({play})=>readStored(bookKey(null,play.teamId,play.ruleProfileId))),
    ...day.installed.map(id=>{
      const play=installedDraft(day,id)?.play;
      return play&&readStored(bookKey(null,play.teamId,play.ruleProfileId));
    }),
  ]),()=>'[]');
  const callWarning=currentCall&&resolveInstalledDraft(day,currentCall).reason;
  const pendingPlays=role==='Coach'&&screen==='Home'?pendingPlayFollowUps(moments):[];
  const [storageWarning,warnStorage]=useState('');
  const [pinError,report]=useState('');
  function saveCards(rows:Moment[]){
    try{saveMoments(rows);warnStorage('');}
    catch{
      // A failed write must never look like a successful withdrawal,
      // replacement or approval. Allow staff drafting in memory only.
      const releases=(list:Moment[])=>JSON.stringify(list.filter(m=>m.approved).map(m=>[m.approvalRef,m.response]));
      if(releases(rows)!==releases(moments)){
        warnStorage('Could not save. Published lessons are unchanged. Check browser storage and try again.');
        return false;
      }
      warnStorage('Practice drafts are in memory only. Reloading will lose these changes.');
    }
    // The Home link picks a starting point only. A newly saved draft can
    // remount Practice with more rows and must stay on the new moment.
    setFocusMoment(undefined);
    put(rows);
    return true;
  }
  function addMoment(pause:Pause){
    if(!team||trial||openAt.history||role!=='Coach')return;
    if(currentCall){
      const resolved=resolveInstalledDraft(day,currentCall);
      if(!resolved.play){report(resolved.reason??'Reopen the installed play.');return;}
    }
    if(unreadable){report('Unable to open saved moments. Reset the demo to start fresh.');return;}
    if(moments.length>=12){report('Practice holds 12 moments. Remove one in Practice first.');return;}
    try{
      const m=pinLesson(team,pause,day.selected);
      saveCards([m,...moments]);showTeam(undefined);choose('Practice');
    }catch{report('Check this assignment before adding a moment.');}
  }
  const [session,restart]=useState(0),[saved,sync]=useState(false);
  const [sessionWarning,warnSession]=useState('');
  // Compare against the last snapshot actually loaded or written. An edit
  // can increase local revision to the same number as a newer saved notice.
  const persisted=useRef(initial.day.logistics.revision);
  const writePractice=useCallback((snapshot:Parameters<typeof save>[0])=>{
    const disk=storedPublishedRevision();
    if(disk!==undefined&&disk!==persisted.current)return false;
    if(!save(snapshot))return false;
    persisted.current=snapshot.day.logistics.revision;
    return true;
  },[]);
  const reloadNotice=useCallback((minimum:number)=>{
    const latest=restore();
    // restore() falls back to a fresh practice if validation fails.
    if(latest.day.logistics.revision<minimum)return;
    persisted.current=latest.day.logistics.revision;
    setDay(latest.day);
    update(latest.desk??freshDesk());
    warnSession('');
    return latest.day;
  },[]);
  const reset=useRef<HTMLDialogElement>(null),heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{
    if(trial){trial.observe(day);return;}
    const resume=role==='Coach'&&(screen==='Review'||screen==='Assign')?screen:undefined;
    const ok=writePractice({day,role,desk:{...desk,resume}});
    sync(ok);
    if(!ok){
      const disk=storedPublishedRevision();
      if(disk!=null&&disk>persisted.current){
        const latest=reloadNotice(disk);
        warnSession(latest?'A newer practice was loaded. Check your last change before continuing.':
          'A newer practice could not be loaded. Your saved data has been left in place.');
      }
    }
  },[day,role,desk,screen,trial,writePractice,reloadNotice]);
  const choose=(s:Screen,keepFocus=false,rosterFilter:Filter='Every player')=>{
    focusCall(undefined);
    setFocusMoment(undefined);
    if(s==='Roster')setFilter(rosterFilter);
    if(s!=='Playbook')pickPass(undefined);
    preview(s);
    window.scrollTo(0,0);
    if(!keepFocus)requestAnimationFrame(()=>heading.current?.focus({preventScroll:true}));
  };
  function openInstall(id?:string){
    setFocusMoment(undefined);
    focusCall(id??true);
    preview('Practice');
  }
  function openPendingPlay(key:string){
    focusCall(undefined);
    setFocusMoment(key);
    preview('Practice');
    window.scrollTo(0,0);
  }
  function addSavedCall(ref:DraftRef,plan?:{goal:string;target:number}){
    if(trial||role!=='Coach')throw Error('Only the head coach can install this copy.');
    const next=installDraft(day,ref,plan);
    // A storage error must not promise an installed play or dismiss the draft.
    if(!writePractice({day:next,role,desk:{...cleanDesk(next,desk),resume:undefined}}))
      throw Error('Team install could not be saved. Your play is still in My plays. Check this tab’s storage and try again.');
    change(next);
    showTeam(undefined);
    openInstall(draftCallId(ref));
  }
  const student=current(day),a=lesson(day),first=student.name.split(' ')[0];
  const showCues=!trial&&(role==='Coach'||role==='Coordinator'||role==='Assistant');
  const cues=useLessonLanguage('local-example',role!=='Coach',showCues);
  const switchTo=(r:Role,s?:Screen,keepFocus=false)=>{
    cues.reset();
    teach(undefined);showTeam(undefined);
    as(r);
    if(r==='Coach'&&['Player','Parent'].includes(role))selectFilm(a.rep);
    choose(s??(r==='Coach'&&['Player','Parent'].includes(role)?'Review':landing(r)),keepFocus);
  };
  const focusOn=(id:number)=>{
    change(chooseAthlete(day,id));selectFilm(lesson(day,id).rep);choose('Review');
  };
  const begin=(rep:Rep,cue?:number)=>{
    if(!filmReady({rep,level:a.level})){selectFilm(rep);choose('Film room');return;}
    update(value=>({...value,film:rep,plan:{number:day.selected,edition:a.edition,rep,
      level:a.level,audience:'individual',cue}}));
    choose('Assign');
  };
  const coachTitles:Record<Screen,string>={Home:'Team home','Film room':'Film room',Playbook:'Playbook',Practice:'Tuesday practice',
    Roster:'Team roster',Replies:'Player replies',Assign:'Assign a clip',Review:student.name};
  const title=role==='Coach'?coachTitles[screen]:
    role==='Player'?first+'’s film room':role==='Parent'?first+'’s practice':role==='Owner'?'Staff access':
    role==='Coordinator'?'Playbook':role==='Assistant'?'Run the station':role==='Manager'?'Team operations':
    role==='Reviewer'?'Review a rule':'Support triage';
  const coach=role==='Coach', filmRoom=coach&&screen==='Film room';
  const active=screen==='Review'||screen==='Assign'||screen==='Replies'?'Film room':screen;
  const practice=(coach&&screen==='Practice')||role==='Assistant'||role==='Manager';
  const pending=day.roster.filter(p=>canReviewFilm(lesson(day,p.number)));
  const replies=pending.length;
  const unfinished=pending.find(p=>drafts[p.number]);
  const picker=<ClipList key="picker" rep={film} select={selectFilm}/>;
  const [destination,action,page]=nextStep(day,role,screen);
  const moveOn=()=>switchTo(destination,page);
  const teamProps={day,change};
  return <div className="hub simple">
    <a href="#coach-content" className="skip-tools">Skip to main content</a>
    <header className="hub-side">
      <TeamBrand/>
      {coach&&<nav aria-label="Coach tools">
        {(Object.keys(pages) as (keyof typeof pages)[]).map(s=>{const Icon=pages[s];return <button key={s} aria-current={active===s?'page':undefined} onClick={()=>choose(s)}><Icon aria-hidden/>{s}</button>;})}
      </nav>}
      {trial?<strong className="trial-role">{roles[role]}</strong>:<div className="hub-switch">
        <label htmlFor="demo-role">Demo role</label>
        <select id="demo-role" value={role} onChange={e=>switchTo(e.target.value as Role,undefined,true)}>
          {(Object.keys(roles) as Role[]).map(r=><option key={r} value={r}>{compact?smallRole[r]:roles[r]}</option>)}
        </select>
      </div>}
    </header>
    <main>
      {coach&&active==='Film room'&&!filmRoom&&<button className="hub-link film-back" onClick={()=>{library.teaching();choose('Film room');}}><ArrowLeft/>Back to clips</button>}
      <header><div><h1 tabIndex={-1} id="coach-content" ref={heading}>{title}</h1>
        {practice&&<p><MapPin/>{locations[day.place]} · Dec 15 · {clockText(0)} – {endOf(day)}</p>}</div>
        {showCues&&<LessonLanguage choice={cues}/>}
        {filmRoom&&<div className="desk-actions">
          {unfinished&&<button className="hub-link" onClick={()=>focusOn(unfinished.number)}>Resume reply to {unfinished.name.split(' ')[0]}</button>}
          <button onClick={()=>choose('Replies')}><ClipboardCheck/>Player replies <span className="reply-count">{replies}</span></button>
        </div>}
        {coach&&screen==='Practice'&&<button onClick={()=>window.print()}><Printer/>Print practice</button>}
        {coach&&screen==='Review'&&<button onClick={()=>choose('Replies')}>All replies <ArrowRight/></button>}
      </header>
      {sessionWarning&&<div role="alert">{sessionWarning} <button type="button" onClick={()=>warnSession('')}>Dismiss</button></div>}
      <div key={role+screen+session}>
        {!trial&&(role==='Coordinator'||role==='Assistant')&&<details className="staff-examples">
          <summary>{role==='Coordinator'?'Review teaching examples for a proposal':'Walk through a play'}</summary>
          <TeachPlayMenu viewer={role} onOpen={kind=>teach(kind)}/>
        </details>}
        {coach&&screen==='Home'&&<CoachHome day={day} replies={replies} pendingPlays={pendingPlays} openPendingPlay={openPendingPlay} teach={trial?undefined:teach} openPass={trial?undefined:id=>{pickPass(id);choose('Playbook');}} teamInstall={()=>openInstall()} practice={()=>choose('Practice')}
          roster={value=>choose('Roster',false,value)} review={()=>choose('Replies')} openSavedHelp={focusOn}/>}
        {filmRoom&&<FilmLibrary library={library}><div className="film-grid">
          {compact&&picker}
          <GameFilm key="film" rep={film} onAssign={cue=>begin(film,cue)}/>
          {!compact&&picker}
        </div></FilmLibrary>}
        {coach&&screen==='Replies'&&<ReviewQueue day={day} focusOn={focusOn} drafts={drafts}/>}
        {coach&&(screen==='Assign'||screen==='Review')&&<CoachLesson {...teamProps}
          key={screen==='Review'?day.selected:film} rep={screen==='Review'?a.rep:film} review={screen==='Review'}
          drafts={drafts} saved={saved} plan={desk.plan}
          editPlan={plan=>update(value=>({...value,plan}))}
          editDraft={draft=>update(value=>({...value,drafts:setDraft(value.drafts,day.selected,draft)}))}
          next={pending.length&&!canReviewFilm(a)?{name:pending[0].name,open:()=>focusOn(pending[0].number)}:undefined}
          asPlayer={trial?undefined:()=>switchTo('Player')} reassign={()=>begin(a.rep)}/>}
        {coach&&screen==='Roster'&&<Roster key={filter} {...teamProps} focusOn={focusOn} initial={filter}/>}
        {coach&&screen==='Practice'&&!trial&&<>
          {storageWarning&&<p role="alert">{storageWarning}</p>}
          {unreadable&&<p role="alert">This tab could not open saved moments. Existing data was left in place.</p>}
          <StudioPractice key={moments.length} rows={moments} day={day} save={saveCards} focusMomentKey={focusMoment}
            review={m=>rehearse(m.play,undefined,undefined,m.pause,m)}
            preview={n=>{change(chooseAthlete(day,n));switchTo('Player');}}/>
        </>}
        {coach&&screen==='Practice'&&callWarning&&<p role="alert">{callWarning}</p>}
        {(coach||role==='Assistant')&&screen==='Practice'&&<Plan reviewCalls={coach&&!trial} focusInstall={coach?focusInstall:undefined} {...teamProps} assistant={role==='Assistant'} rehearse={rehearse} library={()=>choose('Playbook')}/>}
        {(coach||role==='Coordinator')&&screen==='Playbook'&&<Study openInstall={coach&&!trial?openInstall:undefined} onInstall={coach&&!trial?addSavedCall:undefined} canEdit={coach&&!trial} {...teamProps} coordinator={role==='Coordinator'} initial="Plays" initialChoice={coach&&homePass?homePass:previewCall?.id} rehearse={rehearse}/>}
        {role==='Parent'&&!trial&&familyLessons(moments,role,day.selected).map((family,i)=>
          <section className="moment" aria-label="Approved family summary" key={i}>
            <small>Coach approved · {family.position} · Rev {family.revision} · Lesson {family.version}</small>
            <h2>{family.title}</h2><p>{family.summary}</p>
            {family.pauses>1&&<p>{family.pauses} practice moments</p>}
          </section>)}
        {role==='Parent'&&<Family day={{...day,familyPrompt:a.shared?topics[a.rep].home:undefined}}
          change={d=>change({...d,familyPrompt:undefined})}/>}
        {role==='Player'&&!trial&&moments.map(m=>{
          const lessonCard=card(m,role,day.selected);
          return lessonCard&&<PlayerMoment key={m.approvalRef} lesson={lessonCard} respond={action=>{
            const next=recordLessonAction(moments,m,role,day.selected,action);
            return next!==moments&&saveCards(next);
          }}/>;
        })}
        {role==='Player'&&<Player {...teamProps} moveOn={!trial&&(canReviewFilm(a)||a.shared)?moveOn:undefined}/>}
        {role==='Manager'&&<Manager {...teamProps} practiceId={trial?null:undefined}
          saveNotice={trial?undefined:next=>writePractice({day:next,role,desk:cleanDesk(next,desk)})}
          reloadNotice={trial?undefined:reloadNotice}/>}
        {(role==='Owner'||role==='Operator'||role==='Reviewer')&&<Oversight role={role} {...teamProps}/>}
      </div>
      <footer>
        <span>Fictional team · {saved?'Saved in this tab':'In memory'}</span>
        {!trial&&!filmRoom&&role!=='Player'&&<button className="hub-link" onClick={moveOn}>{action}<ArrowRight/></button>}
        {coach&&!trial&&screen==='Home'&&<PlaybookBackup onRestored={()=>{
          put(restoreMoments());blocked(false);restart(s=>s+1);
        }}/>}
        {!trial&&<button className="hub-link" onClick={()=>reset.current?.showModal()}><RotateCcw/>Reset demo</button>}
      </footer>
    </main>
    {coach&&screen==='Practice'&&<FieldSheet day={day}><PrintedMoments rows={moments}/></FieldSheet>}
    {showCues&&classroom&&<ClassroomBoard kind={classroom} readOnly={!coach} cues={cues}
      slant={practicePlay(plays.find(c=>c.id==='slant-flat')!)!}
      zone={practicePlay(plays.find(c=>c.id==='inside-zone@1')!)!}
      close={()=>teach(undefined)}/>}
    {team&&!callWarning&&(!openAt.history||canReplay(openAt.history))&&<RehearsalDialog staffControls={coach&&!trial&&!openAt.history&&!currentCall} cinema initialFit simple read={demoRead(team)} play={team} pinError={pinError} onPin={coach&&!trial&&!openAt.history?addMoment:undefined} context={openAt.history?'Read only':currentCall?'Team install':draftRef(team)?'My plays':'Playbook'} initialCamera="broadcast"
      resume={openAt.resume} initialTime={openAt.time} initialPlayer={openAt.selected??team.players.find(p=>p.role==='QB')?.id} menuLabel="Back to play" onClose={()=>showTeam(undefined)}/>}
    <dialog ref={reset} aria-label="Reset the sample practice" className="hub-reset"><h2>Reset this demo?</h2>
      <p>This clears changes for all nine roles, including local film, saved plays, formations, route concepts and notes in this tab and demo Staff Rulebooks, new-play competition and lesson language saved in this browser. Downloaded backups are kept.</p>
      <div className="hub-line"><button onClick={()=>reset.current?.close()}>Cancel</button>
        <button className="hub-primary" onClick={()=>{
          reset.current?.close();
          if(!saveCards([])){switchTo('Coach','Practice');return;}
          const next=freshDay(),nextDesk=freshDesk();
          // Explicit reset can replace a newer snapshot, including a draft made at Rev 0.
          const resetSaved=save({day:next,role:'Coach',desk:nextDesk});
          if(resetSaved)persisted.current=0;
          const managerCleared=clearManagerDraft();
          const cleared=clearDemoStaff();
          change(next);update(nextDesk);library.reset();clearDrafts();
          const formationsCleared=clearCoachFormations(),conceptsCleared=clearCoachConcepts();
          blocked(false);report('');
          warnSession(resetSaved&&managerCleared&&cleared&&formationsCleared&&conceptsCleared?'':'Browser storage is blocked. Some saved changes may remain.');
          restart(s=>s+1);switchTo('Coach','Home');
        }}>Reset practice</button></div></dialog>
  </div>;
}
