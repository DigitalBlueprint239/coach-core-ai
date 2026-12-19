import type {Day} from './practice';

// Public event details only. No coach notes, player answers or attendance in a notice.
type Notice = {place:number; message:string; duration:number; cancelled?:boolean};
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
  cancelled?:boolean;
  households:Partial<Record<number,Household>>;
};
export type NoticeDraft = {
  place:number;
  message:string;
  duration:number;
  cancelled:boolean;
};
export type HouseholdSummary = {
  total:number;
  acknowledged:number;
  waitingAck:number;
  going:number;
  late:number;
  out:number;
  pending:number;
  rideRequests:number;
  ridesReviewed:number;
  calendarRequested:number;
  calendarStale:number;
};

export const MIN_PRACTICE_MINS = 25;
export const MAX_PRACTICE_MINS = 225;

export const freshLogistics = ():Logistics => ({revision:0,households:{}});
export const notices = [
  ['Practice gear','Bring your practice jersey and water bottle.'],
  ['Team photos','We’ll take photos during practice. Bring both jerseys.'],
  ['Gear return','Bring any borrowed gear to the equipment table at pickup.'],
  ['Family welcome','Families can watch from the seating area during the final period.'],
] as const;
export const pickupPoint = (place:number) => ['West gate','Main lobby','South gate'][place];
export const totalDuration = (d:Day) => d.mins.reduce((sum,m)=>sum+m,0);
const notice = (d:Day):Notice => ({
  place:d.place,
  message:d.message,
  duration:totalDuration(d),
  ...(d.logistics.cancelled ? {cancelled:true} : {}),
});

