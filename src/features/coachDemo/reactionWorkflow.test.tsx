// @vitest-environment jsdom
import React from 'react';
import {cleanup,render} from '@testing-library/react';
import {afterEach,describe,expect,it} from 'vitest';
import {confirmProgression} from '../../football-core/checksV4';
import {flipPlay,setDefense,setDefensiveFront,setMotion} from '../../football-core/playEditsV4';
import {duplicatePlayDocV4,validatePlayDocV4,type PlayDocV4} from '../../football-core/playDocumentV4';
import {setPreSnapMove} from '../../football-core/preSnapPath';
import {reactionOptions,planReaction} from '../../football-core/reactionPlan';
import {setRotation,togglePressure} from '../../football-core/pressure';
import {drawingKey} from '../../football-core/quarterback';
import {PrintOutput} from '../playbook2/v4/OutputCards';
import {evaluateBatchItem,reconcileBatchOrder} from './batchPrintModel';
import {plays} from './catalog';
import {importDraft,listDrafts,readDraft,saveDraft} from './coachDraftStore';
import {draftCallId,installDraft,resolveInstalledDraft} from './installedDrafts';
import {freshDay} from './practice';
import {practicePlay} from './rehearsal';
import {restore,save} from './session';
import {approve,card,familyCard,pinLesson,restoreMoments,saveMoments} from './studioLesson';

const base=practicePlay(plays.find(c=>c.id==='slant-flat')!)!;
const role=(name:string)=>base.players.find(p=>p.role===name)!.id;
const h=role('H'),x=role('X'),z=role('Z');
const pause={selected:role('QB'),time:-1.5,camera:'end' as const,three:true,teaching:false,
  clean:false,tactical:true,hidden:false,wide:true};
function draw(kind:'rock'|'bump'='bump'){
  const copy=duplicatePlayDocV4(base,'slant-flat','Copper 7');
  const p=setPreSnapMove(copy,h,{kind:'jet',direction:'right',width:3,duration:2});
  const reaction=reactionOptions(p,h).find(c=>c.kind===kind)!;
  expect(reaction).toBeDefined();
  return confirmProgression({...p,reaction},[x,z]);
}
afterEach(()=>{cleanup();sessionStorage.clear();localStorage.clear();});
describe('One defensive response from editor to field',()=>{
  it('rejects ambiguous or detached triggers, extra fields and unknown partners on import',()=>{
    const p=draw(),call=p.reaction!,move=p.assignments.find(a=>a.kind==='motion')!;
    expect(validatePlayDocV4(p)).toEqual([]);
    for(const bad of [{moverId:x},{partnerId:'missing'},{partnerId:call.defenderId},{kind:'switch'},{shadow:true}]){
      const next={...p,reaction:{...call,...bad}};
      expect(validatePlayDocV4(next).join(' ')).toContain('motion response');
      expect(()=>importDraft(JSON.stringify(next))).toThrow();
    }
    expect(validatePlayDocV4({...p,assignments:[...p.assignments,move]}).join(' ')).toContain('motion response');
  });
  it('preserves named jobs on mirror, binds the read to the response and resets a replaced call',()=>{
    const p=draw(),mirror=flipPlay(p);
    expect(mirror.reaction).toEqual(p.reaction);
    expect(drawingKey(mirror)).toBe(drawingKey(p));
    expect(drawingKey({...p,reaction:draw('rock').reaction})).not.toBe(drawingKey(p));
    for(const next of [setDefensiveFront(p,'nickel-425'),setDefense(p,'cover-2'),setMotion(p,h,null)])
      expect(next.reaction).toBeUndefined();
    const edited=setPreSnapMove(p,h,{kind:'return',direction:'left',width:4});
    expect(edited.reaction).toEqual(p.reaction);
    expect(planReaction(edited).trails).not.toEqual(planReaction(p).trails);
  });
  it('drops stale defensive cues and the response when a coverage, pressure or rotation changes',()=>{
    const p=draw(),id=p.reaction!.defenderId;
    const receiver={side:'offense' as const,id:h,en:'Stay low'};
    const original={...p,coachingCues:[receiver,{side:'defense' as const,id,en:'Stay underneath'}]};
    expect(setDefense(original,'cover-3').reaction).toEqual(p.reaction);
    for(const next of [setDefense(original,'cover-2'),setRotation(original,'cover-1'),togglePressure(original,id)]){
      expect(next.coachingCues).toEqual([receiver]);
      expect(next.reaction).toBeUndefined();
    }
    expect(original.coachingCues).toHaveLength(2);
    expect(original.reaction).toEqual(p.reaction);
  });
  it('restores the same mirrored pair from a team install and gives a named defender the cue only after approval',()=>{
    const p=flipPlay(draw()),ref=saveDraft(p,{kind:'new'});
    const saved=readDraft(ref.id)!;
    expect(importDraft(JSON.stringify(saved)).reaction).toEqual(p.reaction);
    expect(save({day:installDraft(freshDay(),ref),role:'Coach'})).toBe(true);
    const installed=resolveInstalledDraft(restore().day,draftCallId(ref)).play!;
    expect(installed.reaction).toEqual(p.reaction);
    const r=planReaction(installed);
    expect(r.ids).toHaveLength(2);
    const staticId=installed.defense!.defenders.find(d=>!r.ids.includes(d.id))!.id;
    const other=pinLesson(installed,{...pause,defenderId:staticId},58);
    expect(other.job).not.toContain(r.message);
    expect(approve(other,'Coach').approved).toBe(false);
    for(const defenderId of r.ids){
      const lesson=pinLesson(installed,{...pause,defenderId},58);
      expect(lesson.job).toContain(r.message);
      expect(card(lesson,'Player',lesson.recipient)).toBeUndefined();
      saveMoments([approve(lesson,'Coach')]);
      const [restored]=restoreMoments();
      expect(card(restored,'Player',lesson.recipient)?.job).toContain(r.message);
      const still=card(restored,'Player',lesson.recipient)!.still;
      expect(still.players).toHaveLength(22);
      expect(still.players.find(row=>row.selected)).toMatchObject({...r.sample(pause.time)[defenderId],defense:true});
      expect(JSON.stringify(familyCard(restored,'Parent',lesson.recipient))).not.toContain(r.message);
      const changed:PlayDocV4={...installed,reaction:draw('rock').reaction};
      expect(card({...restored,play:changed},'Player',lesson.recipient)).toBeUndefined();
    }
  });
  it('keeps the defensive response on scout and play cards and off offensive wristbands',()=>{
    const p=draw(),r=planReaction(p);
    saveDraft(p,{kind:'new'});
    const [entry]=reconcileBatchOrder(listDrafts(),[]);
    for(const format of ['scout','wristband'] as const){
      const text=render(<PrintOutput format={format} play={p} teamName="Demo"/>);
      const mode=format==='wristband'?'wristband':'play-grid-4up';
      const line=evaluateBatchItem(entry,1,mode).callLine;
      expect(line).toContain('H Jet right');
      expect(line.includes(r.message)).toEqual(format==='scout');
      expect(text.container.textContent?.includes(r.message)).toEqual(format==='scout');
      text.unmount();
    }
  });
});
