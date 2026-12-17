import type {Rep} from '../playbook2/v4/scene/pairSignals';
import type {Day} from './practice';

export const levels=['Foundations','Varsity','Advanced'] as const;
export type Level=typeof levels[number];
export type Audience='individual'|'position'|'team';
export const observations=['Walk through again','With a cue','Independent'] as const;
export type Observation=typeof observations[number];
export type Assignment={
  rep:Rep;edition:number;level:Level;
  attempts:number[];reply?:number;question?:string;reflection?:string;
  discussed?:boolean;hint?:string;feedback?:string;read?:boolean;shared?:boolean;field?:Observation;
  opened?:boolean;
  moment?:number;startAt?:number;fieldHistory?:Observation[];
};
export type Journal=Record<number,Assignment[]>;
export const lesson=(d:Day,n=d.selected)=>d.journal[n][0];
export const needsReview=(a:Assignment)=>!a.feedback&&(a.reply!==undefined||!!a.question);
export function status(a:Assignment){
  if(a.question&&!a.feedback)return 'Help requested';
  if(needsReview(a))return 'Review answer';
  if(!a.feedback)return a.opened?'Started':'Assigned';
  if(a.field)return a.field;
  if(!a.read)return 'Feedback ready';
  return 'Observe at practice';
}
export function chooseAthlete(d:Day,number:number):Day{
  if(!d.roster.some(s=>s.number===number)||d.selected===number)return d;
  return {...d,selected:number,familyPrompt:undefined};
}
function newLesson(rep:Rep,level:Level,edition:number):Assignment{
  return {rep,level,edition,attempts:[]};
}
export function seedLessons(students:readonly (readonly [number,string,string])[]):Journal{
  const reps:Record<string,Rep>={QB:'handoff',RB:'handoff',WR:'catch',DB:'catch',OL:'block',DL:'block',LB:'tackle'};
  const journal:Journal={};
  for(const [n,,position] of students)journal[n]=[newLesson(reps[position],'Varsity',1)];
  // A few fictional responses give the staff concrete follow-ups when opening a fresh demo.
  journal[12][0]={...journal[12][0],opened:true,reply:0,attempts:[0],question:'Can we slow it down?'};
  journal[18][0]={...journal[18][0],opened:true,reply:1,attempts:[1],reflection:'I can explain it'};
  journal[73][0]={...journal[73][0],opened:true,reply:0,attempts:[1,0],feedback:'Good correction. Explain how the matchup changes after first contact.'};
  return journal;
}
export function targets(d:Day,who:Audience){
  const pos=d.roster.find(p=>p.number===d.selected)!.pos;
  return d.roster.filter(p=>who==='team'||(who==='position'?p.pos===pos:p.number===d.selected));
}
export function issue(d:Day,rep:Rep,level:Level,who:Audience,startAt?:number):Day{
  if(startAt!==undefined&&![0,1,2].includes(startAt))return d;
  const journal={...d.journal};
  for(const {number:n} of targets(d,who)){
    const history=journal[n];
    const next=newLesson(rep,level,history[0].edition+1);
    if(startAt!==undefined)next.startAt=startAt;
    journal[n]=[next,...history];
  }
  return {...d,journal,familyPrompt:undefined};
}
function patch(d:Day,edition:number,update:Partial<Assignment>):Day{
  const [a,...old]=d.journal[d.selected];
  if(edition!==a.edition)return d;
  return {...d,journal:{...d.journal,[d.selected]:[{...a,...update},...old]}};
}
export function openRep(d:Day,edition:number){
  return patch(d,edition,{opened:true});
}
export function answer(d:Day,edition:number,index:number):Day{
  const a=lesson(d);
  if(!Number.isInteger(index)||index<0||index>2||a.feedback||a.reply===index)return d;
  return patch(d,edition,{attempts:[...a.attempts,index],reply:index,reflection:undefined});
}
export function ask(d:Day,edition:number,question?:string){
  return lesson(d).feedback?d:patch(d,edition,{question});
}
export function reflect(d:Day,edition:number,reflection:string){
  const a=lesson(d);
  return a.feedback||a.reply===undefined?d:patch(d,edition,{reflection});
}
export function coach(d:Day,edition:number,note:string,share:boolean,moment?:number){
  if(moment!==undefined&&![0,1,2].includes(moment))return d;
  if(!needsReview(lesson(d))||!note.trim())return d;
  if(lesson(d).reply===undefined){
    return patch(d,edition,{hint:note.trim().slice(0,220),moment,question:undefined,shared:share});
  }
  return patch(d,edition,{feedback:note.trim().slice(0,220),moment,shared:share,read:false});
}
export function discuss(d:Day,edition:number){
  return lesson(d).shared?patch(d,edition,{discussed:!lesson(d).discussed}):d;
}
export function acknowledge(d:Day,edition:number){
  return !lesson(d).feedback?d:patch(d,edition,{read:true});
}
export function observe(d:Day,edition:number,field:Observation){
  return observePlayer(d,d.selected,edition,field);
}
export function observePlayer(d:Day,number:number,edition:number,field:Observation|'Undo'){
  const history=d.journal[number];
  if(!history)return d;
  const [a,...past]=history;
  if(!a.feedback||a.edition!==edition||(field!=='Undo'&&!observations.includes(field)))return d;
  const student=d.roster.find(p=>p.number===number);
  if(field!=='Undo'&&student?.status==='Out'&&!student.present)return d;
  const previous=a.fieldHistory??(a.field?[a.field]:[]);
  if(field==='Undo'&&!previous.length)return d;
  const fieldHistory=field==='Undo'?previous.slice(0,-1):[...previous,field];
  const updated={...a,field:fieldHistory.at(-1),fieldHistory};
  return {...d,journal:{...d.journal,[number]:[updated,...past]}};
}
export function markedPlayers(d:Day){
  return d.roster.filter(p=>{
    const a=lesson(d,p.number);
    return !!a.feedback&&a.moment!==undefined;
  });
}
export function undoIssue(d:Day,issued:Day,numbers:number[]):Day{
  if(numbers.some(n=>lesson(d,n)!==lesson(issued,n)||d.journal[n].length<2))return d;
  const journal={...d.journal};
  for(const n of numbers)journal[n]=journal[n].slice(1);
  return {...d,journal};
}
