// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {exampleGt,gtNames,readGt,type GtCall} from '../treyGt';
import {resolveLivePlay} from '../livePlay';
import {installCheck,isPaused} from '../installCheck';
import {allFilmJobs} from '../filmJobs';
import {gap} from '../throwFlight';

describe('Counter Trey is a named staff-only run',()=>{
  for(const shell of ['cover-2','cover-3'] as const)for(const action of Object.keys(gtNames) as GtCall[]){
    it(shell+' · '+action+' · stored decisions and observed contact',()=>{
      for(const spot of ['left','middle','right'] as const)for(const flip of [false,true]){
        const p=JSON.parse(JSON.stringify(exampleGt(shell,spot,flip,action))) as ReturnType<typeof exampleGt>;
        expect(p.ball.hash).toBe(spot);
        const {events,finish:f,liveMotion,sample}=resolveLivePlay(p);
        expect(f?.kind).toBe('run');
        const roles=allFilmJobs(p,resolveLivePlay(p));
        expect(new Set(roles.map(j=>j.side+'/'+j.id)).size).toBe(22);
        const id=(role:string)=>p.players.find(r=>r.role===role)!.id;
        const def=(role:string)=>p.defense!.defenders.find(r=>r.role===role)!.id;
        const check=(label:RegExp,a:string,b:string)=>{
          const t=events.find(e=>label.test(e.label))!.t;
          expect(gap(sample(t).positions[a],liveMotion!(t).defense[b])).toBeLessThanOrEqual(.95);
          return t;
        };
        const kick=check(/^(Kick-out|Log seal|Spill fit)/,id(action==='center'?'C':flip?'RG':'LG'),def('DE-S'));
        const wrap=check(/^Wrap fit/,id(flip?'RT':'LT'),def('SAM'));
        expect(kick).toBeLessThan(wrap);
        expect(check(/^Contact/,id('RB'),f!.tacklerId!)).toBe(f!.contact);
        expect(check(/^Assist/,id('RB'),f!.assist!.defenderId)).toBe(f!.assist!.arrived);
        expect(f!.assist!.released).toBeLessThan(f!.ground!.down);
        expect(sample(.99).carrier).toBe(id('QB'));
        expect(sample(1).carrier).toBe(id('RB'));
        let worst=0,nearest=Infinity;
        for(let i=0;i<=Math.round(f!.whistle*120);i++){
          const at=i/120,off=sample(at).positions,m=liveMotion!(at);
          for(const pair of m.contacts)if(pair.weight>0)
            worst=Math.max(worst,gap(off[pair.offenseId],m.defense[pair.defenseId]));
          const all=Object.values(off).concat(Object.values(m.defense));
          for(let j=0;j<all.length;j++)for(let k=0;k<j;k++)nearest=Math.min(nearest,gap(all[j],all[k]));
        }
        expect(worst).toBeGreaterThan(.75);
        expect(worst).toBeLessThanOrEqual(.95);
        expect(nearest).toBeGreaterThan(.8);
        const review=installCheck(p);
        expect(isPaused(review,'3d')).toBe(false);
        expect(isPaused(review,'player-check')).toBe(true);
      }
    },20000);
  }
  it('rejects unsupported and stale calls instead of reassigning to the fullback',()=>{
    const p=exampleGt('cover-3','middle',false);
    for(const changed of [{...p,installPolicy:undefined},{...p,installPolicy:exampleGt('cover-3','middle',false,'center').installPolicy},
      {...p,concept:{id:'counter-gf@1',family:'run' as const}}])expect(readGt(changed)).toBeUndefined();
    const x=p.players.find(u=>u.role==='X')!;
    const missing={...p,assignments:p.assignments.filter(a=>a.playerId!==x.id)};
    expect(resolveLivePlay(missing).finish).toBeUndefined();
    expect(isPaused(installCheck(missing),'3d')).toBe(true);
  });
});
