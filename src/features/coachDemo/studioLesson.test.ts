// @vitest-environment jsdom
import {afterEach,describe,expect,it} from 'vitest';
import {resolveLivePlay} from '../../football-core/livePlay';
import {teachingModel} from '../playbook2/v4/executionStudy';
import {setOption,starter} from '../../football-core/filmInstall';
import {flipPlay,setDefense} from '../../football-core/playEditsV4';
import {duplicatePlayDocV4,setRoleCue,validatePlayDocV4,roleCue} from '../../football-core/playDocumentV4';
import {createStaffRulebook} from '../../football-core/staffRulebook';
import {jurisdictionForPlay} from '../../football-core/jurisdiction';
import {plays} from './catalog';
import {practicePlay,practiceLooks} from './rehearsal';
import {clearDrafts,saveDraft,readDraft} from './coachDraftStore';
import {approve,card,familyCard,group,prepare,pinLesson,restoreMoments,saveMoments,statusOf} from './studioLesson';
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
        expect(teachingModel(play).finish).toBeUndefined();
      }
    }
    expect(total).toBe(128);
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
    const p=duplicatePlayDocV4({...base,installPolicy:starter('slant-flat',0),notes:'staff strategy'},'slant-flat','Test play');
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

describe('Coach-authorized defensive lessons',()=>{
  const pin=(role:string)=>({...pause,defenderId:base.defense!.defenders.find(d=>d.role===role)!.id});
  const call={...base,installPolicy:starter('slant-flat',0)};
  it('pins each defender to their own unit, restores the selected side, and keeps both roles private',()=>{
    for(const defender of call.defense!.defenders){
      const moment=pinLesson(call,pin(defender.role),12);
      expect(moment.recipient).not.toBe(12);
      expect(group(moment.position)).toBe(
        /^(DE-|DT-|NT)/.test(defender.role)?'DL':/^(MIKE|WILL|SAM)$/.test(defender.role)?'LB':'DB');
      expect(moment.job).toContain('Key ');
      expect(familyCard(moment,'Parent',moment.recipient)).toBeUndefined();
      expect(approve(moment,'Coordinator').approved).toBe(false);
      const approved=approve({...moment,observation:'private staff note'},'Coach');
      expect(approved.approved).toBe(true);
      saveMoments([approved]);
      const [restored]=restoreMoments();
      expect(restored.pause.defenderId).toBe(defender.id);
      expect(restored.pause.selected).toBe(pause.selected);
      const player=card(restored,'Player',moment.recipient);
      expect(player?.nodeId).toEqual('defensive-fit@1');
      expect(player?.position).toEqual(defender.role);
      expect(JSON.stringify(player)).not.toContain('private staff note');
      expect(card(restored,'Player',12)).toBeUndefined();
      expect(familyCard(restored,'Parent',12)).toBeUndefined();
      expect(familyCard(restored,'Coach',moment.recipient)).toBeUndefined();
      const family=familyCard(restored,'Parent',moment.recipient)!;
      expect(Object.keys(family).sort()).toEqual(['position','revision','summary','title']);
      expect(family.summary).toMatch(/^Watch/);
      expect(JSON.stringify(family)).not.toContain('private staff note');
      expect(card({...restored,question:'changed'},
        'Player',moment.recipient)).toBeUndefined();
    }
    expect(()=>prepare(base,{...pause,defenderId:'not-a-defender'},12)).toThrow();
  });

  it('releases just the approved snapshot and recipient, preserving authorized cues only for the player',()=>{
    const play={...call,installPolicy:setOption(call.installPolicy,'sf_mfo_and_inside_help_rule',{
      selected:'work_flat_or_checkdown',custom_cue_en:'Coach cue for this unit',custom_cue_es:'Clave del equipo',
    })};
    const m=pinLesson(play,pin('SAM'),58);
    expect(m.job).toContain('Coach cue for this unit');
    expect(m.job).toContain('Clave del equipo');
    expect(prepare(play,pause,12).job).toContain('Coach cue for this unit');
    const approved=approve(m,'Coach');
    expect(card(approved,'Player',58)?.job).toContain('Clave del equipo');
    expect(JSON.stringify(familyCard(approved,'Parent',58))).not.toMatch(/Coach cue|Clave|\.job/);
    expect(card({...approved,recipient:52},'Player',52)).toBeUndefined();
    expect(card({...approved,play:setDefense(play,'cover-4')},'Player',58)).toBeUndefined();
    expect(card({...approved,pause:pin('WILL')},'Player',58)).toBeUndefined();
    expect(familyCard({...approved,approved:false},'Parent',58)).toBeUndefined();
    expect(approve({...m,job:'Injected answer'},'Coach').approved).toBe(false);
  });

  it('holds only the affected roles on a missing choice and never authorizes a no-throw lesson',()=>{
    const missing={...call,installPolicy:setOption(call.installPolicy,'sf_receiver_press_stem_rule',{selected:null})};
    expect(approve(pinLesson(missing,pin('SAM'),58),'Coach').approved).toBe(false);
    expect(approve(pinLesson(missing,pin('DE-W'),94),'Coach').approved).toBe(true);
    const timing={...call,installPolicy:setOption(call.installPolicy,'sf_qb_press_timing_rule',{selected:null})};
    expect(approve(pinLesson(timing,pause,12),'Coach').approved).toBe(false);
    expect(approve(pinLesson(timing,pin('MIKE'),52),'Coach').approved).toBe(true);
    const held=setDefense({...call,installPolicy:setOption(call.installPolicy,'sf_mfo_and_inside_help_rule',{
      selected:'throwaway_protect_ball',
    })},'cover-4');
    expect(resolveLivePlay(held).pass?.heldReason).toBeTruthy();
    for(const teaching of [true,false]){
      const lesson=pinLesson(held,{...pin('MIKE'),teaching},52);
      expect(approve(lesson,'Coach').approved).toBe(false);
    }
  });
});

