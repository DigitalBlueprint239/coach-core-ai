// @vitest-environment jsdom
import {afterEach,describe,expect,it} from 'vitest';
import {setDefense} from '../../football-core/playEditsV4';
import {setOption,starter} from '../../football-core/filmInstall';
import {setFilmPolicy} from '../../football-core/staffRulebook';
import {duplicatePlayDocV4} from '../../football-core/playDocumentV4';
import {readInstall} from '../playbook2/v4/useInstall';
import type {Pause} from '../playbook2/v4/executionStudy';
import {plays} from './catalog';
import {practicePlay} from './rehearsal';
import {saveDraft,readDraft,draftRef,clearDrafts} from './coachDraftStore';
import {approve,canReplay,card,prepare,statusOf,pinLesson,refreshLesson,familyCard,familyLessons,releaseLesson,restoreMoments,saveMoments} from './studioLesson';

const base=practicePlay(plays.find(c=>c.id==='slant-flat')!)!;
const pause:Pause={selected:'p7',time:1.06,camera:'end',three:true,teaching:false,
  clean:false,tactical:true,hidden:false,wide:true};
const check=starter('slant-flat',0);
const slide=setOption(check,'sf_protection_package',{selected:'full_slide_no_rb_checkdown'});
function team(policy=check){
  const install=readInstall(base);
  expect(install.saveBook(setFilmPolicy(install.staff,policy.kind,policy))).toBe(true);
}
function drawing(exception=false){
  const raw=duplicatePlayDocV4(exception?{...base,installPolicy:check}:base,'slant-flat','Summit 21');
  return readDraft(saveDraft(raw,{kind:'new'}).id)!;
}
afterEach(()=>{sessionStorage.clear();localStorage.clear();});

