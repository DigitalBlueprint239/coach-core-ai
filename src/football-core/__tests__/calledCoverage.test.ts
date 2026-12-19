// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {SPREAD_FORMATIONS} from '../content/formations.spread';
import {confirmProgression,inspectPlayV4} from '../checksV4';
import {setDefensiveCall} from '../defensiveCalls';
import {allFilmJobs} from '../filmJobs';
import {resolveLivePlay} from '../livePlay';
import {installPass,installedRead,PASS_INSTALLS} from '../passInstall';
import {createPlayDocV4,type PlayDocV4} from '../playDocumentV4';
import {assignRoute,flipPlay,setBall,setDefense,setDefensiveFront} from '../playEditsV4';
import {applyProtection} from '../protection';
import {drawingKey} from '../quarterback';

const standard=['mike-fire','will-fire','roll-3','roll-2','man-free','tex','et'];
const cases=[
  {front:'43-over',calls:standard,rush:4},
  {front:'34-base',calls:standard,rush:4},
  {front:'nickel-425',calls:standard,rush:4},
  {front:'youth-53',calls:['mike-fire','tex','et'],rush:5},
  {front:'goal-line-62',calls:['tex','et'],rush:6},
];
const hashes=['middle','left','right'] as const;
const example=(front:string,concept:string,hash:typeof hashes[number])=>{
  const set=PASS_INSTALLS.find(c=>c.id===concept)!.formation;
  const formation=SPREAD_FORMATIONS.find(f=>f.id===(set==='trips'?'trips-right':set==='trey'?'trey-right':'doubles'))!;
  const base=setDefense(setBall(createPlayDocV4('synthetic',formation),hash),'cover-3');
  return setDefensiveFront(applyProtection(installPass(base,concept),{kind:'half-slide',side:'right'}),front);
};
const receiver=(play:PlayDocV4,role:string)=>play.players.find(p=>p.role===role)!.id;

