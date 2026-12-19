// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {plays} from '../../features/coachDemo/catalog';
import {practicePlay} from '../../features/coachDemo/rehearsal';
import {setDefensiveCall} from '../defensiveCalls';
import {applyProtection,protectionReview} from '../protection';
import {assignRoute,flipPlay,setAlignmentAxis,setBall,setDefensiveFront} from '../playEditsV4';
import {confirmProgression} from '../checksV4';
import {resolveRehearsal} from '../zoneRehearsal';
import {resolveLivePlay} from '../livePlay';
import {teachingMotion} from '../teachingMotion';
import type {PlayDocV4} from '../playDocumentV4';

const base=practicePlay(plays.find(p=>p.id==='slant-flat')!)!;
const role=(p:PlayDocV4,r:string)=>p.players.find(a=>a.role===r)!;
const def=(p:PlayDocV4,r:string)=>p.defense!.defenders.find(a=>a.role===r)!;
const fronts=['43-over','nickel-425','34-base'];

describe.each(fronts)('%s · dual pass protection',front=>{
  const odd=front==='34-base';
  const seed=setDefensiveFront(base,front);
  const primary=odd?['DE-W','JACK']:['DT-S','DE-S'];
  const secondary=['NT',odd?'DE-S':'DE-W'];
  const pressures=['','mike-fire','will-fire','double-fire'];
  const directions=['left','right'] as const;
  const kinds=['half-slide','full-slide'] as const;

  it('exchanges two disjoint pairs without dropping, duplicating or trading a blitz pickup',()=>{
    for(const kind of kinds)for(const side of directions)for(const pressure of pressures){
      const p=applyProtection(seed,{kind,side});
      const straight=pressure?setDefensiveCall(p,pressure):p;
      const jobs=protectionReview(straight)!.jobs;
      for(const first of ['tex','et'])for(const opposite of ['opp-tex','opp-et']){
        const call=[pressure,first,opposite].filter(Boolean).join('+');
        const play=setDefensiveCall(p,call);
        expect(play.defense?.packageId).toBe(call);
        const result=protectionReview(play)!;
        expect(result).toMatchObject({valid:true,freeIds:[]});
        const targets=Object.values(result.jobs).map(j=>j.targetId).filter(Boolean);
        expect(new Set(targets).size).toBe(pressure==='double-fire'?6:pressure?5:4);
        expect(targets.length).toBe(new Set(targets).size);
        for(const [key,prior] of Object.entries(jobs)){
          const target=prior.targetId;
          const pair=[primary,secondary].map(pair=>pair.map(r=>def(play,r).id)).find(pair=>pair.includes(target??''));
          expect(result.jobs[key].targetId).toBe(pair?pair.find(t=>t!==target):target);
        }
        if(pressure==='double-fire'){
          for(const [key,gap] of [['MIKE','strong A'],['WILL',odd?'weak A':'weak B']]){
            const owner=Object.values(result.jobs).find(j=>j.targetId===def(play,key).id);
            expect(owner?.title).toBe('Pick up '+gap+' · '+key);
          }
        }
      }
    }
  });

  it('directs the back to his actual lane on both slide calls, including a nose looping wide',()=>{
    for(const kind of kinds)for(const side of directions){
      const p=setDefensiveCall(applyProtection(seed,{kind,side}),'double-fire+tex+opp-et');
      const back=role(p,'RB');
      const expected=kind==='full-slide'?(side==='left'?(odd?'NT':'DT-S'):(odd?'DE-W':'NT')):
        odd?(side==='left'?'WILL':'DE-W'):(side==='left'?'MIKE':'WILL');
      const target=def(p,expected);
      for(const q of [p,flipPlay(p)]){
        const result=protectionReview(q)!;
        expect(result.jobs[back.id].targetId).toBe(target.id);
        const pos=resolveRehearsal(q).sample(2.2).positions[back.id];
        expect(result.warnings.some(s=>s.includes('cross the formation'))).toBe(pos.x*role(q,'RB').at.x<0);
        if(odd&&expected==='WILL')expect(Math.abs(pos.x)).toBeLessThan(2);
        if(expected==='NT')expect(Math.abs(pos.x)).toBeGreaterThan(5);
      }
    }
  });

  it.each(kinds)('%s · keeps both games distinct and six rush lanes clear after route and split edits',kind=>{
    for(const side of directions)for(const game of ['tex','et'])for(const opposite of ['tex','et']){
      const id='double-fire+'+game+'+opp-'+opposite+'+roll-3';
      const called=setDefensiveCall(applyProtection(setBall(seed,side),{kind,side}),id);
      const slot=role(called,side==='left'?'H':'Y');
      const tight=setAlignmentAxis(called,slot.id,'x',slot.at.x-Math.sign(slot.at.x));
      const x=role(tight,'X').id;
      const play=confirmProgression(assignRoute(tight,x,'hitch',7),[x,role(tight,'Z').id]);
      const mirrored=flipPlay(play);
      const a=resolveLivePlay(play),b=resolveLivePlay(mirrored);
      expect(a.finish?.kind).toBe('pass');
      expect(b.finish?.kind).toBe('pass');
      const rush=play.defense!.defenders.filter(r=>a.pass!.fits[r.id].task==='rush');
      expect(rush).toHaveLength(6);
      for(const r of rush)expect(b.pass!.fits[r.id].key?.id).toBe(a.pass!.fits[r.id].key!.id);
      for(const t of [.18,.5,.85,1,1.24,a.finish!.whistle]){
        const left=a.liveMotion!(t).defense,right=b.liveMotion!(t).defense;
        for(const r of rush){
          expect(left[r.id].x).toBeCloseTo(-right[r.id].x,6);
          expect(left[r.id].y).toBeCloseTo(right[r.id].y,6);
        }
      }
      // Inspect the uninterrupted pocket, including exchanges that would
      // finish after a quick throw in the live rep.
      const example=resolveRehearsal(play);
      const at=(t:number)=>teachingMotion(play,example,t,true);
      const pass=at(.56).defense,cross=at(1.25).defense;
      for(const [roles,g] of [[primary,game],[secondary,opposite]] as const){
        const [pen,loop]=(g==='tex'?roles:[...roles].reverse()).map(r=>def(play,r));
        expect(pass[pen.id].y).toBeLessThan(pass[loop.id].y);
        expect((pen.at.x-loop.at.x)*(cross[pen.id].x-cross[loop.id].x)).toBeLessThan(0);
      }
      let min=Infinity,peak=0,prev=at(0).defense;
      for(let i=1;i<=66;i++){
        const next=at(i/30).defense,field=example.sample(i/30).positions;
        for(const r of rush){
          const now=next[r.id];
          peak=Math.max(peak,30*Math.hypot(now.x-prev[r.id].x,now.y-prev[r.id].y));
          for(const q of [...Object.values(next),...Object.values(field)]){
            if(q!==now)min=Math.min(min,Math.hypot(now.x-q.x,now.y-q.y));
          }
        }
        prev=next;
      }
      expect(min).toBeGreaterThan(.9);
      expect(peak).toBeLessThanOrEqual(6.600001);
      expect(new Set(at(2.2).contacts.map(c=>c.offenseId)).size).toBe(6);
    }
  });
});

