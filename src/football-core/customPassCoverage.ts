import type {DefenderV4,PlayDocV4,PlayPlayerV4} from './playDocumentV4';
import type {FiveReaction} from './fiveCoverage';
import type {Yards} from './types';

type Zone='hook'|'flat'|'middle'|'deep';
type Points=Record<string,Yards>;
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
const cap=(x:number,y:number,limit:number)=>{
  const k=limit/Math.max(limit,Math.hypot(x,y));
  return {x:x*k,y:y*k};
};

// 4–3 Over staff example. Assign keys outside-in from the snap splits.
// The clock, read order and eventual throw never enter these landmarks.
// Each drop responds to current releases, including an RB who runs a route.
export function customPassCoverage(play:PlayDocV4,routeIds:ReadonlySet<string>,inside:(x:number,margin:number)=>number){
  const two=play.defense!.coverageId==='cover-2',strong=play.formation.strength==='right'?1:-1;
  const releases=play.players.filter(p=>routeIds.has(p.id));
  const group=(dir:number)=>releases.filter(p=>dir*p.at.x>0).sort((a,b)=>dir*(b.at.x-a.at.x));
  const wide=group(strong),weak=group(-strong);
  const inner=[...releases].sort((a,b)=>Math.abs(a.at.x)-Math.abs(b.at.x)||strong*(b.at.x-a.at.x))[0];
  const lane=(p:DefenderV4)=>{
    const backside=p.role==='CB-W'||p.role==='WILL'||p.role==='FS'&&two;
    const side=backside?weak:wide;
    const dir=backside?-strong:strong;
    const outside=side[0]??inner,slot=side[1]??outside;
    return {dir,outside,slot,vacant:!side.length};
  };
  const assignments=new Map<string,ReturnType<typeof lane>>();
  function fit(p:DefenderV4,task:Zone):{key:PlayPlayerV4;reaction:FiveReaction}{
    const info=lane(p);
    assignments.set(p.id,info);
    const {outside,slot,vacant}=info;
    const deep=task==='deep'||task==='middle';
    const key=task==='middle'||p.role==='MIKE'?inner:deep?outside:slot;
    const job=task==='middle'?'Deep middle':deep?(two?'Deep half':'Outside third'):
      task==='flat'?(two?'Flat defender':'Curl to flat'):p.role==='MIKE'?'Inside hook':'Hook to curl';
    if(vacant&&task!=='middle'&&p.role!=='MIKE')return {key,reaction:{job,
      first:'Hold your zone on the empty side.',trigger:'When a receiver crosses into your zone',
      next:deep?'Stay over the crossing route.':'Drive on the throw without chasing across the field.'}};
    if(deep)return {key,reaction:{job,first:task==='middle'?'Stay on top of the seams.':'Cap the outside stem of '+outside.role+'.',
      trigger:'When a route pushes vertically into your zone',next:'Keep depth over the deepest threat and break on the throw.'}};
    if(task==='flat')return {key,reaction:{job,
      first:two?'Sink outside '+outside.role+' and read the short release.':'Gain width under '+outside.role+' and read the flat.',
      trigger:'When a receiver widens into the flat',
      next:two?'Drive downhill with outside leverage.':'Protect the curl first. Rally to the short throw.'}};
    return {key,reaction:{job,first:'Read the release of '+key.role+' and work underneath.',
      trigger:'When an inside route enters your zone',next:'Close the window and pass off routes leaving your area.'}};
  }
  function landmark(p:DefenderV4,task:Zone,now:Points){
    const {dir,outside,slot,vacant}=assignments.get(p.id)!;
    const point=(width:number,y:number)=>({x:inside(dir*width,1),y});
    const outer=vacant?15:outside.at.x*dir;
    const width=clamp(outer,8,21);
    const near=Math.max(0,slot.at.x*dir);
    // Split the field by the snap landmarks. Respond to threats entering
    // the zone, including crossers, without following one into another zone.
    const middle=task==='middle'||p.role==='MIKE';
    const edge=clamp((width+near)/2,6,17);
    const hook=two?clamp(near,5,12):clamp(near*.61,4.8,9);
    const center=middle?0:task==='flat'?width:task==='deep'?edge:hook;
    let threat:Yards|undefined,best=-Infinity;
    for(const r of releases){
      const at=now[r.id],x=dir*at.x;
      const inZone=middle?Math.abs(x)<(task==='middle'?10:5.5):task==='deep'?x>(two?1:5):
        task==='flat'?x>=edge-2&&at.y<=8.5:x>2&&x<hook+6&&at.y<13;
      if(!inZone)continue;
      const score=task==='deep'||task==='middle'?at.y-.37*Math.abs(x-center):
        task==='flat'?x-.45*Math.abs(at.y-3):-Math.hypot(x-center,at.y-7);
      if(score>best){best=score;threat=at;}
    }
    const x=threat?dir*threat.x:center,y=threat?.y??0;
    if(task==='middle')return point(clamp(.54*x,-5,5),Math.max(15,y+4.5));
    if(task==='deep')return point(two?clamp(.55*edge+.45*x,4.5,width):clamp(x,edge-1,width+3),
      Math.max(two?13:10.5,y+3));
    if(task==='flat'){
      if(two){
        const short=threat&&y<=5&&x>width-3;
        return short?point(x+.65,Math.max(2.25,y+1.25)):point(width+.65,clamp(now[outside.id].y+.75,5,8));
      }
      return point(clamp(.5*(x+width)-1.6,edge-1.5,width+2),clamp(y+1.25,5,8));
    }
    return point(middle?clamp(x*.6,-2.6,2.6):clamp(x*.72+hook*.28,4,hook+3.5),clamp(y+1,6,9));
  }
  const velocity=new Map<string,Yards>();
  function step(p:DefenderV4,task:Zone,now:Points,prev:Yards,hz:number){
    const point=landmark(p,task,now);
    const prior=velocity.get(p.id)??{x:0,y:0};
    const desired=cap(3.5*(point.x-prev.x),3.5*(point.y-prev.y),6.5);
    const delta=cap(desired.x-prior.x,desired.y-prior.y,16.5/hz);
    const v={x:prior.x+delta.x,y:prior.y+delta.y};
    velocity.set(p.id,v);
    return {x:prev.x+v.x/hz,y:prev.y+v.y/hz};
  }
  return {fit,step};
}
