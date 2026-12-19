// @vitest-environment jsdom
import React from 'react';
import {cleanup,render,screen} from '@testing-library/react';
import {afterEach,describe,expect,it} from 'vitest';
import {confirmProgression} from '../../football-core/checksV4';
import {assignRoute,flipPlay} from '../../football-core/playEditsV4';
import {duplicatePlayDocV4} from '../../football-core/playDocumentV4';
import {motionPaths,motionPosition,setPreSnapMove} from '../../football-core/preSnapPath';
import {sx,sy} from '../playbook2/field/geometry';
import {FieldSheetV4} from '../playbook2/v4/FieldSheetV4';
import {PrintOutput} from '../playbook2/v4/OutputCards';
import {preSnapCall,preSnapLesson} from '../playbook2/v4/preSnapCue';
import {evaluateBatchItem,reconcileBatchOrder} from './batchPrintModel';
import {plays} from './catalog';
import {importDraft,listDrafts,readDraft,saveDraft} from './coachDraftStore';
import {draftCallId,installDraft,resolveInstalledDraft} from './installedDrafts';
import {PlayerMoment} from './StudioPractice';
import {exportPlaybook,previewPlaybook} from './playbookBackup';
import {freshDay} from './practice';
import {practicePlay} from './rehearsal';
import {restore,save} from './session';
import {approve,card,familyCard,pinLesson,refreshLesson,restoreMoments,saveMoments} from './studioLesson';

const base=practicePlay(plays.find(c=>c.id==='slant-flat')!)!;
const role=(name:string)=>base.players.find(p=>p.role===name)!.id;
const x=role('X'),z=role('Z'),h=role('H'),qb=role('QB');
const pause={selected:h,time:-1.5,camera:'end' as const,three:true,teaching:false,
  clean:false,tactical:true,hidden:false,wide:true};
function play(){
  const copy=duplicatePlayDocV4({...base,notes:'Staff eyes only'},'slant-flat','Copper 7');
  const jet=setPreSnapMove(assignRoute(copy,x,'hitch',7),h,{kind:'jet',direction:'right',width:3,duration:2});
  return confirmProgression(jet,[x,z]);
}
afterEach(()=>{cleanup();sessionStorage.clear();localStorage.clear();});

