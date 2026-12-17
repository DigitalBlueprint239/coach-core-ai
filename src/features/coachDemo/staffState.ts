import type { Day } from './practice';
import { plays } from './catalog';
import { coachingCards } from '../../football-core/knowledge';
import { approaches } from './coaching';

export const objectives = [
  'Line up without help',
  'Explain the first read',
  'Match the timing at the break',
  'Identify the assignment after a shift',
];
export const revisions = [
  'Simplify the teaching point',
  'Check the direction with the staff',
  'Allow more reps for this call',
  'Save this for another practice',
];
export const prompts = [
  'Repeat the exchange in walkthrough',
  'Ready for team install',
  'Review the assignment with the group',
  'Walk through the first read again',
  'Revisit spacing at the break',
];
export const responses = [
  'Add a walkthrough before team install',
  'Pair up for a second look',
  'Move on to the team period',
  'Carry this into the next practice',
];

export type RepMark = 'Met' | 'Repeat';
export type Install = {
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
  report?: { group: string; activity: string; met: number; count: number; response?: string };
  timer?: { index: number; elapsed: number; start?: number };
};
export const freshStaff = (): StaffState => ({queue:[],calls:{},logs:{}});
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
  if (d.staff.logs[id]?.length || !d.staff.calls[id]) return d;
  const next=dequeue(d,id);
  const calls={...next.staff.calls};
  delete calls[id];
  return {...next,installed:next.installed.filter(value=>value!==id),staff:{...next.staff,calls}};
}
export const periodKey = (index:number) => 'period-'+index;
function validActivity(d:Day,key:string) {
  return d.installed.includes(key) || d.done.some((_,index)=>periodKey(index)===key);
}
export function markRep(d:Day,key:string,mark:RepMark|'Undo'):Day {
  if (!validActivity(d,key)) return d;
  const log=d.staff.logs[key]??[];
  if (mark==='Undo' && !log.length) return d;
  const reps=mark==='Undo'?log.slice(0,-1):[...log,mark];
  return {...d,staff:{...d.staff,logs:{...d.staff.logs,[key]:reps}}};
}
export function totals(d:Day,key:string) {
  const results=d.staff.logs[key]??[];
  const met=results.filter(mark=>mark==='Met').length;
  return {count:results.length,met,repeat:results.length-met};
}
// The report snapshots exactly what the assistant observed, even if more
// reps are logged before the head coach returns to the practice.
export function reportStation(d:Day,activity:string,group:string,note:string):Day {
  if (!validActivity(d,activity) || !prompts.includes(note)) return d;
  if (group!=='Team' && !d.roster.some(s=>s.pos===group)) return d;
  const {count,met}=totals(d,activity);
  return {...d,attendanceNote:note,staff:{...d.staff,report:{group,activity,met,count}}};
}
export function replyToStation(d:Day,response:string):Day {
  const report=d.staff.report;
  if (!report || !responses.includes(response)) return d;
  return {...d,staff:{...d.staff,report:{...report,response}}};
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
  if (!shape(s,['queue','calls','logs','report','timer']) || !Array.isArray(s.queue)
    || !shape(s.calls) || !shape(s.logs) || !cues.has(d.staffCue)) return false;
  if (d.proposed===undefined ? s.queue.length!==0 : !ids.has(d.proposed)) return false;
  const active=[...d.installed,...pending(d)];
  const unique=new Set(active);
  if (unique.size!==active.length || !active.every(id=>ids.has(id)&&Object.hasOwn(s.calls,id))) return false;
  for (const [id,call] of Object.entries(s.calls)) {
    if (!ids.has(id) || !shape(call,['mirror','goal','target','revision']) || typeof call.mirror!=='boolean'
      || !objectives.includes(call.goal) || ![2,3,4,5,6].includes(call.target)) return false;
    if (call.revision===undefined ? !unique.has(id) : unique.has(id)||!revisions.includes(call.revision)) return false;
  }
  for (const [key,marks] of Object.entries(s.logs)) {
    if (!Array.isArray(marks) || !marks.every(v=>v==='Met'||v==='Repeat')
      || !(validActivity(d,key)||(marks.length===0&&ids.has(key)))) return false;
  }
  const time=s.timer;
  if (time!==undefined && (!shape(time,['elapsed','start','index']) || !count(time.index) || d.done[time.index]!==false
    || !count(time.elapsed) || (time.start!==undefined&&!count(time.start)))) return false;
  const report=s.report;
  if (report===undefined) return d.attendanceNote==='';
  return shape(report,['group','activity','count','met','response'])
    && (ids.has(report.activity)||validActivity(d,report.activity))
    && (report.group==='Team'||d.roster.some(p=>p?.pos===report.group&&typeof report.group==='string'))
    && count(report.count)&&count(report.met)&&report.met<=report.count
    && (report.response===undefined||responses.includes(report.response)) && prompts.includes(d.attendanceNote);
}
