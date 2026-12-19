// @vitest-environment jsdom
import React from 'react';
import {cleanup,fireEvent,render,screen,within} from '@testing-library/react';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {frontName} from '../../football-core/defense';
import {confirmProgression,inspectPlayV4} from '../../football-core/checksV4';
import {assignRoute,flipPlay,setAlignmentAxis,setDefense,setDefensiveFront,setRouteDepth} from '../../football-core/playEditsV4';
import type {PlayDocV4} from '../../football-core/playDocumentV4';
import {plays} from './catalog';
import {practiceLooks,practicePlay} from './rehearsal';
import {CoachDrafts} from './CoachDrafts';
import {Study} from './Study';
import {listDrafts,readDraft,saveDraft} from './coachDraftStore';
import {previewCoachFormation,saveCoachFormation} from './coachFormations';
import {installDraft} from './installedDrafts';
import {InstalledCall} from './FieldSheet';
import {InstalledPacket} from './InstalledPacket';
import {setDefensiveCall} from '../../football-core/defensiveCalls';
import {PrintOutput} from '../playbook2/v4/OutputCards';
import {freshDay} from './practice';
import {approve,card,eligible,familyCard,lessonReference,pinLesson,releasePlan,restoreMoments,saveMoments} from './studioLesson';

const proto=HTMLDialogElement.prototype;
const original={showModal:proto.showModal,close:proto.close};
beforeEach(()=>{
  proto.showModal=function(){this.open=true;};
  proto.close=function(){this.open=false;};
});
afterEach(()=>{
  cleanup();vi.restoreAllMocks();Object.assign(proto,original);sessionStorage.clear();localStorage.clear();
});
const call=plays.find(c=>c.id==='slant-flat')!;
const slant=practicePlay(call)!;
const click=(name:string)=>fireEvent.click(screen.getByRole('button',{name}));
const combo=(name:string)=>screen.getByRole('combobox',{name});
const select=(name:string,value:string)=>fireEvent.change(combo(name),{target:{value}});
const pause={selected:slant.players.find(p=>p.role==='QB')!.id,time:.45,camera:'end' as const,three:true,teaching:false,
  clean:false,tactical:true,hidden:false,wide:true};

