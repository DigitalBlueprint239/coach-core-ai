import type {Rep} from '../playbook2/v4/scene/pairSignals';
import {focus,type Day} from './practice';
import {lesson,levels,needsReview,type Audience,type Level} from './training';

// Private to the coach view. Never copy a pending message into a player's journal.
export type ReplyDraft={
  edition:number;rep:Rep;note:string;share:boolean;cue?:number;
  reply?:number;question?:string;attempts:number;
};
export type Drafts=Record<number,ReplyDraft>;
export type AssignmentDraft={number:number;rep:Rep;level:Level;audience:Audience;edition:number;cue?:number};
export type Desk={film:Rep;drafts:Drafts;resume?:'Review'|'Assign';plan?:AssignmentDraft};
export function freshDesk():Desk{return {film:'handoff',drafts:{}};}
export function draftFor(day:Day,note:string,share:boolean,cue?:number):ReplyDraft{
  const a=lesson(day);
  return {edition:a.edition,rep:a.rep,note,share,cue,reply:a.reply,question:a.question,attempts:a.attempts.length};
}
export function changedAnswer(day:Day,draft:ReplyDraft){
  const a=lesson(day);
  return a.reply!==draft.reply||a.attempts.length!==draft.attempts||a.question!==draft.question;
}
export function setDraft(drafts:Drafts,id:number,value?:ReplyDraft){
  const copy={...drafts};
  if(value)copy[id]=value;
  else delete copy[id];
  return copy;
}
function validCue(cue:unknown){
  return cue===undefined||cue===0||cue===1||cue===2;
}
// Restoring malformed or stale UI state must never throw away committed team data.
export function cleanDesk(day:Day,raw?:Desk):Desk{
  if(!raw||!Object.hasOwn(focus,raw.film))return freshDesk();
  const desk:Desk={film:raw.film,drafts:{}};
  for(const {number} of day.roster){
    const d=raw.drafts?.[number],a=lesson(day,number);
    if(d&&d.edition===a.edition&&d.rep===a.rep&&needsReview(a)&&
      typeof d.note==='string'&&d.note.length<=220&&typeof d.share==='boolean'&&validCue(d.cue)&&
      validCue(d.reply)&&Number.isInteger(d.attempts)&&d.attempts>=0&&
      (d.question===undefined||typeof d.question==='string'&&d.question.length<=220))desk.drafts[number]=d;
  }
  const plan=raw.plan;
  if(plan&&plan.rep===desk.film&&plan.number===day.selected&&plan.edition===lesson(day).edition&&
    levels.includes(plan.level)&&['team','individual','position'].includes(plan.audience)&&validCue(plan.cue))desk.plan=plan;
  if(raw.resume==='Review'&&desk.drafts[day.selected])desk.resume='Review';
  if(raw.resume==='Assign'&&desk.plan)desk.resume='Assign';
  return desk;
}
