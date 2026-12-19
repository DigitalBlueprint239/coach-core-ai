// @vitest-environment jsdom
import {afterEach,describe,expect,it} from 'vitest';
import {confirmProgression} from '../../football-core/checksV4';
import {installCheck} from '../../football-core/installCheck';
import {gapJobs,gapProblem,newGapPlay} from '../../football-core/gapPlays';
import {flipPlay,setDefense,setDefensiveFront,setRouteDepth} from '../../football-core/playEditsV4';
import {validatePlayDocV4} from '../../football-core/playDocumentV4';
import {resolveLivePlay} from '../../football-core/livePlay';
import {allFilmJobs} from '../../football-core/filmJobs';
import {coachingRows} from '../playbook2/v4/coachingSheet';
import {teachingModel} from '../playbook2/v4/executionStudy';
import {plays} from './catalog';
import {demoRead,practicePlay} from './rehearsal';
import {approve,card,familyCard,pinLesson,group,restoreMoments,saveMoments} from './studioLesson';
import {draftCallId,draftInstallIssue,installDraft,resolveInstalledDraft} from './installedDrafts';
import {readDraft,saveDraft,importDraft} from './coachDraftStore';
import {freshDay} from './practice';
import {restore,save} from './session';

afterEach(()=>{sessionStorage.clear();localStorage.clear();});
const ids=['counter','power','iso','concept-dagger'];
const runs=['counter','power','iso'] as const;
const pause={time:.8,camera:'end' as const,three:true,teaching:false,clean:false,tactical:true,hidden:false,wide:true};
describe('Native 21 personnel runs and Dagger',()=>{
  it.each(ids)('%s binds each of 22 assignments to the saved revision, role and selected frame',id=>{
    const original=practicePlay(plays.find(p=>p.id===id)!)!;
    const p=flipPlay(original);
    expect(validatePlayDocV4(p)).toEqual([]);
    expect(draftInstallIssue(p)).toBeUndefined();
    expect(demoRead(p)).toBeDefined();
    const ref=saveDraft(p,{kind:'new'});
    const stored=readDraft(ref.id)!;
    expect(importDraft(JSON.stringify(stored)).assignments).toEqual(stored.assignments);
    expect(save({day:installDraft(freshDay(),ref),role:'Coach'})).toBe(true);
    const installed=resolveInstalledDraft(restore().day,draftCallId(ref)).play!;
    expect(installed.concept).toEqual(p.concept);
    const rep=resolveLivePlay(installed);
    const tasks=allFilmJobs(installed,rep);
    expect(tasks).toHaveLength(22);
    expect(new Set(tasks.map(t=>t.qualifiedId)).size).toBe(22);
    const sheet=coachingRows(installed);
    expect(sheet.filter(row=>row.primary&&row.text&& !row.open)).toHaveLength(11);
    const qb=p.players.find(q=>q.role==='QB')!.id;
    for(const task of tasks){
      const defense=task.side==='defense';
      const label=id+' '+task.label;
      const pin={...pause,selected:defense?qb:task.id,...(defense&&{defenderId:task.id})};
      expect([task.job,task.first,task.next,task.trigger,task.key,task.finish].every(Boolean),label).toBe(true);
      if(id!=='concept-dagger')expect(JSON.stringify(task),label).not.toMatch(/Inside Zone|throwing window|pass protection|progression|undefined/i);
      const m=pinLesson(installed,pin,18);
      expect(m.position,label).toBe(task.label);
      expect(card(m,'Player',m.recipient)).toBeUndefined();
      expect(approve(m,'Assistant').approved).toBe(false);
      const live=approve(m,'Coach');
      expect(live.approved,label).toBe(true);
      const shown=card(live,'Player',live.recipient)!;
      expect(shown.still.players).toHaveLength(22);
      const at=defense?rep.liveMotion!(pin.time).defense[task.id]:rep.sample(pin.time).positions[task.id];
      expect(shown.still.players.filter(p=>p.selected)).toEqual([{x:at.x,y:at.y,selected:true,defense}]);
      expect(card({...live,play:flipPlay(installed)},'Player',live.recipient)).toBeUndefined();
      expect(familyCard(live,'Parent',live.recipient)).not.toHaveProperty('job');
    }
    const teaching=teachingModel(installed);
    expect(teaching.finish).toBeUndefined();
    const qbLesson=approve(pinLesson(installed,{...pause,selected:qb,teaching:true},12),'Coach');
    expect(qbLesson.approved).toBe(true);
    saveMoments([qbLesson]);
    const [again]=restoreMoments();
    expect(card(again,'Player',again.recipient)?.title).toBe(installed.name);
  },30000);
  it.each(runs)('%s keeps each pull, lead and called give distinct and refuses stale assignments',kind=>{
    const p=newGapPlay(kind);
    expect(group('FB')).toBe('RB');
    for(const rep of [p,flipPlay(p)]){
      const jobs=gapJobs(rep,kind);
      const who=(role:string)=>jobs[rep.players.find(q=>q.role===role)!.id];
      const guard=rep.formation.strength==='right'?'LG':'RG';
      expect(who('FB').target).toBe(kind==='power'?'DE-S':'MIKE');
      expect(who(guard).target).toBe(kind==='counter'?'DE-S':kind==='power'?'MIKE':'NT');
      expect(who('QB').title).toMatch(/Called handoff/);
    }
    const replaced=structuredClone(p);
    replaced.defense!.defenders.find(q=>q.role==='DE-S')!.role='JACK';
    const removed={...p,assignments:p.assignments.slice(1)};
    const wrong=structuredClone(p);
    const fb=wrong.players.find(q=>q.role==='FB')!.id;
    const block=wrong.assignments.find(a=>a.kind==='block'&&a.playerId===fb)!;
    if(block.kind==='block')block.rule='zone-playside';
    for(const bad of [replaced,removed,wrong,setDefensiveFront(p,'nickel-425'),setDefense(p,'cover-1')]){
      expect(gapProblem(bad,kind)).toBeTruthy();
      expect(installCheck(bad).findings.some(f=>f.pauses.includes('3d')&&f.pauses.includes('player-check'))).toBe(true);
      expect(resolveLivePlay(bad).finish).toBeUndefined();
      expect(demoRead(bad)).toBeUndefined();
      expect(draftInstallIssue(bad)).toBeTruthy();
    }
  });
  it('invalidates the Dagger key when the dig changes',()=>{
    const p=practicePlay(plays.find(c=>c.id==='concept-dagger')!)!;
    const next=setRouteDepth(p,p.players.find(q=>q.role==='Z')!.id,20);
    expect(demoRead(next)).toBeUndefined();
    expect(draftInstallIssue(next)).toBeTruthy();
    const mirrored=flipPlay(next);
    const ready=confirmProgression(mirrored,['Z','H','Y','X'].map(r=>mirrored.players.find(u=>u.role===r)!.id));
    const rows=coachingRows(ready);
    expect(rows.filter(r=>r.primary)).toHaveLength(11);
    expect(rows.find(r=>r.label==='QB')?.text).toMatch(/Coach order.*Dig at 20 yd/);
  });
  it('exports the actual lead blocker on Counter GF, including the mirror',()=>{
    const call=newGapPlay('counter');
    for(const p of [call,flipPlay(call)]){
      const copy=importDraft(JSON.stringify(p));
      const track=copy.assignments.find(a=>a.kind==='run-track');
      expect(track?.track.read).toBe('follow-fullback');
    }
  });
  it('withholds Dagger reads when a protection job disappears',()=>{
    const p=practicePlay(plays.find(c=>c.id==='concept-dagger')!)!;
    for(const a of p.assignments.filter(a=>a.kind==='protect')){
      const cut={...p,assignments:p.assignments.filter(x=>x!==a)};
      expect(demoRead(cut)).toBeUndefined();
      expect(draftInstallIssue(cut)).toBeTruthy();
    }
  });
});
