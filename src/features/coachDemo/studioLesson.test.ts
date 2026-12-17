// @vitest-environment jsdom
import {afterEach,describe,expect,it} from 'vitest';
import {resolveLivePlay} from '../../football-core/livePlay';
import {resolveRehearsal} from '../../football-core/zoneRehearsal';
import {duplicatePlayDocV4} from '../../football-core/playDocumentV4';
import {createStaffRulebook} from '../../football-core/staffRulebook';
import {jurisdictionForPlay} from '../../football-core/jurisdiction';
import {plays} from './catalog';
import {practicePlay,practiceLooks} from './rehearsal';
import {clearDrafts,saveDraft,readDraft} from './coachDraftStore';
import {approve,card,prepare,restoreMoments,saveMoments,statusOf} from './studioLesson';
import {possession,scenarios,type Pause} from '../playbook2/v4/executionStudy';
const call=plays.find(c=>c.id==='slant-flat')!;
const base=practicePlay(call)!;
const pause:Pause={selected:'p6',time:1.06,camera:'end',three:true,teaching:false,
  clean:false,tactical:true,hidden:false,wide:true};
afterEach(()=>{clearDrafts();saveMoments([]);});

describe('one clock, separate scenarios and lessons',()=>{
  it('reconstructs possession and roots exactly after changing cadence and seeking',()=>{
    let total=0;
    for(const c of plays)for(const flip of [false,true]){
      for(const {play} of practiceLooks(c,flip)){
        total++;
        const a=resolveLivePlay(play),b=resolveLivePlay(play),f=a.finish!;
        expect(b.finish).toEqual(f);
        const times=[-1,0,.25,f.readAt,f.release,f.arrival,f.contact,f.whistle,...a.events.map(e=>e.t)];
        const frames=times.map(t=>a.sample(t));
        for(let t=0;t<b.duration;t+=1/30)b.sample(t);
        for(let i=times.length-1;i>=0;i--){
          const t=times[i],frame=b.sample(t);
          expect(frame).toEqual(frames[i]);
          expect(possession(b,t).holder).toEqual(frame.carrier);
          if(t>=f.arrival)expect(frame.carrier).toBe(f.result==='incomplete'?undefined:f.targetId);
        }
        expect(possession(a,-1).phase).toBe('Set');
        expect(possession(a,0).phase).toBe('Snap');
        if(f.kind==='pass')expect(possession(a,f.release).phase).toBe('In flight');
        expect(possession(a,f.whistle).phase).toBe('Dead');
        expect(resolveRehearsal(play).finish).toBeUndefined();
      }
    }
    expect(total).toBe(78);
  },30000);
  it('T-18 · runs comparison looks only with a supported assignment for that look',()=>{
    const staff=createStaffRulebook(base.teamId,jurisdictionForPlay(base).id);
    staff.decisions['slant-flat-cover-2@1']={variationId:'linebacker'};
    expect(scenarios(base,staff).map(v=>v.id)).toEqual(['cover-0','cover-1','cover-4']);
    const run=practicePlay(plays.find(c=>c.id==='inside-zone@1')!)!;
    expect(scenarios(run,staff)).toEqual([]);
    staff.decisions['inside-zone-strong-dt@1']={variationId:'center-to-mike'};
    staff.decisions['inside-zone-strong-nt@1']={variationId:'backside-tackle-to-will'};
    staff.decisions['inside-zone-edge@1']={variationId:'unblocked-by-design'};
    const comparison=scenarios(run,staff);
    expect(comparison.map(v=>v.id)).toEqual(['cover-1','cover-2','cover-4']);
    for(const {play} of comparison) expect(play.releases).toHaveLength(2);
  });
  it('holds the V4 offense fixed and rejects nonstandard looks',()=>{
    const original=JSON.stringify(base);
    const list=scenarios(base);
    expect(list).toHaveLength(4);
    for(const v of list){
      expect(v.play.assignments).toBe(base.assignments);
      expect(v.play.players).toBe(base.players);
      expect(v.play.ball).toBe(base.ball);
      expect(v.model.finish).toBeDefined();
    }
    expect(new Set(list.map(v=>v.model.finish?.targetId)).size).toBeGreaterThan(1);
    expect(scenarios({...base,defense:{...base.defense!,pressureIds:['d1']}})).toEqual([]);
    expect(JSON.stringify(base)).toBe(original);
  });
  it('keeps an older QB lesson separate without losing current moments or granting new approval', () => {
    const current=prepare(base,pause,12);
    const older={...current,engine:'rehearsal-4.2',job:'Previous staff cue'};
    saveMoments([older, current]);
    const [old, latest]=restoreMoments();
    expect(statusOf(old)).toMatch(/engine changed/);
    expect(approve(old,'Coach').approved).toBe(false);
    expect(card(old,'Player',12)).toBeUndefined();
    expect(latest).toEqual(current);
    expect(latest.job).toContain('SAM inside');
  });

  it('retains the captured rulebook version on a moment and requires review before a fresh approval',()=>{
    const m=prepare(base,pause,12);
    expect(m.staffVersion).toBe(1);
    const other={...m,staffVersion:2};
    expect(statusOf(other)).toContain('Staff v2');
    expect(approve(other,'Coach').approved).toBe(false);
    saveMoments([other]);
    expect(restoreMoments()[0].staffVersion).toBe(2);
  });

  it('pins the approved version and exposes only the intended card',()=>{
    const p=duplicatePlayDocV4({...base,notes:'staff strategy'},'slant-flat','Test play');
    const ref=saveDraft(p,{kind:'new'}),saved=readDraft(ref.id)!;
    const m={...prepare(saved,pause,28),observation:'private practice note'};
    expect(m.recipient).toBe(12);
    expect(card(m,'Player',12)).toBeUndefined();
    expect(approve(m,'Assistant').approved).toBe(false);
    expect(approve({...m,question:' '},'Coach').approved).toBe(false);
    const approved=approve(m,'Coach');
    saveMoments([approved]);
    saveDraft({...saved,name:'New edition'},{kind:'stored',...ref});
    const [restored]=restoreMoments();
    expect(restored.pause).toEqual(pause);
    expect(statusOf(restored)).toMatch(/review needed/i);
    expect(approve(m,'Coach').approved).toBe(false);
    expect(card(restored,'Parent',12)).toBeUndefined();
    expect(card(restored,'Player',28)).toBeUndefined();
    const view=card(restored,'Player',12);
    expect(view?.title).toBe('Test play');
    expect(JSON.stringify(view)).not.toMatch(/staff strategy|private practice note|New edition/);
  });
});
