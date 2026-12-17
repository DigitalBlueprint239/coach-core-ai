import {clearDemoStaff} from '../playbook2/v4/staffStorage';
import {readInstall} from '../playbook2/v4/useInstall';
import React,{useEffect,useRef,useState} from 'react';
import {House,ArrowRight,ArrowLeft,BookOpen,CalendarDays,ClipboardCheck,Clapperboard,MapPin,Printer,RotateCcw,UsersRound} from 'lucide-react';
import type {PlayDocV4} from '../../football-core';
import type {Pause} from '../playbook2/v4/executionStudy';
import {card,familyCard,prepare,restoreMoments,saveMoments,type Moment} from './studioLesson';
import {PlayerMoment,PrintedMoments,StudioPractice} from './StudioPractice';
import {draftRef,clearDrafts} from './coachDraftStore';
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
import {chooseAthlete,lesson,needsReview} from './training';
import {topics} from './lessonTopics';
import {familyFor} from './logistics';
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
  if(role==='Player'&&needsReview(a))return ['Coach','Review as coach','Review'];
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
  const [team,showTeam]=useState<PlayDocV4|undefined>(previewCall?.play);
  const [openAt,setOpenAt]=useState<{time?:number;selected?:string;resume?:Pause;source?:Moment['source']}>({});
  const rehearse=(play:PlayDocV4,time?:number,selected?:string,resume?:Pause,source?:Moment['source'])=>{
    report('');setOpenAt({time,selected,resume,source});showTeam(play);
  };
  const [initialCards]=useState(()=>{
    try{return {rows:trial?[]:restoreMoments(),failed:false};}
    catch{return {rows:[],failed:true};}
  });
  const [unreadable,blocked]=useState(initialCards.failed);
  const [moments,put]=useState<Moment[]>(initialCards.rows);
  const [memory,inMemory]=useState(false);
  const [pinError,report]=useState('');
  function saveCards(rows:Moment[]){
    put(rows);
    try{saveMoments(rows);inMemory(false);}
    catch{inMemory(true);}
  }
  function addMoment(pause:Pause){
    if(!team||trial||role!=='Coach')return;
    if(unreadable){report('Unable to open saved moments. Reset the demo to start fresh.');return;}
    if(moments.length>=12){report('Practice holds 12 moments. Remove one in Practice first.');return;}
    try{
      const install=readInstall(team);
      if(install.paused('3d')) throw Error('Review this play with your staff first.');
      const m=prepare(install.projected,pause,day.selected,openAt.source??draftRef(team));
      saveCards([m,...moments]);showTeam(undefined);choose('Practice');
    }catch{report('Check this assignment before adding a moment.');}
  }
  const [session,restart]=useState(0),[saved,sync]=useState(false);
  const reset=useRef<HTMLDialogElement>(null),heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{
    if(trial){trial.observe(day);return;}
    const resume=role==='Coach'&&(screen==='Review'||screen==='Assign')?screen:undefined;
    sync(save({day,role,desk:{...desk,resume}}));
  },[day,role,desk,screen,trial]);
  const choose=(s:Screen,keepFocus=false,rosterFilter:Filter='Every player')=>{
    if(s==='Roster')setFilter(rosterFilter);
    preview(s);
    window.scrollTo(0,0);
    if(!keepFocus)requestAnimationFrame(()=>heading.current?.focus({preventScroll:true}));
  };
  const student=current(day),a=lesson(day),first=student.name.split(' ')[0];
  const switchTo=(r:Role,s?:Screen,keepFocus=false)=>{
    as(r);
    if(r==='Coach'&&['Player','Parent'].includes(role))selectFilm(a.rep);
    choose(s??(r==='Coach'&&['Player','Parent'].includes(role)?'Review':landing(r)),keepFocus);
  };
  const focusOn=(id:number)=>{
    change(chooseAthlete(day,id));selectFilm(lesson(day,id).rep);choose('Review');
  };
  const begin=(rep:Rep,cue?:number)=>{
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
  const pending=day.roster.filter(p=>needsReview(lesson(day,p.number)));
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
        {filmRoom&&<div className="desk-actions">
          {unfinished&&<button className="hub-link" onClick={()=>focusOn(unfinished.number)}>Resume reply to {unfinished.name.split(' ')[0]}</button>}
          <button onClick={()=>choose('Replies')}><ClipboardCheck/>Player replies <span className="reply-count">{replies}</span></button>
        </div>}
        {coach&&screen==='Practice'&&<button onClick={()=>window.print()}><Printer/>Print practice</button>}
        {coach&&screen==='Review'&&<button onClick={()=>choose('Replies')}>All replies <ArrowRight/></button>}
      </header>
      <div key={role+screen+session}>
        {coach&&screen==='Home'&&<CoachHome day={day} replies={replies} practice={()=>choose('Practice')}
          roster={value=>choose('Roster',false,value)} review={()=>choose('Replies')}/>}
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
          next={pending.length&&!needsReview(a)?{name:pending[0].name,open:()=>focusOn(pending[0].number)}:undefined}
          asPlayer={trial?undefined:()=>switchTo('Player')} reassign={()=>begin(a.rep)}/>}
        {coach&&screen==='Roster'&&<Roster key={filter} {...teamProps} focusOn={focusOn} initial={filter}/>}
        {coach&&screen==='Practice'&&!trial&&<>
          {memory&&<p role="alert">Practice moments are in memory only. Reloading will lose these changes.</p>}
          {unreadable&&<p role="alert">This tab could not open saved moments. Existing data was left in place.</p>}
          <StudioPractice key={moments.length} rows={moments} day={day} save={saveCards}
            review={m=>rehearse(m.play,undefined,undefined,m.pause,m.source)}
            preview={n=>{change(chooseAthlete(day,n));switchTo('Player');}}/>
        </>}
        {(coach||role==='Assistant')&&screen==='Practice'&&<Plan {...teamProps} assistant={role==='Assistant'} rehearse={rehearse} library={()=>choose('Playbook')}/>}
        {(coach||role==='Coordinator')&&screen==='Playbook'&&<Study canEdit={coach&&!trial} {...teamProps} coordinator={role==='Coordinator'} initial="Plays" initialChoice={previewCall?.id} rehearse={rehearse}/>}
        {role==='Parent'&&!trial&&moments.map((m,i)=>{
          const family=familyCard(m,role,day.selected);
          return family&&<section className="moment" aria-label="Approved family summary" key={i}>
            <small>Coach approved · {family.position} · Rev {family.revision}</small>
            <h2>{family.title}</h2><p>{family.summary}</p>
          </section>;
        })}
        {role==='Parent'&&<Family day={{...day,familyPrompt:a.shared?topics[a.rep].home:undefined}}
          change={d=>change({...d,familyPrompt:undefined})}/>}
        {role==='Player'&&!trial&&moments.map((m,i)=>{
          const lessonCard=card(m,role,day.selected);
          return lessonCard&&<PlayerMoment key={i} lesson={lessonCard}/>;
        })}
        {role==='Player'&&<Player {...teamProps} moveOn={trial?undefined:moveOn}/>}
        {role==='Manager'&&<Manager {...teamProps}/>}
        {(role==='Owner'||role==='Operator'||role==='Reviewer')&&<Oversight role={role} {...teamProps}/>}
      </div>
      <footer>
        <span>Fictional team · {saved?'Saved in this tab':'In memory'}</span>
        {!trial&&!filmRoom&&role!=='Player'&&<button className="hub-link" onClick={moveOn}>{action}<ArrowRight/></button>}
        {!trial&&<button className="hub-link" onClick={()=>reset.current?.showModal()}><RotateCcw/>Reset demo</button>}
      </footer>
    </main>
    {coach&&screen==='Practice'&&<FieldSheet day={day}><PrintedMoments rows={moments}/></FieldSheet>}
    {team&&<RehearsalDialog staffControls={coach&&!trial} cinema initialFit simple read={demoRead(team)} play={team} pinError={pinError} onPin={coach&&!trial?addMoment:undefined} context={draftRef(team)||openAt.source?'Local draft':'Playbook'} initialCamera="broadcast"
      resume={openAt.resume} initialTime={openAt.time} initialPlayer={openAt.selected??team.players.find(p=>p.role==='QB')?.id} menuLabel="Back to play" onClose={()=>showTeam(undefined)}/>}
    <dialog ref={reset} aria-label="Reset the sample practice" className="hub-reset"><h2>Reset this demo?</h2>
      <p>This clears changes for all nine roles, including local film and notes in this tab and demo Staff Rulebooks saved in this browser.</p>
      <div className="hub-line"><button onClick={()=>reset.current?.close()}>Cancel</button>
        <button className="hub-primary" onClick={()=>{reset.current?.close();const cleared=clearDemoStaff();change(freshDay());update(freshDesk());library.reset();clearDrafts();blocked(false);saveCards([]);report(cleared?'':'Browser storage is blocked. Saved rulebooks may remain.');restart(s=>s+1);switchTo('Coach','Home');}}>Reset practice</button></div></dialog>
  </div>;
}