describe('Position wording on a saved drawing',()=>{
  it('keeps the defender and offensive player distinct through a flip, pin, reload and approval',()=>{
    const defenderId=base.defense!.defenders.find(d=>d.role==='WILL')!.id;
    const first=setRoleCue({...base,installPolicy:starter('slant-flat',0)},'offense',pause.selected,'en','QB only');
    const english=setRoleCue(first,'defense',defenderId,'en','Hold the weak hook');
    const play=setRoleCue(english,'defense',defenderId,'es','Protege la zona débil');
    expect(roleCue(flipPlay(play),'defense',defenderId)?.en).toBe('Hold the weak hook');
    const moment=pinLesson(play,{...pause,defenderId},58);
    expect(moment.job).toContain('Protege la zona débil');
    expect(moment.job).not.toContain('QB only');
    const approved=approve(moment,'Coach');
    expect(approved.approved).toBe(true);
    saveMoments([approved]);
    const restored=restoreMoments()[0];
    expect(card(restored,'Player',moment.recipient)?.job).toContain('Hold the weak hook');
    expect(JSON.stringify(familyCard(restored,'Parent',moment.recipient))).not.toContain('Hold the weak hook');
    expect(card({...approved,play:english},'Player',moment.recipient)).toBeUndefined();
    expect(validatePlayDocV4(setDefense(play,null))).toEqual([]);
    expect(setDefense(play,null).coachingCues).toEqual(first.coachingCues);
  });

  it('rejects bad cue IDs, duplicate keys and imported approval claims',()=>{
    const cue={side:'offense',id:'p6',en:'Step and set'};
    for(const cues of [[cue,cue],[{...cue,id:'absent'}],[{...cue,en:'x'.repeat(181)}],[{...cue,approved:true}]]){
      expect(validatePlayDocV4({...base,coachingCues:cues}).join(' ')).toMatch(/position cue/);
    }
    expect(setRoleCue(base,'offense','absent','es','Paso')).toBe(base);
    expect(setRoleCue(setRoleCue(base,'offense','p6','es','Paso'),'offense','p6','es','')).toEqual(base);
  });
});
