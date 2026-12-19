// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {SPREAD_FORMATIONS} from '../content/formations.spread';
import {confirmProgression} from '../checksV4';
import {setDefensiveCall} from '../defensiveCalls';
import {allFilmJobs} from '../filmJobs';
import {installCheck,isPaused} from '../installCheck';
import {resolveLivePlay} from '../livePlay';
import {passFrontIssue} from '../passFront';
import {installPass,installedRead} from '../passInstall';
import {createPlayDocV4,type PlayDocV4} from '../playDocumentV4';
import {assignRoute,flipPlay,setAlignmentAxis,setBall,setDefense,setDefensiveFront} from '../playEditsV4';
import {applyProtection} from '../protection';
import {teachingMotion} from '../teachingMotion';
import {resolveRehearsal} from '../zoneRehearsal';

function example(front:string,concept='slant-flat'){
  const formation=SPREAD_FORMATIONS.find(f=>f.id===(concept==='flood'?'trips-right':'doubles'))!;
  const base=setDefense(createPlayDocV4('synthetic',formation),'cover-3');
  return setDefensiveFront(applyProtection(installPass(base,concept),{kind:'half-slide',side:'right'}),front);
}
const back=(p:PlayDocV4,role:string)=>p.defense!.defenders.find(d=>d.role===role)!;
const release=(p:PlayDocV4,role:string)=>p.players.find(a=>a.role===role)!;

describe.each(['43-over','nickel-425','34-base'])('%s · double blitz coverage',front=>{
  const slot=front==='nickel-425'?'NICKEL':'SAM';
  it('carries a tight boundary crosser over the delayed blitz behind the second exchange',()=>{
    const mesh=setBall(setDefensiveCall(example(front,'mesh'),'double-fire+tex+opp-et+man-free'),'left');
    for(const play of [mesh,flipPlay(mesh)]){
      const model=resolveLivePlay(play);
      let gap=Infinity;
      for(let k=0;k<=90;k++){
        const frame=teachingMotion(play,model,k/60,true).defense;
        const ss=frame[back(play,'SS').id],will=frame[back(play,'WILL').id];
        gap=Math.min(gap,Math.hypot(ss.x-will.x,ss.y-will.y));
      }
      expect(gap).toBeGreaterThan(.90);
    }
  });
  it.each(['','roll-3','roll-2','man-free'])('keeps five coverage jobs and the QB read in agreement · %s',rotate=>{
    for(const games of ['','+tex','+et+opp-tex','+tex+opp-et']){
      const id='double-fire'+games+(rotate?'+'+rotate:'');
      const drawing=setBall(setDefensiveCall(example(front),id),'left');
      for(const play of [drawing,flipPlay(drawing)]){
        expect(play.defense?.packageId).toBe(id);
        expect(passFrontIssue(play)).toBeUndefined();
        expect(isPaused(installCheck(play),'3d')).toBe(false);
        const read=installedRead(play)!;
        const live=resolveLivePlay(play);
        const fits=live.pass!.fits;
        const fit=(role:string)=>fits[back(play,role).id];
        const names=(task:string)=>play.defense!.defenders.filter(p=>fits[p.id].task===task).map(p=>p.role).sort();
        const jobs=allFilmJobs(play,live);
        expect(jobs).toHaveLength(22);
        expect(jobs.every(j=>j.job!=='Coach Choice Needed'&&j.first&&j.next&&j.finish)).toBe(true);
        expect(names('rush')).toHaveLength(6);
        expect(fit('MIKE').task).toBe('rush');
        expect(fit('WILL').task).toBe('rush');
        expect(read.reason).toContain('MIKE and WILL');
        const three=!rotate||rotate==='roll-3';
        const post=rotate==='roll-3'?'SS':'FS';
        const key=three?slot:'CB-S';
        const help=three?post:slot;
        expect(live.finish!.keyId).toBe(back(play,key).id);
        expect(read.lines[2]).toContain('MIKE and WILL rush. Key '+key+'. Check '+help);
        expect(names('low')).toHaveLength(0);
        if(three){
          expect(names('deep')).toEqual(['CB-S','CB-W']);
          expect(names('middle')).toEqual([post]);
          expect(names('flat')).toEqual([slot,rotate?'FS':'SS'].sort());
          expect(names('hook')).toHaveLength(0);
          expect(live.finish!.reason).toContain('Check '+post+' deep.');
        }else if(rotate==='roll-2'){
          expect(names('deep')).toEqual(['FS','SS']);
          expect(names('flat')).toEqual(['CB-S','CB-W']);
          expect(names('hook')).toEqual([slot]);
          const drops=teachingMotion(play,resolveRehearsal(play),1.7,true).defense;
          expect(Math.abs(drops[back(play,slot).id].x)).toBeLessThan(3);
        }else{
          expect(names('middle')).toEqual(['FS']);
          expect(names('man').map(role=>fit(role).key!.id).sort()).toEqual(live.routes.map(t=>t.playerId).sort());
          expect(fit('SS').key?.role).toBe('H');
          expect(fit(slot).key?.role).toBe('Y');
        }
      }
    }
  });
  it('bumps a fourth matcher to #3 on Trips before the snap and follows an edited release',()=>{
    const play=setDefensiveCall(example(front,'flood'),'double-fire+et+opp-et+man-free');
    const y=release(play,'Y'),x=release(play,'X');
    const ss=back(play,'SS');
    expect(ss.at.x).toBeGreaterThan(0);
    expect(resolveLivePlay(play).finish!.keyId).toBe(ss.id);
    const moved=setAlignmentAxis(play,y.id,'x',y.at.x-.5);
    expect(back(moved,'SS').at.x).toBe(ss.at.x-.5);
    const changed=assignRoute(moved,x.id,'hitch',7);
    expect(resolveLivePlay(changed).finish).toBeUndefined();
    const checked=confirmProgression(changed,[x.id,y.id]);
    for(const p of [checked,flipPlay(checked)]){
      const model=resolveLivePlay(p);
      expect(model.finish?.primaryId).toBe(x.id);
      expect(model.pass!.fits[ss.id]).toMatchObject({task:'man',key:{id:y.id}});
      expect(model.pass!.fits[back(p,slot).id]).toMatchObject({task:'man',key:{role:'H'}});
    }
  });
});
it('rejects a stale replacement and restores the original Over shell on removal',()=>{
  const base=example('43-over');
  const pressure=setDefensiveCall(base,'double-fire+tex+opp-et');
  expect(back(pressure,'SS').at.x).toBeLessThan(0);
  const stale={...pressure,defense:{...pressure.defense!,defenders:base.defense!.defenders}};
  expect(passFrontIssue(stale)).toBeTruthy();
  expect(isPaused(installCheck(stale),'3d')).toBe(true);
  expect(installedRead(stale)).toBeUndefined();
  expect(setDefensiveCall(pressure,'base').defense).toEqual(base.defense);
});
