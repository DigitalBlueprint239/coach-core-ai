// @vitest-environment jsdom
import {afterEach, describe, expect, it, vi} from 'vitest';
import {createStaffRulebook} from '../../football-core/staffRulebook';
import {bookKey, defaultKey, lessonLanguageKey} from '../playbook2/v4/staffStorage';
import {type Pause} from '../playbook2/v4/executionStudy';
import {plays} from './catalog';
import {practicePlay} from './rehearsal';
import {DRAFTS_KEY, readDraft, saveDraft} from './coachDraftStore';
import {setRoutePoints} from '../../football-core/playEditsV4';
import {
  CONCEPTS_KEY, FORMATIONS_KEY, listCoachConcepts, listCoachFormations, saveCoachConcept, saveCoachFormation,
} from './coachFormations';
import {MOMENTS_KEY, pinLesson, restoreMoments, saveMoments} from './studioLesson';
import {exportPlaybook, previewPlaybook} from './playbookBackup';

const team='local-example';
const play=practicePlay(plays.find(c=>c.id==='slant-flat')!)!;
const profile=play.ruleProfileId;
const langKey=lessonLanguageKey(null, team);
const key=bookKey(null,team,profile);
const pause:Pause={selected:'p6',time:1.06,camera:'end',three:true,teaching:false,
  clean:false,tactical:true,hidden:false,wide:true};
function empty() { sessionStorage.clear(); localStorage.clear(); }
function fixture() {
  const ref=saveDraft(play,{kind:'new'});
  saveDraft({...readDraft(ref.id)!,name:'New name'},{kind:'stored',...ref});
  localStorage.setItem(key,JSON.stringify(createStaffRulebook(team,profile),null,2));
  localStorage.setItem(langKey,'es');
  localStorage.setItem(defaultKey(null,team),profile);
  localStorage.setItem(bookKey('unrelated',team,profile),'PRIVATE');
  sessionStorage.setItem('coach-core:practice','PRIVATE');
  const lesson=pinLesson(readDraft(ref.id,1)!,pause,28);
  saveMoments([{...lesson,observation:'PRIVATE',response:{binding:'PRIVATE',answer:'PRIVATE'}},
    {...lesson,archived:true}]);
  const text=exportPlaybook();
  empty();
  return {ref,text};
}
afterEach(()=>{vi.restoreAllMocks();empty();});

function libraryFixture(){
  const source={...play,notes:'PRIVATE'};
  const receiver=play.players.find(p=>p.role==='X')!;
  const sketch=setRoutePoints(source,receiver.id,[{x:0,y:5},{x:6,y:9}]);
  const formation=saveCoachFormation(source,'Wide');
  const concept=saveCoachConcept(sketch,'Return');
  const text=exportPlaybook();
  empty();
  return {formation,concept,text};
}

describe('Playbook template portability',()=>{
  it('backs up reusable templates even without a draft, including hand-drawn breaks and precise splits',()=>{
    const {formation,concept,text}=libraryFixture();
    expect(text).not.toContain('PRIVATE');
    expect(JSON.parse(text).format).toBe('coach-core/demo-playbook@2');
    const preview=previewPlaybook(text);
    expect(preview).toMatchObject({plays:0,revisions:0,formations:1,concepts:1,changed:true});
    expect(sessionStorage.length+localStorage.length).toBe(0);
    preview.restore();
    expect(listCoachFormations()).toEqual([formation]);
    expect(listCoachConcepts()).toEqual([concept]);
    expect(previewPlaybook(text).changed).toBe(false);
    expect(exportPlaybook()).toBe(text);
  });
  it('retains old backups and never clears unrelated templates',()=>{
    const {text,ref}=fixture();
    expect(JSON.parse(text).format).toBe('coach-core/demo-playbook@1');
    const formation=saveCoachFormation(play,'Before restore');
    const preview=previewPlaybook(text);
    expect(preview).toMatchObject({formations:0,concepts:0});
    preview.restore();
    expect(listCoachFormations()).toEqual([formation]);
    expect(readDraft(ref.id)?.revision).toBe(2);
    expect(restoreMoments()[0].approved).toBe(false);
  });
  it('rejects incomplete, duplicate, malformed and over-sharing records without changing the tab',()=>{
    const {formation,concept,text}=libraryFixture();
    const raw=JSON.parse(text);
    const spot=formation.spots[0];
    const route=concept.routes[0];
    for(const invalid of [
      {format:'coach-core/demo-playbook@1'}, {concepts:undefined}, {formations:null},
      {formations:[formation,{...formation,name:'WIDE'}]},
      {concepts:[concept,{...concept,name:'return'}]},
      {formations:[{...formation,spots:[spot,...formation.spots.slice(0,10)]}]},
      {formations:[{...formation,spots:[{...spot,rosterRef:'PRIVATE'},...formation.spots.slice(1)]}]},
      {formations:[{...formation,spots:[{...spot,at:{...spot.at,x:900}},...formation.spots.slice(1)]}]},
      {concepts:[{...concept,notes:'PRIVATE'}]},
      {concepts:[{...concept,routes:[{...route,points:[{x:1,y:2,playerId:'PRIVATE'}]}]}]},
      {concepts:[{...concept,routes:[{...route,role:'LT'}]}]},
      {concepts:[{...concept,routes:[{...route,routeId:'unsupported'}]}]},
    ])expect(()=>previewPlaybook(JSON.stringify({...raw,...invalid}))).toThrow();
    expect(localStorage.length+sessionStorage.length).toBe(0);
  });
  it('stops when a template changes after preview and refuses a conflicting library',()=>{
    const {text}=libraryFixture();
    const preview=previewPlaybook(text);
    const local=saveCoachConcept(play,'Return');
    expect(()=>preview.restore()).toThrow(/changed/);
    expect(()=>previewPlaybook(text)).toThrow(/different work/);
    expect(listCoachConcepts()).toEqual([local]);
    expect(sessionStorage.getItem(FORMATIONS_KEY)).toBeNull();
  });
  it('rolls back plays, lessons, rulebooks and formations together if the concept write fails',()=>{
    const {text}=libraryFixture();
    const old=fixture();
    const combined=JSON.stringify({...JSON.parse(old.text),...JSON.parse(text),plays:JSON.parse(old.text).plays,
      lessons:JSON.parse(old.text).lessons,books:JSON.parse(old.text).books});
    const preview=previewPlaybook(combined);
    const set=Storage.prototype.setItem;
    let wroteFormation=false;
    vi.spyOn(Storage.prototype,'setItem').mockImplementation(function(this:Storage,k,v){
      if(k===CONCEPTS_KEY)throw Error('Quota');
      set.call(this,k,v);
      if(k===FORMATIONS_KEY)wroteFormation=true;
    });
    expect(()=>preview.restore()).toThrow(/Restore stopped/);
    expect(wroteFormation).toBe(true);
    expect(localStorage.length+sessionStorage.length).toBe(0);
  });
  it('fails closed instead of downloading a backup missing an unreadable local template',()=>{
    sessionStorage.setItem(FORMATIONS_KEY,'{');
    expect(()=>exportPlaybook()).toThrow(/formations/);
    expect(sessionStorage.getItem(FORMATIONS_KEY)).toBe('{');
  });
});

