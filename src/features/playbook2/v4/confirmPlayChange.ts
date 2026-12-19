import type {PlayDocV4} from '../../../football-core/playDocumentV4';
import {directionalCueWarning} from '../../../football-core/directionalCue';

export function confirmMirror(play:PlayDocV4) {
  const note=directionalCueWarning(play);
  return !note||window.confirm(note+' Mirror the play?');
}

export function confirmLookChange(play:PlayDocV4,next:PlayDocV4) {
  const changes=[];
  if(play.reaction&&!next.reaction)changes.push('reset the motion response to Hold');
  if(play.coachingCues?.some(c=>c.side==='defense')&&!next.coachingCues?.some(c=>c.side==='defense'))
    changes.push('remove your defensive position cues');
  return !changes.length||window.confirm('Changing this look will '+changes.join(' and ')+'. Change the defense?');
}
