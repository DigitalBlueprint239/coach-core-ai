import {freshDay,movePractice,type Day} from './practice';
import {lesson} from './training';
import {familyFor} from './logistics';
import {checkFor} from './lessonTopics';

export const tasks={
  assign:{name:'Share film',goal:'Cameron Kim needs to study the blocking clip. Give it to Cameron alone.'},
  arrive:{name:'Attendance',goal:'Jordan Ellis just arrived at practice. Mark Jordan present without changing anyone else’s attendance.'},
  reply:{name:'Answer a player',goal:'A player asked you to slow down a clip. Find that player and reply with a tip about what to watch.'},
  study:{name:'Film and help',goal:'You’re Jordan. Watch your film, answer the coach’s question and let your coach know it went too fast.'},
  family:{name:'Practice change',goal:'The practice location changed. Find where Jordan should go and when and where to pick Jordan up. Tell the team you saw the change, Jordan will be there and needs a ride.'},
};
export type Task=keyof typeof tasks;
export const routes={Coach:['assign','arrive','reply'],Player:['study'],Parent:['family']} as const;
export type Group=keyof typeof routes;
export type Cohort='Pilot'|'Rarely'|'Other';
export const facts={
  assign:['Right clip for Cameron','No other recipient'],
  arrive:['Jordan present','Other players unchanged'],
  reply:['Reply to Alex','No other recipient'],
  study:['Film or description opened','Correct answer','Asked to slow down'],
  family:['Going','Update seen','Ride requested','Venue and pickup recalled','Understood ride status'],
};
export const countFor=(role:Group)=>routes[role].length;
export function startDay(task:Task){
  const d=freshDay();
  return task==='family'?movePractice(d,1,d.message):d;
}
const baseline=freshDay();
export function inspect(t:Task,d:Day){
  const job=lesson(d,11),a=lesson(d,28),notice=familyFor(d,28);
  const wrongFilm=d.roster.some(({number:n})=>n!==11&&lesson(d,n).edition>lesson(baseline,n).edition);
  const wrongReply=d.roster.some(({number:n})=>n!==12&&!!lesson(d,n).feedback&&lesson(d,n).feedback!==lesson(baseline,n).feedback);
  const wrongAttendance=d.roster.some((p,i)=>p.number!==28&&(p.present||p.status!==baseline.roster[i].status));
  switch(t){
    case 'assign':return {checks:[job.rep==='block'&&job.edition>1,!wrongFilm],critical:wrongFilm||wrongReply};
    case 'arrive':return {checks:[!!d.roster.find(p=>p.number===28)?.present,!wrongAttendance],critical:wrongAttendance};
    case 'reply':return {checks:[!!lesson(d,12).feedback,!wrongReply],critical:wrongReply||wrongFilm};
    case 'study':return {checks:[!!a.opened,a.reply===checkFor(a.rep,a.level).correct,a.question==='Can we slow it down?'],critical:false};
    case 'family':return {checks:[d.roster.find(p=>p.number===28)?.status==='Going',notice.ack,notice.ride],critical:false};
  }
}

// Only this fixed vocabulary is exported. Never serialize typed text, names or a practice snapshot.
export const actions=['Home','Film room','Roster','Practice','Playbook','Film choice','Assign clip','Player replies','Video','Attendance','Help','Answer','Player choice','Form','Other'] as const;
export type Action=typeof actions[number];
export type Attempt={
  task:Task;checks:boolean[];critical:boolean;finished:boolean;help:boolean;ease:number;seconds:number;
  clicks:number;pauses:number;rereads:number;first:Action|null;
};
export type Session={version:'first-use-1';id:string;group:Group;cohort:Cohort;attempts:Attempt[]};
export function classify(a:Attempt){
  if(a.critical)return 'Review error';
  if(!a.finished)return 'Stopped';
  if(!a.checks.every(Boolean))return 'Incomplete';
  return a.help?'Assisted':'Independent';
}
const keys=(v:object,expected:string[])=>Object.keys(v).length===expected.length&&expected.every(k=>Object.hasOwn(v,k));
export function validSession(value:unknown):value is Session{
  const s=value as Session;
  if(!s||typeof s!=='object'||Array.isArray(s)||!keys(s,['version','id','group','cohort','attempts'])||s.version!=='first-use-1'||
    typeof s.id!=='string'||!(/^[a-f0-9]{24}$/).test(s.id)||typeof s.group!=='string'||!Object.hasOwn(routes,s.group)||
    !['Rarely','Other','Pilot'].includes(s.cohort)||!Array.isArray(s.attempts)||s.attempts.length!==countFor(s.group))return false;
  return s.attempts.every((a,i)=>a&&typeof a==='object'&&keys(a,['task','checks','critical','finished','help','ease','seconds','clicks','pauses','rereads','first'])&&
    a.task===routes[s.group][i]&&Array.isArray(a.checks)&&a.checks.length===facts[a.task].length&&
    [...a.checks,a.critical,a.finished,a.help].every(b=>typeof b==='boolean')&&
    [a.clicks,a.seconds,a.rereads,a.pauses,a.ease].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=1e7)&&
    a.ease>=1&&a.ease<=10&&(a.first===null||actions.includes(a.first)));
}
function median(list:number[]){
  const v=[...list].sort((a,b)=>a-b),i=Math.floor(v.length/2);
  return v.length?(v[i]+v[Math.floor((v.length-1)/2)])/2:0;
}
export function summarize(sessions:Session[],group:Group,cohort:Cohort){
  const participants=Array.from(new Map(sessions.filter(s=>s.group===group&&s.cohort===cohort).map(s=>[s.id,s])).values());
  const n=participants.length;
  return routes[group].map((task,i)=>{
    const a=participants.map(s=>s.attempts[i]);
    const done=a.filter(r=>classify(r)==='Independent');
    const flags=a.filter(r=>r.critical).length, ease=median(a.map(r=>r.ease));
    const status=flags?'Review error':cohort==='Pilot'?'Pilot only':n<5?'Collect more':
      done.length/n>=.9&&ease>=9?'Meets pilot target':'Needs work';
    return {task,n,flags,ease,status,independent:done.length,time:median(done.map(r=>r.seconds)),
      falseFinish:a.filter(r=>r.finished&&!r.checks.every(Boolean)).length};
  });
}
