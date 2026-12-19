// @vitest-environment jsdom
import {afterEach,describe,expect,it} from 'vitest';
import {confirmProgression,inspectPlayV4} from '../../football-core/checksV4';
import {resolveLivePlay} from '../../football-core/livePlay';
import {setRouteDepth,setOnLine,setAlignmentAxis,flipPlay} from '../../football-core/playEditsV4';
import {type PlayDocV4} from '../../football-core/playDocumentV4';
import {plays} from './catalog';
import {saveDraft,readDraft} from './coachDraftStore';
import {practicePlay} from './rehearsal';
import {approve,prepare,pinLesson,saveMoments,restoreMoments,card,familyCard,lessonReference,type Moment} from './studioLesson';
afterEach(()=>{sessionStorage.clear();localStorage.clear();});
const dragon=practicePlay(plays.find(c=>c.id==='dragon-over')!)!;
const id=(p:PlayDocV4,role:string)=>p.players.find(q=>q.role===role)!.id;
const pause=(p:PlayDocV4,role='QB')=>({selected:id(p,role),time:.4,camera:'end' as const,three:true,
  teaching:true,clean:false,tactical:true,hidden:false,wide:true});
const pin=(p:PlayDocV4)=>pinLesson(p,pause(p),12);
const order=(p:PlayDocV4)=>confirmProgression(p,['TE','Z','H','X'].map(role=>id(p,role)));
const saved=(p:PlayDocV4)=>{
  const ref=saveDraft(p,{kind:'new'});
  return readDraft(ref.id,ref.revision)!;
};
const onLine=(p:PlayDocV4)=>setOnLine(setAlignmentAxis(p,id(p,'Z'),'y',-.5),id(p,'Z'),true);

function withheld(m:Moment){
  expect(m.approved).toBe(false);
  expect(lessonReference(m)).toBeUndefined();
  expect(approve(m,'Coach').approved).toBe(false);
  expect(card(m,'Player',m.recipient)).toBeUndefined();
  expect(familyCard(m,'Parent',m.recipient)).toBeUndefined();
}

describe.each([false,true])('Trey approval · mirrored %s',mirrored=>{
  const play=mirrored?flipPlay(dragon):dragon;
  const edited=setRouteDepth(play,id(play,'Z'),8);
  const confirmed=order(edited);

  it('preserves valid installed and coach-confirmed reads on reload, only for the selected athlete',()=>{
    for(const [q,nodeId] of [[play,'dragon-over@1'],[confirmed,'coach-progression']] as const){
      const draft=saved(q);
      expect(resolveLivePlay(draft).finish?.kind).toBe('pass');
      const moment=pin(draft);
      expect(approve(moment,'Assistant').approved).toBe(false);
      expect(card(moment,'Player',moment.recipient)).toBeUndefined();
      const approved=approve(moment,'Coach');
      expect(approved.approved).toBe(true);
      saveMoments([approved]);
      const [restored]=restoreMoments();
      expect(card(restored,'Player',restored.recipient)?.nodeId).toBe(nodeId);
      expect(card(restored,'Player',restored.recipient+1)).toBeUndefined();
      expect(familyCard(restored,'Parent',restored.recipient)).toBeDefined();
    }
  });

  it('blocks Z covering the attached end, including lower-level drafts and mismatched restored approval',()=>{
    const original=saved(play);
    const legal=approve(pinLesson(original,pause(original,'TE'),12),'Coach');
    expect(card(legal,'Player',legal.recipient)?.position).toBe('TE');
    const illegal=onLine(play);
    for(const drawing of [illegal,{...play,players:illegal.players},order(illegal)]){
      const p=saved(drawing);
      expect(inspectPlayV4(p).findings).toEqual(expect.arrayContaining([
        expect.objectContaining({code:'eligibility.ineligible-receiver',severity:'error',playerIds:[id(p,'TE')]}),
      ]));
      expect(()=>pinLesson(p,pause(p,'TE'),12)).toThrow(/before adding a moment/);
      // Old builds could prepare staff-only teaching frames without a live finish.
      // Exercise approval and restoration directly, even though pinLesson stops early.
      const staff=prepare(p,pause(p,'TE'),12);
      withheld(staff);
      const copied={...staff,approved:true,approvalRef:legal.approvalRef};
      saveMoments([legal,staff,copied]);
      const [good,pending,stale]=restoreMoments();
      expect(card(good,'Player',good.recipient)?.nodeId).toBe('dragon-over@1');
      withheld(pending);
      withheld(stale);
    }
  });

  it('rejects missing, duplicate, unknown and stale coach targets before and after restoring a practice',()=>{
    const previous=approve(pin(saved(confirmed)),'Coach');
    expect(previous.approved).toBe(true);
    const later=setRouteDepth(confirmed,id(confirmed,'Z'),9);
    const [first]=confirmed.read;
    for(const drawing of [edited,{...confirmed,read:[first,first]},
      {...confirmed,read:[{...first,focus:'Target unknown'}]},{...later,read:confirmed.read}]){
      const p=saved(drawing);
      expect(inspectPlayV4(p).qb.kind).toBe('review');
      expect(resolveLivePlay(p).finish).toBeUndefined();
      const draft=pin(p);
      withheld(draft);
      saveMoments([{...draft,approved:true,approvalRef:previous.approvalRef}]);
      withheld(restoreMoments()[0]);
    }
  });
});

it('requires eligible receiver numbers when the installed high school profile enforces them',()=>{
  const numbered={...dragon,ruleProfileId:'nfhs-11@2026',
    players:dragon.players.map((q,i)=>({...q,jerseyNumber:(i<5?50:1)+i}))};
  const p=saved(numbered),valid=approve(pinLesson(p,pause(p,'TE'),12),'Coach');
  expect(card(valid,'Player',valid.recipient)?.position).toBe('TE');
  const blocked=saved({...numbered,players:numbered.players.map(q=>q.role==='TE'?{...q,jerseyNumber:66}:q)});
  expect(inspectPlayV4(blocked).findings).toEqual(expect.arrayContaining([
    expect.objectContaining({code:'eligibility.ineligible-receiver',playerIds:[id(blocked,'TE')]}),
  ]));
  const draft=prepare(blocked,pause(blocked,'TE'),12);
  withheld(draft);
  saveMoments([draft]);
  withheld(restoreMoments()[0]);
});
