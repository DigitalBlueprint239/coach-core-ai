// @vitest-environment jsdom
import {afterEach, describe, expect, it} from 'vitest';
import {buildFiveStudy, type FiveInput} from '../../football-core/fiveBuilder';
import {confirmProgression, inspectPlayV4} from '../../football-core/checksV4';
import {resolveLivePlay} from '../../football-core/livePlay';
import {flipPlay} from '../../football-core/playEditsV4';
import type {PlayDocV4} from '../../football-core/playDocumentV4';
import {coachingRows} from '../playbook2/v4/coachingSheet';
import {saveDraft, readDraft} from './coachDraftStore';
import {approve, card, lessonReference, pinLesson, releaseLesson} from './studioLesson';

afterEach(()=>{sessionStorage.clear();localStorage.clear();});
const inputs: FiveInput[] = [
  {id:'hank',profile:'hs-11@1',hash:'right',look:'cover-2',approveHankRelease:true,
    approveBoundary:true,order:['H','Z','X','RB','TE']},
  {id:'air-96',profile:'ncaa-11@1',hash:'right',look:'cover-3',approveBoundary:true,
    flip:true,order:['H','RB','Y','Z','X']},
];
function store(play:PlayDocV4){
  const ref=saveDraft(play,{kind:'new'});
  return readDraft(ref.id,ref.revision)!;
}
function pin(p:PlayDocV4){
  const f=resolveLivePlay(p).finish!;
  return pinLesson(p,{selected:f.qbId,time:f.readAt,camera:'end',three:true,
    teaching:false,clean:false,tactical:true,hidden:false,wide:true},12);
}
describe.each(inputs)('$id saved five-receiver teaching',request=>{
  it('keeps a draft pending without the staff choices',()=>{
    for(const partial of [{approveBoundary:false},{order:[]},{order:['X','Z','H','RB','RB']},
      ...(request.id==='hank'?[{approveHankRelease:false}]:[])]){
      const v=buildFiveStudy({...request,...partial});
      expect(v.holds.length).toBeGreaterThan(0);
      expect(v.play.read).toHaveLength(0);
    }
  });
  it('prints the saved order, protects learner access and replaces only after approval',()=>{
    const {play,holds}=buildFiveStudy(request);
    expect(holds).toEqual([]);
    const p=store(play);
    const {qb}=inspectPlayV4(p);
    expect(qb.kind).toBe('coach');
    expect(resolveLivePlay(p).finish?.keyId).toBeUndefined();
    const rows=coachingRows(p);
    expect(rows.filter(row=>row.primary&&row.text&&!row.text.includes('Custom route'))).toHaveLength(11);
    expect(rows.find(r=>r.label==='QB')?.text).toContain('Coach order · '+qb.lines.join(' → '));
    const draft=pin(p);
    expect(card(draft,'Player',12)).toBeUndefined();
    expect(approve(draft,'Player').approved).toBe(false);
    const approved=approve(draft,'Coach');
    expect(card(approved,'Player',18)).toBeUndefined();
    const first=card(approved,'Player',12)!;
    expect(first.example).toBe('Coach-selected order');
    qb.lines.forEach((line,i)=>expect(first.job).toContain((i+1)+'. '+line));
    const edit=flipPlay(confirmProgression(p,[...qb.orderedIds].reverse()));
    const next=saveDraft(edit,{kind:'stored',...draft.source!});
    expect(approve(draft,'Coach').approved).toBe(false);
    expect(card(approved,'Player',12)).toEqual(first);
    const fresh=pin(readDraft(next.id,next.revision)!);
    const pending=[fresh,approved];
    expect(releaseLesson(pending,fresh,'Coach',false)).toBe(pending);
    const [newer,old]=releaseLesson(pending,fresh,'Coach',true);
    expect(card(old,'Player',12)).toBeUndefined();
    const card2=card(newer,'Player',12)!;
    expect(card2.revision).toBe(2);
    expect(card2.job).toContain('1. '+request.order!.at(-1)+' · ');
  });
  it('refuses a truncated order and a reconfirmed but changed freehand route',()=>{
    const {play}=buildFiveStudy(request);
    const ids=inspectPlayV4(play).qb.orderedIds;
    expect(lessonReference(pin(store(confirmProgression(play,ids.slice(0,4)))))).toBeUndefined();
    const route=play.assignments.find(a=>a.kind==='route'&&!a.template);
    if(route?.kind!=='route')throw Error('Expected a catalog path');
    route.points[0].x+=.1;
    expect(inspectPlayV4(play).qb.kind).not.toBe('coach');
    const changed=store(confirmProgression(play,ids));
    expect(inspectPlayV4(changed).qb.kind).toBe('coach');
    expect(lessonReference(pin(changed))).toBeUndefined();
  });
});
