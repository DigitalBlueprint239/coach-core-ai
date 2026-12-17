import type { UnitModel, UnitPositions, UnitRole } from './filmUnits';

export type Mark = [time:number,x:number,y:number];
type Point = {x:number;y:number};
type Ball = Point & {z:number};
type Script = { role:UnitRole; path:Mark[] };

export const mix = (a:number,b:number,u:number)=>a+(b-a)*u;
const clamp = (n:number)=>Math.max(0,Math.min(1,n));
export function transfer(from:Point,to:Point,u:number,z=1,loft=0):Ball {
  const f=clamp(u);
  return {x:mix(from.x,to.x,f),y:mix(from.y,to.y,f),z:z+4*loft*f*(1-f)};
}

// Shape-preserving Hermite interpolation lets a player run through intermediate
// marks, turn without overshooting a landmark and plant at the whistle.
function pathAt(path:Mark[],time:number):Point {
  const last=path.length-1;
  if(time>=path[last][0])return {x:path[last][1],y:path[last][2]};
  let i=0;
  while(i<last-1&&path[i+1][0]<time)i++;
  const span=path[i+1][0]-path[i][0];
  const u=clamp((time-path[i][0])/span);
  function coordinate(k:1|2){
    function velocity(j:number){
      if(j===0||j===last)return 0;
      const a=(path[j][k]-path[j-1][k])/(path[j][0]-path[j-1][0]);
      const b=(path[j+1][k]-path[j][k])/(path[j+1][0]-path[j][0]);
      return a*b<=0?0:2*a*b/(a+b);
    }
    return mix(path[i][k],path[i+1][k],u*u*(3-2*u))+
      span*u*(1-u)*((1-u)*velocity(i)-u*velocity(i+1));
  }
  return {x:coordinate(1),y:coordinate(2)};
}

export class Walkthrough {
  private players:Script[]=[];
  warnings:string[]=[];
  constructor(private readonly duration:number,private readonly mirror:boolean){}
  role(id:string, label:string, job:string, key:string, first:string, trigger:string,
       next:string, finish:string, path:Mark[], replacement?:string){
    const side=/^(O|K)-/.test(id)?'offense':'defense';
    this.players.push({role:{id,label,side,job,key,first,trigger,next,finish,...(replacement&&{replacement})},path});
  }
  build(moments:UnitModel['moments'],ball:(time:number,p:UnitPositions)=>Ball):UnitModel {
    const {duration,players,mirror,warnings}=this;
    return {
      duration, moments, warnings, roles:players.map(row=>row.role),
      sample(time) {
        const t=Number.isFinite(time)?Math.max(0,Math.min(duration,time)):0;
        const positions:UnitPositions={};
        for(const row of players)positions[row.role.id]=pathAt(row.path,t);
        const spot=ball(t,positions);
        if(mirror){
          for(const point of Object.values(positions))point.x=-point.x||0;
          spot.x=-spot.x||0;
        }
        return {positions,ball:spot};
      },
    };
  }
}
