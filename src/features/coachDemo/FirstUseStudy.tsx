import React,{useEffect,useRef,useState} from 'react';
import {Demo} from './Demo';
import {facts,inspect,actions,classify,routes,startDay,summarize,tasks,validSession,
  type Session,type Task,type Attempt,type Group,type Action} from './firstUse';
import './studySession.css';
import {ArrowRight,ClipboardList,Shirt,UsersRound,Check} from 'lucide-react';
import coachView from './brand/field.svg';
import playerView from './brand/field.svg';
import familyView from './brand/field.svg';
import {TeamBrand} from './TeamBrand';
const roleIcons={Coach:ClipboardList,Player:Shirt,Parent:UsersRound};
const covers={
  Coach:{photo:coachView,alt:'A coach and player talk on the sideline.',message:<>See the game<br/>together.</>},
  Player:{photo:playerView,alt:'A player speaking in the huddle.',message:<>Own your<br/>next rep.</>},
  Parent:{photo:familyView,alt:'A family cheering from the stands.',message:<>Game day<br/>starts at home.</>},
};

type Phase='setup'|'ready'|'doing'|'rate'|'done'|'review';
const roles=Object.keys(routes) as Group[];
const frequency={Rarely:'Infrequent users who prefer help',Other:'Other new users',Pilot:'Pilot or returning tester'};
const makeID=()=>Array.from(crypto.getRandomValues(new Uint8Array(12)),x=>x.toString(16).padStart(2,'0')).join('');
const short=(t:Task)=>tasks[t].name;
function category(el:Element):Action{
  const b=el.closest('button,select,input,label,a,summary,textarea,video');
  if(!b)return 'Other';
  if(b.closest('.clip-list'))return 'Film choice';
  if(b.closest('.player-help'))return 'Help';
  if(b.closest('.hub-answers'))return 'Answer';
  if(b.id==='desk-player')return 'Player choice';
  if(b.getAttribute('aria-label')?.startsWith('Check in'))return 'Attendance';
  const label=b.textContent?.trim()||'';
  if(label==='Check in players')return 'Attendance';
  if(label==='Open practice plan')return 'Practice';
  if(label.startsWith('Player replies'))return 'Player replies';
  if(b.closest('nav')||label==='Assign clip')return actions.find(v=>v===label)??'Other';
  if(b.closest('.game-film'))return 'Video';
  return 'Form';
}
type End=Omit<Attempt,'finished'|'help'|'ease'>;
function Work({task,end}:{task:Task;end:(r:End)=>void}){
  const [day]=useState(()=>startDay(task));
  const clock=useRef({day,start:performance.now(),last:performance.now(),critical:false,
    clicks:0,pauses:0,rereads:0,first:null as Action|null});
  const goal=useRef<HTMLDialogElement>(null);
  const [trial]=useState(()=>({day,role:roles.find(r=>routes[r].some(t=>t===task))!,observe:(d:typeof day)=>{
    clock.current.day=d;
    if(inspect(task,d).critical)clock.current.critical=true;
  }}));
  useEffect(()=>{
    window.scrollTo(0,0);
    document.getElementById('coach-content')?.focus({preventScroll:true});
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true;};
    window.addEventListener('beforeunload',warn);
    return ()=>window.removeEventListener('beforeunload',warn);
  },[]);
  function finish(){
    const m=clock.current;
    end({task,checks:inspect(task,m.day).checks,critical:m.critical,clicks:m.clicks,pauses:m.pauses,rereads:m.rereads,
      first:m.first,seconds:Math.max(1,Math.round((performance.now()-m.start)/1000))});
  }
  return <div className="research-run">
    <div onClickCapture={e=>{
      const el=e.target as Element;
      if(!el.closest('button,select,input,summary,a,textarea,video'))return;
      const m=clock.current,now=performance.now();
      if(now-m.last>=10000)m.pauses++;
      m.first??=category(el);m.clicks++;m.last=now;
    }}><Demo trial={trial}/></div>
    <div className="study-bar" role="group" aria-label="Test controls">
      <span className="study-count">Task {routes[trial.role].findIndex(t=>t===task)+1} of {routes[trial.role].length}</span>
      <button onClick={()=>{clock.current.rereads++;goal.current?.showModal();}}>Read task</button>
      <button onClick={finish}>End task</button>
    </div>
    <dialog className="study-goal" ref={goal} aria-label="Your task">
      <p>{tasks[task].goal}</p><button onClick={()=>goal.current?.close()}>Back</button>
    </dialog>
  </div>;
}
function Pick({question,name,options}:{question:string;name:string;options:string[]}){
  return <fieldset><legend>{question}</legend>{options.map((o,i)=><label key={o}><input name={name} type="radio" value={i} required/>{o}</label>)}</fieldset>;
}
function Rate({capture,store}:{capture:End;store:(a:Attempt)=>void}){
  return <form onSubmit={e=>{
    e.preventDefault();
    const form=new FormData(e.currentTarget),checks=[...capture.checks];
    let critical=capture.critical;
    if(capture.task==='family'){
      const plan=form.get('plan'),ride=form.get('ride');
      checks.push(plan==='2',ride==='1');
      critical ||=plan==='0'||plan==='1'||ride==='0';
    }
    store({...capture,checks,critical,finished:form.get('finish')==='0',help:form.get('help')==='1',ease:Number(form.get('ease'))});
  }}>
    <h1 tabIndex={-1}>How did it go?</h1>
    <Pick question="Did you finish the task?" name="finish" options={['Yes','No or unsure']}/>
    <Pick question="Did another person help you?" name="help" options={['No','Yes']}/>
    {capture.task==='family'&&<>
      <Pick name="plan" question="Which plan did you see?" options={['North field · 5:45 PM at West gate','Indoor turf · 5:45 PM at West gate','Indoor turf · 5:45 PM at Main lobby','Unsure']}/>
      <Pick name="ride" question="What is the ride status?" options={['A ride is confirmed','A ride still needs arranging','Unsure']}/>
    </>}
    <fieldset><legend>How easy was the task?</legend><p>1 means very hard. 10 means very easy.</p>
      <div className="scale">{Array.from({length:10},(_,i)=><label key={i}>
        <input required type="radio" name="ease" value={i+1}/><span>{i+1}</span></label>)}</div>
    </fieldset>
    <button className="primary">Continue</button>
  </form>;
}
function Report({s}:{s:Session}){
  return <article className="study-report"><h2>{s.group} · {frequency[s.cohort]}</h2>
    {s.attempts.map(a=><div className="report-row" key={a.task}>
      <h3>{short(a.task)} · {classify(a)}</h3>
      <p>{a.seconds} seconds · Ease {a.ease}/10 · {a.help?'Help received':'No help reported'} · {a.finished?'Reported done':'Stopped or unsure'}</p>
      <p>First control — {a.first??'None'}. {a.clicks} clicks, {a.pauses} gaps of 10s or more, {a.rereads} task reviews.</p>
      <ul>{a.checks.map((ok,i)=><li key={i}>{ok?'Verified':'Missing'} · {facts[a.task][i]}</li>)}</ul>
      {a.critical&&<strong>Review this attempt, even if corrected later.</strong>}
    </div>)}</article>;
}
function Dashboard(){
  const [all,put]=useState<Session[]>([]),[msg,show]=useState('');
  return <>
    <h1 tabIndex={-1}>Compare first attempts</h1>
    <p>Open saved result files together. Only include one first session per person. Pilots stay separate.</p>
    <label className="import">Load results<input type="file" multiple accept=".json" onChange={async e=>{
      const input=e.currentTarget,list=Array.from(input.files??[]),entries=new Map(all.map(s=>[s.id,s]));
      let skips=0;
      for(const f of list){
        try{
          if(f.size>16000)throw Error();
          const v:unknown=JSON.parse(await f.text());
          if(!validSession(v)||entries.has(v.id))skips++;
          else entries.set(v.id,v);
        }catch{skips++;}
      }
      input.value='';put([...entries.values()]);show(entries.size+' loaded · '+skips+' duplicates or invalid files skipped');
    }}/></label>
    <p role="status">{msg}</p>
    {!all.length&&<p>No results loaded. Files stay on this device.</p>}
    {roles.map(group=>(['Rarely','Other','Pilot'] as const).map(c=>{
      const rows=summarize(all,group,c);
      if(!rows[0].n)return null;
      return <section key={group+c} className="study-report"><h2>{group} · {frequency[c]}</h2>
        {rows.map(a=><div key={a.task} className="report-row">
          <h3>{short(a.task)} · {a.status}</h3>
          <p>{a.independent}/{a.n} independent · Median ease {a.ease}/10 · {a.time?a.time+'s median for independent attempts':'No independent time'}</p>
          <p>{a.falseFinish} thought they finished with steps missing · {a.flags} flagged for review</p>
        </div>)}</section>;
    }))}
    <details><summary>How to read the results</summary><p>Our working target for each task is at least five first-time participants in the same group, 90% independent completion, median ease of at least 9/10 and zero flagged errors. Treat small samples as a guide. Review nervous pauses and false finishes with the observer before drawing conclusions.</p></details>
    {all.map(s=><details key={s.id}><summary>{s.group} · {s.id.slice(0,6)}</summary><Report s={s}/></details>)}
  </>;
}
export function FirstUse(){
  const [phase,go]=useState<Phase>('setup');
  const [session,set]=useState<Session>();
  const [capture,record]=useState<End>();
  const [pilot,pick]=useState(true);
  const [role,selectRole]=useState<Group>('Coach');
  const task=session?routes[session.group][session.attempts.length]:undefined;
  useEffect(()=>{
    if(phase==='doing')return;
    window.scrollTo(0,0);
    document.querySelector<HTMLElement>('.study-page h1')?.focus();
  },[phase]);
  function reset(){
    set(undefined);record(undefined);pick(true);selectRole('Coach');go('setup');
  }
  if(task&&phase==='doing')return <Work task={task} end={v=>{record(v);go('rate');}}/>;
  return <main className={'study-page study-'+phase}>
    <header><TeamBrand/><span className="study-label">Team pilot</span></header>
    {phase==='setup'&&<div className="study-cover" data-role={role}>
      <img src={covers[role].photo} alt={covers[role].alt}/>
      <div className="study-motto">{covers[role].message}</div>
    </div>}
    <div className="study-inner">
      {phase==='setup'&&<>
        <h1 tabIndex={-1}>Set up a session</h1>
        <p>This practice uses a fictional team.</p>
        <form onSubmit={e=>{
          e.preventDefault();const f=new FormData(e.currentTarget);
          set({version:'first-use-1',id:makeID(),group:role,cohort:pilot?'Pilot':f.get('frequency')==='Rarely'&&f.get('comfort')==='1'?'Rarely':'Other',attempts:[]});
          go('ready');
        }}>
          <fieldset><legend>Your role</legend><div className="role-choices">{roles.map(r=>{
            const Icon=roleIcons[r];
            return <label key={r}><input checked={r===role} onChange={()=>selectRole(r)} type="radio" name="role" value={r}/>
              <Icon aria-hidden="true"/>{r}<Check className="role-check" aria-hidden="true"/></label>;
          })}</div></fieldset>
          <fieldset className="study-mode"><legend>Session type</legend>
            <label><input type="radio" name="mode" checked={pilot} onChange={()=>pick(true)}/>Pilot or returning tester</label>
            <label><input type="radio" name="mode" checked={!pilot} onChange={()=>pick(false)}/>First time using Coach Core AI</label></fieldset>
          {!pilot&&<><fieldset><legend>How often do you use a team app?</legend>
            <label><input type="radio" name="frequency" required value="Rarely"/>Rarely or never</label>
            <label><input type="radio" name="frequency" required value="Regular"/>Regularly</label></fieldset>
            <Pick name="comfort" question="When trying a new app, how do you prefer to start?" options={['Explore it on my own','Have someone show me']}/></>}
          <button className="primary">Continue <ArrowRight aria-hidden="true" size={20}/></button>
        </form>
        <button className="subtle" onClick={()=>go('review')}>Review saved results</button>
      </>}
      {phase==='ready'&&task&&session&&<>
        <p className="study-count">{session.group} · Task {session.attempts.length+1} of {routes[session.group].length}</p>
        <h1 tabIndex={-1}>{tasks[task].goal}</h1>
        <p>This is a fictional practice. We’re testing the app. Do what feels natural and choose <b>End task</b> when you’re done or stuck.</p>
        {!session.attempts.length&&<p>For adult volunteers. Use made-up details only. This tab measures actions, time and answers. No audio, video or uploads. You can quit at any time. At the end you can save a result without names or written messages.</p>}
        <button className="primary" onClick={()=>go('doing')}>{session.attempts.length?'Begin task':'I agree to begin'}</button>
      </>}
      {phase==='rate'&&capture&&session&&<Rate capture={capture} store={a=>{
        const attempts=[...session.attempts,a];
        set({...session,attempts});go(attempts.length===routes[session.group].length?'done':'ready');
      }}/>}
      {phase==='done'&&session&&<>
        <h1 tabIndex={-1}>Thank you</h1><p>Your session is complete. You decide whether to share the results. Nothing has been sent.</p>
        <a className="primary" download={'Coach-Core-'+session.group+'-'+session.id.slice(0,6)+'.json'}
          href={'data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(session))}>Save results</a>
        <details><summary>See what was measured</summary><Report s={session}/></details>
      </>}
      {phase==='review'&&<Dashboard/>}
      {phase!=='setup'&&<button className="subtle" onClick={()=>{
        if(phase==='review'||window.confirm('Clear this session from the screen? Save any results you want to keep first.'))reset();
      }}>{phase==='review'?'Back to setup':phase==='done'?'Clear and start over':'Quit without saving'}</button>}
    </div>
  </main>;
}
