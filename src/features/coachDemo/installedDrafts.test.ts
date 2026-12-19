import {afterEach,describe,expect,it} from 'vitest';
import {flipPlay,setBall,setRouteDepth} from '../../football-core/playEditsV4';
import {readInstall} from '../playbook2/v4/useInstall';
import {plays} from './catalog';
import {draftRef,DRAFTS_KEY,listDrafts,readDraft,saveDraft} from './coachDraftStore';
import {draftCallId,installDraft,installedName,resolveInstalledDraft} from './installedDrafts';
import {freshDay} from './practice';
import {practicePlay} from './rehearsal';
import {decode,restore,save} from './session';
import {objectives,removeCall} from './staffState';

afterEach(()=>{sessionStorage.clear();localStorage.clear();});
const base=practicePlay(plays.find(p=>p.id==='slant-flat')!)!;
function start(){
  const ref=saveDraft({...flipPlay(base),name:'Cedar'},{kind:'new'});
  const day=installDraft(freshDay(),ref,{target:6,goal:objectives[1]});
  return {ref,day,id:draftCallId(ref),first:readDraft(ref.id)!};
}

describe('saved versions are separate from the catalog and the latest draft',()=>{
  it.each(['left','right'] as const)('keeps exact assignments on the %s hash through the session decoder',hash=>{
    const play=setBall(flipPlay(base),hash);
    const ref=saveDraft(play,{kind:'new'});
    const day=installDraft(freshDay(),ref);
    expect(save({day,role:'Coach'})).toBe(true);
    const replay=resolveInstalledDraft(restore().day,draftCallId(ref)).play!;
    expect(replay).toEqual(readDraft(ref.id,ref.revision));
    expect(replay.ball.hash).toBe(hash);
    expect(draftRef(replay)).toEqual(ref);
  });
  it('is idempotent, reloads the exact handedness and goal, and never follows a newer save',()=>{
    const {day,id,ref,first}=start();
    expect(installDraft(day,ref)).toBe(day);
    expect(day.staff.calls[id]).toMatchObject({mirror:false,target:6,goal:objectives[1]});
    const second=saveDraft(flipPlay(first),{kind:'stored',...ref});
    const both=installDraft(day,second);
    expect(save({day:both,role:'Coach'})).toBe(true);
    const reloaded=restore().day;
    expect(resolveInstalledDraft(reloaded,id)).toEqual({play:first,newer:2});
    expect(installedName(reloaded,id)).toBe('Cedar · Rev 1');
    expect(resolveInstalledDraft(reloaded,draftCallId(second)).play).toEqual(readDraft(ref.id,2));
    expect(save({day:removeCall(reloaded,id),role:'Coach'})).toBe(true);
    expect(restore().day.installed).toContain(draftCallId(second));
    expect(restore().day.installed).not.toContain(id);
  });
  it('fails closed on missing, unreadable, or replaced draft contents with the same identity',()=>{
    const {day,id,ref}=start();
    const rows=listDrafts();
    rows[0].revisions[0]=flipPlay(rows[0].revisions[0]);
    for(const value of [JSON.stringify(rows),'broken','[]']){
      sessionStorage.setItem(DRAFTS_KEY,value);
      expect(resolveInstalledDraft(day,id)).toEqual({reason:expect.stringMatching(/unavailable/)});
    }
    expect(()=>installDraft(freshDay(),ref)).toThrow(/missing/i);
  });
  it('rejects an extra mirror, a renamed revision key, catalog substitution and a roster link',()=>{
    const {day,id}=start();
    const parse=()=>decode(JSON.stringify({day,role:'Coach'}));
    const call=day.staff.calls[id];
    expect(parse()).toBeDefined();
    call.mirror=true;expect(parse()).toBeUndefined();call.mirror=false;
    call.saved!.ref.revision=2;expect(parse()).toBeUndefined();call.saved!.ref.revision=1;
    day.staff.calls['slant-flat']=call;expect(parse()).toBeUndefined();delete day.staff.calls['slant-flat'];
    call.saved!.play.players[1].rosterRef='fictional';expect(parse()).toBeUndefined();
  });
  it('tolerates an unrelated staff edit, and rejects route changes without a confirmed progression',()=>{
    const {day,id,first}=start();
    const zone=practicePlay(plays.find(p=>p.id==='inside-zone@1')!)!;
    const book=readInstall(zone);
    const finding=book.check.findings.find(f=>f.options?.includes('C to MIKE'))!;
    expect(book.answer(finding,'C to MIKE')).toBe(true);
    expect(readInstall(first).staff.version).toBeGreaterThan(day.staff.calls[id].saved!.staffVersion);
    expect(resolveInstalledDraft(day,id).play).toEqual(first);
    const changed=setRouteDepth(first,first.players.find(p=>p.role==='X')!.id,8);
    const ref=saveDraft(changed,{kind:'new'});
    expect(()=>installDraft(day,ref)).toThrow(/read|progression/i);
    expect(day.installed).not.toContain(draftCallId(ref));
  });
});
