// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {confirmProgression} from '../checksV4';
import {SPREAD_FORMATIONS} from '../content/formations.spread';
import {createDrawing} from '../createDrawing';
import {installCheck,isPaused} from '../installCheck';
import {customPassReview} from '../customPass';
import {allFilmJobs} from '../filmJobs';
import {buildFiveStudy} from '../fiveBuilder';
import {resolveLivePlay} from '../livePlay';
import {installPass} from '../passInstall';
import {createPlayDocV4,validatePlayDocV4,type PlayDocV4} from '../playDocumentV4';
import {flipPlay,setBall,setDefense,setRoutePoints,removeJob,setAlignmentAxis} from '../playEditsV4';
import {setPreSnapMove} from '../preSnapPath';
import {applyProtection} from '../protection';
import {teachingMotion} from '../teachingMotion';

const player=(p:PlayDocV4,role:string)=>p.players.find(v=>v.role===role)!.id;
const confirmed=(p:PlayDocV4,roles=['X','Z','Y','H'])=>confirmProgression(p,roles.map(r=>player(p,r)));
const custom=(p:PlayDocV4):PlayDocV4=>({...p,concept:{id:'custom-pass@1',family:'pass'},
  install:undefined,installPolicy:undefined,read:[]});
type Hash=PlayDocV4['ball']['hash'];
function drawing(look:'cover-2'|'cover-3',hash:Hash='middle'){
  const base=createPlayDocV4('synthetic',SPREAD_FORMATIONS.find(f=>f.id==='doubles')!);
  const installed=applyProtection(installPass(setDefense(base,look),'slant-flat'),{kind:'half-slide',side:'right'});
  const p=custom(setBall(installed,hash));
  return setRoutePoints(p,player(p,'X'),[{x:0,y:7},{x:1.5,y:6}]);
}
function frame(p:PlayDocV4,m:ReturnType<typeof resolveLivePlay>,t:number){
  return {...m.sample(t).positions,...teachingMotion(p,m,t,true).defense};
}
function checkAll(p:PlayDocV4){
  const saved=JSON.stringify(p);
  expect(validatePlayDocV4(p)).toEqual([]);
  expect(customPassReview(p).status).toBe('ready');
  const flipped=flipPlay(p);
  expect(customPassReview(flipped).status).toBe('ready');
  const m=resolveLivePlay(p),n=resolveLivePlay(flipped);
  expect(m.finish?.targetId).toBeTruthy();
  expect(n.finish?.targetId).toBe(m.finish?.targetId);
  expect(n.duration).toBeCloseTo(m.duration,7);
  const jobs=allFilmJobs(p,m);
  expect(new Set(jobs.map(j=>j.id)).size).toBe(22);
  expect(jobs.every(j=>j.first.trim()&&j.next.trim())).toBe(true);
  expect(m.events.at(-1)?.label).toBe('Whistle');
  const initial=frame(p,m,0);
  for(const t of [1,m.finish!.readAt,m.finish!.release,m.duration]){
    const a=frame(p,m,t),b=frame(flipped,n,t);
    expect(Object.keys(a)).toHaveLength(22);
    for(const [id,at] of Object.entries(a)){
      expect(b[id].x,id+' x at '+t).toBeCloseTo(-at.x,6);
      expect(b[id].y,id+' y at '+t).toBeCloseTo(at.y,6);
      if(t===1)expect(Math.hypot(at.x-initial[id].x,at.y-initial[id].y),id).toBeGreaterThan(.02);
    }
  }
  expect(JSON.stringify(p)).toEqual(saved);
}
describe('Coach drawings use the confirmed pass order and live coverage',()=>{
  for(const look of ['cover-2','cover-3'] as const)for(const hash of ['left','middle','right'] as const){
    it('executes all four starters on '+look+' / '+hash+' after an explicit order',()=>{
      for(const formation of ['doubles','trips-right','trey-right','empty']){
        const starter=createDrawing({family:'pass',formation,blank:false},'Synthetic drawing');
        const spot=setDefense(setBall(starter,hash),look);
        expect(customPassReview(spot).status).toBe('hold');
        const routes=spot.assignments.filter(a=>a.kind==='route').map(a=>a.playerId);
        const play=confirmProgression(spot,routes);
        expect(routes.length).toBe(formation==='empty'?5:4);
        expect(isPaused(installCheck(play),'3d')).toBe(false);
        expect(isPaused(installCheck(play),'player-check')).toBe(true);
        checkAll(play);
      }
    });
    it('mirrors 22 jobs and the live throw on '+look+' / '+hash+' with four and five releases',()=>{
      checkAll(confirmed(drawing(look,hash)));
      const five=buildFiveStudy({id:'air-96',profile:'hs-11@1',hash,look,approveBoundary:true}).play;
      checkAll(confirmed(custom(five),['RB','Z','Y','X','H']));
    });
  }
  it('works past a covered first option and respects a one-read stop',()=>{
    const p=drawing('cover-2','left');
    const full=resolveLivePlay(confirmed(p)),one=resolveLivePlay(confirmed(p,['X']));
    expect(full.finish?.readSteps).toMatchObject([{open:false,playerId:player(p,'X')},{open:true,playerId:player(p,'Z')}]);
    expect(full.finish?.targetId).toBe(player(p,'Z'));
    expect(full.finish!.readSteps![1].at).toBeGreaterThan(full.finish!.readSteps![0].at);
    expect(one.finish).toBeUndefined();
    expect(one.pass?.heldReason).toContain('No throw');
    expect(one.events.at(-1)?.label).toBe('Whistle');
    expect(one.events.some(e=>e.label==='Throw')).toBe(false);
  });
  it('does not lead through an unfinished deep break or skip the release limit',()=>{
    const p=drawing('cover-3');
    const deep=confirmed(setRoutePoints(p,player(p,'X'),[{x:0,y:29},{x:2,y:30}]));
    const m=resolveLivePlay(deep);
    expect(m.pass?.readSteps?.[0].reason).toContain('before X clears the break');
    expect(m.pass?.heldReason).toContain('release limit');
    expect(m.finish).toBeUndefined();
  });
  it.each(['jet','shift'] as const)('requires a fresh order after a %s and keeps the snap alignment',kind=>{
    const p=confirmed(drawing('cover-3','left'));
    const edited=setPreSnapMove(p,player(p,'H'),{kind});
    expect(customPassReview(edited).status).toBe('hold');
    expect(edited.players).toEqual(p.players);
    checkAll(confirmed(edited));
  });
  it('declines a snap outside the pocket or a route crossing multiple pass sets',()=>{
    const p=drawing('cover-3');
    const across=confirmed(setRoutePoints(p,player(p,'H'),[{x:14,y:0},{x:16,y:3}]));
    const wide=confirmed(setAlignmentAxis(p,player(p,'QB'),'x',14));
    expect(customPassReview(across).message).toContain('crossing the protection');
    expect(customPassReview(wide).message).toContain('behind the center');
    expect(resolveLivePlay(across).finish).toBeUndefined();
    expect(resolveLivePlay(wide).finish).toBeUndefined();
  });
  it('declines stale, overlapping, incomplete and unsupported drawings without a stock throw',()=>{
    const p=confirmed(drawing('cover-3'));
    const edited=setRoutePoints(p,player(p,'X'),[{x:0,y:9}]);
    const overlap=setRoutePoints(setRoutePoints(p,player(p,'H'),[{x:0,y:4}]),player(p,'X'),[{x:5.5,y:3}]);
    for(const invalid of [edited,{...edited,read:p.read},confirmed(overlap),removeJob(p,player(p,'LT')),
      confirmed(setDefense(p,'cover-1'))]){
      expect(customPassReview(invalid).status).toBe('hold');
      expect(resolveLivePlay(invalid).finish).toBeUndefined();
    }
    expect(customPassReview({...p,concept:undefined}).status).toBe('outside');
  });
});