describe('Current assignments and saved sources',()=>{
  it('keeps a separate Counter edit from withdrawing RB #28',()=>{
    team();
    const play=drawing();
    const m=approve(prepare(readInstall(play).projected,pause,28,draftRef(play)),'Coach');
    expect(card(m,'Player',28)?.job).toMatch(/check and release/i);
    team(starter('counter',0));
    expect(statusOf(m)).toBe('');
    expect(card(m,'Player',28)?.job).toMatch(/check and release/i);
  });
  it('holds an inherited protection change even with a reused staff version',()=>{
    team();
    const play=drawing();
    const m=approve(prepare(readInstall(play).projected,pause,28,draftRef(play)),'Coach');
    expect(m.approved).toBe(true);
    localStorage.clear();
    team(slide);
    expect(card(m,'Player',28)).toBeUndefined();
  });
  it('keeps an explicit check-release exception when the team changes',()=>{
    team();
    const play=drawing(true);
    const m=approve(prepare(readInstall(play).projected,pause,28,draftRef(play)),'Coach');
    expect(m.approved).toBe(true);
    team(slide);
    expect(card(m,'Player',28)?.job).toMatch(/check and release/i);
  });
  it.each([true,false])('refresh agrees with My plays after reload, explicit exception %s',(exception)=>{
    team();
    const play=drawing(exception);
    const first=approve(pinLesson(play,pause,28),'Coach');
    expect(first.approved).toBe(true);
    saveMoments([first]);
    team(slide);
    const [history]=restoreMoments();
    const draft=refreshLesson(history);
    expect(draft).toEqual(pinLesson(readDraft(first.source!.id)!,pause,28));
    expect(draft.job).toMatch(exception?/check and release/i:/edge opposite the slide/i);
    expect(draft.approved).toBe(false);
    expect(history.job).toMatch(/check and release/i);
    expect(!!card(history,'Player',28)).toBe(exception);
    expect(!!familyCard(history,'Parent',28)).toBe(exception);
  });
  it('keeps an unflattened catalog drawing across reload and rejects a missing saved source',()=>{
    team();
    const saved=approve(pinLesson(drawing(),pause,28),'Coach');
    const stock=approve(pinLesson(base,pause,28),'Coach');
    saveMoments([stock,saved]);
    const [catalog,copy]=restoreMoments();
    expect(catalog.original?.installPolicy).toBeUndefined();
    expect(copy.original).toBeUndefined();
    clearDrafts();
    expect(card(copy,'Player',28)).toBeUndefined();
    expect(()=>refreshLesson(copy)).toThrow(/original play/i);
    team(slide);
    expect(refreshLesson(catalog).job).toMatch(/edge opposite the slide/i);
    expect(card(catalog,'Player',28)).toBeUndefined();
    expect(()=>refreshLesson(prepare(catalog.play,pause,28))).toThrow();
  });
  it('never approves a missing role policy or treats a preview as publication',()=>{
    const qb={...pause,selected:'p6'};
    for(const p of [qb,pause]){
      const m=pinLesson(drawing(),p,28);
      expect(approve(m,'Coach').approved).toBe(false);
      expect(releaseLesson([m],m,'Coach',true)[0].approved).toBe(false);
    }
    team();
    const m=pinLesson(drawing(),pause,28);
    expect(releaseLesson([m],m,'Coordinator',true)[0].approved).toBe(false);
    expect(familyLessons([m],'Parent',28)).toHaveLength(0);
  });
  it('keeps two pauses, separates identical names and replaces only the named assignment',()=>{
    team();
    const play=drawing();
    const one=pinLesson(play,pause,28);
    let rows=releaseLesson([one],one,'Coach',false);
    const two=pinLesson(play,{...pause,time:0},28);
    rows=releaseLesson([two,...rows],two,'Coach',false);
    const family=familyLessons(rows,'Parent',28);
    expect(family).toMatchObject([{version:2,revision:1,pauses:2}]);
    expect(JSON.stringify(family)).not.toMatch(/draft-|lessonKey|check and release|recipient/i);
    const other=pinLesson(drawing(),pause,28);
    rows=releaseLesson([other,...rows],other,'Coach',false);
    expect(familyLessons(rows,'Parent',28)).toHaveLength(2);
    expect(familyLessons(rows,'Parent',12)).toHaveLength(0);
    const replacement={...one,question:'Which gap first?'};
    rows=[replacement,...rows];
    expect(releaseLesson(rows,replacement,'Coach',false)).toBe(rows);
    rows=releaseLesson(rows,replacement,'Coach',true);
    saveMoments(rows);
    rows=restoreMoments();
    expect(rows.map(r=>r.approved)).toEqual([true,true,true,false]);
    expect(rows[3].archived).toBe(true);
    expect(approve(rows[3],'Coach').approved).toBe(false);
    expect(rows[0].lessonVersion).toBe(3);
    expect(familyLessons(rows,'Parent',28)).toMatchObject([{version:3,revision:1,pauses:2},{version:1,pauses:1}]);
    expect(rows.filter(r=>card(r,'Player',28))).toHaveLength(3);
    expect(card({...rows[0],lessonVersion:8},'Player',28)).toBeUndefined();
  });
  it('preserves a private revision until explicit replacement and does not leak its title',()=>{
    team();
    const play=drawing();
    const first=pinLesson(play,pause,28);
    const [live]=releaseLesson([first],first,'Coach',false);
    saveDraft({...play,name:'Private second edition'},{kind:'stored',...first.source!});
    const draft=refreshLesson(live);
    expect(draft.play.revision).toBe(2);
    expect(draft.approved).toBe(false);
    const pending=[draft,live];
    expect(familyLessons(pending,'Parent',28)).toMatchObject([{title:'Summit 21',revision:1}]);
    expect(card(live,'Player',28)?.revision).toBe(1);
    expect(card(draft,'Player',28)).toBeUndefined();
    const replaced=releaseLesson(pending,draft,'Coach',true);
    expect(familyLessons(replaced,'Parent',28)).toMatchObject([{title:'Private second edition',revision:2,version:2}]);
    expect(card(replaced[1],'Player',28)).toBeUndefined();
  });
  it('holds indirect defensive changes even if the rule does not list the defender',()=>{
    team();
    const play=setDefense(base,'cover-4');
    const defenderId=play.defense!.defenders.find(d=>d.role==='DE-S')!.id;
    const defender={...pause,defenderId};
    const m=approve(pinLesson(play,defender,94),'Coach');
    expect(m.approved).toBe(true);
    team(setOption(check,'sf_mfo_and_inside_help_rule',{selected:'reset_backside_slant_flat'}));
    // The corrected Cover 4 projection can give the rusher the same finish on
    // either throw. The underlying call still changed and invalidates the pin.
    expect(card(m,'Player',m.recipient)).toBeUndefined();
    expect(familyCard(m,'Parent',m.recipient)).toBeUndefined();
    team(setOption(check,'sf_mfo_and_inside_help_rule',{selected:'throwaway_protect_ball'}));
    const fresh=pinLesson(play,defender,94);
    expect(fresh.job).not.toEqual(m.job);
    expect(card(m,'Player',m.recipient)).toBeUndefined();
    expect(familyCard(m,'Parent',m.recipient)).toBeUndefined();
  });
  it('refuses to present new rules as a historical field for an old blank snapshot',()=>{
    const m=pinLesson(base,pause,28);
    expect(canReplay(m)).toBe(true);
    team(slide);
    expect(canReplay(m)).toBe(false);
    expect(refreshLesson(m).job).toMatch(/opposite the slide/i);
  });
  it('does not re-authorize a catalog projection whose original cannot be proven',()=>{
    team();
    const legacy=prepare(readInstall(base).projected,pause,28);
    expect(approve(legacy,'Coach').approved).toBe(false);
    saveMoments([{...legacy,approved:true}]);
    localStorage.clear();
    team(slide);
    const [restored]=restoreMoments();
    expect(restored.approved).toBe(false);
    expect(statusOf(restored)).toMatch(/no original/);
    expect(card(restored,'Player',28)).toBeUndefined();
  });
  it('keeps a different RB and private wording separate',()=>{
    team();
    const play=drawing();
    const jordan=pinLesson(play,pause,28);
    const charlie=pinLesson(play,pause,34);
    const first=releaseLesson([jordan],jordan,'Coach',false);
    const rows=releaseLesson([charlie,...first],charlie,'Coach',false);
    expect(rows.every(r=>r.approved)).toBe(true);
    team(setOption(check,'sf_receiver_press_stem_rule',{
      ...check.install_options.sf_receiver_press_stem_rule,custom_cue_en:'WR only',
    }));
    expect(card(rows[1],'Player',28)?.job).not.toContain('WR only');
    expect(familyLessons(rows,'Parent',28)).toMatchObject([{version:1,pauses:1}]);
    expect(familyLessons(rows,'Parent',34)).toMatchObject([{version:1,pauses:1}]);
  });
});
