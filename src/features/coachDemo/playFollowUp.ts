import {filmReady} from './filmReadiness';
import type {Day} from './practice';
import {card,eligible,responseFor,type Moment} from './studioLesson';
import {lesson} from './training';

export type PendingPlayItem={
  key:string;
  index:number;
  playName:string;
  position:string;
  recipient:number;
  playerName:string;
  lessonVersion:number;
  playRevision:number;
  event:string;
  needsAnswer:boolean;
  needsHelp:boolean;
};

export function momentKey(m:Moment,index:number){
  return m.approvalRef??'moment-'+index;
}

export function pendingPlayFollowUps(rows:Moment[]):PendingPlayItem[]{
  const items:PendingPlayItem[]=[];
  rows.forEach((m,index)=>{
    const reply=responseFor(m);
    if(!reply||!card(m,'Player',m.recipient))return;
    const needsAnswer=Boolean(reply.answer&&!reply.review);
    const needsHelp=Boolean(reply.help&&!reply.walkthrough);
    if(!needsAnswer&&!needsHelp)return;
    const playerName=eligible(m.position).find(p=>p[0]===m.recipient)?.[1]??('#'+m.recipient);
    items.push({
      key:momentKey(m,index),
      index,
      playName:m.play.name,
      position:m.position,
      recipient:m.recipient,
      playerName,
      lessonVersion:m.lessonVersion??1,
      playRevision:m.play.revision,
      event:m.event,
      needsAnswer,
      needsHelp,
    });
  });
  return items;
}

export function pendingPlaySummary(items:PendingPlayItem[]){
  return {
    total:items.length,
    answers:items.filter(item=>item.needsAnswer).length,
    help:items.filter(item=>item.needsHelp).length,
  };
}

export function pendingPlayKind(item:Pick<PendingPlayItem,'needsAnswer'|'needsHelp'>){
  if(item.needsAnswer&&item.needsHelp)return 'Answer & walkthrough help';
  if(item.needsHelp)return 'Walkthrough help request';
  return 'Play answer';
}

export function pausedFilmHelp(day:Day){
  return day.roster.filter(p=>{
    const a=lesson(day,p.number);
    return !a.feedback&&!filmReady(a)&&Boolean(a.question);
  }).map(({number,name})=>({number,name}));
}

export function pausedFilmHelpCount(day:Day){
  return pausedFilmHelp(day).length;
}
