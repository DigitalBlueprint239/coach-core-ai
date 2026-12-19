import {afterEach,describe,expect,it} from 'vitest';
import {plays} from '../../features/coachDemo/catalog';
import {importDraft,readDraft,saveDraft} from '../../features/coachDemo/coachDraftStore';
import {draftCallId,draftInstallIssue,installDraft,resolveInstalledDraft} from '../../features/coachDemo/installedDrafts';
import {freshDay} from '../../features/coachDemo/practice';
import {practicePlay} from '../../features/coachDemo/rehearsal';
import {restore,save} from '../../features/coachDemo/session';
import {scenarios} from '../../features/playbook2/v4/executionStudy';
import {readInstall} from '../../features/playbook2/v4/useInstall';
import {confirmProgression} from '../checksV4';
import {liveFronts,supportsFrontCoverage} from '../defense';
import {allFilmJobs} from '../filmJobs';
import {installCheck,isPaused} from '../installCheck';
import {fullLibrary} from '../library';
import {resolveLivePlay} from '../livePlay';
import {flipPlay,setAlignmentAxis,setBall,setDefense,setDefensiveFront,setRouteDepth} from '../playEditsV4';
import type {PlayDocV4} from '../playDocumentV4';

const pass=practicePlay(plays.find(p=>p.id==='slant-flat')!)!;
const run=practicePlay(plays.find(p=>p.id==='inside-zone@1')!)!;
const role=(p:PlayDocV4,name:string)=>p.players.find(x=>x.role===name)!;
const extra=liveFronts.slice(1);
afterEach(()=>{sessionStorage.clear();localStorage.clear();});

describe('a saved front follows the exact offensive revision',()=>{
  for(const {id} of extra){
    it(id+' survives a hash change, flip, file round trip, install and team reload with all 22 jobs',()=>{
      for(const base of [pass,run])for(const hash of ['left','middle','right'] as const){
        const authored=setBall(setDefensiveFront(base,id),hash);
        const play=flipPlay(authored);
        expect(flipPlay(play)).toStrictEqual(authored);
        const copy=importDraft(JSON.stringify(play));
        expect(copy.defense).toStrictEqual(play.defense);
        const ref=saveDraft(copy,{kind:'new'});
        const saved=readDraft(ref.id)!;
        const day=installDraft(freshDay(),ref);
        const later=setDefensiveFront(saved,id==='34-base'?'nickel-425':'34-base');
        saveDraft(later,{kind:'stored',...ref});
        expect(save({day,role:'Coach'})).toBe(true);
        const result=resolveInstalledDraft(restore().day,draftCallId(ref));
        expect(result).toMatchObject({newer:2,play:saved});
        const book=readInstall(result.play!);
        expect(book.paused('3d')).toBe(false);
        expect(book.projected.defense).toEqual(play.defense);
        const live=resolveLivePlay(book.projected);
        expect(live.finish?.kind).toBe(base===pass?'pass':'run');
        const jobs=allFilmJobs(book.projected,live);
        expect(new Set(jobs.map(j=>j.side+'/'+j.id)).size).toBe(22);
        expect(jobs.every(j=>j.job&&j.first&&j.next&&j.finish)).toBe(true);
        expect(JSON.stringify(jobs)).not.toMatch(/undefined|NaN|Coach Choice Needed/);
      }
    });
    it(id+' refits a moved slot, invalidates old QB orders and preserves mirrored assignments',()=>{
      const start=setDefensiveFront(pass,id);
      const y=role(start,'Y');
      const moved=setAlignmentAxis(start,y.id,'x',y.at.x-.5);
      const apex=(p:PlayDocV4)=>p.defense!.defenders.find(d=>['SAM','NICKEL'].includes(d.role))?.at.x;
      if(id!=='goal-line-62')expect(apex(moved)).not.toBe(apex(start));
      const order=['Z','X'].map(n=>role(start,n).id);
      const edited=setRouteDepth(moved,order[0],7);
      expect(edited.read).toEqual([]);
      expect(draftInstallIssue(edited)).toBeTruthy();
      const confirmed=confirmProgression(edited,order);
      expect(draftInstallIssue(confirmed)).toBeUndefined();
      expect(resolveLivePlay(flipPlay(confirmed)).finish?.primaryId).toBe(order[0]);
      const changed=setDefensiveFront(confirmed,id==='34-base'?'nickel-425':'34-base');
      expect(changed.read).toEqual([]);
      expect(draftInstallIssue(changed)).toBeTruthy();
      expect(scenarios(confirmed,undefined,true)).toEqual([]);
    });
  }
  it('only compares independent live fronts with identical offense, spot and coverage',()=>{
    for(const base of [pass,run]){
      const p=flipPlay(setBall(setDefensiveFront(base,'nickel-425'),'left'));
      const before=JSON.stringify(p);
      const list=scenarios(p,undefined,true).filter(v=>v.id.startsWith('front/'));
      for(const id of ['34-base','youth-53','goal-line-62']){
        const other=list.find(v=>v.id==='front/'+id)!;
        expect(other.play.defense).toMatchObject({frontId:id,coverageId:'cover-3'});
        expect(other.play.players).toEqual(p.players);
        expect(other.play.assignments).toEqual(p.assignments);
        expect(other.play.ball).toEqual(p.ball);
        expect(other.model.finish).toBeDefined();
      }
      expect(JSON.stringify(p)).toBe(before);
    }
    const two=setDefense(setDefensiveFront(pass,'nickel-425'),'cover-2');
    expect(scenarios(two,undefined,true).some(v=>v.id==='front/youth-53'||v.id==='front/goal-line-62')).toBe(false);
  });
  it('respects the Cover 2 decision and names the nickel rather than an absent SAM',()=>{
    const play=setDefense(setDefensiveFront(pass,'nickel-425'),'cover-2');
    const book=readInstall(play);
    const finding=book.check.findings.find(f=>f.nodeId==='slant-flat-cover-2@1')!;
    expect(book.paused('player-check')).toBe(true);
    expect(finding.options?.[0]).toBe('Read CB-S and check NICKEL inside');
    expect(book.answer(finding,finding.options![0])).toBe(true);
    expect(readInstall(play).paused('player-check')).toBe(false);
  });
  it('keeps stale slots, changed defenders and unsupported variants out of all derived outputs',()=>{
    const p=setDefensiveFront(run,'youth-53');
    const d=p.defense!;
    for(const defense of [{...d,coverageId:'cover-2' as const},{...d,frontId:'custom'},
      {...d,pressureIds:['d7']},{...d,defenders:d.defenders.slice(0,10)},
      {...d,defenders:d.defenders.map((x,i)=>i?x:{...x,at:{...x.at,x:1}})}]){
      const check=installCheck({...p,defense});
      for(const output of ['print','wristband','belt-card','3d','player-check'] as const)expect(isPaused(check,output)).toBe(true);
    }
    expect(setDefense(p,'cover-2')).toBe(p);
    expect(setDefensiveFront(p,'unknown')).toBe(p);
    for(const {id} of extra){
      expect(fullLibrary().fronts.find(f=>f.id===id)?.verification.status).toBe('draft');
      expect(supportsFrontCoverage(id,'cover-0')).toBe(false);
    }
  });
});
