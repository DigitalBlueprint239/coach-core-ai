// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {BILINGUAL_REVIEW_MARKER,type FilmRoleRow} from '../../../../football-core/filmBilingual';
import {activeChoices,families,starter,type FilmKind} from '../../../../football-core/filmInstall';
import {allFilmJobs} from '../../../../football-core/filmJobs';
import {filmUnit} from '../../../../football-core/filmUnits';
import {resolveStaffPlay} from '../../../../football-core/installCheck';
import {resolveLivePlay} from '../../../../football-core/livePlay';
import {plays} from '../../../coachDemo/catalog';
import {practicePlay} from '../../../coachDemo/rehearsal';
import {lessonText} from '../filmLessonLanguage';

function scenario(kind:FilmKind,index:number,mirror:boolean){
  const policy=starter(kind,index);
  if(kind==='inside-zone'||kind==='slant-flat'){
    const id=kind==='inside-zone'?'inside-zone@1':kind;
    const base=practicePlay(plays.find(c=>c.id===id)!,mirror)!;
    const play=resolveStaffPlay({...base,installPolicy:policy});
    return allFilmJobs(play,resolveLivePlay(play));
  }
  return filmUnit(kind,{...activeChoices(policy),jurisdictionId:'nfhs-11@2026',
    punt_unit_safety_mode:'live_rush_and_block'},mirror,true).roles;
}

describe('Draft language for the actual assignment',()=>{
  it.each(Object.keys(families) as FilmKind[])('keeps identity and translates all 22 %s jobs in every preset and orientation',kind=>{
    for(const mirror of [false,true])for(const index of [0,1,2]){
      const rows=scenario(kind,index,mirror);
      expect(rows).toHaveLength(22);
      for(const row of rows){
        const original=structuredClone(row);
        const es=lessonText(row,kind,true);
        expect(es.qualifiedId).toBe(row.side+'/'+row.id);
        expect(es.scriptId).toBe(kind+'@2');
        expect(es.reviewMarker).toBe(BILINGUAL_REVIEW_MARKER.es);
        expect(es.incomplete,kind+' '+index+' '+row.label).toBe(false);
        expect([es.job,es.key,es.first,es.trigger,es.next,es.finish].join(' ')).not.toMatch(
          /revisar traducción|pendiente de revisión|\b(?:the|check|covered|closes|quick|release|shoulder|inside|tight press)\b/i);
        expect(row).toEqual(original);
      }
    }
  });
  const qb=scenario('slant-flat',0,false).find(r=>r.label==='QB')!;
  const spanish=(change:Partial<FilmRoleRow>)=>lessonText({...qb,...change},'slant-flat',true);

  it('retains both inside defenders, the changed outlet and the exact target',()=>{
    const cue=spanish({
      first:'Plant and throw in rhythm without a hitch. Key SAM, then check MIKE and SS inside. If the slant closes, reset to the opposite pair.',
      next:'Key SAM. Check MIKE and SS inside. The slant window is closed. Reset to the weak Lion pair. · H Lion · quick slant',
    });
    expect(cue.first).toMatch(/SAM.*MIKE.*SS.*pareja del lado opuesto/);
    expect(cue.next).toMatch(/SAM.*MIKE.*SS.*H Lion · slant rápido/);
    expect(cue.incomplete).toBe(false);
  });

  it('distinguishes release, protection and a named exchange',()=>{
    const exit=spanish({next:'Key CB-S. The back is clear of protection. · RB Free release'});
    expect(exit.next).toContain('RB Salida libre');
    const edge=spanish({first:'Take the edge opposite the slide. Confirm the matchup with the end.',replacement:'O-LG'});
    expect(edge.first).toContain('borde opuesto al deslizamiento');
    expect(edge.replacement).toBe('O-LG');
    expect(edge.incomplete).toBe(false);
    const point=spanish({job:'Read · MIKE',first:'Take the point if he comes. If he drops, help inside.'});
    expect(point.job).toBe('Lee a MIKE');
    expect(point.first).toMatch(/carga.*ayuda por dentro/);
  });

  it('keeps English intact and never reveals partial translations or unrecognized exchanges',()=>{
    const row={...qb,first:'Set the back foot and get ready to throw. Choose a new route.',
      next:'Key SS. The slant has space. · H Surprise route',replacement:'Hand off the unrecognized exchange.'};
    expect(lessonText(row,'slant-flat',false)).toMatchObject({...row,incomplete:false});
    const es=spanish(row);
    expect(es.incomplete).toBe(true);
    for(const field of [es.first,es.next,es.replacement])expect(field).toBe('Traducción pendiente de revisión.');
  });
});