describe('Pre-snap movement travels with the saved play',()=>{
  it('draws the start, trail and direction, and mirrors the movement with the diagram',()=>{
    const drawn=play(),flipped=flipPlay(drawn);
    const view=render(<FieldSheetV4 play={drawn} readOnly/>);
    for(const [p,side] of [[drawn,'right'],[flipped,'left']] as const){
      view.rerender(<FieldSheetV4 play={p} readOnly/>);
      const trail=screen.getByTestId('pre-snap-path');
      const [start]=motionPaths(p)[0].path;
      expect(trail).toHaveAttribute('data-player',h);
      expect(trail).toHaveAttribute('aria-label',expect.stringContaining('Jet '+side));
      expect(trail.querySelector('circle')).toHaveAttribute('cx',String(sx(start.x)));
      expect(trail.querySelector('circle')).toHaveAttribute('cy',String(sy(start.y)));
      expect(trail.querySelector('path[stroke-dasharray]')).toBeTruthy();
      expect(trail.querySelector('path[transform]')).toBeTruthy();
    }
    view.rerender(<FieldSheetV4 play={drawn} readOnly playbackTime={-1}/>);
    const box=screen.getByTestId('pre-snap-path').closest('svg')!.getAttribute('viewBox');
    view.rerender(<FieldSheetV4 play={drawn} readOnly playbackTime={0}/>);
    expect(screen.queryByTestId('pre-snap-path')).toBeNull();
    expect(view.container.querySelector('svg')).toHaveAttribute('viewBox',box);
    view.rerender(<FieldSheetV4 play={base} readOnly/>);
    expect(screen.queryByTestId('pre-snap-path')).toBeNull();
  });
  it('projects a sampled defender without moving the saved alignment or changing the viewport',()=>{
    const [d,other]=base.defense!.defenders;
    const view=render(<FieldSheetV4 play={base} readOnly/>);
    const defender=(id:string)=>view.container.querySelector('[data-defender-id="'+id+'"]')!;
    const before=defender(d.id).getAttribute('transform');
    const original=defender(other.id).getAttribute('transform');
    const box=defender(d.id).closest('svg')!.getAttribute('viewBox');
    view.rerender(<FieldSheetV4 play={base} readOnly defenderPositions={{[d.id]:{x:4,y:3}}}/>);
    expect(defender(d.id)).toHaveAttribute('transform','translate(340 290)');
    expect(defender(other.id)).toHaveAttribute('transform',original);
    expect(defender(d.id).closest('svg')).toHaveAttribute('viewBox',box);
    view.rerender(<FieldSheetV4 play={base} readOnly/>);
    expect(defender(d.id)).toHaveAttribute('transform',before);
  });
  it('distinguishes a shift then motion in snap order, with just the selected receiver’s cue',()=>{
    const both=setPreSnapMove(play(),x,{kind:'shift',width:2,direction:'left',duration:1.5,settle:3});
    expect(preSnapCall(both)).toBe('X Shift left · H Jet right');
    expect(preSnapLesson(both,qb)).toContain('X Shift left · Start 2 yd right of snap spot · 4.5 s before snap, set 3 s before snap.');
    expect(preSnapLesson(both,qb)).toContain('H Jet right');
    expect(preSnapLesson(both,h)).toBe('Jet right · Start 3 yd left of snap spot · 2 s before snap, moving at snap.');
    expect(preSnapLesson(both,z)).toBe('');
  });
  it('shows the return turn and orbit depth and keeps deep trails above the title block',()=>{
    const back=setPreSnapMove(base,h,{kind:'return',width:4,direction:'right'});
    expect(preSnapLesson(back,h)).toContain('Start at snap spot. Turn 4 yd right of snap spot');
    const deep=setPreSnapMove(base,h,{kind:'orbit',width:8,depth:15,direction:'left'});
    expect(preSnapLesson(deep,h)).toContain('Arc 15 yd deeper');
    render(<FieldSheetV4 play={deep} readOnly/>);
    const points=motionPaths(deep)[0].path;
    const box=screen.getByTestId('pre-snap-path').closest('svg')!.getAttribute('viewBox')!.split(' ').map(Number);
    expect(Math.max(...points.map(p=>sy(p.y)))).toBeLessThan(box[1]+box[3]-66);
  });
  it('keeps motion through copy, JSON transfer, Practice, reload and backup restore',()=>{
    const p=play(),moves=motionPaths(p);
    expect(moves).toHaveLength(1);
    expect(motionPaths(duplicatePlayDocV4(p,'copy','Copper 8'))).toEqual(moves);
    const ref=saveDraft(p,{kind:'new'});
    const saved=readDraft(ref.id)!;
    expect(motionPaths(importDraft(JSON.stringify(saved)))).toEqual(moves);
    const day=installDraft(freshDay(),ref);
    expect(save({day,role:'Coach'})).toBe(true);
    expect(motionPaths(resolveInstalledDraft(restore().day,draftCallId(ref)).play!)).toEqual(moves);
    saveMoments([approve(pinLesson(saved,pause,18),'Coach')]);
    const text=exportPlaybook();
    sessionStorage.clear();
    localStorage.clear();
    previewPlaybook(text).restore();
    expect(motionPaths(readDraft(ref.id)!)).toEqual(moves);
    expect(restoreMoments()[0]).toMatchObject({approved:false,pause});
  });
  it('prints a short call on sideline outputs and timing on the play card',()=>{
    const p=play();
    saveDraft(p,{kind:'new'});
    const [entry]=reconcileBatchOrder(listDrafts(),[]);
    for(const mode of ['play-grid-4up','wristband'] as const)
      expect(evaluateBatchItem(entry,1,mode).callLine).toContain('H Jet right');
    for(const format of ['play','scout','wristband'] as const){
      const view=render(<PrintOutput format={format} play={p} teamName="Demo"/>);
      expect(view.container).toHaveTextContent(format==='play'?'moving at snap':'H Jet right');
      if(format==='wristband')expect(view.container).not.toHaveTextContent('Staff eyes only');
      view.unmount();
    }
  });
  it('pins an early frame, prevents out-of-bounds pauses and requires review after a change',()=>{
    const ref=saveDraft(play(),{kind:'new'});
    const saved=readDraft(ref.id)!;
    expect(()=>pinLesson(saved,{...pause,time:-2.01},18)).toThrow();
    const pinned=pinLesson(saved,pause,18);
    expect(card(pinned,'Player',18)).toBeUndefined();
    saveMoments([approve({...pinned,question:'Where do you start on Jet right?'},'Coach')]);
    const [approved]=restoreMoments();
    const shown=card(approved,'Player',18)!;
    expect(shown.job).toContain('Jet right');
    const view=render(<PlayerMoment lesson={shown}/>);
    expect(view.container).toHaveTextContent('1.50 s before snap');
    expect(view.container).not.toHaveTextContent('moving at snap');
    expect(shown.still.players.find(p=>p.selected)).toMatchObject(motionPosition(saved,h,pause.time)!);
    expect(JSON.stringify(familyCard(approved,'Parent',18))).not.toContain('Jet right');
    const left=setPreSnapMove(saved,h,{kind:'jet',direction:'left',width:3,duration:2});
    saveDraft(confirmProgression(left,[x,z]),{kind:'stored',...ref});
    const next=refreshLesson(approved);
    expect(next.job).toContain('Jet left');
    expect(next.question).not.toContain('Jet right');
    expect(next.approved).toBe(false);
    expect(card(next,'Player',18)).toBeUndefined();
    expect(card(approved,'Player',18)?.job).toContain('Jet right');
  });
});
