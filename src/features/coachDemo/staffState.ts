import {
  emptyStationLog, fileStationReport, fromLegacy, HEAD_COACH, latestReply, LEGACY_AUTHOR,
  prompts, replyToReport, responses, stationKey, validStationLog, type StationLog,
} from './stationHistory';
import {isDraftCall,validPinnedDraft,type InstalledDraft} from './installedDrafts';
import type { Day } from './practice';
import { plays } from './catalog';
import { coachingCards } from '../../football-core/knowledge';
import { approaches } from './coaching';

import {objectives} from './practiceGoals';
export {objectives} from './practiceGoals';
export const revisions = [
  'Simplify the teaching point',
  'Check the direction with the staff',
  'Allow more reps for this call',
  'Save this for another practice',
];
export {prompts,responses} from './stationHistory';

export type RepMark = 'Met' | 'Repeat';
export type Install = {
  saved?:InstalledDraft;
  mirror: boolean;
  goal: string;
  target: number;
  revision?: string;
};
export type StaffState = {
  // Day.proposed is the next call to review. This is the rest in submission order.
  queue: string[];
  calls: Record<string, Install>;
  logs: Record<string, RepMark[]>;
  stationLog?: StationLog;
  stationReps?: Record<string,RepMark[]>;
  // Compatibility view of the last filing. History and replies live in stationLog.
  report?: { group: string; activity: string; met: number; count: number; response?: string };
  timer?: { index: number; elapsed: number; start?: number };
};
export const freshStaff = (): StaffState => ({queue:[],calls:{},logs:{},stationLog:emptyStationLog(),stationReps:{}});
export const draft = (): Install => ({mirror:false,goal:objectives[0],target:3});
const pending = (d:Day) => d.proposed ? [d.proposed,...d.staff.queue] : [];
export function proposals(d:Day) {
  return pending(d).map(id=>plays.find(p=>p.id===id)!);
}
export function callPlan(d:Day,id:string) {
  return d.staff.calls[id] ?? draft();
}
const dequeue = (d:Day,id:string):Day => {
  const [proposed,...queue] = pending(d).filter(value=>value!==id);
  return {...d,proposed,staff:{...d.staff,queue}};
};
const withCall = (d:Day,id:string,call:Install):Day => ({
  ...d,staff:{...d.staff,calls:{...d.staff.calls,[id]:call}},
});

// The direction and test of success travel together. Previewing a different
// orientation in the library must never modify a submitted install.
export function submitCall(d:Day,id:string,plan:Install,coordinator:boolean):Day {
  if (!plays.some(p=>p.id===id) || d.installed.includes(id) || pending(d).includes(id)) return d;
  if (!objectives.includes(plan.goal) || ![2,3,4,5,6].includes(plan.target)) return d;
  const next=withCall(d,id,{mirror:plan.mirror,target:plan.target,goal:plan.goal});
  if (!coordinator) return {...next,installed:[...next.installed,id]};
  if (!next.proposed) return {...next,proposed:id};
  return {...next,staff:{...next.staff,queue:[...next.staff.queue,id]}};
}
export function reviewCall(d:Day,id:string,revision?:string):Day {
  if (!pending(d).includes(id) || (revision!==undefined && !revisions.includes(revision))) return d;
  const next=dequeue(d,id);
  if (revision) return withCall(next,id,{...callPlan(next,id),revision});
  return {...next,installed:[...new Set([...next.installed,id])]};
}
export function removeCall(d:Day,id:string):Day {
  if (totals(d,id).count || !d.staff.calls[id]) return d;
  const next=dequeue(d,id);
  const calls={...next.staff.calls};
  delete calls[id];
  return {...next,installed:next.installed.filter(value=>value!==id),staff:{...next.staff,calls}};
}
export const periodKey = (index:number) => 'period-'+index;
function validActivity(d:Day,key:string) {
  return d.installed.includes(key) || d.done.some((_,index)=>periodKey(index)===key);
}
// Identity of the synthetic Tuesday practice. Schedule edits must not change it.
export const PRACTICE_ID='practice-2026-12-15';
export const POSITION_COACH='Assistant coach';
const scope=(activity:string,group:string,author:string)=>({practiceId:PRACTICE_ID,activity,group,author});
const validGroup=(d:Day,group:string)=>group==='Team'||d.roster.some(p=>p?.pos===group&&typeof group==='string');
const validAuthor=(author:string)=>typeof author==='string'&&!!author.trim()&&author.length<=80&&author!==LEGACY_AUTHOR;

