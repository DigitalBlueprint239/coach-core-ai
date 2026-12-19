import {cleanDesk,type Desk} from './coachDesk';
import {availability,freshDay,roles,students,type Role,type Day} from './practice';
import {levels,observations} from './training';
import {validOversight} from './oversightState';
import {validLogistics} from './logistics';
import {stationLog,validStaff} from './staffState';

// This snapshot only supports the fictional walkthrough in this browser tab.
// A different filename or schema starts a separate practice.
type Snapshot={day:Day;role:Role;desk?:Desk};
const limit=2_000_000;
const key=()=> 'coach-core:practice-v3:'+location.pathname;
export function decode(raw:string):Snapshot|undefined{
  if(!raw||raw.length>limit)return;
  try {
    const {day:d,role,desk}=JSON.parse(raw) as Snapshot;
    if(typeof role!=='string'||!Object.hasOwn(roles,role)||d.roster.length!==students.length||!students.some(([n])=>n===d.selected))return;
    const base=freshDay();
    if(!Object.keys(base).every(k=>Object.hasOwn(d,k)))return;
    if(![d.mins,d.done,d.tasks,d.roster].every(Array.isArray)||!d.mins.every(m=>Number.isInteger(m)&&m>=5&&m<=45)||d.mins.length!==5||d.done.length!==5||d.tasks.length!==4)return;
    if(![0,1,2].includes(d.place)||!validStaff(d)||!validLogistics(d)||!validOversight(d))return;
    if(![...d.done,...d.tasks].every(b=>typeof b==='boolean')||d.familyPrompt!==undefined)return;
    for(const [i,[n,name,pos]] of students.entries()){
      const p=d.roster[i],history=d.journal[n];
      if(typeof p.present!=='boolean'||typeof p.starter!=='boolean'||!availability.includes(p.status))return;
      if(n!==p.number||name!==p.name||pos!==p.pos||!Array.isArray(history)||!history.length)return;
      for(const [j,a] of history.entries()){
        if(a.attempts?.at(-1)!==a.reply||a.attempts?.some(i=>![0,1,2].includes(i)))return;
        if(a.startAt!==undefined&&![0,1,2].includes(a.startAt))return;
        if(a.moment!==undefined&&(![0,1,2].includes(a.moment)||(!a.feedback&&!a.hint)))return;
        if(a.fieldHistory!==undefined&&(!Array.isArray(a.fieldHistory)||!a.feedback||
          a.fieldHistory.some(v=>!observations.includes(v))||a.fieldHistory.at(-1)!==a.field))return;
        if(a.field!==undefined&&!observations.includes(a.field))return;
        if([a.feedback,a.question,a.reflection,a.hint].some(v=>v!==undefined&&(typeof v!=='string'||v.length>220)))return;
        if([a.shared,a.read,a.opened,a.discussed].some(v=>v!==undefined&&typeof v!=='boolean'))return;
        if(a.edition!==history.length-j||!levels.includes(a.level)||!Array.isArray(a.attempts)||
          !['handoff','block','catch','tackle'].includes(a.rep))return;
      }
    }
    if(!d.staff.stationLog)d.staff={...d.staff,stationLog:stationLog(d),stationReps:{}};
    return desk?{day:d,role,desk:cleanDesk(d,desk)}:{day:d,role};
  } catch {return;}
}
export function restore():Snapshot{
  try{
    const session=decode(sessionStorage.getItem(key())||'');
    if(session)return session;
  }catch{/* A local HTML browser can disable storage. */}
  return {day:freshDay(),role:'Coach'};
}
export function save(session:Snapshot){
  try{
    const value=JSON.stringify(session);
    if(!decode(value))return false;
    sessionStorage.setItem(key(),value);
    return true;
  }catch{
    // A failed setItem must leave the last known good session available.
    return false;
  }
}
