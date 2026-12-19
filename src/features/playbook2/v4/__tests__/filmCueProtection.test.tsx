import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newZoneRehearsal } from '../../../../football-core/zoneRehearsal';
import { setPlayVariation } from '../../../../football-core/installCheck';
import { flipPlay } from '../../../../football-core/playEditsV4';
import { setFilmPolicy, setStaffDecision } from '../../../../football-core/staffRulebook';
import { families, presetNames, starter, setOption, type FilmKind } from '../../../../football-core/filmInstall';
import { filmChanges, withPreset } from '../filmChanges';
import { FilmRules } from '../FilmRules';
import { StaffAccount } from '../staffStorage';
import { readInstall } from '../useInstall';

const play = newZoneRehearsal('cue-team');
const read = () => readInstall(play);
const current = () => read().staff.filmPolicies?.['inside-zone'];
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const youth = 'Youth / HS Simple';
const en = 'Center climbs to Mike';
const es = 'El centro sube a Mike';

function addCues() {
  click(youth);
  fireEvent.click(screen.getByText('Custom staff cue'));
  fireEvent.change(screen.getByLabelText('English cue'), { target: { value: en } });
  fireEvent.change(screen.getByLabelText('Spanish cue'), { target: { value: es } });
  click('Save wording');
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('Staff teaching changes', () => {
  it.each(Object.keys(families) as FilmKind[])('keeps both cues on every matching %s preset', kind => {
    presetNames.forEach((_, index) => {
      const policy = starter(kind, index);
      for (const choice of Object.values(policy.install_options)) {
        if (choice.selected) Object.assign(choice, { custom_cue_en: en, custom_cue_es: es });
      }
      const before = structuredClone(policy);
      const proposed = withPreset(policy, index);
      expect(filmChanges(before, proposed)).toEqual([]);
      expect(policy).toEqual(before);
    });
  });

  it('rejects control characters before they can throw or overwrite working cues', () => {
    render(<FilmRules play={play} expanded />);
    addCues();
    const before = read().staff;
    fireEvent.change(screen.getByLabelText('Spanish cue'), { target: { value: 'Cambio\tde regla' } });
    expect(screen.getByRole('button', { name: 'Save wording' })).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('Remove tabs');
    expect(read().staff).toEqual(before);
  });

  it('saves both cue languages on the first call', () => {
    render(<FilmRules play={play} expanded />);
    addCues();
    expect(current()?.install_options.iz_combo_climber_rule).toEqual({
      selected: 'fixed_named_climber', custom_cue_en: en, custom_cue_es: es,
    });
  });

  it('reapplying a matching preset writes nothing and keeps both cues', () => {
    const stop = vi.fn();
    render(<FilmRules play={play} expanded stop={stop} />);
    addCues();
    const before = read().staff;
    const write = vi.spyOn(Storage.prototype, 'setItem');
    stop.mockClear();
    click(youth);
    expect(read().staff).toEqual(before);
    expect(write).not.toHaveBeenCalled();
    expect(stop).not.toHaveBeenCalled();
  });

  it('previews removals, cancels, and restores only changed calls on undo', () => {
    render(<FilmRules play={play} expanded />);
    addCues();
    click('Quarterback decision');
    fireEvent.click(screen.getByText('Custom staff cue'));
    fireEvent.change(screen.getByLabelText('Spanish cue'), { target: { value: 'Entrega siempre' } });
    click('Save wording');
    const before = read().staff;
    click('College Spread');
    const panel = screen.getByRole('region', { name: 'Review changes' });
    expect(panel).toHaveTextContent('Name each climber → Trade jobs as the tackle moves');
    expect(panel).toHaveTextContent('Remove English cue');
    expect(panel).toHaveTextContent(en);
    expect(panel).toHaveTextContent(es);
    expect(panel).not.toHaveTextContent('Entrega siempre');
    expect(read().staff).toEqual(before);
    click('Cancel');
    expect(read().staff).toEqual(before);
    click('College Spread');
    click('Apply changes');
    expect(current()?.install_options.iz_combo_climber_rule).toEqual({ selected: 'movement_triggered_hands_overtake' });
    expect(current()?.install_options.iz_rpo_attachment_mode.custom_cue_es).toBe('Entrega siempre');
    click('Undo change');
    expect(current()).toEqual(before.filmPolicies?.['inside-zone']);
    expect(read().staff.version).toBe(before.version + 2);
    expect(screen.queryByRole('button', { name: 'Undo change' })).toBeNull();
  });

  it('protects custom wording on one-language replacement and reset', () => {
    render(<FilmRules play={play} expanded />);
    addCues();
    const before = read().staff;
    fireEvent.change(screen.getByLabelText('Spanish cue'), { target: { value: 'Revisar al Mike' } });
    click('Save wording');
    const panel = screen.getByRole('region', { name: 'Review changes' });
    expect(panel).toHaveTextContent('Replace Spanish cue');
    expect(panel).toHaveTextContent(es);
    expect(panel).toHaveTextContent('Revisar al Mike');
    expect(panel).not.toHaveTextContent('English cue');
    expect(read().staff).toEqual(before);
    click('Apply changes');
    expect(current()?.install_options.iz_combo_climber_rule.custom_cue_en).toBe(en);
    click('Undo change');
    click('Return to base example');
    expect(screen.getByRole('region')).toHaveTextContent('Remove Spanish cue');
    click('Apply changes');
    expect(current()).toBeUndefined();
    click('Undo change');
    expect(current()).toEqual(before.filmPolicies?.['inside-zone']);
  });

  it('previews a cue erased indirectly by removing the back’s release', () => {
    const policy = setOption(starter('slant-flat', 0), 'sf_mfo_and_inside_help_rule', {
      selected: 'checkdown_to_rb', custom_cue_en: 'Find the back', custom_cue_es: 'Busca al corredor',
    });
    expect(read().saveBook(setFilmPolicy(read().staff, 'slant-flat', policy))).toBe(true);
    render(<FilmRules play={play} kind="slant-flat" expanded />);
    fireEvent.change(screen.getByLabelText('Call · Protection and back'), { target: { value: 'full_slide_no_rb_checkdown' } });
    expect(screen.getByRole('region')).toHaveTextContent('Busca al corredor');
    expect(read().staff.filmPolicies?.['slant-flat']).toEqual(policy);
    click('Apply changes');
    expect(read().staff.filmPolicies?.['slant-flat']?.install_options.sf_mfo_and_inside_help_rule).toEqual({ selected: null });
    click('Undo change');
    expect(read().staff.filmPolicies?.['slant-flat']).toEqual(policy);
  });

  it('invalidates stale previews and undo when another editor advances the rulebook', () => {
    render(<FilmRules play={play} expanded />);
    addCues();
    click('College Spread');
    act(() => {
      const book = read();
      expect(book.saveBook(setFilmPolicy(book.staff, 'lead', starter('lead', 0)))).toBe(true);
    });
    expect(screen.queryByRole('button', { name: 'Apply changes' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Undo change' })).toBeNull();
    expect(current()?.install_options.iz_combo_climber_rule.custom_cue_es).toBe(es);
    expect(read().staff.filmPolicies?.lead).toBeDefined();
  });

  it('drops pending work when the active account changes', () => {
    const { rerender } = render(<FilmRules play={play} expanded />);
    addCues();
    click('College Spread');
    rerender(<StaffAccount.Provider value="second"><FilmRules play={play} expanded /></StaffAccount.Provider>);
    expect(screen.queryByRole('region')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Undo change' })).toBeNull();
    expect(readInstall(play, 'second').staff.filmPolicies).toBeUndefined();
  });

  it('undoes a new exception by returning to inheritance and leaves the team alone', () => {
    const policy = starter('inside-zone', 0);
    expect(read().saveBook(setFilmPolicy(read().staff, 'inside-zone', policy))).toBe(true);
    const before = read().staff;
    function Drawing() {
      const [doc, edit] = React.useState(play);
      return <><FilmRules play={doc} edit={edit} expanded /><output>{doc.installPolicy?'Override':'Inherited'}</output></>;
    }
    render(<Drawing />);
    click(youth);
    expect(screen.getByText('Inherited')).toBeInTheDocument();
    click('Pro Style');
    click('Apply changes');
    expect(screen.getByText('Override')).toBeInTheDocument();
    click('Undo change');
    expect(screen.getByText('Inherited')).toBeInTheDocument();
    expect(read().staff).toEqual(before);
  });

  it.each([play, flipPlay(play)])('shows the install answer without authoring a DE-W call ($formation.strength)', drawing => {
    const edge = 'inside-zone-edge@1';
    const staff = setStaffDecision(read().staff, edge, 'unblocked-by-design');
    const policy = setOption(starter('inside-zone', 0), 'iz_backside_end_rule', { selected: null });
    expect(read().saveBook(setFilmPolicy(staff, 'inside-zone', policy))).toBe(true);
    render(<FilmRules play={drawing} expanded />);
    const before = read().staff;
    click(youth);
    expect(read().staff).toEqual(before);
    click('Backside end');
    expect(screen.getByLabelText('Call · Backside end')).toHaveValue('unblocked_by_design');
    expect(screen.getByText(/From the install answer/)).toBeInTheDocument();
    click('Back’s first landmark');
    fireEvent.change(screen.getByLabelText('Call · Back’s first landmark'), { target: { value: 'playside_a_gap' } });
    expect(current()?.install_options.iz_backside_end_rule.selected).toBeNull();
    expect(read().staff.decisions).toEqual(staff.decisions);
  });

  it('shows a movement conflict and preserves the explicit climber', () => {
    const drawing = setPlayVariation(play, 'inside-zone-strong-dt@1', 'playside-guard-to-mike');
    render(<FilmRules play={drawing} expanded />);
    click('College Spread');
    expect(screen.getByText(/Movement cannot decide the climb to MIKE/)).toBeInTheDocument();
    expect(screen.getByText(/Choose how the double team works/)).toBeInTheDocument();
    expect(drawing.staffOverrides?.choices['inside-zone-strong-dt@1']).toBe('playside-guard-to-mike');
  });

  it('does not use undo or a forged option to reintroduce a restricted live rush', () => {
    const kind = 'punt-block';
    const live = 'live_rush_and_block';
    const policy = setOption(starter(kind, 0), 'punt_unit_safety_mode', { selected: live });
    expect(read().saveBook(setFilmPolicy(read().staff, kind, policy))).toBe(true);
    render(<FilmRules play={play} kind={kind} expanded livePuntHold="Use protected punt" />);
    click('Competition format');
    const format = () => screen.getByLabelText('Call · Competition format');
    expect(format().querySelector('option[value="'+live+'"]')).toBeDisabled();
    fireEvent.change(format(), { target: { value: 'protected_no_rush_punt' } });
    expect(screen.queryByRole('button', { name: 'Undo change' })).toBeNull();
    fireEvent.change(format(), { target: { value: live } });
    expect(read().staff.filmPolicies?.[kind]?.install_options.punt_unit_safety_mode.selected).toBe('protected_no_rush_punt');
  });
});
