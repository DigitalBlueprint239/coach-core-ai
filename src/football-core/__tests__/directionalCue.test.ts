// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {SPREAD_FORMATIONS} from '../content/formations.spread';
import {directionalCueWarning} from '../directionalCue';
import {createPlayDocV4,duplicatePlayDocV4,roleCue,setRoleCue} from '../playDocumentV4';
import {flipPlay,setDefense} from '../playEditsV4';

const trips=SPREAD_FORMATIONS.find(f=>f.id==='trips-right')!;
const base=setDefense(createPlayDocV4('test',trips,'Right trips'),'cover-3');
const lg=base.players.find(p=>p.role==='LG')!;
const safety=base.defense!.defenders.find(p=>p.role==='SS')!;

describe('directional position cues on a mirrored play',()=>{
  it('ignores play metadata, generated direction labels, neutral words and cleared cues',()=>{
    const play={...base,notes:'Show the left hash.',tags:['RG','derecha']};
    expect(directionalCueWarning(play)).toBeUndefined();
    const neutral=setRoleCue(play,'offense',lg.id,'en','Stand upright. Find the bright jersey right away.');
    expect(directionalCueWarning(setRoleCue(neutral,'defense',safety.id,'es','Mantén el hombro libre.'))).toBeUndefined();
    const changed=setRoleCue(neutral,'offense',lg.id,'en','Pull left.');
    expect(directionalCueWarning(setRoleCue(changed,'offense',lg.id,'en',''))).toBeUndefined();
  });
  it.each(['LEFT!','right-hand','leftward','Move rightwards.','LG/RT','LT','RG'])(
    'detects English directions and line labels in %s',cue=>{
      expect(directionalCueWarning(setRoleCue(base,'offense',lg.id,'en',cue))).toContain('1 position cue (English)');
    });
  it.each(['¡Cierra a la DERECHA!','Pie izquierdo','Mano izquierda','Hombro derecho','Izq.','Der.','Dcha.'])(
    'detects Spanish defensive cues in %s',cue=>{
      expect(directionalCueWarning(setRoleCue(base,'defense',safety.id,'es',cue))).toContain('1 position cue (Spanish)');
    });
  it('counts each player once, preserves both languages and does not expose the cue text',()=>{
    const english=setRoleCue(base,'offense',lg.id,'en','Pull right to the edge.');
    const both=setRoleCue(english,'offense',lg.id,'es','Sal hacia la derecha.');
    expect(directionalCueWarning(both)).toContain('1 position cue (English and Spanish)');
    const play=setRoleCue(both,'defense',safety.id,'es','Vigila el lado izquierdo.');
    const before=structuredClone(play);
    const warning=directionalCueWarning(play)!;
    expect(warning).toContain('2 position cues (English and Spanish)');
    expect(warning).not.toMatch(/Pull|Sal hacia|Vigila/);
    const mirrored=flipPlay(play);
    const copy=duplicatePlayDocV4(mirrored,'test-1','Mirrored copy');
    for(const result of [mirrored,copy]){
      expect(result.players.find(p=>p.id===lg.id)).toMatchObject({role:'RG',at:{x:-lg.at.x}});
      expect(result.defense!.defenders.find(p=>p.id===safety.id)?.at.x).toBe(-safety.at.x);
      expect(roleCue(result,'offense',lg.id)).toEqual(roleCue(play,'offense',lg.id));
      expect(roleCue(result,'defense',safety.id)).toEqual(roleCue(play,'defense',safety.id));
      expect(directionalCueWarning(result)).toBe(warning);
    }
    expect(flipPlay(mirrored).coachingCues).toEqual(play.coachingCues);
    expect(play).toEqual(before);
  });
});
