import {describe,it,expect} from 'vitest';
import {checkIn,attendance,endOf} from './practice';
import {issue,chooseAthlete,openRep,answer,ask,coach} from './training';
import {acknowledge,requestRide,pickupPoint} from './logistics';
import {classify,inspect,validSession,startDay,summarize,type Attempt,type Session} from './firstUse';

const study:Attempt={task:'study',finished:true,checks:[true,true,true],critical:false,help:false,
  ease:9,seconds:45,pauses:1,clicks:3,first:'Video',rereads:0};
const row=(i:number,props:Partial<Attempt>={}):Session=>({
  version:'first-use-1',id:String(i).padStart(24,'0'),group:'Player',cohort:'Rarely',attempts:[{...study,...props}],
});
describe('Unassisted first use',()=>{
  it('requires a change of recipient and a correct film, rejects the default and a group',()=>{
    const start=startDay('assign'),picked=chooseAthlete(start,11);
    expect(start.selected).not.toBe(11);
    expect(inspect('assign',issue(start,'block','Varsity','individual')).critical).toBe(true);
    expect(inspect('assign',issue(picked,'block','Varsity','position')).critical).toBe(true);
    expect(inspect('assign',issue(picked,'handoff','Varsity','individual')).checks[0]).toBe(false);
    expect(inspect('assign',issue(picked,'block','Varsity','individual'))).toEqual({checks:[true,true],critical:false});
  });
  it('distinguishes a plan to attend from actually being present',()=>{
    const s=startDay('arrive');
    expect(inspect('arrive',attendance(s,28,'Going')).checks[0]).toBe(false);
    expect(inspect('arrive',checkIn(s,28)).checks).toEqual([true,true]);
    expect(inspect('arrive',checkIn(s,11)).critical).toBe(true);
  });
  it('requires sending the tip to the player who asked for help',()=>{
    const s=startDay('reply');
    expect(inspect('reply',chooseAthlete(s,12)).checks[0]).toBe(false);
    expect(inspect('reply',coach(chooseAthlete(s,18),1,'Watch',false)).critical).toBe(true);
    expect(inspect('reply',coach(chooseAthlete(s,12),1,'Watch the exchange',false)).checks).toEqual([true,true]);
  });
  it('checks all three player actions independently',()=>{
    const s=answer(startDay('study'),1,1);
    expect(inspect('study',s).checks).toEqual([false,true,false]);
    const assisted=ask(openRep(s,1),1,'Can we slow it down?');
    expect(inspect('study',assisted).checks).toEqual([true,true,true]);
    expect(inspect('study',answer(assisted,1,0)).checks[1]).toBe(false);
  });
  it('uses a changed location and the actual pickup time and point',()=>{
    const s=startDay('family');
    expect([s.place,endOf(s),pickupPoint(s.place)]).toEqual([1,'5:45 PM','Main lobby']);
    expect(inspect('family',s).checks).toEqual([false,false,false]);
    expect(inspect('family',requestRide(acknowledge(attendance(s,28,'Going'),28),28)).checks).toEqual([true,true,true]);
    expect(startDay('family').ride).toBe(false);
  });
  it('keeps false finishes, assistance, stops and critical errors distinct',()=>{
    expect(classify({...study,checks:[true,false,true]})).toBe('Incomplete');
    expect(classify({...study,help:true})).toBe('Assisted');
    expect(classify({...study,finished:false})).toBe('Stopped');
    expect(classify({...study,critical:true})).toBe('Review error');
    expect(classify(study)).toBe('Independent');
  });
  it('rejects unexpected data, missing tasks, invented metrics and unrecognized first actions',()=>{
    const ok=row(1);
    expect(validSession(ok)).toBe(true);
    for(const bad of [null,{},[],{...ok,name:'x'},row(0,{ease:11}),row(0,{clicks:-1}),row(0,{checks:[]}),
      {...ok,attempts:[{...study,first:'a note'}]},{...ok,group:'Coach'},{...ok,cohort:'test'}])expect(validSession(bad)).toBe(false);
  });
  it('keeps pilots separate, deduplicates and requires independent completion and ease',()=>{
    const s=[row(0),row(1),row(2),row(3),row(3),{...row(4),cohort:'Pilot' as const}];
    expect(summarize(s,'Player','Rarely')[0]).toMatchObject({n:4,status:'Collect more'});
    expect(summarize(s,'Player','Pilot')[0]).toMatchObject({n:1,status:'Pilot only'});
    expect(summarize([...s,row(5)],'Player','Rarely')[0].status).toBe('Meets pilot target');
    expect(summarize([...s,row(5,{help:true})],'Player','Rarely')[0].status).toBe('Needs work');
    expect(summarize([...s,row(5,{critical:true})],'Player','Rarely')[0].status).toBe('Review error');
    expect(summarize([0,1,2,3,4].map(n=>row(n,{ease:8})),'Player','Rarely')[0].status).toBe('Needs work');
  });
});
