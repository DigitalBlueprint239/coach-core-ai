// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {freshDay,getLesson,getFamily,adjust,movePractice,attendance,assign,approve,going,endOf} from './practice';
import {answer,coach,lesson} from './training';
import {practicePlay} from './rehearsal';
import {plays} from './catalog';
import {resolveRehearsal} from '../../football-core/zoneRehearsal';

describe('team demo · one practice',()=>{
  it('only offers a live rehearsal for the sixteen native installs, including mirrors',()=>{
    const supported=plays.filter(p=>practicePlay(p));
    expect(supported.map(p=>p.id).sort()).toEqual(['inside-zone@1','smash','curl-flat','slant-flat','mesh','four-verticals','flood','stick','concept-dagger','power','counter','counter-trey','iso','scissors','double-post','dragon-over'].sort());
    for(const p of supported){
      const a=practicePlay(p)!,b=practicePlay(p,true)!;
      const versions:Record<string,string>={power:'power-o@1',counter:'counter-gf@1','counter-trey':'counter-gt@1',iso:'lead-iso@1'};
      expect(a.concept?.id).toBe(versions[p.id]??p.id);
      expect(resolveRehearsal(a).duration).toBeGreaterThan(0);
      expect(resolveRehearsal(b).duration).toBeCloseTo(resolveRehearsal(a).duration);
      for(const player of a.players)expect(b.players.find(k=>k.id===player.id)!.at.x).toBeCloseTo(-player.at.x);
    }
  });
  it('leaves staff plans out of player and family views and versions the learning check',()=>{
    const d={...coach(answer(freshDay(),1,1),1,'Walk through it',false),staffCue:'staff only'};
    expect(Object.keys(getFamily(d)).sort()).toEqual(['place','message','ack','ride','name','status','start','end'].sort());
    const next=assign(d,'tackle');
    expect(getLesson(next)).toEqual({rep:'tackle',edition:2,name:'Jordan Ellis',reply:undefined,feedback:undefined});
    expect(getLesson(d).reply).toBe(1);
    expect(lesson(d).feedback).toBe('Walk through it');
    expect(getLesson(freshDay()).feedback).toBeUndefined();
  });
  it('keeps RSVP distinct from check-in and clears a ride when the family opts out',()=>{
    const d=freshDay();
    expect(going(d)).toBe(20);
    const yes=attendance(d,28,'Going');
    expect(going(yes)).toBe(21);
    expect(yes.roster[0].present).toBe(false);
    expect(attendance({...yes,ride:true},28,'Out').ride).toBe(false);
  });
  it('resets notice acknowledgment only when a change is published or timing changes',()=>{
    const d={...freshDay(),ack:true};
    expect(movePractice(d,d.place,d.message).ack).toBe(true);
    expect(movePractice(d,1,d.message).ack).toBe(false);
    expect(endOf(d)).toBe('5:45 PM');
    expect(adjust(d,0,-10)).toBe(d);
    expect(adjust(d,0,5).ack).toBe(false);
    expect(endOf(adjust(d,0,5))).toBe('5:50 PM');
  });
  it('keeps proposals separate from approved examples and deduplicates by ID',()=>{
    const d={...freshDay(),proposed:'mesh'};
    expect(d.installed).toEqual([]);
    expect(approve({...approve(d),proposed:'mesh'}).installed).toEqual(['mesh']);
    expect(approve(d).proposed).toBeUndefined();
  });
});