describe('delayed rush timing against crossing traffic',()=>{
  it.each([
    ['43-over','mesh','double-fire','right','WILL','SS'],
    ['43-over','mesh','will-fire','left','WILL','H'],
    ['34-base','flood','mike-fire','right','MIKE','WILL'],
  ] as const)('%s · %s · %s clears the wrap without stepping on the crossing route or its defender',
    (front,concept,pressure,side,roleName,other)=>{
      const start=practicePlay(plays.find(p=>p.id===concept)!)!;
      const base=applyProtection(setDefensiveFront(setBall(start,'left'),front),{side,kind:'half-slide'});
      for(const game of ['opp-tex','opp-et']){
        const call=pressure+'+tex+'+game+'+man-free';
        const original=setDefensiveCall(base,call);
        expect(original.defense?.packageId).toBe(call);
        for(const p of [original,flipPlay(original)]){
          const pocket=resolveRehearsal(p);
          const rusher=def(p,roleName);
          const crossing=other==='H'?role(p,'H'):def(p,other);
          let min=Infinity;
          for(let i=0;i<=120;i++){
            const t=i/60;
            const defense=teachingMotion(p,pocket,t,true).defense;
            const a=defense[rusher.id],b=other==='H'?pocket.sample(t).positions[crossing.id]:defense[crossing.id];
            min=Math.min(min,Math.hypot(a.x-b.x,a.y-b.y));
          }
          expect(min).toBeGreaterThan(.9);
        }
      }
    });
});
