import {inspectPlayV4} from './checksV4';
import {conflictAtBreak} from './deepPair';
import {alignPlayDefense} from './defense';
import {FIELD_PROFILES,type PlayDocV4} from './playDocumentV4';
import {rehearsalTimeline,positionOnTrack,NOMINAL_SPEED_YD_PER_S,type TimelineTrack} from './timelineV4';
import {gap} from './throwFlight';

// Derive the final meaningful change of direction from saved geometry.
// Extra collinear handles on a drawn stem do not delay a release.
export function customPassBreak(track:TimelineTrack){
  const points=track.path.filter((p,i,path)=>i===0||gap(p,path[i-1])>.001);
  let yards=0,at=0;
  for(let i=1;i<points.length-1;i++){
    const a=points[i-1],b=points[i],c=points[i+1];
    const ab=gap(a,b),bc=gap(b,c);
    yards+=ab;
    const cos=((b.x-a.x)*(c.x-b.x)+(b.y-a.y)*(c.y-b.y))/(ab*bc);
    if(cos<.93)at=yards+Math.min(.5,bc*.5);
  }
  if(!at)return;
  const time=(track.startsAt??0)+at/NOMINAL_SPEED_YD_PER_S;
  return {time,landmark:positionOnTrack(track,time)};
}

export type CustomPassReview={status:'outside'|'hold'|'ready';message:string;playerIds:string[]};

// Opt-in for a coach's own drawing. A missing install on a library play must
// never turn it into a different, executable play as a side effect.
export function customPassReview(play:PlayDocV4):CustomPassReview {
  if(play.concept?.id!=='custom-pass@1')return {status:'outside',message:'',playerIds:[]};
  const hold=(message:string,playerIds:string[]=[]):CustomPassReview=>({status:'hold',message,playerIds});
  const qb=play.players.find(p=>p.role==='QB');
  if(play.concept.family!=='pass'||play.install||play.installPolicy||play.releases?.length||
     play.unresolved.length||play.assignments.some(a=>a.kind==='block'||a.kind==='run-track'))
    return hold('Clear the old call and give each player a pass assignment.');
  if(!qb||play.players.length!==11||new Set(play.players.map(p=>p.role)).size!==11||
    new Set(play.players.map(p=>p.id)).size!==11)return hold('Check the eleven offensive positions.');
  if(qb.at.y> -2||qb.at.y< -9)return hold('Set the QB 2 to 9 yards behind the snap.',[qb.id]);
  if(Math.abs(qb.at.x)>1||qb.onLine)return hold('Put the QB behind the center for this shotgun snap.',[qb.id]);
  const d=play.defense;
  if(!d||d.frontId!=='43-over'||(d.coverageId!=='cover-2'&&d.coverageId!=='cover-3')||
    d.rotation||d.pressureIds?.length||d.packageId||play.hot)
    return hold('Choose 4–3 Over with Cover 2 or Cover 3 and no pressure or rotation.');
  if(!Object.hasOwn(FIELD_PROFILES,play.fieldProfileId))return hold('Select supported field markings.');
  if(d.defenders.some(a=>play.players.some(p=>p.id===a.id)))return hold('Use a unique player ID for each of the 22 jobs.');
  const shell=alignPlayDefense(play,d.coverageId);
  if(shell.length!==11||d.defenders.length!==11||new Set(d.defenders.map(a=>a.id)).size!==11||
    shell.some(a=>!d.defenders.some(b=>a.role===b.role&&a.deep===b.deep&&a.at.x===b.at.x&&a.at.y===b.at.y)))
    return hold('Reset the defensive look for this formation and ball spot.');
  const {findings,qb:read,protection}=inspectPlayV4(play);
  const error=findings.find(f=>f.severity==='error');
  if(error)return hold(error.message,error.playerIds);
  if(!protection?.valid||protection.freeIds.length)
    return hold('Confirm the pass protection and account for every rusher.');
  const protectors=play.players.filter(p=>Object.hasOwn(protection.jobs,p.id));
  const extra=play.assignments.find(a=>a.kind==='protect'&&!protectors.some(p=>p.id===a.playerId));
  if(extra)return hold('Remove the extra protection job or change the protection call.',[extra.playerId]);
  const idle=play.players.filter(p=>p!==qb&&!protection.jobs[p.id]&&
    !play.assignments.some(a=>a.kind==='route'&&a.playerId===p.id));
  if(idle.length)return hold('Give '+idle.map(p=>p.role).join(', ')+' a route or protection job.',idle.map(p=>p.id));
  if(play.assignments.some(a=>a.kind==='motion'&&!a.path))return hold('Draw the movement path before the snap.');
  const {timeline,reaction}=rehearsalTimeline(play);
  if(play.reaction&&reaction?.status!=='ready')return hold(reaction?.message??'Confirm the defensive response.');
  const tracks=timeline.tracks;
  if(tracks.length!==(play.protection?.kind==='big-on-big'?5:4)||
     tracks.some(r=>protection.jobs[r.playerId]||r.playerId===qb.id))
    return hold('Use four routes with six protecting or five routes with the line protecting.');
  const bad=tracks.find(r=>!Number.isFinite(r.lengthYd)||r.lengthYd<.5||r.endsAt>9);
  if(bad)return hold('Draw a route between ½ and 54 yards for '+play.players.find(p=>p.id===bad.playerId)?.role+'.',[bad.playerId]);
  // Routes have no collision solver against a setting line. Decline a path
  // that cuts across multiple pass sets instead of dragging the receiver
  // off the coach's drawing or letting the runner pass through teammates.
  const line=protectors.filter(p=>p.role!=='RB');
  for(const track of tracks){
    const crossed=new Set<string>();
    for(let t=0;t<=Math.min(track.endsAt,3.5);t+=.05){
      const at=positionOnTrack(track,t);
      if(at.y>0||at.y< -2.5)continue;
      for(const p of line)if(Math.abs(p.at.x-at.x)<.5)crossed.add(p.id);
    }
    if(crossed.size>1)return hold('Adjust the route crossing the protection. Clear the line before the break.',[track.playerId,...crossed]);
  }
  const conflict=conflictAtBreak(tracks);
  if(conflict)return hold(conflict.map(id=>play.players.find(p=>p.id===id)?.role).join(' and ')+
    ' reach the same spot together. Stagger the breaks or adjust the splits.',conflict);
  if(read.kind!=='coach'||!read.orderedIds.length)return hold('Confirm the QB order for this drawing.',[qb.id]);
  return {status:'ready',message:'Rehearse the confirmed order against the live coverage.',playerIds:[]};
}
