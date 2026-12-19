import React from 'react';
import {setDefense} from '../../../../football-core/playEditsV4';
import {resolveLivePlay} from '../../../../football-core/livePlay';
import {act, cleanup, fireEvent, render, renderHook, screen} from '@testing-library/react';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {setOption, starter} from '../../../../football-core/filmInstall';
import {setJurisdiction} from '../../../../football-core/profileEdits';
import {setFilmPolicy, setStaffDecision} from '../../../../football-core/staffRulebook';
import {newZoneRehearsal} from '../../../../football-core/zoneRehearsal';
import {plays} from '../../../coachDemo/catalog';
import {practicePlay} from '../../../coachDemo/rehearsal';
import {FilmBoard} from '../FilmBoard';
import {useTeamProfile, writeStored} from '../staffStorage';
import {readInstall} from '../useInstall';

const stock = practicePlay(plays.find(call=>call.id==='inside-zone@1')!)!;
type Punt = 'punt-coverage'|'punt-block';
const permitted = setJurisdiction(stock,'nfhs-11@2026');
const live = 'live_rush_and_block';
const protectedPunt = 'protected_no_rush_punt';
const click = (name: string) => fireEvent.click(screen.getByRole('button', {name}));
const choose = (kind: Punt) => fireEvent.change(screen.getByLabelText('Teaching example'), {target:{value:kind}});
const format = () => screen.getByLabelText('Call · Competition format');
const preview = () => screen.queryByRole('button', {name:'Preview as player'});
function storeMode(play: typeof stock, kind: Punt, selected: string) {
  const book = readInstall(play);
  const policy = setOption(starter(kind, 0), 'punt_unit_safety_mode', {selected});
  expect(book.saveBook(setFilmPolicy(book.staff, kind, policy))).toBe(true);
}
function open(kind: Punt, play = stock) {
  render(<FilmBoard play={play}/>);
  click('Coach all 22');
  choose(kind);
}

const dialog = HTMLDialogElement.prototype;
const original = {showModal:dialog.showModal, close:dialog.close};
beforeEach(() => {
  dialog.showModal = function(){this.open = true;};
  dialog.close = function(){this.open = false;};
});
afterEach(() => {
  cleanup();
  Object.assign(dialog, original);
  localStorage.clear();
});

