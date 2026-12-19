import {afterEach,describe,expect,it} from 'vitest';
import {plays} from './catalog';
import {demoRead,practicePlay} from './rehearsal';
import {importDraft,saveDraft,readDraft} from './coachDraftStore';
import {draftCallId,draftInstallIssue,installDraft,resolveInstalledDraft} from './installedDrafts';
import {freshDay} from './practice';
import {restore,save} from './session';
import {approve,card,pinLesson,releasePlan,statusOf} from './studioLesson';
import {scenarios} from '../playbook2/v4/executionStudy';
import {readInstall} from '../playbook2/v4/useInstall';
import {defensiveLook} from '../playbook2/v4/defensiveLook';
import {defensiveCalls,setDefensiveCall,supportsCall,callName,callFocus} from '../../football-core/defensiveCalls';
import {setPlayVariation,installCheck,isPaused,installedQuestionNodeId} from '../../football-core/installCheck';
import {liveFronts} from '../../football-core/defense';
import {resolveLivePlay} from '../../football-core/livePlay';
import {allFilmJobs} from '../../football-core/filmJobs';
import {assignRoute,flipPlay,setBall,setDefensiveFront,setAlignmentAxis} from '../../football-core/playEditsV4';
import {confirmProgression} from '../../football-core/checksV4';
import {drawingKey} from '../../football-core/quarterback';
import type {PlayDocV4} from '../../football-core/playDocumentV4';

afterEach(()=>{sessionStorage.clear();localStorage.clear();});
const pass=practicePlay(plays.find(p=>p.id==='slant-flat')!)!;
const run=practicePlay(plays.find(p=>p.id==='inside-zone@1')!)!;
const role=(p:PlayDocV4,r:string)=>p.players.find(x=>x.role===r)!;
const pin=(p:PlayDocV4,r:string)=>pinLesson(p,{selected:role(p,'QB').id,defenderId:p.defense!.defenders.find(x=>x.role===r)!.id,
  time:.65,camera:'end',three:true,teaching:false,clean:false,tactical:true,hidden:false,wide:true},12);

