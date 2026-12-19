import {filmAvailable} from './GameFilm';
import {checkFor} from './lessonTopics';
import {needsReview,status,type Assignment} from './training';

type FilmTask=Pick<Assignment,'rep'|'level'>;

// Separate the history of an answer from whether its clip and question
// are usable in this build. A paused task must never erase earlier work.
export function filmReady({rep,level}:FilmTask){
  if(!filmAvailable(rep))return false;
  const q=checkFor(rep,level);
  return !!q?.question?.trim()&&Array.isArray(q.answers)&&q.answers.length>=2&&
    q.answers.every(text=>!!text?.trim())&&Number.isInteger(q.correct)&&!!q.answers[q.correct];
}

export function canReviewFilm(a:Assignment):boolean{
  return needsReview(a)&&filmReady(a);
}

export function filmStatus(a:Assignment){
  if(a.feedback||filmReady(a))return status(a);
  return a.question?'Film paused · Help saved':a.reply!==undefined?'Film paused · Answer saved':'Film paused';
}
