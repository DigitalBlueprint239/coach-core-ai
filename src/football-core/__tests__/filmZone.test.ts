// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { withFilmChoices } from '../filmInstall';
import { projectFilmZone, zoneLandmark, zoneLock } from '../filmZone';
import { resolveLivePlay } from '../livePlay';
import { withPerimeter } from '../perimeter';
import { FIELD_PROFILES, validatePlayDocV4 } from '../playDocumentV4';
import { flipPlay, setBall, setDefense } from '../playEditsV4';
import { ZONE_CLOCK } from '../runGame';
import { teachingMotion } from '../teachingMotion';
import { newZoneRehearsal, resolveRehearsal, setZoneRelease, zoneReview } from '../zoneRehearsal';

const base=()=>withPerimeter(newZoneRehearsal('test'));
const calls={
  iz_combo_climber_rule:'movement_triggered_hands_overtake',
  iz_rb_aiming_landmark:'crack_of_center',
  iz_backside_end_rule:'lock_emol_with_bst',
  iz_rpo_attachment_mode:'none_called_give',
};

describe('Inside Zone staff installs on the synthetic Over front',()=>{
  it('R004 overtake keeps the guard on the widening tackle, releases the center and locks the backside',()=>{
    const play=withFilmChoices(base(),calls);
    const before=JSON.stringify(play);
    const projected=projectFilmZone(play);
    expect(projected.releases).toEqual([{defenderId:'d2',playerId:'p3',partnerId:'p4',linebackerId:'d6'}]);
    expect(projectFilmZone(projected)).toBe(projected);
    expect(validatePlayDocV4(projected)).toEqual([]);
    expect(projected.assignments).toBe(play.assignments);
    expect(zoneReview(projected)?.issues).toEqual([]);
    const model=resolveRehearsal(projected);
    expect(model.jobs.p3).toMatchObject({target:'DT-S',secondTarget:'MIKE',replacementRoleId:'RG',replacementPlayerId:'p4'});
    expect(model.jobs.p4).toMatchObject({target:'DT-S',replacementRoleId:'C',replacementPlayerId:'p3'});
    expect(model.jobs.p1.target).toBe('DE-W');
    expect(model.jobs.p2.target).toBe('NT');
    expect(model.jobs.p7.detail).toMatch(/center.+WILL/);
    const snap=teachingMotion(projected,model,0,true);
    const engage=teachingMotion(projected,model,ZONE_CLOCK.combo,true);
    const end=teachingMotion(projected,model,ZONE_CLOCK.landmark,true);
    expect(engage.defense.d2.x).toBeGreaterThan(snap.defense.d2.x);
    expect(engage.contacts).toContainEqual(expect.objectContaining({offenseId:'p4',defenseId:'d2'}));
    expect(end.contacts).toContainEqual(expect.objectContaining({offenseId:'p3',defenseId:'d6'}));
    expect(end.contacts).toContainEqual(expect.objectContaining({offenseId:'p1',defenseId:'d4'}));
    expect(end.contacts.some(c=>c.defenseId==='d7')).toBe(false);
    expect(model.jobs.p6.detail).toMatch(/hand the ball/);
    expect(JSON.stringify(play)).toBe(before);
  });

  it('distinguishes named releases, free edge and manual overrides',()=>{
    const stock=base();
    const fixed=withFilmChoices(stock,{...calls,iz_combo_climber_rule:'fixed_named_climber',iz_backside_end_rule:'unblocked_by_design'});
    expect(projectFilmZone(fixed)).toBe(fixed);
    expect(zoneReview(fixed)?.combos.every(c=>!c.release)).toBe(true);
    const free=projectFilmZone(withFilmChoices(stock,{...calls,iz_backside_end_rule:'unblocked_by_design'}));
    expect(free.releases).toHaveLength(2);
    expect(zoneReview(free)?.jobs.p1.secondTarget).toBe('WILL');
    const override=setZoneRelease(stock,'d2','p4','d6');
    const manual=projectFilmZone(withFilmChoices(override,calls));
    expect(zoneReview(manual)?.jobs.p4.secondTarget).toBe('MIKE');
    expect(zoneReview(manual)?.jobs.p4.detail).not.toMatch(/widens/);
    const conflicting=setZoneRelease(stock,'d3','p1','d7');
    expect(zoneReview(withFilmChoices(conflicting,calls))?.paused).toBe(true);
    const weak=withFilmChoices(newZoneRehearsal('test','weak'),calls);
    expect(zoneLock(weak)).toBe(false);
    expect(projectFilmZone(weak)).toBe(weak);
  });

  it.each([
    ['crack_of_center',0,'center','center'],
    ['playside_a_gap',1.15,'right A gap','left A gap'],
    ['playside_guard_outside_hip',2.75,'right guard’s outside hip','left guard’s outside hip'],
  ] as const)('R012 landmark %s drives the mesh, the press and the live cue', (landmark,x,right,left)=>{
    const normal=withFilmChoices(base(),{...calls,iz_rb_aiming_landmark:landmark});
    for(const play of [normal,flipPlay(normal)]){
      const mirrored=play.formation.strength==='left';
      const name=mirrored?left:right;
      expect(zoneLandmark(play)).toBe(name);
      const rep=resolveLivePlay(play);
      expect(rep.finish?.reason).toContain(name);
      expect(rep.events.find(e=>e.label==='Press')?.detail).toContain(name);
      expect(rep.sample(ZONE_CLOCK.landmark).positions.p7.x).toBeCloseTo(mirrored?-x:x);
      expect(rep.sample(ZONE_CLOCK.handoff-.01).carrier).toBe('p6');
      expect(rep.sample(ZONE_CLOCK.handoff).carrier).toBe('p7');
      expect(rep.sample(rep.duration).carrier).toBe('p7');
      expect(rep.finish?.kind).toBe('run');
    }
  });

  it('keeps 22 players in bounds through the whistle across movement and lock calls, both hashes and mirrors',()=>{
    for(const edge of ['lock_emol_with_bst','unblocked_by_design']){
      for(const hash of ['left','right'] as const){
        for(const shell of ['cover-1','cover-2','cover-3','cover-4'] as const){
          const p=withFilmChoices(setBall(setDefense(base(),shell),hash),{...calls,iz_backside_end_rule:edge});
          for(const play of [p,flipPlay(p)]){
            const model=resolveLivePlay(play);
            const field=FIELD_PROFILES[play.fieldProfileId];
            const center=field.hashFromCenterYd*(play.ball.hash==='left'?1:-1);
            expect(model.finish?.whistle).toBeGreaterThan(ZONE_CLOCK.landmark);
            const start=model.sample(.4);
            const moving=new Set<string>();
            const first=teachingMotion(play,model,0,true);
            let widest=0;
            for(let t=0;t<model.duration+.05;t+=.05){
              const offense=model.sample(t).positions;
              const defense=teachingMotion(play,model,t,true).defense;
              const actors=[...Object.values(offense),...Object.values(defense)];
              if(actors.length!==22)throw Error('Incomplete frame at '+t);
              widest=Math.max(widest,...actors.map(at=>Math.abs(at.x-center)));
              for(const [id,at] of Object.entries({...offense,...defense})){
                const origin=start.positions[id]??first.defense[id];
                if(Math.hypot(origin.x-at.x,origin.y-at.y)>.1)moving.add(id);
              }
            }
            expect(widest).toBeLessThan(field.widthYd/2);
            expect(moving.size).toBe(22);
            expect(model.sample(.4)).toEqual(start);
          }
        }
      }
    }
  },15000);
});
