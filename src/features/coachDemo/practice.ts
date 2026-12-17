import type { Rep } from '../playbook2/v4/scene/pairSignals';

import {freshLogistics,familyFor,clearRide,invalidateNotices,notices,type Logistics} from './logistics';
import {freshStaff,reviewCall,type StaffState} from './staffState';
import {freshOversight,type OversightState} from './oversightState';
import {seedLessons,lesson,issue,type Journal} from './training';

export const roles={
  Coach:'Head coach',Player:'Player',Parent:'Parent or guardian',Coordinator:'Coordinator',
  Assistant:'Position coach',Manager:'Team manager',Owner:'Organization owner',
  Reviewer:'Content reviewer',Operator:'Platform operator',
};
export type Role=keyof typeof roles;
export const focus:Record<Rep,{title:string;cue:string;question:string;answers:string[];correct:number}>={
  handoff:{title:'Handoff at the mesh',cue:'Follow the ball from the quarterback’s hands into the runner’s pocket.',
    question:'At the mesh in this rep, who leaves with the ball?',answers:['The quarterback','The running back','The slot receiver'],correct:1},
  block:{title:'Holding a block',cue:'Follow #92 after the snap.',
    question:'What happens after #92 meets the blocker?',answers:['They stay engaged','The blocker drops back alone','The blocker runs a route'],correct:0},
  tackle:{title:'Pursuit and support',cue:'Watch the first defender, then find #7.',
    question:'How does this example finish?',answers:['The runner breaks away','A pass is thrown','A second defender joins'],correct:2},
  catch:{title:'Contested interception',cue:'Pause as #23 gets his hands on the ball.',
    question:'When does #23 first get both hands on the ball?',answers:['After landing','In the air','At the line of scrimmage'],correct:1},
};
export const students=[
  [28,'Jordan Ellis','RB'],[12,'Alex Price','QB'],[18,'Avery Hall','WR'],[11,'Cameron Kim','WR'],
  [81,'Drew Soto','WR'],[83,'Reese Young','WR'],[73,'Micah Ford','OL'],[68,'Kai Davis','OL'],
  [55,'Morgan Lee','OL'],[64,'Sam Jones','OL'],[72,'Emery Brooks','OL'],[94,'Tate Hayes','DL'],
  [97,'Eli King','DL'],[99,'Vic Cruz','DL'],[91,'Casey Lane','DL'],[58,'Blair Grant','LB'],
  [52,'Max Parker','LB'],[54,'Kit Reyes','LB'],[23,'Theo Gray','DB'],[21,'Sky Miller','DB'],
  [31,'Jesse Green','DB'],[26,'Noah Dean','DB'],[34,'Charlie Moore','RB'],[15,'Taylor Bell','QB'],
] as const;
export const stations=['Team warm-up','Individual skills','Group walkthrough','Team install','Review'];
export const checklist=['Count footballs and cones','Check field access','Confirm pickup point','Reconcile attendance'];
export const locations=['North field','Indoor turf','South field'];
export const availability=['Pending','Going','Late','Out'] as const;
export type Availability=typeof availability[number];
export type Student={number:number;name:string;pos:string;status:Availability;present:boolean;starter:boolean};
export type Day={
  roster:Student[];mins:number[];done:boolean[];tasks:boolean[];place:number;ride:boolean;ack:boolean;
  selected:number;journal:Journal;familyPrompt?:string;staffCue:string;
  logistics:Logistics;staff:StaffState;oversight:OversightState;
  proposed?:string;installed:string[];review?:string;invite:'Open'|'Pending'|'Revoked'|'Accepted'|'Expired';
  issue:'Queued'|'Investigating'|'Resolved';message:string;attendanceNote:string;
};
export function freshDay():Day{
  return {
    roster:students.map(([number,name,pos],i)=>({number,name,pos,starter:i<22,present:false,
      status:!i||i===7||i===17?'Pending':i===3?'Late':i===22?'Out':'Going'})),
    mins:[10,15,15,25,10],done:stations.map(()=>false),tasks:checklist.map(()=>false),
    place:0,ride:false,ack:false,selected:28,journal:seedLessons(students),
    logistics:freshLogistics(),staff:freshStaff(),oversight:freshOversight(),staffCue:'',installed:[],invite:'Open',issue:'Queued',
    message:notices[0][1],attendanceNote:'',
  };
}
export const clockText=(m:number)=>{
  const start=16*60+30+m;
  return ((Math.floor(start/60)-1)%12+1)+':'+String(start%60).padStart(2,'0')+' PM';
};
export const endOf=(d:Day)=>clockText(d.mins.reduce((a,b)=>a+b,0));
export const going=(d:Day)=>d.roster.filter(p=>p.status==='Going'||p.status==='Late').length;
export function getFamily(d:Day){
  const {name,status}=current(d);
  const {ack,ride}=familyFor(d,d.selected);
  return {place:locations[d.place],message:d.message,ack,ride,name,status,start:clockText(0),end:endOf(d)};
}
export const current=(d:Day)=>d.roster.find(p=>p.number===d.selected)!;
export function getLesson(d:Day){
  const {rep,edition,reply,feedback}=lesson(d);
  return {name:current(d).name,rep,edition,reply,feedback};
}
export function assign(d:Day,rep:Rep):Day{
  return issue(d,rep,'Varsity','individual');
}
export function attendance(d:Day,num:number,status:Availability):Day{
  if(!d.roster.some(p=>p.number===num&&p.status!==status))return d;
  const changed={...d,tasks:toggle(d.tasks,3,()=>false),roster:d.roster.map(p=>p.number===num?{...p,status}:p)};
  return status==='Out'?clearRide(changed,num):changed;
}
export function checkIn(d:Day,num:number):Day{
  return {...d,tasks:toggle(d.tasks,3,()=>false),
    roster:d.roster.map(p=>p.number===num?{...p,present:!p.present}:p)};
}
export function movePractice(d:Day,place:number,message:string):Day{
  return place===d.place && message===d.message?d:invalidateNotices(d,{...d,place,message,ack:false});
}
export function adjust(d:Day,i:number,delta:number):Day{
  const minutes=d.mins[i]+delta;
  if(minutes<5||minutes>45||d.done[i])return d;
  return invalidateNotices(d,{...d,mins:d.mins.map((m,j)=>i===j?minutes:m),ack:false});
}
export const approve=(d:Day):Day=>d.proposed?reviewCall(d,d.proposed):d;
export function toggle<T>(arr:T[],i:number,change:(a:T)=>T) {
  return arr.map((a,j)=>i===j?change(a):a);
}