describe('Coach all 22 competition handoff', () => {
  it.each(['nfhs-11@2026','ncaa-11@2026'])('allows an explicitly permitted %s example when no restriction applies', id => {
    const authorized = setJurisdiction(stock,id);
    storeMode(authorized, 'punt-block', live);
    open('punt-block', authorized);
    expect(screen.getByRole('button', {name:'Play rep'})).toBeEnabled();
    expect(screen.getByLabelText('Rep time')).toBeEnabled();
  });

  it.each(['pw-8u@2026','pw-9u@2026'])('stops saved live calls on either punt when new plays use %s', id => {
    const team = renderHook(() => useTeamProfile(stock.teamId));
    storeMode(stock, 'punt-block', live);
    storeMode(stock, 'punt-coverage', live);
    act(() => {expect(team.result.current.save(id)).toBe(true);});
    open('punt-block');
    for (const kind of ['punt-block','punt-coverage'] as const) {
      choose(kind);
      expect(screen.getByRole('button', {name:'Play rep'})).toBeDisabled();
      expect(screen.getByRole('button', {name:'3D field'})).toBeDisabled();
      expect(screen.getByLabelText('Rep time')).toBeDisabled();
      expect(screen.getByText(/This play uses/)).toHaveTextContent('Basic alignment · New plays use Pop Warner');
      expect(screen.getByText(/This play uses/)).toHaveTextContent(id.slice(3,5).toUpperCase());
      expect(screen.getByRole('button',{name:'Alignment only'})).toBeDisabled();
      expect(screen.getByRole('region',{name:'Coach review'})).not.toHaveTextContent('Live rush');
      expect(preview()).toBeNull();
      click('Competition format');
      expect(format().querySelector('option[value="'+live+'"]')).toBeDisabled();
      expect(readInstall(stock).staff.filmPolicies?.[kind]?.install_options.punt_unit_safety_mode.selected).toBe(live);
    }
  });

  it.each(['pw-8u@2026','pw-9u@2026','pw-11@2026'])('holds an explicit %s play without affirmative permission', id => {
    const bound = setJurisdiction(stock,id);
    storeMode(bound,'punt-coverage',live);
    open('punt-coverage',bound);
    expect(screen.getByLabelText('Rep time')).toBeDisabled();
    expect(screen.getByText(/This play uses/)).not.toHaveTextContent('Basic alignment');
    click('Competition format');
    expect(format().querySelector('option[value="'+live+'"]')).toBeDisabled();
  });

  it('holds a generic live call even if a team default would permit a rush',()=>{
    const team = renderHook(() => useTeamProfile(stock.teamId));
    storeMode(stock,'punt-block',live);
    open('punt-block');
    expect(screen.getByLabelText('Rep time')).toBeDisabled();
    act(()=>{team.result.current.save('nfhs-11@2026');});
    expect(screen.getByLabelText('Rep time')).toBeDisabled();
    expect(preview()).toBeNull();
  });

  it('keeps an explicitly protected coverage walkthrough, and holds punt block and disabled coverage', () => {
    const team = renderHook(() => useTeamProfile(stock.teamId));
    act(() => {team.result.current.save('pw-8u@2026');});
    storeMode(stock, 'punt-block', protectedPunt);
    storeMode(stock, 'punt-coverage', protectedPunt);
    open('punt-coverage');
    expect(screen.getByLabelText('Rep time')).toBeEnabled();
    expect(screen.getByRole('region',{name:'Coach review'})).toHaveTextContent('Protected punt, no rush');
    choose('punt-block');
    expect(screen.getByLabelText('Rep time')).toBeDisabled();
    choose('punt-coverage');
    act(() => storeMode(stock, 'punt-coverage', 'special_teams_disabled'));
    expect(screen.getByLabelText('Rep time')).toBeDisabled();
  });

  it('holds a missing format on a mismatched play, and an unavailable team profile even on a protected call', () => {
    const team = renderHook(() => useTeamProfile(stock.teamId));
    act(() => {team.result.current.save('pw-9u@2026');});
    open('punt-coverage');
    expect(screen.getByLabelText('Rep time')).toBeDisabled();
    act(() => {
      const key = Object.keys(localStorage).find(k=>k.endsWith('.default'))!;
      writeStored(key,'retired-season');
      storeMode(stock, 'punt-coverage', protectedPunt);
    });
    expect(screen.getByText(/Competition unavailable/)).toBeInTheDocument();
    expect(screen.getByLabelText('Rep time')).toBeDisabled();
  });

  it('drops the current rep and local player answer immediately if a restriction appears in another editor', () => {
    const team = renderHook(() => useTeamProfile(stock.teamId));
    storeMode(permitted, 'punt-block', live);
    open('punt-block', permitted);
    const scrub = screen.getByLabelText('Rep time');
    fireEvent.change(scrub, {target:{value:'1.33'}});
    expect(preview()).toHaveAccessibleDescription('Local preview only. Nothing is approved or sent.');
    click('Preview as player');
    const answer = screen.getByRole('textbox',{name:/your key/});
    fireEvent.change(answer,{target:{value:'My local answer'}});
    act(() => {team.result.current.save('pw-9u@2026');});
    expect(scrub).toBeDisabled();
    expect(scrub).toHaveValue('0');
    expect(preview()).toBeNull();
    expect(answer).not.toBeInTheDocument();
    act(() => {team.result.current.reset();});
    expect(preview()).toHaveAttribute('aria-expanded','false');
    expect(screen.queryByDisplayValue('My local answer')).toBeNull();
  });

  it('keeps the new-plays default scoped to its own team', () => {
    const other = renderHook(() => useTeamProfile('another-team'));
    act(() => {other.result.current.save('pw-9u@2026');});
    storeMode(permitted, 'punt-block', live);
    open('punt-block', permitted);
    expect(screen.getByLabelText('Rep time')).toBeEnabled();
    expect(screen.getByText(/This play uses/)).not.toHaveTextContent('Pop Warner');
  });

  it('cannot use a different competition to bypass an 8U team restriction', () => {
    const team = renderHook(() => useTeamProfile(stock.teamId));
    act(() => {team.result.current.save('pw-8u@2026');});
    const college = setJurisdiction(stock,'ncaa-11@2026');
    storeMode(college, 'punt-block', live);
    open('punt-block',college);
    expect(screen.getByText(/This play uses/)).toHaveTextContent('NCAA 2026 · New plays use Pop Warner · 8U');
    expect(screen.getByLabelText('Rep time')).toBeDisabled();
    expect(screen.getByRole('button',{name:'Alignment only'})).toBeDisabled();
    expect(readInstall(stock).staff.filmPolicies?.['punt-block']).toBeUndefined();
  });
});