describe('Offline coach playbook recovery',()=>{
  it('previews without writing, restores both revisions, matching rulebook and a draft only',()=>{
    const {ref,text}=fixture();
    expect(text).not.toMatch(/PRIVATE|approvalRef|"response"/);
    const preview=previewPlaybook(text);
    expect(preview).toMatchObject({plays:1,revisions:2,lessons:1,books:1,language:'es',changed:true});
    expect(localStorage.length+sessionStorage.length).toBe(0);
    preview.restore();
    expect(readDraft(ref.id)?.name).toBe('New name');
    expect(readDraft(ref.id,1)?.name).toBe(play.name);
    expect(restoreMoments()[0]).toMatchObject({source:ref,approved:false,observation:''});
    expect(localStorage.getItem(langKey)).toBe('es');
    expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject({teamId:team,jurisdictionId:profile});
    expect(previewPlaybook(text).changed).toBe(false);
  });
  it('rejects damaged, orphaned and foreign files before writing',()=>{
    const {text}=fixture();
    const raw=JSON.parse(text);
    for(const bad of ['{', '[]','{"constructor":0}',text.replace('playbook@1','playbook@2'),
      JSON.stringify({...raw,team:'other'}),JSON.stringify({...raw,plays:[]}),
      JSON.stringify({...raw,profile:'unknown'}),JSON.stringify({...raw,language:'abc'}),
      JSON.stringify({...raw,books:[{...raw.books[0],teamId:'other'}]}),
      JSON.stringify({...raw,books:[...raw.books,...raw.books]}),
      JSON.stringify({...raw,lessons:[{...raw.lessons[0],position:'no'}]}),
      JSON.stringify({...raw,plays:[{...raw.plays[0],revisions:raw.plays[0].revisions.slice(1)}]}),
      JSON.stringify({...raw,storageKeys:[]}), 'x'.repeat(4_000_001)]){
      expect(()=>previewPlaybook(bad)).toThrow();
    }
    expect(localStorage.length+sessionStorage.length).toBe(0);
  });
  it('refuses concurrent changes and never overwrites existing work',()=>{
    const {text}=fixture();
    const preview=previewPlaybook(text);
    localStorage.setItem(langKey,'en');
    expect(()=>preview.restore()).toThrow(/changed/);
    expect(()=>previewPlaybook(text)).toThrow(/different work/);
    expect(localStorage.getItem(langKey)).toBe('en');
    expect(sessionStorage.getItem(DRAFTS_KEY)).toBeNull();
  });
  it('rolls back partially written work on a quota failure',()=>{
    const {text}=fixture();
    localStorage.setItem('unrelated','keep');
    const preview=previewPlaybook(text);
    const set=Storage.prototype.setItem;
    vi.spyOn(Storage.prototype,'setItem').mockImplementation(function(this:Storage,k,v){
      if(k===key)throw Error('Quota');
      set.call(this,k,v);
    });
    expect(()=>preview.restore()).toThrow(/Restore stopped/);
    expect(localStorage.getItem('unrelated')).toBe('keep');
    expect(localStorage.length).toBe(1);
    expect(sessionStorage.getItem(MOMENTS_KEY)).toBeNull();
    expect(sessionStorage.getItem(DRAFTS_KEY)).toBeNull();
  });
});
