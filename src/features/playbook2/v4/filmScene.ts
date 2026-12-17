// Render-only adapter. Never pass this mannequin roster to validation, saving,
// player checks or the canonical play engine. The unit script owns positions.
import {newZoneRehearsal,type Rehearsal} from '../../../football-core/zoneRehearsal';
import type {TeachingMotion} from '../../../football-core/teachingMotion';
import type {UnitModel} from '../../../football-core/filmUnits';
import type {PlayDocV4} from '../../../football-core/playDocumentV4';
import type {Yards} from '../../../football-core/types';

export function unitScene(unit:UnitModel,source:PlayDocV4) {
  const start=unit.sample(0);
  const base=newZoneRehearsal(source.teamId);
  const offense=unit.roles.filter(r=>r.side==='offense');
  const defense=unit.roles.filter(r=>r.side==='defense');
  const paths:Record<string,Yards[]>={};
  for(const r of unit.roles)paths[r.id]=[];
  for(let n=0;n<=24;n++){
    const snap=unit.sample(n*unit.duration/24);
    for(const r of unit.roles)paths[r.id].push(snap.positions[r.id]);
  }
  const players=offense.map(r=>{
    const role=r.id.replace(/^O-/,'');
    const slot=base.players.find(p=>p.role===role)??base.players.find(p=>p.role===(role==='K-P'?'QB':
      /G-|WR|RET/.test(role)?'X':/TE|PP/.test(role)?'RT':'RB'))!;
    return {...slot,id:r.id,label:r.label,at:start.positions[r.id]};
  });
  const play:PlayDocV4={...base,fieldProfileId:source.fieldProfileId,ruleProfileId:source.ruleProfileId,
    players,assignments:[],read:[],defense:{alignedBy:'synthetic',defenders:defense.map(r=>{
      const role=/^D-D/.test(r.id)?'DE-S':/CB|RET/.test(r.id)?'CB-S':/FS/.test(r.id)?'FS':'MIKE';
      return {id:r.id,role,at:start.positions[r.id],deep:false};
    })}};
  delete play.concept;
  const liveMotion=(time:number):TeachingMotion=>{
    const a=unit.sample(Math.max(0,time-.07)).positions;
    const {positions:now,ball}=unit.sample(time);
    const b=unit.sample(Math.min(unit.duration,time+.07)).positions;
    const motion:TeachingMotion={enabled:true,available:true,contacts:[],defense:{},facing:{},facingDefense:{},
      football:{x:ball.x,y:ball.y,height:ball.z,phase:ball.z>1.6?'flight':time===0?'set':'carry',pitch:0,yaw:0,exchangeSide:1}};
    for(const r of unit.roles){
      const id=r.id,def=r.side==='defense',dx=b[id].x-a[id].x,dy=b[id].y-a[id].y;
      const yaw=Math.hypot(dx,dy)>.01?Math.atan2(dx,dy):def?Math.PI:0;
      if(def){motion.defense[id]=now[id];motion.facingDefense[id]=yaw;}
      else motion.facing[id]=yaw;
    }
    for(const o of offense)for(const d of defense){
      const w=Math.min(1,(1.25-Math.hypot(now[o.id].x-now[d.id].x,now[o.id].y-now[d.id].y))*2);
      if(w>0&&time>0)motion.contacts.push({offenseId:o.id,defenseId:d.id,weight:w});
    }
    return motion;
  };
  const model:Rehearsal={zone:false,routes:[],events:[],warnings:unit.warnings,jobs:{},duration:unit.duration,paths,
    liveMotion,sample(t){
      const state=unit.sample(t);
      return {positions:state.positions,ball:state.ball,headings:liveMotion(t).facing};
    }};
  return {play,model};
}