describe('defensive call ownership across edits and approval',()=>{
  for(const front of liveFronts)for(const base of [pass,run]){
    const original=setDefensiveFront(base,front.id);
    const calls=defensiveCalls.filter(c=>supportsCall(original,c.id));
    it(front.name+' · '+base.name+' keeps the installed and approved snapshot after a newer call',()=>{
      expect(calls.length).toBeGreaterThan(0);
      for(const {id} of calls){
        let source=setDefensiveCall(original,id);
        if(id==='roll-2'){
          expect(readInstall(source).paused('player-check')).toBe(true);
          source=setPlayVariation(source,'slant-flat-cover-2@1','corner');
        }
        expect(demoRead(source),id).toBeDefined();
        expect(installedQuestionNodeId(source),id).toBe(demoRead(source)?.nodeId);
        const edited=flipPlay(setBall(source,'right'));
        const focus=callFocus(edited)[0];
        expect(flipPlay(flipPlay(edited))).toStrictEqual(edited);
        const copy=importDraft(JSON.stringify(edited));
        expect(copy.defense).toEqual(edited.defense);
        expect(draftInstallIssue(copy),id).toBeUndefined();
        const ref=saveDraft(copy,{kind:'new'});
        const day=installDraft(freshDay(),ref);
        const saved=readDraft(ref.id)!;
        const m=pin(saved,focus);
        expect(approve(m,'Player')).toBe(m);
        expect(approve(m,'Coach').approved,id+' '+focus).toBe(true);
        const lesson=approve(m,'Coach');
        expect(card(lesson,'Player',m.recipient)?.look).toBe(defensiveLook(saved));
        const next=setDefensiveCall(saved,calls.find(c=>c.id!==id)!.id);
        expect(drawingKey(next)).not.toBe(drawingKey(saved));
        expect(card({...lesson,play:next},'Player',m.recipient)).toBeUndefined();
        saveDraft(next,{kind:'stored',...ref});
        expect(statusOf(m)).toContain('Review needed');
        expect(approve(m,'Coach').approved).toBe(false);
        expect(card(lesson,'Player',m.recipient)?.job).toBe(m.job);
        expect(save({role:'Coach',day})).toBe(true);
        const played=resolveInstalledDraft(restore().day,draftCallId(ref));
        expect(played.newer).toBe(2);
        expect(played.play?.defense).toEqual(saved.defense);
        expect(defensiveLook(played.play!)).toContain(callName(id));
      }
    });
    it(front.name+' · '+base.name+' refits moves and mirrors without stale protection or lessons',()=>{
      for(const {id} of calls){
        const originalLook=setDefensiveCall(original,id);
        const y=role(originalLook,'Y');
        let moved=setAlignmentAxis(originalLook,y.id,'x',y.at.x-.5);
        if(base===pass){
          const x=role(moved,'X').id;
          moved=assignRoute(moved,x,'hitch',7);
          expect(moved.read).toEqual([]);
          expect(draftInstallIssue(moved)).toBeTruthy();
          moved=confirmProgression(moved,[x,role(moved,'Z').id]);
          expect(setDefensiveCall(moved,'base').read).toEqual([]);
        }
        for(const p of [moved,flipPlay(moved)]){
          expect(p.defense?.packageId).toBe(id);
          expect(draftInstallIssue(p),id).toBeUndefined();
          const live=resolveLivePlay(p);
          const rows=allFilmJobs(p,live);
          expect(rows.every(r=>r.job!=='Coach Choice Needed'&&r.job&&r.finish)).toBe(true);
          expect(rows).toHaveLength(22);
          expect(live.events.some(e=>['Pressure','Exchange','Rotation'].includes(e.label))).toBe(true);
          expect(live.events.at(-1)?.label).toBe('Whistle');
          if(base===pass)expect(live.finish?.primaryId).toBe(role(p,'X').id);
        }
        const ref=saveDraft(flipPlay(moved),{kind:'new'});
        const saved=readDraft(ref.id)!;
        const moment=pin(saved,callFocus(saved)[0]);
        expect(approve(moment,'Coach').approved,id+' '+moment.position).toBe(true);
      }
    });
  }
  it('rejects unknown, forged, incompatible or stale pressure metadata',()=>{
    const play=setDefensiveCall(setDefensiveFront(pass,'34-base'),'mike-fire');
    const d=play.defense!;
    for(const defense of [{...d,pressureIds:['d7']},{...d,rotation:'cover-2'},{...d,packageId:'bogus'},
      {...d,frontId:'goal-line-62'},{...d,coverageId:'cover-4'},{...d,pressureIds:[]}]){
      const bad={...play,defense} as PlayDocV4;
      expect(()=>importDraft(JSON.stringify(bad))).toThrow();
      const gate=installCheck(bad);
      for(const output of ['3d','print','player-check','wristband','belt-card'] as const)expect(isPaused(gate,output)).toBe(true);
    }
    expect(setDefensiveFront(play,'youth-53').defense?.packageId).toBeUndefined();
    expect(setDefensiveCall(run,'man-free')).toBe(run);
  });
  it('distinguishes two stunts at the same spot even with the same front, shell and recipient',()=>{
    const base=setDefensiveFront(pass,'nickel-425');
    const a=setDefensiveCall(base,'tex'),b=setDefensiveCall(base,'et');
    expect(drawingKey(a)).not.toBe(drawingKey(b));
    const first=approve(pin(a,'DE-S'),'Coach'),second=pin(b,'DE-S');
    expect(first.approved).toBe(true);
    expect(releasePlan([first,second],second).replace).toEqual([]);
    const before=structuredClone(a);
    const options=scenarios(a,undefined,true);
    expect(options.some(c=>c.id==='call/et')).toBe(true);
    for(const o of options){
      expect(o.play.defense?.coverageId).toBe(a.defense?.coverageId);
      if(o.id.startsWith('front/'))expect(o.play.defense?.packageId).toBe('tex');
    }
    expect(a).toEqual(before);
  });
});