// Only restore a known family notice. A malformed tab snapshot must not surface
// arbitrary private text in the event file or move receipts across children.
export function validLogistics(d:Day):boolean {
  const validNote = (message:string) => notices.some(([,text])=>text===message);
  const validEvent = (n:Notice|undefined) => !!n && [0,1,2].includes(n.place) &&
    validNote(n.message) && Number.isInteger(n.duration) &&
    n.duration>=MIN_PRACTICE_MINS && n.duration<=MAX_PRACTICE_MINS &&
    (n.cancelled===undefined || typeof n.cancelled==='boolean');
  if (!d.logistics || !validNote(d.message) || typeof d.ack!=='boolean' || typeof d.ride!=='boolean') return false;
  const {revision,original,cancelled,households} = d.logistics;
  if (cancelled!==undefined && typeof cancelled!=='boolean') return false;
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

export function draftFromDay(d:Day):NoticeDraft {
  return {
    place:d.place,
    message:d.message,
    duration:totalDuration(d),
    cancelled:!!d.logistics.cancelled,
  };
}

export function adjustDraftDuration(draft:NoticeDraft, delta:number):NoticeDraft {
  const next = Math.max(MIN_PRACTICE_MINS, Math.min(MAX_PRACTICE_MINS, Math.round(draft.duration + delta)));
  return next===draft.duration ? draft : {...draft,duration:next};
}

export function hasDraftChanges(d:Day, draft:NoticeDraft):boolean {
  return draft.place!==d.place ||
    draft.message!==d.message ||
    draft.duration!==totalDuration(d) ||
    draft.cancelled!==!!d.logistics.cancelled;
}

// Distribute a draft duration across the 5 practice periods while keeping every period in [5, 45].
export function applyDraftDuration(mins:number[], targetDuration:number):number[] {
  const minTotal = mins.length * 5;
  const maxTotal = mins.length * 45;
  const clamped = Math.max(minTotal, Math.min(maxTotal, Math.round(targetDuration)));
  const next = [...mins];
  let remaining = clamped - next.reduce((sum,m)=>sum+m,0);
  for (let i = next.length - 1; i >= 0 && remaining !== 0; i--) {
    const bound = remaining > 0 ? 45 - next[i] : next[i] - 5;
    const step = remaining > 0 ? Math.min(remaining, bound) : -Math.min(-remaining, bound);
    next[i] += step;
    remaining -= step;
  }
  return next;
}

// Keep the last version each household actually saw through multiple edits.
// When travel changes, a prior transport review is stale for the new itinerary.
export function invalidateNotices(before:Day, next:Day):Day {
  const old = notice(before), current = notice(next);
  const moved = old.place!==current.place;
  const rescheduled = old.duration!==current.duration;
  const statusChanged = !!old.cancelled!==!!current.cancelled;
  if (!moved && !rescheduled && !statusChanged && old.message===current.message) return {...next,ack:before.ack};
  const {original,households,revision} = before.logistics;
  const records = {...households};
  if (moved || rescheduled || statusChanged) {
    for (const {number} of next.roster) {
      if (records[number]?.reviewed) records[number] = {...records[number],reviewed:false};
    }
  }
  // Field access (1) and the pickup check (2) apply to a specific venue and time.
  const tasks = next.tasks.map((done,index) => {
    if (index===1 && (moved || statusChanged)) return false;
    if (index===2 && (moved || rescheduled || statusChanged)) return false;
    return done;
  });
  const cancelledFlag = next.logistics.cancelled===undefined ? {} : {cancelled:next.logistics.cancelled};
  return {...next,ack:false,tasks,logistics:{original:original ?? old,revision:revision+1,...cancelledFlag,households:records}};
}

// Publish a coach's private logistics draft once, advancing revision / calendar SEQUENCE by exactly +1.
export function publishLogisticsDraft(d:Day, draft:NoticeDraft):Day {
  if (!hasDraftChanges(d,draft)) return d;
  const mins = draft.duration===totalDuration(d) ? d.mins : applyDraftDuration(d.mins,draft.duration);
  return invalidateNotices(d,{
    ...d,
    place:draft.place,
    message:draft.message,
    mins,
    ack:false,
    logistics:{...d.logistics,cancelled:draft.cancelled},
  });
}

export function cancelPractice(d:Day):Day {
  if (d.logistics.cancelled) return d;
  return publishLogisticsDraft(d,{...draftFromDay(d),cancelled:true});
}

export function undoCancelPractice(d:Day):Day {
  if (!d.logistics.cancelled) return d;
  return publishLogisticsDraft(d,{...draftFromDay(d),cancelled:false});
}

export function householdSummary(d:Day):HouseholdSummary {
  let acknowledged = 0, goingCount = 0, late = 0, out = 0, pending = 0;
  let rides = 0, ridesReviewed = 0, calendarRequested = 0, calendarStale = 0;
  for (const p of d.roster) {
    if (p.status==='Going') goingCount++;
    else if (p.status==='Late') late++;
    else if (p.status==='Out') out++;
    else pending++;
    const f = familyFor(d,p.number);
    if (f.ack) acknowledged++;
    if (f.ride) rides++;
    if (f.reviewed) ridesReviewed++;
    if (f.calendarState==='requested') calendarRequested++;
    if (f.calendarState==='stale') calendarStale++;
  }
  return {
    total:d.roster.length,
    acknowledged,
    waitingAck:d.roster.length - acknowledged,
    going:goingCount,
    late,
    out,
    pending,
    rideRequests:rides,
    ridesReviewed,
    calendarRequested,
    calendarStale,
  };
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
  const {duration,message,place,cancelled} = notice(d);
  const pad = (n:number) => String(n).padStart(2,'0');
  const time = (m:number) => '20261215T'+pad(Math.floor(m/60))+pad(m%60)+'00';
  const start = 16*60+30;
  const summary = cancelled ? 'CANCELLED: Harbor Falcons practice (demo)' : 'Harbor Falcons practice (demo)';
  const description = cancelled
    ? 'Practice cancelled. No attendance or pickup is needed.'
    : 'Pickup at '+pickupPoint(place)+'. '+message;
  const lines = [
    'BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Digital Blueprint AI//Coach Core AI Practice Demo//EN',
    'BEGIN:VEVENT','UID:harbor-falcons-practice-20261215@coachcore.invalid',
    'DTSTAMP:'+now.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,''),
    'SEQUENCE:'+d.logistics.revision,
    ...(cancelled ? ['STATUS:CANCELLED'] : []),
    'DTSTART:'+time(start),'DTEND:'+time(start+duration),
    'SUMMARY:'+summary,'LOCATION:'+escapeText(location),
    'DESCRIPTION:'+escapeText(description),
    'END:VEVENT','END:VCALENDAR','',
  ];
  return lines.map(fold).join('\r\n');
}

