import {afterEach,describe,expect,it} from 'vitest';
import {backChange,createDrawing,priorOrder,canDrawRoute} from '../../football-core/createDrawing';
import {editCustomRun,customRunChoices} from '../../football-core/customRun';
import {assignRoute,flipPlay,setBall,setDefense,setRouteDepth,setRoutePoints} from '../../football-core/playEditsV4';
import {confirmProgression,inspectPlayV4} from '../../football-core/checksV4';
import {resolveLivePlay} from '../../football-core/livePlay';
import {customPassReview} from '../../football-core/customPass';
import {coachingRows} from '../playbook2/v4/coachingSheet';
import {scenarios,teachingModel} from '../playbook2/v4/executionStudy';
import {draftCallId,draftInstallIssue,installDraft,resolveInstalledDraft,staffHold} from './installedDrafts';
import {readDraft,saveDraft,importDraft} from './coachDraftStore';
import {freshDay} from './practice';
import {save,restore} from './session';
import {pinLesson} from './studioLesson';
import type {PlayDocV4} from '../../football-core/playDocumentV4';

afterEach(()=>{sessionStorage.clear();localStorage.clear();});
const pass=(formation='doubles',blank=false)=>createDrawing({family:'pass',formation,blank},'Bridge');
const id=(p:PlayDocV4,role:string)=>p.players.find(x=>x.role===role)!.id;
const read=(p:PlayDocV4,...roles:string[])=>confirmProgression(p,roles.map(r=>id(p,r)));

describe('one staff drawing from editor through practice',()=>{
  it('keeps a blank play as a draft and lets each receiver take a route before launch',()=>{
    let p=pass('doubles',true);
    expect(draftInstallIssue(p)).toBeTruthy();
    expect(staffHold(p)).toBe(false);
    const draft=saveDraft(p,{kind:'new'});
    p=readDraft(draft.id,1)!;
    expect(p.players.filter(q=>canDrawRoute(p,q.id)).map(q=>q.role).sort()).toEqual(['H','X','Y','Z']);
    for(const role of ['H','X','Y','Z'])p=assignRoute(p,id(p,role),'hitch',6);
    expect(customPassReview(p).status).toBe('hold');
    p=read(p,'H','Z','Y','X');
    expect(customPassReview(p).status).toBe('ready');
    expect(coachingRows(p).every(j=>j.primary&&!j.open&&!!j.text)).toBe(true);
    expect(inspectPlayV4(importDraft(JSON.stringify(p))).qb.kind).toBe('coach');
  });
  it('preserves a pure mirror, reconfirms changed depth, and never restores an order across a new RB job',()=>{
    const p=read(pass(),'X','H','Y','Z');
    const mirror=flipPlay(p);
    const qb=inspectPlayV4(mirror).qb;
    expect(qb.kind).toBe('coach');
    const changed=setRouteDepth(mirror,id(p,'H'),7);
    expect(inspectPlayV4(changed).qb.kind).toBe('review');
    expect(priorOrder(changed,[p,mirror])).toEqual(qb.orderedIds);
    const release=backChange(mirror)!.play;
    expect(priorOrder(release,[p,mirror])).toBeUndefined();
    expect(release.read).toEqual([]);
    expect(backChange(pass('empty'))).toBeUndefined();
    const next=backChange(release)!.play;
    expect(next.assignments.filter(a=>a.kind==='protect')).toHaveLength(6);
    expect(next.assignments.filter(a=>a.kind==='route')).toHaveLength(4);
  });
  it.each(['doubles','trips-right','trey-right'])('replays the released back on %s with a real five-man count',formation=>{
    const p=backChange(pass(formation))!.play;
    for(const spot of ['left','right'] as const){
      const play=read(setBall(p,spot),'RB','X','Z','H');
      const check=inspectPlayV4(play);
      expect(check.protection?.freeIds).toEqual([]);
      expect(check.protection?.valid).toBe(true);
      expect(customPassReview(play).status).toBe('ready');
      const original=JSON.stringify(play);
      const preview=scenarios(play,undefined,true);
      expect(preview.map(item=>item.id)).toEqual(['cover-2']);
      expect(inspectPlayV4(preview[0].play).qb.orderedIds).toEqual(check.qb.orderedIds);
      expect(JSON.stringify(play)).toEqual(original);
      expect(setDefense(play,'cover-2').read).toEqual([]);
    }
  });
  it('makes a late no-throw available to staff without an install or a release after the whistle',()=>{
    const base=pass();
    const p=read(setRoutePoints(base,id(base,'X'),[{x:0,y:29},{x:2,y:30}]),'X','Z');
    expect(staffHold(p)).toBe(true);
    expect(draftInstallIssue(p)).toBeTruthy();
    const rep=resolveLivePlay(p);
    expect(rep.finish).toBeUndefined();
    expect(rep.events.at(-1)?.label).toBe('Whistle');
    expect(rep.events.at(-1)?.t).toBe(rep.duration);
  });
  it.each(['power','counter','iso'] as const)('prints and installs the exact edited %s handoff and climb',blocking=>{
    const base=createDrawing({family:'run',blocking},'Bears');
    const p=flipPlay(editCustomRun(base,{switchClimb:true,hip:true}));
    const choice=customRunChoices(p)!;
    expect(coachingRows(p).find(r=>r.id===id(p,choice.climb))?.text).toContain('WILL');
    expect(coachingRows(p).find(r=>r.id===id(p,'QB'))?.text).toContain('Called handoff');
    const ref=saveDraft(p,{kind:'new'});
    const day=installDraft(freshDay(),ref);
    saveDraft(flipPlay(p),{kind:'stored',...ref});
    expect(save({day,role:'Coach'})).toBe(true);
    const pinned=resolveInstalledDraft(restore().day,draftCallId(ref));
    expect(pinned.newer).toBe(2);
    expect(pinned.play).toEqual(readDraft(ref.id,1));
    expect(teachingModel(pinned.play!).duration).toBeLessThan(resolveLivePlay(p).duration);
    expect(()=>pinLesson(pinned.play!,{selected:id(p,'QB'),time:.5,camera:'end',three:true,
      teaching:false,clean:false,tactical:true,hidden:false,wide:true},12)).toThrow(/staff rehearsal only/i);
  });
});