export function stationLog(d:Day){
  return d.staff.stationLog??fromLegacy(d.staff,d.attendanceNote,{practiceId:PRACTICE_ID,at:0});
}
export function stationMarks(d:Day,key:string,group:string,author=POSITION_COACH):RepMark[]{
  return d.staff.stationReps?.[stationKey(scope(key,group,author))]??[];
}
export function markRep(d:Day,key:string,mark:RepMark|'Undo',group?:string,author=POSITION_COACH):Day {
  if (!validActivity(d,key) || !['Met','Repeat','Undo'].includes(mark)) return d;
  if (group!==undefined&&(!validGroup(d,group)||!validAuthor(author))) return d;
  const log=group===undefined?(d.staff.logs[key]??[]):stationMarks(d,key,group,author);
  if (mark==='Undo' && !log.length) return d;
  const reps=mark==='Undo'?log.slice(0,-1):[...log,mark];
  // Unscoped marks are team totals only. Never infer which coach logged them.
  if(group===undefined)return {...d,staff:{...d.staff,logs:{...d.staff.logs,[key]:reps}}};
  const bucket=stationKey(scope(key,group,author));
  return {...d,staff:{...d.staff,stationLog:stationLog(d),stationReps:{...d.staff.stationReps,[bucket]:reps}}};
}
export function totals(d:Day,key:string,group?:string,author=POSITION_COACH) {
  const results=group===undefined
    ?[...(d.staff.logs[key]??[]),...Object.entries(d.staff.stationReps??{}).flatMap(([k,marks])=>JSON.parse(k)[1]===key?marks:[])]
    :stationMarks(d,key,group,author);
  const met=results.filter(mark=>mark==='Met').length;
  return {count:results.length,met,repeat:results.length-met};
}

function withReports(d:Day,log:StationLog):Day{
  const last=log.reports.at(-1);
  if(!last)return d;
  const {group,activity,count,met,note}=last;
  const response=latestReply(last)?.response;
  return {...d,attendanceNote:note,staff:{...d.staff,stationLog:log,
    report:{group,activity,count,met,...(response&&{response})}}};
}
export function reportStation(d:Day,activity:string,group:string,note:string,author?:string,at=Date.now()):Day {
  if (!validActivity(d,activity)||!prompts.includes(note)||!validGroup(d,group)||!validAuthor(author??POSITION_COACH)) return d;
  // Previous API callers observed a single team log. The station UI always
  // supplies the author and only ever snapshots this exact group.
  const log=stationLog(d);
  const unscoped=author===undefined&&!Object.keys(d.staff.stationReps??{}).length&&log.reports[0]?.author!==LEGACY_AUTHOR;
  const {count,met}=totals(d,activity,unscoped?undefined:group,author);
  const next=fileStationReport(log,{...scope(activity,group,author??POSITION_COACH),note,met,count,at});
  return next===log?d:withReports(d,next);
}
export function replyToStation(d:Day,response:string,reportId?:string,at=Date.now()):Day {
  const log=stationLog(d);
  const id=reportId??log.reports.at(-1)?.id;
  if(!id||log.reports.find(r=>r.id===id)?.author===LEGACY_AUTHOR)return d;
  const next=replyToReport(log,id,HEAD_COACH,response,at);
  return next===log?d:withReports(d,next);
}

export function elapsed(d:Day,index:number,now:number) {
  const timer=d.staff.timer;
  if (timer?.index!==index) return 0;
  return timer.elapsed+(timer.start===undefined?0:Math.max(0,now-timer.start));
}
export function periodClock(d:Day,index:number,action:'Start'|'Pause'|'Reset',now:number):Day {
  if (d.done[index]!==false) return d;
  const current=d.staff.timer;
  if (current && current.index!==index) return d;
  if (action==='Reset') return {...d,staff:{...d.staff,timer:undefined}};
  const running=current?.start!==undefined;
  if ((action==='Start' && running) || (action==='Pause' && !running)) return d;
  const timer={index,elapsed:elapsed(d,index,now),start:action==='Start'?now:undefined};
  return {...d,staff:{...d.staff,timer}};
}
export function togglePeriod(d:Day,index:number):Day {
  if (d.done[index]===undefined) return d;
  const done=d.done.map((complete,i)=>i===index?!complete:complete);
  const timer=d.staff.timer?.index===index?undefined:d.staff.timer;
  return {...d,done,staff:{...d.staff,timer}};
}