describe('Front choice stays with a play',()=>{
  it('requires consent before replacing coverage, keeps keyboard focus and undoes both edits together',()=>{
    render(<CoachDrafts play={setDefense(slant,'cover-2')} rehearse={vi.fn()}/>);
    click('Edit a copy');
    select('Defensive front','youth-53');
    expect(screen.getByText(/changes Cover 2 to Cover 3/)).toBeVisible();
    expect(combo('Coverage')).toHaveValue('cover-2');
    click('Keep current look');
    expect(combo('Defensive front')).toHaveFocus();
    expect(combo('Defensive front')).toHaveValue('43-over');
    select('Defensive front','goal-line-62');click('Switch front');
    expect(combo('Defensive front')).toHaveFocus();
    expect(combo('Coverage')).toHaveValue('cover-3');
    expect(within(combo('Coverage')).getAllByRole('option')).toHaveLength(1);
    expect(screen.queryByText(/Defenders stay put/)).toBeNull();
    click('Undo');
    expect(combo('Defensive front')).toHaveValue('43-over');
    expect(combo('Coverage')).toHaveValue('cover-2');
    click('Redo');click('Mirror play');click('Save play');
    expect(listDrafts()[0].revisions[0].defense).toMatchObject({frontId:'goal-line-62',coverageId:'cover-3'});
  });

  it('launches the mirrored preview with all eleven defenders and cannot silently install the base front',()=>{
    const launch=vi.fn(),change=vi.fn();
    render(<Study initial="Plays" initialChoice={call.id} day={freshDay()} change={change} canEdit coordinator={false} rehearse={launch}/>);
    select('Defensive front','nickel-425');
    expect(document.querySelectorAll('[data-front-role]')).toHaveLength(11);
    expect(document.querySelector('[data-front-role=NICKEL]')).not.toBeNull();
    expect(screen.queryByRole('button',{name:'Add to team install'})).toBeNull();
    fireEvent.click(screen.getByText(/^Defense and play details/));
    select('Defense in 3D','cover-4');
    click('Mirror drawing');click('Run in 3D');
    expect(launch.mock.calls[0][0]).toMatchObject({formation:{strength:'left'},defense:{frontId:'nickel-425',coverageId:'cover-4'}});
    expect(change).not.toHaveBeenCalled();
  });

  it.each([
    ['slant-flat','nickel-425','cover-4','left','right'],
    ['slant-flat','34-base','cover-2','right','left'],
    ['inside-zone@1','youth-53','cover-3','left','right'],
    ['inside-zone@1','goal-line-62','cover-3','right','left'],
  ])('copies the first mirrored %s preview against %s directly into the editor',(id,front,coverage,spot,mirrored)=>{
    const launch=vi.fn(),change=vi.fn();
    render(<Study initial="Plays" initialChoice={id} day={freshDay()} change={change} canEdit coordinator={false} rehearse={launch}/>);
    select('Ball hash',spot);
    select('Defensive front',front);
    fireEvent.click(screen.getByText(/^Defense and play details/));
    select('Defense in 3D',coverage);
    click('Mirror drawing');
    click('Edit a copy');
    const modal=within(screen.getByRole('dialog',{name:'Edit play'}));
    expect(modal.getByRole('combobox',{name:'Defensive front'})).toHaveValue(front);
    expect(modal.getByRole('combobox',{name:'Coverage'})).toHaveValue(coverage);
    expect(modal.getByRole('combobox',{name:'Ball hash'})).toHaveValue(mirrored);
    fireEvent.click(modal.getByRole('button',{name:'Save play'}));
    const stored=listDrafts()[0].revisions[0];
    expect(stored).toMatchObject({ball:{hash:mirrored},formation:{strength:'left'},defense:{frontId:front,coverageId:coverage}});
    fireEvent.click(modal.getByRole('button',{name:'Close editor'}));
    click('Run in 3D');
    const preview=launch.mock.calls[0][0];
    for(const key of ['ball','defense','formation','players','assignments'] as const)expect(stored[key]).toEqual(preview[key]);
    expect(change).not.toHaveBeenCalled();
  });

  it('preserves the alternate front through a receiver edit, mirror, checked progression, team install and print',()=>{
    const add=vi.fn();
    render(<CoachDrafts play={slant} rehearse={vi.fn()} onInstall={add}/>);
    click('Edit a copy');select('Defensive front','34-base');
    select('Player',slant.players.find(p=>p.role==='X')!.id);
    click('Hitch 7 yd');click('Mirror play');click('Review QB read');click('Set QB progression');
    click('Add X to progression');click('Add Z to progression');click('Confirm progression');click('Save play');
    const ref={id:listDrafts()[0].id,revision:1};
    const play=readDraft(ref.id,ref.revision)!;
    expect(play.defense?.frontId).toBe('34-base');
    expect(inspectPlayV4(play).qb.kind).toBe('coach');
    expect(screen.getByRole('button',{name:'Add to Practice'})).toBeEnabled();
    click('Add to Practice');expect(add).toHaveBeenCalledWith(ref);
    const day=installDraft(freshDay(),ref);
    const title='3-4 Odd · Cover 3';
    const review=render(<InstalledCall day={day} id={day.installed[0]}/>);
    expect(review.container).toHaveTextContent(title);
    for(const format of ['play','scout','wristband','belt-card'] as const){
      review.rerender(<PrintOutput play={play} format={format} teamName="Synthetic"/>);
      expect(review.container).toHaveTextContent(title);
    }
    vi.spyOn(window,'print').mockImplementation(()=>{});
    review.rerender(<InstalledPacket day={day}/>);click('Print a set');click('Print selected');
    expect(document.querySelector('.packet-card')).toHaveTextContent(title);
    const qb=approve(pinLesson(play,pause,12),'Coach');
    expect(card(qb,'Player',12)).toMatchObject({look:title,job:expect.stringContaining('Hitch at 7 yd')});
  });

  it('refits the destination front after applying a formation from another look',()=>{
    const outside=slant.players.find(p=>p.role==='X')!;
    const template=saveCoachFormation(setAlignmentAxis(slant,outside.id,'x',-17),'Tighter');
    const nickel=setDefensiveFront(slant,'nickel-425');
    const next=previewCoachFormation(nickel,template).next!;
    const corner=(play:PlayDocV4)=>play.defense!.defenders.find(d=>d.role==='CB-W')!.at.x;
    expect(next.defense?.frontId).toBe('nickel-425');
    expect(corner(next)).not.toEqual(corner(nickel));
    expect(corner(next)).toEqual(corner(setAlignmentAxis(nickel,outside.id,'x',-17)));
  });

  it.each([
    ['nickel-425','NICKEL','DB',23],['34-base','JACK','LB',58],
    ['youth-53','DT-W','DL',94],['goal-line-62','NG-S','DL',94],['goal-line-62','NG-W','DL',94],
  ] as const)('targets %s %s to the correct group and protects the approval from front changes',(id,role,group,recipient)=>{
    const play=flipPlay(setDefensiveFront(slant,id));
    expect(eligible(role).every(p=>p[2]===group)).toBe(true);
    const defenderId=play.defense!.defenders.find(d=>d.role===role)!.id;
    const moment=pinLesson(play,{...pause,defenderId},18);
    expect(moment.recipient).toBe(recipient);
    expect(card(moment,'Player',recipient)).toBeUndefined();
    const lesson=approve(moment,'Coach');
    saveMoments([lesson]);
    const [restored]=restoreMoments();
    expect(card(restored,'Player',recipient)).toMatchObject({position:role,look:frontName(id)+' · Cover 3'});
    expect(card(restored,'Player',18)).toBeUndefined();
    expect(familyCard(restored,'Parent',recipient)).not.toHaveProperty('look');
    expect(card({...restored,play:setDefensiveFront(play,'43-over')},'Player',recipient)).toBeUndefined();
  });

  it('keeps catalog approvals distinct by front and never substitutes an unsupported one',()=>{
    const base=approve(pinLesson(slant,pause,12),'Coach');
    const nickel=pinLesson(setDefensiveFront(slant,'nickel-425'),pause,12);
    expect(releasePlan([base,nickel],nickel).replace).toEqual([]);
    expect(practiceLooks(call,false,'unrecognized')).toEqual([]);
    expect(practiceLooks(call,true,'youth-53').map(l=>l.id)).toEqual(['cover-3']);
    expect(practiceLooks(call,false,'34-base').map(l=>l.id)).toEqual(['cover-2','cover-3','cover-4']);
  });

  it('rechecks a defensive pin against the current saved coach progression and refuses a stale or unchecked read',()=>{
    const x=slant.players.find(p=>p.role==='X')!.id,z=slant.players.find(p=>p.role==='Z')!.id;
    const drawing=flipPlay(assignRoute(setDefensiveFront(slant,'nickel-425'),x,'hitch',7));
    const confirmed=confirmProgression(drawing,[x,z]);
    const ref=saveDraft(confirmed,{kind:'new'});
    const stored=readDraft(ref.id)!;
    const defenderId=stored.defense!.defenders.find(d=>d.role==='NICKEL')!.id;
    const pin={...pause,defenderId};
    const moment=pinLesson(stored,pin,23);
    expect(lessonReference(pinLesson(confirmed,pin,23))).toBeUndefined();
    expect(lessonReference({...moment,job:'Borrowed job'})).toBeUndefined();
    expect(lessonReference({...moment,recipient:18})).toBeUndefined();
    expect(lessonReference({...moment,position:'JACK'})).toBeUndefined();
    expect(lessonReference({...moment,pause:{...pin,defenderId:'d1'}})).toBeUndefined();
    const unchecked=saveDraft(drawing,{kind:'new'});
    const pending={...moment,source:unchecked,play:readDraft(unchecked.id)!};
    expect(inspectPlayV4(pending.play).qb.kind).toBe('review');
    expect(lessonReference(pending)).toBeUndefined();
    expect(approve(pending,'Coach').approved).toBe(false);
    const approved=approve(moment,'Coach');
    expect(card(approved,'Player',23)).toMatchObject({
      nodeId:'defensive-fit@1',job:moment.job,position:'NICKEL',look:'4-2-5 Nickel · Cover 3',
    });
    expect(card(approved,'Player',23)?.job).not.toMatch(/Coach order|QB read 1/);
    expect(card(approved,'Player',21)).toBeUndefined();
    const next=confirmProgression(setRouteDepth(stored,x,8),[x,z]);
    saveDraft(next,{kind:'stored',...ref});
    expect(lessonReference(moment)).toBeUndefined();
    expect(approve(moment,'Coach').approved).toBe(false);
    expect(card(approved,'Player',23)).toMatchObject({revision:1,job:moment.job});
    const base=confirmProgression(setDefensiveFront(confirmed,'43-over'),[x,z]);
    const baseRef=saveDraft(base,{kind:'new'});
    const original=pinLesson(readDraft(baseRef.id)!,pin,58);
    expect(original.position).toBe('SAM');
    expect(lessonReference(original)).toBeUndefined();
  });

  it.each(['nickel-425','34-base','youth-53','goal-line-62'])('offers a live %s Cover 3 read for supported calls and holds the two-shell installs on other fronts',front=>{
    const live=plays.filter(c=>practicePlay(c));
    expect(live).toHaveLength(16);
    for(const c of live)for(const mirror of [false,true]){
      const looks=practiceLooks(c,mirror,front);
      if(['counter','counter-trey','iso','power','dragon-over'].includes(c.id)){
        expect(looks,c.id+' · '+mirror).toEqual([]);
        continue;
      }
      const example=looks.find(l=>l.id==='cover-3');
      expect(example?.play.defense?.frontId,c.id+' · '+mirror).toBe(front);
      expect(example?.read.answer).toBeTruthy();
      if(c.id==='inside-zone@1'){
        expect(example?.read.answer).toContain('called handoff');
        const play=example!.play;
        const handoff=approve(pinLesson(play,{...pause,selected:play.players.find(p=>p.role==='QB')!.id},12),'Coach');
        expect(card(handoff,'Player',12)).toMatchObject({look:frontName(front)+' · Cover 3'});
      }
    }
  });
});
it('prints the declared rush and pickup without an invented hot-read warning',()=>{
  for(const id of ['mike-fire','will-fire']){
    const p=setDefensiveCall(setDefensiveFront(slant,'nickel-425'),id);
    const view=render(<PrintOutput play={p} format="play" teamName="Sample"/>);
    expect(view.container).toHaveTextContent(/5 rush/);
    expect(view.container).toHaveTextContent(id==='mike-fire'?'MIKE fire':'WILL fire');
    expect(view.container).not.toHaveTextContent(/Hot answer unconfirmed/);
    view.unmount();
  }
});
