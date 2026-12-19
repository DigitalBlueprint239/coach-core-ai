import { FIELD_PROFILES, type PlayDocV4 } from './playDocumentV4';
import { fieldCenterX } from './receiverSplits';
import { NOMINAL_SPEED_YD_PER_S, positionOnTrack, type TimelineTrack } from './timelineV4';

export function flightSeconds(yards:number){
  const speed=Math.min(23.5,20.5+Math.max(0,yards-18)*.28);
  return Math.max(.32,yards/speed);
}

// The ball can leave the QB's hand before the break. It must arrive after
// the break. Derive this landmark from the current route, even on a coach
// progression where an edited depth has invalidated the installed read.
export function digWindow(play:PlayDocV4,track:TimelineTrack) {
  if(track.path.length!==3||!play.assignments.some(a=>a.kind==='route'&&
    a.playerId===track.playerId&&a.template?.routeId==='dig'))return;
  const [start,turn,end]=track.path;
  const stem=Math.hypot(turn.x-start.x,turn.y-start.y);
  const afterTurn=1.25;
  return {
    time:(track.startsAt??0)+(stem+afterTurn)/NOMINAL_SPEED_YD_PER_S,
    landmark:{x:turn.x+Math.sign(end.x-turn.x)*afterTurn,y:turn.y},
  };
}

// Both the pre-throw read and the flight simulation need the same moving
// catch point. This samples only the called route, never future defenders.
export function receiverPath(play:PlayDocV4, track:TimelineTrack, job:string, release:number) {
  const field=FIELD_PROFILES[play.fieldProfileId];
  const center=fieldCenterX(field,play.ball.hash);
  const width=field.widthYd/2-.16;
  // A crossing stem continues through the window. A landmark route settles.
  // Short routes ending before the throw resume at release, avoiding a jump.
  const resume=/slant|drag|go|seam|dig/i.test(job)?Math.max(release,track.endsAt):Infinity;
  const end=positionOnTrack(track,track.endsAt);
  const before=positionOnTrack(track,track.endsAt-.05);
  const dx=end.x-before.x,dy=end.y-before.y;
  const length=Math.max(.0001,Math.hypot(dx,dy));
  return (t:number)=>{
    const point=positionOnTrack(track,t);
    const dt=Math.max(0,t-resume);
    const k=5.7*dt/(1+.42*dt)/length;
    return {x:Math.min(center+width,Math.max(center-width,point.x+dx*k)),y:point.y+dy*k};
  };
}