describe.each(cases)('$front · named defensive calls',({front,calls,rush})=>{
  // Check supported routes and explicitly reject calls without an installed pressure answer.
  it.each(PASS_INSTALLS)('keeps the live pressure, read, jobs and mirror together on $name',({id})=>{
    for(const hash of hashes){
      const base=example(front,id,hash);
      if(id==='stick'&&hash==='right'){
        expect(base.install).toBeUndefined();
        continue;
      }
      for(const call of calls){
        const stock=setDefensiveCall(base,call);
        let first:ReturnType<typeof resolveLivePlay>['finish'];
        for(const p of [stock,flipPlay(stock)]){
          const diagnostic=[id,front,call,hash,p.formation.strength].join(' / ');
          const d=p.defense!,read=installedRead(p);
          if(id==='dragon-over'){
            expect(read,diagnostic).toBeUndefined();
            expect(resolveLivePlay(p).finish,diagnostic).toBeUndefined();
            continue;
          }
          expect(d.packageId,diagnostic).toBe(call);
          const model=resolveLivePlay(p),f=model.finish;
          expect(f?.kind,diagnostic).toBe('pass');
          if(first)expect([f!.keyId,f!.targetId],diagnostic).toEqual([first.keyId,first.targetId]);
          else first=f;
          const key=d.defenders.find(b=>b.id===f!.keyId)!.role;
          const fits=model.pass!.fits;
          const fit=(role:string)=>fits[d.defenders.find(b=>b.role===role)!.id];
          const cover=Object.values(fits);
          const count=rush+Number(call.endsWith('fire'));
          expect(cover.filter(a=>a.task==='rush'),diagnostic).toHaveLength(count);
          expect(read?.lines[1]).toContain(count+' rush · '+(11-count)+' in coverage.');
          expect(read?.lines[2],diagnostic).toContain('Key '+key+'.');
          const help=/Check ([A-Z-]+) /.exec(read!.lines[2])![1];
          expect(fit(key).task).not.toBe('rush');
          expect(fit(help).task).not.toBe('rush');
          expect(help).not.toBe(key);
          const jobs=allFilmJobs(p,model);
          expect(jobs).toHaveLength(22);
          expect(jobs.every(j=>j.job!=='Coach Choice Needed'&&j.key&&j.first&&j.next&&j.finish)).toBe(true);
          expect(jobs.find(j=>j.label==='QB')).toMatchObject({key,first:expect.stringContaining(read!.lines[2])});
          if(call==='man-free'){
            const marks=cover.filter(a=>a.task==='man').map(a=>a.key!.id).sort();
            expect(marks).toEqual(model.routes.map(r=>r.playerId).sort());
            expect(fit('FS').task).toBe('middle');
            expect(cover.filter(a=>a.task==='low')).toHaveLength(1);
            expect(cover.filter(a=>a.task==='hook')).toHaveLength(1);
          }else if(call==='roll-2'){
            expect(fit('CB-S').task).toBe('flat');
            expect(fit('CB-W').task).toBe('flat');
            expect(fit('SS').task).toBe('deep');
            expect(fit('FS').task).toBe('deep');
          }else{
            expect(cover.filter(a=>a.task==='flat')).toHaveLength(2);
            expect(cover.filter(a=>a.task==='hook')).toHaveLength(6-count);
            expect(fit('CB-S').task).toBe('deep');
            expect(fit('CB-W').task).toBe('deep');
            expect(fit(call==='roll-3'&&front!=='43-over'?'SS':'FS').task).toBe('middle');
          }
        }
      }
    }
  });

  it('requires confirmation after a route edit or change of call, preserves the mirrored order',()=>{
    const base=example(front,'slant-flat','left');
    for(const call of calls){
      const p=setDefensiveCall(base,call);
      const x=receiver(p,'X');
      const edited=assignRoute(p,x,'hitch',7);
      expect(installedRead(edited)).toBeUndefined();
      expect(resolveLivePlay(edited).finish).toBeUndefined();
      const checked=confirmProgression(edited,[x,receiver(p,'Z')]);
      const mirror=flipPlay(checked);
      expect(drawingKey(checked)).toBe(drawingKey(mirror));
      const one=resolveLivePlay(checked),two=resolveLivePlay(mirror);
      expect(one.finish?.primaryId).toBe(x);
      expect(two.finish?.primaryId).toBe(x);
      expect(one.finish?.targetId).toBe(two.finish?.targetId);
      expect(two.jobs[receiver(p,'QB')].detail).toContain('Coach order · X · Hitch at 7 yd');
      const changed=setDefensiveCall(checked,call==='et'?'tex':'et');
      expect(drawingKey(changed)).not.toBe(drawingKey(checked));
      expect(changed.read).toEqual([]);
      expect(inspectPlayV4({...changed,read:checked.read}).qb.kind).toBe('review');
    }
  });
});

describe('the quarterback checks the actual replacement inside',()=>{
  it.each([
    ['43-over','mike-fire','SS','SAM'],['43-over','will-fire','SS','SAM'],
    ['34-base','mike-fire','SAM','WILL'],['34-base','will-fire','SAM','MIKE'],
    ['nickel-425','mike-fire','NICKEL','WILL'],['nickel-425','will-fire','NICKEL','MIKE'],
    ['youth-53','mike-fire','SAM','FS'],['goal-line-62','tex','MIKE','FS'],
    ['nickel-425','roll-2','CB-S','NICKEL'],['34-base','roll-2','CB-S','SAM'],
  ])('%s / %s names the key and the help behind the rush',(front,call,key,help)=>{
    const p=setDefensiveCall(example(front,'slant-flat','middle'),call);
    const live=resolveLivePlay(p);
    expect(live.finish?.reason).toContain('Key '+key+'. Check '+help);
    expect(installedRead(p)?.lines[2]).toContain('Key '+key+'. Check '+help);
  });
});
