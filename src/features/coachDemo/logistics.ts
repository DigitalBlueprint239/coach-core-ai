import type {Day} from './practice';

// Public event details only. No coach notes, player answers or attendance in a notice.
type Notice = {place:number; message:string; duration:number};
type Household = {
  acknowledged?:number;
  seen?:Notice;
  requested?:boolean;
  reviewed?:boolean;
  calendarRequest?:number;
};
export type Logistics = {
  revision:number;
  original?:Notice;
  households:Partial<Record<number,Household>>;
};

export const freshLogistics = ():Logistics => ({revision:0,households:{}});
export const notices = [
  ['Practice gear','Bring your practice jersey and water bottle.'],
  ['Team photos','We’ll take photos during practice. Bring both jerseys.'],
  ['Gear return','Bring any borrowed gear to the equipment table at pickup.'],
  ['Family welcome','Families can watch from the seating area during the final period.'],
] as const;
export const pickupPoint = (place:number) => ['West gate','Main lobby','South gate'][place];
const notice = (d:Day):Notice => ({
  place:d.place, message:d.message, duration:d.mins.reduce((sum,m)=>sum+m,0),
});

// Only restore a known family notice. A malformed tab snapshot must not surface
// arbitrary private text in the event file or move receipts across children.
export function validLogistics(d:Day):boolean {
  const validNote = (message:string) => notices.some(([,text])=>text===message);
  const validEvent = (n:Notice|undefined) => !!n && [0,1,2].includes(n.place) &&
    validNote(n.message) && Number.isInteger(n.duration) && n.duration>=25 && n.duration<=225;
  if (!d.logistics || !validNote(d.message) || typeof d.ack!=='boolean' || typeof d.ride!=='boolean') return false;
  const {revision,original,households} = d.logistics;
  if (!Number.isSafeInteger(revision) || revision<0 || (revision>0 ? !validEvent(original) : original!==undefined)) return false;
  if (!households || typeof households!=='object' || Array.isArray(households)) return false;
  return Object.entries(households).every(([number,h])=>{
    if (!h || typeof h!=='object' || Array.isArray(h) || !d.roster.some(p=>String(p.number)===number)) return false;
    if ([h.requested,h.reviewed].some(v=>v!==undefined && typeof v!=='boolean')) return false;
    if (h.calendarRequest!==undefined && (!Number.isSafeInteger(h.calendarRequest) ||
        h.calendarRequest<0 || h.calendarRequest>revision)) return false;
    if (h.acknowledged===undefined) return h.seen===undefined;
    return Number.isSafeInteger(h.acknowledged) && h.acknowledged>=0 &&
      h.acknowledged<=revision && validEvent(h.seen);
  });
}

// Preserve the original demo's #28 flags as its single source of truth.
export function familyFor(d:Day, number:number) {
  const household = d.logistics.households[number];
  const student = d.roster.find(p=>p.number===number);
  const ride = !!student && student.status!=='Out' && (number===28 ? d.ride : !!household?.requested);
  const ack = !!student && (number===28 ? d.ack : household?.acknowledged===d.logistics.revision);
  const previous = ack ? undefined : household?.seen ?? d.logistics.original;
  const calendarState = household?.calendarRequest===undefined ? 'none' :
    household.calendarRequest===d.logistics.revision ? 'requested' : 'stale';
  return {ride,ack,reviewed:ride && !!household?.reviewed,previous,calendarState};
}

function update(d:Day, number:number, patch:Household):Day {
  if (!d.roster.some(p=>p.number===number)) return d;
  const {households} = d.logistics;
  return {...d,logistics:{...d.logistics,households:{
    ...households,[number]:{...households[number],...patch},
  }}};
}

export function acknowledge(d:Day, number:number):Day {
  if (familyFor(d,number).ack) return d;
  const next = update(d,number,{acknowledged:d.logistics.revision,seen:notice(d)});
  return number===28 && next!==d ? {...next,ack:true} : next;
}

// The browser can start a download without the family saving or importing it.
// Acknowledging the updated schedule cannot refresh a calendar on another device.
export function markCalendarRequest(d:Day, number:number):Day {
  if (familyFor(d,number).calendarState==='requested') return d;
  return update(d,number,{calendarRequest:d.logistics.revision});
}

export function clearRide(d:Day, number:number):Day {
  const h = d.logistics.households[number];
  const next = h?.requested || h?.reviewed ? update(d,number,{requested:false,reviewed:false}) : d;
  return number===28 && next.ride ? {...next,ride:false} : next;
}

export function requestRide(d:Day, number:number):Day {
  if (familyFor(d,number).ride || !d.roster.some(p=>p.number===number && p.status!=='Out')) return d;
  return number===28 ? {...d,ride:true} : update(d,number,{requested:true,reviewed:false});
}

export const rideRequests = (d:Day) => d.roster.filter(p=>familyFor(d,p.number).ride);

export function reviewRide(d:Day, number:number):Day {
  const {ride,reviewed} = familyFor(d,number);
  return ride ? update(d,number,{reviewed:!reviewed}) : d;
}

// Keep the last version each household actually saw through multiple edits.
// When travel changes, a prior transport review is stale for the new itinerary.
export function invalidateNotices(before:Day, next:Day):Day {
  const old = notice(before), current = notice(next);
  const moved = old.place!==current.place;
  const rescheduled = old.duration!==current.duration;
  if (!moved && !rescheduled && old.message===current.message) return {...next,ack:before.ack};
  const {original,households,revision} = before.logistics;
  const records = {...households};
  if (moved || rescheduled) {
    for (const {number} of next.roster) {
      if (records[number]?.reviewed) records[number] = {...records[number],reviewed:false};
    }
  }
  // Field access (1) and the pickup check (2) apply to a specific venue and time.
  const tasks = next.tasks.map((done,index) => {
    if (index===1 && moved) return false;
    if (index===2 && (moved || rescheduled)) return false;
    return done;
  });
  return {...next,ack:false,tasks,logistics:{original:original ?? old,revision:revision+1,households:records}};
}

const escapeText = (s:string) => s.replace(/\\/g,'\\\\').replace(/\r\n|\n|\r/g,'\\n').replace(/[,;]/g,'\\$&');

// Fold by UTF-8 octets, retaining a leading space on each continuation line.
function fold(line:string) {
  const utf8 = new TextEncoder();
  let result = '', width = 0;
  for (const symbol of line) {
    const bytes = utf8.encode(symbol).length;
    if (width+bytes>75) {
      result+='\r\n ';
      width = 1;
    }
    result+=symbol;
    width+=bytes;
  }
  return result;
}

// The offline sample uses local wall time. A file is a snapshot, never a subscription.
export function practiceCalendar(d:Day, location:string, now=new Date()) {
  const {duration,message,place} = notice(d);
  const pad = (n:number) => String(n).padStart(2,'0');
  const time = (m:number) => '20261215T'+pad(Math.floor(m/60))+pad(m%60)+'00';
  const start = 16*60+30;
  return [
    'BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Digital Blueprint AI//Coach Core AI Practice Demo//EN',
    'BEGIN:VEVENT','UID:harbor-falcons-practice-20261215@coachcore.invalid',
    'DTSTAMP:'+now.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,''),
    'SEQUENCE:'+d.logistics.revision,'DTSTART:'+time(start),'DTEND:'+time(start+duration),
    'SUMMARY:Harbor Falcons practice (demo)','LOCATION:'+escapeText(location),
    'DESCRIPTION:'+escapeText('Pickup at '+pickupPoint(place)+'. '+message),
    'END:VEVENT','END:VCALENDAR','',
  ].map(fold).join('\r\n');
}
