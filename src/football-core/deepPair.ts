import { calledCoverage } from './calledCoverage';
import type { PlayDocV4 } from './playDocumentV4';
import { NOMINAL_SPEED_YD_PER_S, positionOnTrack, type TimelineTrack } from './timelineV4';
import type { DefenderRole } from './types';

// The QB judges a safety's reach using the same nominal pace as his deep drop.
export const DEEP_CARRY_YD_PER_S=4.85;

export function isDeepPair(id?:string):id is 'scissors'|'double-post' {
  return id==='scissors'||id==='double-post';
}

// The deep safety can change sides on a late rotation. Use the installed
// responsibilities, not just the pre-snap location or the name of the shell.
export function deepKeys(play:PlayDocV4):{key:DefenderRole;help:DefenderRole;cue:string}|undefined {
  const d=play.defense;
  if(!d||!isDeepPair(play.install?.id))return;
  const shell=d.rotation??d.coverageId;
  if(!shell)return;
  const call=calledCoverage(d);
  const split=shell==='cover-2'||shell==='cover-4';
  const scissors=play.install.id==='scissors';
  const pair:{key:DefenderRole;help:DefenderRole}=call?call.keys(play.install.id):
    shell==='cover-0'?scissors?{key:'CB-S',help:'SS'}:{key:'SS',help:'SAM'}:
    split?{key:'SS',help:!scissors&&shell==='cover-2'?'FS':'CB-S'}:
    {key:'FS',help:!scissors&&shell==='cover-1'?'SS':'CB-S'};
  const cue='Key '+pair.key+'. Check '+pair.help+(shell==='cover-0'?' in man coverage. No deep safety. ':
    shell==='cover-1'?' for man leverage. ':shell==='cover-2'&&!scissors?' across the middle. ':' outside. ');
  return {...pair,cue};
}

// Check *time* as well as path intersections. A staggered switch is legal
// teaching geometry. Two receivers simultaneously occupying one lane is not.
export function conflictAtBreak(tracks:TimelineTrack[]){
  const end=Math.max(...tracks.map(r=>r.endsAt));
  for(let step=0;step<=Math.ceil(end*30);step++){
    const positions=tracks.map(r=>positionOnTrack(r,step/30));
    for(let i=0;i<positions.length;i++){
      const a=positions[i];
      for(let j=0;j<i;j++){
        const b=positions[j];
        if(Math.hypot(a.x-b.x,a.y-b.y)<.9)return [tracks[i].playerId,tracks[j].playerId];
      }
    }
  }
}

// A post or corner can be anticipated. It must still have turned by the
// catch point. Include the receiver's release step when retiming an edit.
export function deepBreak(play:PlayDocV4,track:TimelineTrack){
  const route=play.assignments.find(a=>a.kind==='route'&&a.playerId===track.playerId);
  if(route?.kind!=='route'||!route.template||track.path.length<3)return;
  const name=route.template.routeId;
  if(name!=='deep-post'&&name!=='switch-corner'&&
      !(isDeepPair(play.concept?.id)&&(name==='post'||name==='corner')))return;
  let stem=0;
  for(let i=1;i<track.path.length-1;i++){
    const at=track.path[i],last=track.path[i-1];
    stem+=Math.hypot(at.x-last.x,at.y-last.y);
  }
  const turn=track.path[track.path.length-2],end=track.path[track.path.length-1];
  const length=Math.hypot(end.x-turn.x,end.y-turn.y);
  const k=1.25/Math.max(1.25,length);
  return {
    time:(track.startsAt??0)+(stem+Math.min(length,1.25))/NOMINAL_SPEED_YD_PER_S,
    landmark:{x:turn.x+(end.x-turn.x)*k,y:turn.y+(end.y-turn.y)*k},
  };
}
