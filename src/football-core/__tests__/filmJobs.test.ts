// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { SPREAD_FORMATIONS } from '../content/formations.spread';
import { allFilmJobs } from '../filmJobs';
import { withFilmChoices } from '../filmInstall';
import { resolveLivePlay } from '../livePlay';
import { installPass, PASS_INSTALLS } from '../passInstall';
import { withPerimeter } from '../perimeter';
import { createPlayDocV4, type PlayDocV4 } from '../playDocumentV4';
import { flipPlay, setDefense } from '../playEditsV4';
import { setRotation, togglePressure } from '../pressure';
import { applyProtection } from '../protection';
import type { CoverageId } from '../types';
import { newZoneRehearsal, resolveRehearsal } from '../zoneRehearsal';

function pass(shell:CoverageId, call='slant-flat'){
  const set=PASS_INSTALLS.find(p=>p.id===call)!.formation;
  const formation=set==='trips'?'trips-right':set==='trey'?'trey-right':'doubles';
  const base=createPlayDocV4('staff',SPREAD_FORMATIONS.find(f=>f.id===formation)!);
  return applyProtection(installPass(setDefense(base,shell),call),{kind:'half-slide',side:'right'});
}
function jobs(play:PlayDocV4){
  const rep=resolveLivePlay(play);
  const assignments=allFilmJobs(play,rep);
  expect(assignments).toHaveLength(22);
  expect(new Set(assignments.map(a=>a.side+'-'+a.id)).size).toBe(22);
  expect(assignments.every(a=>a.first&&a.trigger&&a.next&&a.finish&&a.key&&a.job!=='Coach Choice Needed')).toBe(true);
  expect(assignments.filter(a=>a.side==='offense').every(a=>a.job===rep.jobs[a.id].title&&a.first===rep.jobs[a.id].detail)).toBe(true);
  if(rep.finish?.tacklerId){
    const id=rep.finish.tacklerId;
    expect(assignments.find(a=>a.side==='defense'&&a.id===id)?.finish).toMatch(/contact/);
  }
  return (label:string)=>assignments.find(a=>a.label===label)!;
}

describe('All 22 on the shared rehearsal clock',()=>{
  it.each(PASS_INSTALLS)('explains $name using the current man or zone assignment, including mirrors',call=>{
    if(call.formation==='trey'){
      for(const shell of ['cover-2','cover-3'] as const){
        const base=pass(shell,call.id);
        for(const p of [base,flipPlay(base)]){
          const role=jobs(p);
          expect(role('DE-W').job).toBe('Rush the passer');
          expect(role('MIKE').key).toBe('TE');
        }
      }
      return;
    }
    for(const p of [pass('cover-1',call.id),flipPlay(pass('cover-1',call.id))]){
      const man=jobs(p);
      expect(man('CB-S').job).toMatch(/^Match /);
      expect(man('DE-W').job).toBe('Rush the passer');
      const zone=jobs(setRotation(p,'cover-3'));
      expect(zone('CB-S').job).toBe('Outside third');
      expect(zone('SS').job).toBe('Flat defender');
      expect(zone('FS').job).toBe('Deep middle');
    }
  });
  it('replaces coverage with assigned pressure, preserves the priority of man keys and inside help',()=>{
    const man=jobs(pass('cover-1'));
    expect(man('WILL').job).toBe('Match H');
    expect(man('SS').job).toBe('Match Y');
    const blitz=jobs(togglePressure(pass('cover-3'),'d5'));
    expect(blitz('SAM').job).toBe('Called pressure');
    for(const shell of ['cover-2','cover-4'] as const){
      const play=withFilmChoices(pass(shell),{sf_mfo_and_inside_help_rule:'work_flat_or_checkdown'});
      const role=jobs(play)(shell==='cover-2'?'SAM':'SS');
      expect(role).toMatchObject({job:'Wall the slant',key:'Z'});
    }
  });
  it('matches releases, replacements and the free linebacker on the call the coach chose',()=>{
    const play=withFilmChoices(withPerimeter(newZoneRehearsal('demo')),{
      iz_combo_climber_rule:'movement_triggered_hands_overtake',iz_backside_end_rule:'lock_emol_with_bst',
      iz_rpo_attachment_mode:'none_called_give',iz_rb_aiming_landmark:'playside_a_gap',
    });
    for(const p of [play,flipPlay(play)]){
      const look=jobs(p);
      const guard=p.formation.strength==='right'?'RG':'LG';
      expect(look('DT-S').first).toMatch(/Widen/);
      expect(look('DE-W').job).toBe('Fight the block');
      expect(look('C').replacement).toBe(guard);
      expect(look(guard).replacement).toBe('C');
      expect(look('MIKE').key).toBe('C');
      expect(look('WILL').job).toBe('Free run fit');
      expect(look('RB').key).toMatch(/A gap/);
    }
  });
  it('does not invent a finish or an unseen assignment on a chalkboard',()=>{
    const play=newZoneRehearsal('demo');
    const list=allFilmJobs(play,resolveRehearsal(play));
    expect(list.find(a=>a.label==='H')?.job).toBe('Coach Choice Needed');
    expect(list.find(a=>a.label==='CB-W')?.job).toBe('Coach Choice Needed');
    expect(list.every(a=>a.finish.includes('teaching landmark'))).toBe(true);
  });
});
