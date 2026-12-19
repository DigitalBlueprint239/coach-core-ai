import type {StaffState} from './staffState';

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

// Rules:
// - A report is keyed by practice, activity (station), follow-up group and author.
// - Filing never replaces another key. Filing the same key again appends a new
//   entry that supersedes the previous one. The earlier entry keeps its replies.
// - A reply belongs to exactly one report id. Replies never move to a newer entry.
// - Rep totals are frozen at filing time. Live totals stay in StaffState.logs.
// - "at" is supplied by the adapter, so tests and replays stay deterministic.
export const STATION_LOG_SCHEMA='coach-core/station-reports@1' as const;
export const LEGACY_AUTHOR='legacy-unknown';
export const HEAD_COACH='Head coach';

export type StationKey={practiceId:string;activity:string;group:string;author:string};
export type StationReply={id:string;author:string;response:string;at:number};
export type StationReport=StationKey&{
  id:string;note:string;met:number;count:number;at:number;supersedes?:string;replies:StationReply[];
};
export type StationLog={schema:typeof STATION_LOG_SCHEMA;seq:number;reports:StationReport[]};

export const emptyStationLog=():StationLog=>({schema:STATION_LOG_SCHEMA,seq:0,reports:[]});
export const stationKey=(k:StationKey)=>JSON.stringify([k.practiceId,k.activity,k.group,k.author]);
const count=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;
const text=(s:unknown):s is string=>typeof s==='string'&&s.trim().length>0;

export function fileStationReport(log:StationLog,input:StationKey&{note:string;met:number;count:number;at:number}):StationLog{
  const {practiceId,activity,group,author,note,met,count:reps,at}=input;
  if(![practiceId,activity,group,author].every(text)||!prompts.includes(note)) return log;
  if(!count(met)||!count(reps)||met>reps||!count(at)||!count(log.seq+1)) return log;
  const previous=reportHistory(log,input).at(-1);
  const id='r'+(log.seq+1);
  const report:StationReport={id,practiceId,activity,group,author,note,met,count:reps,at,
    ...(previous&&{supersedes:previous.id}),replies:[]};
  return {...log,seq:log.seq+1,reports:[...log.reports,report]};
}

export function replyToReport(log:StationLog,reportId:string,author:string,response:string,at:number):StationLog{
  if(!text(author)||!responses.includes(response)||!count(at)) return log;
  let found=false;
  const reports=log.reports.map(r=>{
    if(r.id!==reportId) return r;
    found=true;
    return {...r,replies:[...r.replies,{id:r.id+'-a'+(r.replies.length+1),author,response,at}]};
  });
  return found?{...log,reports}:log;
}

export const reportHistory=(log:StationLog,key:StationKey)=>
  log.reports.filter(r=>stationKey(r)===stationKey(key));
export const isSuperseded=(log:StationLog,id:string)=>log.reports.some(r=>r.supersedes===id);
// The newest entry per key, in the order each key was first filed.
export function currentReports(log:StationLog):StationReport[]{
  const order:string[]=[];
  const latest=new Map<string,StationReport>();
  for(const r of log.reports){
    const k=stationKey(r);
    if(!latest.has(k)) order.push(k);
    latest.set(k,r);
  }
  return order.map(k=>latest.get(k)!);
}
export const latestReply=(r:StationReport)=>r.replies.at(-1);

// Legacy single-slot sessions carry no author or time. Keep the reply on the migrated
// report and mark the author as unknown instead of guessing.
export function fromLegacy(staff:Pick<StaffState,'report'>,attendanceNote:string,ctx:{practiceId:string;at:number}):StationLog{
  const old=staff.report;
  if(!old) return emptyStationLog();
  const filed=fileStationReport(emptyStationLog(),{practiceId:ctx.practiceId,activity:old.activity,group:old.group,
    author:LEGACY_AUTHOR,note:attendanceNote,met:old.met,count:old.count,at:ctx.at});
  if(!filed.reports.length) return emptyStationLog();
  return old.response===undefined?filed:replyToReport(filed,filed.reports[0].id,HEAD_COACH,old.response,ctx.at);
}

const plain=(v:unknown,keys:string[]):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)
  &&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).every(k=>keys.includes(k));
export function validStationLog(v:unknown):v is StationLog{
  if(!plain(v,['schema','seq','reports'])||v.schema!==STATION_LOG_SCHEMA||!count(v.seq)||!Array.isArray(v.reports)) return false;
  const last=new Map<string,string>();
  let index=0;
  for(const r of v.reports as unknown[]){
    if(!plain(r,['id','practiceId','activity','group','author','note','met','count','at','supersedes','replies'])) return false;
    if(r.id!=='r'+(++index)||![r.practiceId,r.activity,r.group,r.author].every(text)) return false;
    if(typeof r.note!=='string'||!prompts.includes(r.note)||!count(r.met)||!count(r.count)||r.met>r.count||!count(r.at)) return false;
    const key=stationKey(r as StationKey);
    if(r.supersedes!==last.get(key))return false;
    if(!Array.isArray(r.replies)||!r.replies.every((a,i)=>plain(a,['id','author','response','at'])
      &&a.id===r.id+'-a'+(i+1)&&text(a.author)
      &&typeof a.response==='string'&&responses.includes(a.response)&&count(a.at)))return false;
    last.set(key,r.id);
  }
  return v.reports.length===v.seq;
}
