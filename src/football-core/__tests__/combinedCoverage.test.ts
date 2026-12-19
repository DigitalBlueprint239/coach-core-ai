// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {SPREAD_FORMATIONS} from '../content/formations.spread';
import {confirmProgression} from '../checksV4';
import {setDefensiveCall} from '../defensiveCalls';
import {allFilmJobs} from '../filmJobs';
import {resolveLivePlay} from '../livePlay';
import {installPass,installedRead} from '../passInstall';
import {createPlayDocV4,type PlayDocV4} from '../playDocumentV4';
import {assignRoute,flipPlay,setBall,setDefense,setDefensiveFront} from '../playEditsV4';
import {applyProtection} from '../protection';
import {resolveRehearsal} from '../zoneRehearsal';
import {teachingMotion} from '../teachingMotion';

const fronts=['43-over','nickel-425','34-base'];
function example(front:string,id:string,call:string){
  const formation=SPREAD_FORMATIONS.find(f=>f.id===(id==='flood'?'trips-right':'doubles'))!;
  const base=setDefense(setBall(createPlayDocV4('synthetic',formation),'left'),'cover-3');
  const slides=applyProtection(installPass(base,id),{kind:'half-slide',side:'right'});
  const play=setDefensiveCall(setDefensiveFront(slides,front),call);
  expect(play.defense?.packageId).toBe(call);
  return play;
}
const defender=(p:PlayDocV4,role:string)=>p.defense!.defenders.find(x=>x.role===role)!.id;
const receiver=(p:PlayDocV4,role:string)=>p.players.find(x=>x.role===role)!.id;

it('leaves the tight seam a lane as MIKE takes the weak hook on Odd WILL fire',()=>{
  const original=example('34-base','four-verticals','will-fire+tex+roll-2');
  for(const p of [original,flipPlay(original)]){
    const live=resolveLivePlay(p);
    let gap=Infinity;
    for(let tick=0;tick<=live.finish!.release*30;tick++){
      const t=tick/30;
      const mike=teachingMotion(p,live,t,true).defense[defender(p,'MIKE')];
      const h=live.sample(t).positions[receiver(p,'H')];
      gap=Math.min(gap,Math.hypot(mike.x-h.x,mike.y-h.y));
    }
    expect(gap).toBeGreaterThan(.9);
  }
});

describe.each(fronts)('%s · pressure, exchange and coverage',front=>{
  const over=front==='43-over';
  const slot=front==='nickel-425'?'NICKEL':'SAM';
  it.each(['MIKE','WILL'])('replaces %s in the post-snap shell before and after a flip',blitzer=>{
    const remaining=blitzer==='MIKE'?'WILL':'MIKE';
    for(const game of ['tex','et'])for(const rotate of ['roll-2','roll-3','man-free']){
      const call=blitzer.toLowerCase()+'-fire+'+game+'+'+rotate;
      const original=example(front,'slant-flat',call);
      for(const play of [original,flipPlay(original)]){
        const live=resolveLivePlay(play);
        const roles=live.pass!.fits;
        const byRole=(role:string)=>roles[defender(play,role)];
        const names=(task:string)=>play.defense!.defenders.filter(d=>roles[d.id].task===task).map(d=>d.role).sort();
        const jobs=allFilmJobs(play,live);
        expect(jobs).toHaveLength(22);
        expect(jobs.every(j=>j.job!=='Coach Choice Needed'&&j.first&&j.next&&j.finish)).toBe(true);
        expect(byRole(blitzer).task).toBe('rush');
        expect(names('rush')).toHaveLength(5);
        expect(live.finish?.kind).toBe('pass');
        const key=rotate==='roll-3'?(over?'SS':slot):'CB-S';
        const help=rotate==='roll-3'?(over?'SAM':remaining):rotate==='roll-2'?slot:over?'SS':slot;
        expect(live.finish!.keyId).toBe(defender(play,key));
        expect(installedRead(play)!.lines[2]).toContain('Key '+key+'. Check '+help);
        expect(byRole(help).task).not.toBe('rush');
        if(rotate==='roll-2'){
          expect(names('deep')).toEqual(['FS','SS']);
          expect(names('flat')).toEqual(['CB-S','CB-W']);
          expect(names('hook')).toEqual([slot,remaining].sort());
          // Inspect the drop before pursuit takes over. Two hooks stacked
          // at zero would pass a simple head count and leave a vacant lane.
          const base=resolveRehearsal(play);
          const drops=teachingMotion(play,base,1.7,true).defense;
          const dir=play.formation.strength==='right'?1:-1;
          expect(dir*drops[defender(play,remaining)].x).toBeLessThan(-3);
          expect(dir*drops[defender(play,slot)].x).toBeGreaterThan(3);
        }else if(rotate==='roll-3'){
          expect(names('deep')).toEqual(['CB-S','CB-W']);
          expect(names('middle')).toEqual([over?'FS':'SS']);
          expect(names('flat')).toEqual([key,over?remaining:'FS'].sort());
          expect(names('hook')).toEqual([help]);
        }else{
          expect(names('middle')).toEqual(['FS']);
          expect(names('low')).toHaveLength(1);
          expect(names('man').map(r=>byRole(r).key!.id).sort()).toEqual(live.routes.map(r=>r.playerId).sort());
          expect(byRole(over?remaining:'SS').key?.role).toBe('H');
        }
      }
    }
  });

  it('carries #3 on Trips when MIKE rushes and retains the matchup through an edited read',()=>{
    const play=example(front,'flood','mike-fire+et+man-free');
    const routes=play.players.filter(p=>['X','H','Y','Z'].includes(p.role)&&p.at.x>0);
    const third=routes.sort((a,b)=>a.at.x-b.at.x)[0].id;
    const match=defender(play,over?'SAM':'WILL');
    expect(resolveLivePlay(play).finish?.keyId).toBe(match);
    const x=receiver(play,'X');
    const changed=assignRoute(play,x,'hitch',7);
    expect(resolveLivePlay(changed).finish).toBeUndefined();
    const confirmed=confirmProgression(changed,[x,third]);
    for(const p of [confirmed,flipPlay(confirmed)]){
      const live=resolveLivePlay(p);
      expect(live.finish?.primaryId).toBe(x);
      expect(live.pass!.fits[match]).toMatchObject({task:'man',key:{id:third}});
      expect(live.pass!.fits[defender(p,'MIKE')].task).toBe('rush');
      expect(allFilmJobs(p,live)).toHaveLength(22);
    }
  });
});
