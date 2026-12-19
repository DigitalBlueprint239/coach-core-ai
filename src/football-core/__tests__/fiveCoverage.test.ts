// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {buildFiveStudy} from '../fiveBuilder';
import {confirmProgression} from '../checksV4';
import {allFilmJobs} from '../filmJobs';
import {resolveLivePlay} from '../livePlay';
import {setRouteDepth} from '../playEditsV4';
import {togglePressure} from '../pressure';
import {resolveRehearsal} from '../zoneRehearsal';
import {teachingMotion} from '../teachingMotion';
import {gap} from '../throwFlight';
import type {Yards} from '../types';

const orders={hank:['TE','Z','H','X','RB'],'air-96':['RB','Z','Y','X','H']};
const make=(id:keyof typeof orders,look:'cover-2'|'cover-3',hash:'left'|'middle'|'right'='middle',flip=false,profile:'hs-11@1'|'ncaa-11@1'='hs-11@1')=>
  buildFiveStudy({id,look,profile,hash,flip,approveBoundary:true,approveHankRelease:true,order:orders[id]}).play;

describe('Five-out zone reactions',()=>{
  for(const id of ['hank','air-96'] as const) for(const look of ['cover-2','cover-3'] as const){
    it(id+' '+look+' uses release keys, mirrors the fit and controls the approach',()=>{
      let nearest=Infinity,peak=0,accel=0,delta=0;
      for(const profile of ['hs-11@1','ncaa-11@1'] as const)for(const spot of ['left','middle','right'] as const){
        const p=make(id,look,spot,false,profile);
        const flipped=make(id,look,spot==='middle'?spot:spot==='left'?'right':'left',true,profile);
        const model=resolveRehearsal(p),other=resolveRehearsal(flipped);
        const defenders=p.defense!.defenders.filter(d=>model.pass!.fits[d.id].task!=='rush');
        expect(defenders).toHaveLength(7);
        const matches=defenders.map(d=>[d.id,flipped.defense!.defenders.find(v=>v.role===d.role)!.id]);
        const roles=allFilmJobs(p,model);
        const role=(label:string)=>roles.find(r=>r.side==='defense'&&r.label===label)!;
        expect(role(look==='cover-2'?'CB-S':'SS').key).toBe(id==='hank'?'H':'Y');
        expect(role(look==='cover-2'?'CB-W':'WILL').key).toBe(id==='hank'?'RB':'H');
        expect(role('MIKE').key).toBe(id==='hank'?'TE':'RB');
        expect(role('SAM').key).toBe(id==='hank'?'Z':'RB');
        const read=(t:number)=>teachingMotion(p,model,t,true).defense;
        let previous=read(0);
        let old:Record<string,Yards>={};
        for(let i=1;i<=198;i++){
          const t=i/60,now=read(t),mirror=teachingMotion(flipped,other,t,true).defense;
          const pos=Object.values(model.sample(t).positions).concat(Object.values(now));
          for(let a=1;a<pos.length;a++)for(let b=0;b<a;b++) nearest=Math.min(nearest,gap(pos[a],pos[b]));
          const velocity:Record<string,Yards>={};
          for(const [k,w] of matches){
            delta=Math.max(delta,Math.abs(now[k].x+mirror[w].x),Math.abs(now[k].y-mirror[w].y));
            const v={x:60*(now[k].x-previous[k].x),y:60*(now[k].y-previous[k].y)};
            velocity[k]=v;
            peak=Math.max(peak,Math.hypot(v.x,v.y));
            if(i>1)accel=Math.max(accel,60*gap(v,old[k]));
          }
          old=velocity;previous=now;
        }
      }
      expect(nearest).toBeGreaterThanOrEqual(.84);
      expect(delta).toBeLessThan(1e-6);
      expect(peak).toBeLessThan(8);
      expect(accel).toBeLessThan(22);
    });
  }
  it('never sends coverage early to the eventual target',()=>{
    const p=make('hank','cover-3');
    const ids=orders.hank.map(role=>p.players.find(r=>r.role===role)!.id);
    const reads=[p,confirmProgression(p,ids.slice(0,1)),confirmProgression(p,[...ids].reverse())];
    const reps=reads.map(resolveRehearsal);
    for(const t of [1.68,2.67,.54,2.91,1.68]){
      const [base,...others]=reps.map((model,i)=>teachingMotion(reads[i],model,t,true));
      for(const other of others)expect(other.defense).toEqual(base.defense);
    }
  });
  it('replaces MIKE inside on a picked-up pressure without changing unconfirmed or free-rusher plays',()=>{
    const p=make('hank','cover-2');
    const id=(role:string)=>p.defense!.defenders.find(r=>r.role===role)!.id;
    const order=orders.hank.map(role=>p.players.find(r=>r.role===role)!.id);
    const mike=confirmProgression(togglePressure(p,id('MIKE')),order);
    const jobs=allFilmJobs(mike,resolveLivePlay(mike));
    expect(jobs.find(j=>j.label==='MIKE')!.job).toBe('Called pressure');
    expect(jobs.find(j=>j.label==='SAM')).toMatchObject({key:'TE',first:'Replace MIKE inside.'});
    for(const other of [togglePressure(p,id('WILL')),setRouteDepth(p,order[1],13)]){
      const fits=resolveRehearsal(other).pass?.fits??{};
      expect(Object.values(fits).some(f=>f.reaction)).toBe(false);
    }
  });
});
