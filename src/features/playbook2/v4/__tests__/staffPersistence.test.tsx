import React from 'react';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StaffPanel } from '../StaffPanel';
import { createPlayDocV4 } from '../../../../football-core/playDocumentV4';
import { SPREAD_FORMATIONS } from '../../../../football-core/content/formations.spread';
import { importDraft, readDraft, saveDraft } from '../../../coachDemo/coachDraftStore';
import { plays } from '../../../coachDemo/catalog';
import { practicePlay } from '../../../coachDemo/rehearsal';
import { setPlayVariation } from '../../../../football-core/installCheck';
import { flipPlay, setBall, setMotion } from '../../../../football-core/playEditsV4';
import { setJerseyNumber, setMotionTiming, setJurisdiction } from '../../../../football-core/profileEdits';
import { newZoneRehearsal } from '../../../../football-core/zoneRehearsal';
import { bookKey, clearDemoStaff, legacyDemoBook, StaffAccount, useTeamProfile } from '../staffStorage';
import { readInstall, useInstall } from '../useInstall';

const play = newZoneRehearsal('local-example');
const edge = 'inside-zone-edge@1';
const key = bookKey('coach',play.teamId,play.ruleProfileId);
const choose = (install: ReturnType<typeof readInstall>, id = 'unblocked-by-design') => {
  const gate = install.check.findings.find(f => f.optionIds?.includes(id));
  expect(gate?.options).toBeDefined();
  return install.answer(gate!, gate!.options![gate!.optionIds!.indexOf(id)]);
};
const wrapper = ({children}:{children:React.ReactNode}) => <StaffAccount.Provider value="coach">{children}</StaffAccount.Provider>;

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('Staff Rulebook in this browser', () => {
  it('reopens a released rep for just this account, team and competition, then reopens a question', () => {
    const open = () => readInstall(play,'coach');
    for (const id of ['center-to-mike','backside-tackle-to-will','unblocked-by-design']) {
      expect(open().paused('3d')).toBe(true);
      expect(choose(open(),id)).toBe(true);
    }
    sessionStorage.clear();
    expect(open().paused('3d')).toBe(false);
    for (const other of [readInstall(play),readInstall(play,'second'),readInstall({...play,teamId:'other'},'coach'),
      readInstall(setJurisdiction(play,'pw-11@2026'),'coach')]) {
      expect(other.staff.decisions).toEqual({});
      expect(other.paused('3d')).toBe(true);
    }
    expect(open().reconsider(edge)).toBe(true);
    expect(open().paused('3d')).toBe(true);
    expect(Object.keys(open().staff.decisions)).toHaveLength(2);
  });

  it('reopens a saved shift as seconds before the snap and edits only the stop time', () => {
    const drawing = createPlayDocV4('team', SPREAD_FORMATIONS.find(f=>f.id==='doubles')!);
    const saved = setMotionTiming(setMotion(drawing,'p9','across'),'p9',{startsAt:-3,endsAt:-1});
    let revised = saved;
    render(<StaffPanel play={saved} edit={change=>{revised=change(saved);}}/>);
    expect(screen.getByLabelText('Starts')).toHaveValue(3);
    expect(screen.getByLabelText('Stops')).toHaveValue(1);
    fireEvent.change(screen.getByLabelText('Stops'),{target:{value:'1.5'}});
    fireEvent.click(screen.getByText('Apply timing'));
    expect(revised.assignments.find(a=>a.kind==='motion')?.timing).toMatchObject({startsAt:-3,endsAt:-1.5});
  });

  it('lets a coach repair two motion assignments imported for the same player', () => {
    const drawing = createPlayDocV4('team', SPREAD_FORMATIONS.find(f=>f.id==='doubles')!);
    const one = setMotion(drawing,'p9','across');
    const repeated = {...one,assignments:[...one.assignments,...one.assignments.filter(a=>a.kind==='motion')]};
    let revised = one;
    render(<StaffPanel play={repeated} edit={change=>{revised=change(repeated);}}/>);
    expect(screen.queryByLabelText('Starts')).toBeNull();
    fireEvent.click(screen.getByText(/^Clear .+ motions$/));
    expect(revised.assignments.some(a=>a.kind==='motion')).toBe(false);
  });

  it('round-trips a numbered, mirrored boundary call with a play exception separately from team decisions', () => {
    const base = practicePlay(plays.find(c=>c.id==='slant-flat')!)!;
    const set = setBall(setJurisdiction(base,'ncaa-11@2026'),'right');
    const numbered = set.players.reduce((doc,p,i)=>setJerseyNumber(doc,p.id,i<5?50+i:10+i),set);
    const mirrored = setPlayVariation(flipPlay(numbered),'slant-flat-cover-2@1','corner');
    const ref = saveDraft(mirrored,{kind:'new'});
    const stored = readDraft(ref.id)!;
    const reopened = importDraft(JSON.stringify(stored));
    expect(reopened.ruleProfileId).toBe('ncaa-11@2026');
    expect(reopened.fieldProfileId).toBe(mirrored.fieldProfileId);
    expect(reopened.ball.hash).toBe('left');
    expect(reopened.players).toEqual(mirrored.players);
    expect(reopened.staffOverrides?.choices['slant-flat-cover-2@1']).toBe('corner');
    expect(readInstall(reopened).staff.decisions).toEqual({});
  });

  it('refreshes in this tab and on a storage event, refusing to overwrite a newer record', () => {
    const {result} = renderHook(() => useInstall(play), {wrapper});
    const stale = result.current;
    act(() => { expect(choose(stale)).toBe(true); });
    expect(result.current.staff.decisions[edge]).toBeDefined();
    expect(choose(stale,'center-to-mike')).toBe(false);
    localStorage.removeItem(key);
    act(() => { window.dispatchEvent(new StorageEvent('storage',{key})); });
    expect(result.current.staff.decisions).toEqual({});
  });

  it('blocks corrupted records and restores only matching backups without touching another scope', () => {
    expect(choose(readInstall(play,'coach'))).toBe(true);
    const backup = localStorage.getItem(key)!;
    const open = () => readInstall(play,'coach');
    localStorage.setItem(key,'broken');
    expect(open().damaged).toBe(true);
    expect(open().paused('print')).toBe(true);
    expect(choose(open())).toBe(false);
    expect(() => open().restore(JSON.stringify({...JSON.parse(backup),teamId:'other'}))).toThrow();
    expect(localStorage.getItem(key)).toBe('broken');
    expect(open().restore(backup)).toBe(true);
    expect(open().damaged).toBe(false);
    expect(open().staff.decisions[edge]).toBeDefined();
    localStorage.setItem(key,JSON.stringify({...JSON.parse(backup),jurisdictionId:'pw-11@2026'}));
    expect(open().damaged).toBe(true);
    expect(open().clearDamaged()).toBe(true);
    expect(localStorage.getItem(key)).toBeNull();
    expect(open().clearDamaged()).toBe(false);
  });

  it('does not report a successful save when browser storage is blocked', () => {
    vi.spyOn(Storage.prototype,'setItem').mockImplementation(() => { throw new Error('storage disabled'); });
    expect(choose(readInstall(play,'coach'))).toBe(false);
    expect(readInstall(play,'coach').saved).toBe(false);
    const {result} = renderHook(() => useTeamProfile(play.teamId), {wrapper});
    expect(result.current.save('nfhs-11@2026')).toBe(false);
    expect(result.current.id).toBeUndefined();
  });

  it('resets only the demo, including old tab data, preserving signed-in calls and defaults', () => {
    const signed = renderHook(() => useTeamProfile(play.teamId), {wrapper});
    const demo = renderHook(() => useTeamProfile(play.teamId));
    sessionStorage.setItem('cc.staff.v1.' + JSON.stringify([play.teamId,play.ruleProfileId]),'old');
    expect(legacyDemoBook(play.teamId,play.ruleProfileId)).toBe('old');
    expect(legacyDemoBook('another',play.ruleProfileId)).toBeNull();
    act(() => {
      expect(signed.result.current.save('nfhs-11@2026')).toBe(true);
      expect(demo.result.current.save('pw-11@2026')).toBe(true);
      expect(choose(readInstall(play))).toBe(true);
      expect(choose(readInstall(play,'coach'))).toBe(true);
    });
    expect(demo.result.current.id).toBe('pw-11@2026');
    act(() => { expect(clearDemoStaff()).toBe(true); });
    expect(demo.result.current.id).toBeUndefined();
    expect(legacyDemoBook(play.teamId,play.ruleProfileId)).toBeNull();
    expect(readInstall(play).saved).toBe(false);
    expect(signed.result.current.id).toBe('nfhs-11@2026');
    expect(readInstall(play,'coach').saved).toBe(true);
  });
});