const ids=new Set(plays.map(p=>p.id));
const cues=new Set(['',...coachingCards.map(c=>c.cue),...approaches.map(a=>a.example)]);
const count=(value:number)=>Number.isSafeInteger(value)&&value>=0;
const shape=(value:unknown,keys?:string[])=>!!value&&typeof value==='object'&&!Array.isArray(value)
  && Object.getPrototypeOf(value)===Object.prototype
  && (!keys||Object.keys(value).every(key=>keys.includes(key)));

// Validate parsed JSON before rebuilding a staff workspace. Reports can outlive
// a removed call or corrected log, so they carry their own frozen totals.
export function validStaff(d:Day):boolean {
  if (!shape(d) || !Array.isArray(d.done) || !Array.isArray(d.roster) || !Array.isArray(d.installed)) return false;
  const s=d.staff;
  if (!shape(s,['queue','calls','logs','report','timer','stationLog','stationReps']) || !Array.isArray(s.queue)
    || !shape(s.calls) || !shape(s.logs) || !cues.has(d.staffCue)) return false;
  if(!s.queue.every(id=>ids.has(id)))return false;
  if (d.proposed===undefined ? s.queue.length!==0 : !ids.has(d.proposed)) return false;
  const active=[...d.installed,...pending(d)];
  const unique=new Set(active);
  if (unique.size!==active.length || !active.every(id=>(ids.has(id)||isDraftCall(id))&&Object.hasOwn(s.calls,id))) return false;
  for (const [id,call] of Object.entries(s.calls)) {
    const saved=isDraftCall(id);
    if (saved) {
      if(!d.installed.includes(id)||!shape(call,['mirror','goal','target','saved'])||
        call.mirror!==false||!validPinnedDraft(id,call.saved))return false;
    } else if(!ids.has(id)||!shape(call,['mirror','goal','target','revision']))return false;
    if (typeof call.mirror!=='boolean'
      || !objectives.includes(call.goal) || ![2,3,4,5,6].includes(call.target)) return false;
    if (call.revision===undefined ? !unique.has(id) : unique.has(id)||!revisions.includes(call.revision)) return false;
  }
  for (const [key,marks] of Object.entries(s.logs)) {
    if (!Array.isArray(marks) || !marks.every(v=>v==='Met'||v==='Repeat')
      || !(validActivity(d,key)||(marks.length===0&&(ids.has(key)||isDraftCall(key))))) return false;
  }
  if(s.stationLog!==undefined&&s.stationReps===undefined)return false;
  if(s.stationReps!==undefined){
    if(!shape(s.stationReps)||s.stationLog===undefined)return false;
    for(const [key,marks] of Object.entries(s.stationReps)){
      try{
        const [practice,activity,group,author]=JSON.parse(key);
        if(practice!==PRACTICE_ID||key!==stationKey(scope(activity,group,author))||!validGroup(d,group)||!validAuthor(author)
          ||!Array.isArray(marks)||!marks.every(v=>v==='Met'||v==='Repeat')
          ||!(validActivity(d,activity)||(marks.length===0&&(ids.has(activity)||isDraftCall(activity)))))return false;
      }catch{return false;}
    }
  }
  if(s.stationLog!==undefined){
    if(!validStationLog(s.stationLog))return false;
    const reports=s.stationLog.reports;
    if(!reports.every((r,i)=>r.practiceId===PRACTICE_ID&&validGroup(d,r.group)
      &&(ids.has(r.activity)||isDraftCall(r.activity)||validActivity(d,r.activity))
      &&(validAuthor(r.author)||(i===0&&r.author===LEGACY_AUTHOR&&r.at===0))
      &&r.replies.every(a=>a.author===HEAD_COACH)))return false;
    const last=reports.at(-1);
    if(!last&&s.report!==undefined)return false;
    if(last&&(!s.report||s.report.group!==last.group||s.report.activity!==last.activity||s.report.count!==last.count
      ||s.report.met!==last.met||s.report.response!==latestReply(last)?.response||d.attendanceNote!==last.note))return false;
  }
  const time=s.timer;
  if (time!==undefined && (!shape(time,['elapsed','start','index']) || !count(time.index) || d.done[time.index]!==false
    || !count(time.elapsed) || (time.start!==undefined&&!count(time.start)))) return false;
  const report=s.report;
  if (report===undefined) return d.attendanceNote==='';
  return shape(report,['group','activity','count','met','response'])
    && (ids.has(report.activity)||isDraftCall(report.activity)||validActivity(d,report.activity))
    && (report.group==='Team'||d.roster.some(p=>p?.pos===report.group&&typeof report.group==='string'))
    && count(report.count)&&count(report.met)&&report.met<=report.count
    && (report.response===undefined||responses.includes(report.response)) && prompts.includes(d.attendanceNote);
}
