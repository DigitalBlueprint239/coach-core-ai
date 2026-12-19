// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {setDefensiveCall} from '../../football-core/defensiveCalls';
import {allFilmJobs} from '../../football-core/filmJobs';
import {resolveLivePlay} from '../../football-core/livePlay';
import {installedRead} from '../../football-core/passInstall';
import {flipPlay,setBall,setRouteDepth} from '../../football-core/playEditsV4';
import {togglePressure} from '../../football-core/pressure';
import {readInstall} from '../playbook2/v4/useInstall';
import {plays} from './catalog';
import {draftInstallIssue} from './installedDrafts';
import {demoRead,practiceLooks,practicePlay} from './rehearsal';

const passes=['smash','curl-flat','mesh','four-verticals','flood','stick'];
const fronts=['43-over','34-base','nickel-425','youth-53','goal-line-62'];
const base=(id:string)=>plays.find(p=>p.id===id)!;

describe.each(passes)('%s from Teach a play',id=>{
  it('runs all 22 through the whistle on supported spots and holds unsupported ones both ways',()=>{
    let runs=0,holds=0;
    for(const front of fronts){
      const original=practiceLooks(base(id),false,front);
      const mirrored=practiceLooks(base(id),true,front);
      expect(mirrored.map(l=>l.id)).toEqual(original.map(l=>l.id));
      for(const [index,look] of original.entries()){
        for(const hash of ['middle','left','right'] as const){
          const opposite=hash==='middle'?hash:hash==='left'?'right':'left';
          const pair=[setBall(look.play,hash),setBall(mirrored[index].play,opposite)];
          const results=pair.map(raw=>{
            const book=readInstall(raw),play=book.projected;
            const where=[id,front,look.id,play.ball.hash,play.formation.strength].join(' ');
            const model=resolveLivePlay(play),finish=model.finish;
            if(id==='stick'&&play.ball.hash===play.formation.strength){
              expect(book.paused('3d')&&book.paused('player-check'),where).toBe(true);
              expect([finish,demoRead(play)],where).toEqual([undefined,undefined]);
              expect(draftInstallIssue(raw),where).toMatch(/sideline/);
              ++holds;
              return;
            }
            expect(book.paused('3d')||book.paused('player-check'),where).toBe(false);
            expect(draftInstallIssue(raw),where).toBeUndefined();
            expect(demoRead(play),where).toMatchObject({nodeId:id+'@1',answer:installedRead(play)!.lines[2]});
            if(!finish||finish.kind!=='pass')throw Error('No pass finish for '+where);
            expect(finish.readAt<finish.release&&finish.release<finish.arrival&&finish.arrival<=finish.whistle,where).toBe(true);
            expect(model.events.at(-1),where).toMatchObject({t:finish.whistle,label:'Whistle'});
            expect(model.routes.some(r=>r.playerId===finish.targetId),where).toBe(true);
            const defender=play.defense!.defenders.find(d=>d.id===finish.keyId)!;
            expect(defender,where).toBeDefined();
            if(look.id==='cover-0'||look.id==='cover-1'){
              expect(finish.reason,where).toContain('Check separation against '+defender.role+'.');
              expect(finish.reason,where).toContain(look.id==='cover-0'?'No deep safety':'high safety');
              expect(model.pass!.fits[defender.id],where).toMatchObject({task:'man',key:{id:finish.targetId}});
            }
            const jobs=allFilmJobs(play,model);
            expect(new Set(jobs.map(j=>j.qualifiedId)).size,where).toBe(22);
            expect(jobs.filter(j=>j.side==='defense'),where).toHaveLength(11);
            const frames=[0,.55,finish.readAt,finish.release,finish.arrival,finish.whistle].map(t=>({
              offense:model.sample(t).positions,defense:model.liveMotion!(t).defense,
            }));
            const issues=jobs.filter(j=>{
              const track=frames.map(f=>f[j.side][j.id]);
              return !j.job||j.job==='Coach Choice Needed'||!j.first||!j.key||!j.next||!j.finish||
                track.some(p=>!p||!Number.isFinite(p.x)||!Number.isFinite(p.y))||
                !track.some(p=>Math.hypot(p.x-track[0].x,p.y-track[0].y)>.15);
            });
            expect(issues,where).toEqual([]);
            ++runs;
            return [finish.keyId,finish.targetId];
          });
          expect(results[0]).toEqual(results[1]);
        }
      }
    }
    expect({runs,holds}).toEqual(id==='stick'?{runs:52,holds:26}:{runs:78,holds:0});
  },60000);

  it('uses the called replacement key and withholds the base answer after an unplanned blitz or route edit',()=>{
    const play=practicePlay(base(id))!;
    for(const raw of [play,flipPlay(play)]){
      const call=setDefensiveCall(raw,'double-fire+tex+opp-et+roll-3');
      const live=resolveLivePlay(call);
      const key=call.defense!.defenders.find(d=>d.id===live.finish?.keyId)!;
      expect(call.defense!.pressureIds).toHaveLength(2);
      expect(call.defense!.pressureIds).not.toContain(key.id);
      expect(demoRead(call)?.answer).toContain('MIKE and WILL rush. Key '+key.role);
      expect(installedRead(call)?.reason).toContain('No automatic hot throw');
      const mike=raw.defense!.defenders.find(d=>d.role==='MIKE')!;
      const blitz=togglePressure(raw,mike.id);
      expect(demoRead(blitz)).toBeUndefined();
      expect(installedRead(blitz)?.lines[2]).toContain('confirm the hot answer');
      const route=raw.assignments.find(a=>a.kind==='route')!;
      const edit=setRouteDepth(raw,route.playerId,12);
      expect(demoRead(edit)).toBeUndefined();
      expect(resolveLivePlay(edit).finish).toBeUndefined();
      expect(draftInstallIssue(edit)).toMatch(/Confirm the QB read/);
    }
  });
});