export type StoredManagerDraft = {
  practiceId:string;
  baseRevision:number;
  draft:NoticeDraft;
};

const MANAGER_DRAFT_PREFIX = 'coach-core:mgr-draft-v1:';

export function defaultPracticeId():string {
  try {
    const path = typeof location!=='undefined' && location.pathname ? location.pathname : 'default';
    return path+'::harbor-falcons-2026-12-15';
  } catch {
    return 'default::harbor-falcons-2026-12-15';
  }
}

function validNoticeDraft(raw:unknown):raw is NoticeDraft {
  if (!raw || typeof raw!=='object' || Array.isArray(raw)) return false;
  const d = raw as Record<string,unknown>;
  return [0,1,2].includes(d.place as number) &&
    typeof d.message==='string' && notices.some(([,text])=>text===d.message) &&
    typeof d.duration==='number' && Number.isInteger(d.duration) &&
    d.duration>=MIN_PRACTICE_MINS && d.duration<=MAX_PRACTICE_MINS &&
    typeof d.cancelled==='boolean';
}

export function loadManagerDraft(practiceId:string = defaultPracticeId()):StoredManagerDraft|undefined {
  try {
    const raw = sessionStorage.getItem(MANAGER_DRAFT_PREFIX+practiceId);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as Partial<StoredManagerDraft>;
    if (!parsed || typeof parsed!=='object' || parsed.practiceId!==practiceId ||
      typeof parsed.baseRevision!=='number' || !Number.isSafeInteger(parsed.baseRevision) ||
      parsed.baseRevision<0 || !validNoticeDraft(parsed.draft)) return undefined;
    return {practiceId,baseRevision:parsed.baseRevision,draft:parsed.draft};
  } catch {
    return undefined;
  }
}

export function saveManagerDraft(
  draft:NoticeDraft,
  baseRevision:number,
  practiceId:string = defaultPracticeId(),
):boolean {
  try {
    if (!validNoticeDraft(draft) || !Number.isSafeInteger(baseRevision) || baseRevision<0) return false;
    sessionStorage.setItem(MANAGER_DRAFT_PREFIX+practiceId,JSON.stringify({practiceId,baseRevision,draft}));
    return true;
  } catch {
    return false;
  }
}

export function clearManagerDraft(practiceId:string = defaultPracticeId()):boolean {
  try {
    sessionStorage.removeItem(MANAGER_DRAFT_PREFIX+practiceId);
    return true;
  } catch {
    return false;
  }
}

// Missing means first use. Unreadable storage must never authorize a write.
export function storedPublishedRevision():number|undefined|null {
  try {
    const path = typeof location!=='undefined' && location.pathname ? location.pathname : '';
    const raw = sessionStorage.getItem('coach-core:practice-v3:'+path);
    if (raw===null) return undefined;
    const parsed = JSON.parse(raw) as {day?:{logistics?:{revision?:unknown}}};
    const rev = parsed?.day?.logistics?.revision;
    return typeof rev==='number' && Number.isSafeInteger(rev) && rev>=0 ? rev : null;
  } catch {
    return null;
  }
}

export function publishManagerDraftChecked(
  d:Day,
  draft:NoticeDraft,
  baseRevision:number,
  currentPublishedRevision:number = d.logistics.revision,
):{ok:true;day:Day}|{ok:false;reason:'stale'|'clean';currentRevision:number} {
  if (currentPublishedRevision!==baseRevision || d.logistics.revision!==baseRevision) {
    return {ok:false,reason:'stale',currentRevision:currentPublishedRevision};
  }
  if (!hasDraftChanges(d,draft)) {
    return {ok:false,reason:'clean',currentRevision:d.logistics.revision};
  }
  return {ok:true,day:publishLogisticsDraft(d,draft)};
}
