import type {Rep} from '../playbook2/v4/scene/pairSignals';
import {focus} from './practice';
import type {Assignment,Level} from './training';

type Check={question:string;answers:string[];correct:number};
type Topic={
  moments:[number,string,string][];
  goal:string;home:string;why:string;next:string;
  starter:Check;advanced:Check;
};
export const durations:Record<Rep,number>={handoff:2.603,block:4.004,tackle:2.903,catch:4.238};
export const topics:Record<Rep,Topic>={
  handoff:{
    goal:'Watch the ball as the runner crosses in front of #11 in white.',
    moments:[[1.552,'Present','Find the ball in #11’s hands.'],[1.802,'Mesh','Pause where the quarterback and runner meet.'],[2.069,'Exit','Follow the runner moving to the right of the screen.']],
    starter:{question:'Which two players meet at the ball?',answers:['The center and a receiver','The quarterback and runner','Two defenders'],correct:1},
    advanced:{question:'What tells you whether #11 gave the ball or kept it?',answers:['Where the runner started','Where #11 is looking','Who controls the ball after they separate'],correct:2},
    why:'As the two separate, the runner carries the ball away from #11.',
    next:'Point out the mesh, then explain how you knew who had the ball.',
    home:'Ask how two teammates can tell when an exchange is complete.',
  },
  block:{
    goal:'Find #92 in white. Watch how the blocker in red stays with him.',
    moments:[[1.201,'Set','Find #92 across from the blocker before the snap.'],[2.169,'Contact','Pause as the two jerseys come together.'],[3.47,'Pressure','Compare their positions with the first contact.']],
    starter:{question:'Which jersey is the blocker wearing?',answers:['White','Red','Black'],correct:1},
    advanced:{question:'What would help you judge how the block develops?',answers:['Compare their positions at contact and a second later','Only look at their stance before the snap','Watch the receivers downfield'],correct:0},
    why:'The player in red stays engaged with #92 as the two move after contact.',
    next:'Compare where the two players first meet with where they end up.',
    home:'Ask what a teammate can learn by watching a blocker away from the ball.',
  },
  tackle:{
    goal:'Watch the space between the ball carrier and the two defenders.',
    moments:[[1.502,'Approach','Track the runner before contact.'],[2.102,'Wrap','Look for the first defender around the runner.'],[2.703,'Support','Watch #7 arrive as the runner goes down.']],
    starter:{question:'Who comes to help the first defender?',answers:['Another defender','The quarterback','An official'],correct:0},
    advanced:{question:'What can you tell from the last two moments?',answers:['The defensive call','When the second defender arrives','The official spot of the ball'],correct:1},
    why:'The first defender wraps the runner before #7 arrives to help.',
    next:'Describe how the space around the runner changes as help arrives.',
    home:'Ask how watching open space helps a player anticipate the next move.',
  },
  catch:{
    goal:'Follow #23 as he reaches above his helmet for the interception.',
    moments:[[1.001,'Track','Find #23 looking up at the pass.'],[2.102,'Reach','Look above the helmet for two hands on the ball.'],[3.504,'Secure','Follow the ball as #23 brings it down next to #3.']],
    starter:{question:'What does #23 reach for?',answers:['A teammate','The sideline','The ball'],correct:2},
    advanced:{question:'What do you need to see after the first touch?',answers:['Whether #23 keeps control as he comes down','Which player jumped','Which direction the pass came from'],correct:0},
    why:'Number 23 gets both hands on the ball in the air and brings it down with #3 nearby.',
    next:'Explain the difference between touching a pass and coming down with it.',
    home:'Ask what happens between reaching for a pass and bringing the ball in.',
  },
};
export function checkFor(rep:Rep,level:Level):Check{
  return level==='Foundations'?topics[rep].starter:level==='Advanced'?topics[rep].advanced:focus[rep];
}
export function suggested(a:Assignment){
  const q=checkFor(a.rep,a.level);
  const lead=a.question?'Let’s review this together.':a.reply===q.correct?'Good read.':'Watch the clip once more.';
  return lead+' '+topics[a.rep].next;
}