describe('Shared player preview eligibility', () => {
  it('keeps an exchange-only rehearsal out of the player check even with complete teaching choices', () => {
    const unfinished = newZoneRehearsal(stock.teamId);
    const book = readInstall(unfinished);
    expect(book.saveBook(setFilmPolicy(book.staff,'inside-zone',starter('inside-zone',1)))).toBe(true);
    render(<FilmBoard play={unfinished}/>);
    click('Coach all 22');
    expect(screen.getByText(/Confirm the finish/)).toBeInTheDocument();
    expect(preview()).toBeNull();
  });

  it('holds only the affected position when a teaching choice is missing, then all roles for an explicit install question', () => {
    const book = readInstall(stock);
    // Staff has called movement on both doubles. The back and QB lack a landmark.
    const policy = setOption(starter('inside-zone',1),'iz_rb_aiming_landmark',{selected:null});
    expect(book.saveBook(setFilmPolicy(book.staff, 'inside-zone', policy))).toBe(true);
    render(<FilmBoard play={stock}/>);
    click('Coach all 22');
    expect(preview()).toBeNull();
    fireEvent.change(screen.getByLabelText('Pin an assignment'),{target:{value:'offense/'+stock.players.find(p=>p.role==='C')!.id}});
    expect(preview()).toBeEnabled();
    act(() => {
      const current = readInstall(stock);
      expect(current.saveBook(setStaffDecision(current.staff,'inside-zone-strong-dt@1','ask'))).toBe(true);
    });
    expect(preview()).toBeNull();
    expect(screen.getByRole('button',{name:'3D field'})).toBeDisabled();
  });
});
describe('Staff walkthroughs',()=>{
  it('keeps a deliberate protection rep in local preview with the ball and never publishes',()=>{
    const slant=practicePlay(plays.find(c=>c.id==='slant-flat')!)!;
    const play=setDefense(slant,'cover-2');
    const book=readInstall(play);
    const policy=setOption(starter('slant-flat',2),'sf_mfo_and_inside_help_rule',{selected:'throwaway_protect_ball'});
    expect(book.saveBook(setFilmPolicy(book.staff,'slant-flat',policy))).toBe(true);
    const model=resolveLivePlay(readInstall(play).projected);
    expect(model.pass?.staffNoThrow).toBe(true);
    render(<FilmBoard play={play}/>);
    click('Coach all 22');
    // A deliberate hold cannot override an unresolved Cover 2 key.
    expect(preview()).toBeNull();
    const current=readInstall(play);
    act(()=>{expect(current.saveBook(setStaffDecision(current.staff,'slant-flat-cover-2@1','corner'))).toBe(true);});
    const before=[JSON.stringify(sessionStorage),JSON.stringify(localStorage)];
    expect(screen.getByText(/No throw by staff rule/)).toBeVisible();
    click('Preview as player');
    expect(screen.getByText(/Nothing is approved or sent/)).toBeVisible();
    expect([JSON.stringify(sessionStorage),JSON.stringify(localStorage)]).toEqual(before);
  });
  it('distinguishes alignment at the snap from a stable mirrored assignment',()=>{
    render(<FilmBoard play={stock}/>);
    click('Coach all 22');
    fireEvent.change(screen.getByLabelText('Teaching example'),{target:{value:'counter'}});
    const selection=screen.getByLabelText('Pin an assignment');
    fireEvent.change(selection,{target:{value:'defense/D-DE-R'}});
    expect(screen.getByText(/At the snap · right · play side/)).toBeVisible();
    click('Mirror');
    expect(selection).toHaveValue('defense/D-DE-R');
    expect(screen.getByText(/At the snap · left · play side/)).toBeVisible();
    fireEvent.change(screen.getByLabelText('Lesson language'),{target:{value:'es'}});
    expect(screen.getByText(/Alineación inicial · izquierda · lado de la jugada/)).toBeVisible();
  });
});
