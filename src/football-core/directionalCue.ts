import type {PlayDocV4} from './playDocumentV4';

// Match words and the four OL labels changed by flipPlay. A player may
// mix languages in either field. Never infer a direction from play names,
// generated assignments, alignment labels or coach notes.
const direction=/(?:^|[^\p{L}\p{N}])(?:left|right(?!\s+(?:away|now)\b)|(?:left|right)wards?|[lr][gt]|(?:izquierd|derech)[ao]s?|izq(?:d[ao])?|der|dch[ao])(?![\p{L}\p{N}])/iu;

/** Return a reminder only for affected player cues. Mirroring never rewrites the coach's text. */
export function directionalCueWarning(play:PlayDocV4):string|undefined {
  let count=0,english=false,spanish=false;
  for(const cue of play.coachingCues??[]){
    const en=direction.test(cue.en??'');
    const es=direction.test(cue.es??'');
    if(!en&&!es)continue;
    count++;
    english ||= en;
    spanish ||= es;
  }
  if(!count)return;
  const languages=english&&spanish?'English and Spanish':english?'English':'Spanish';
  return 'Mirroring keeps your wording. Check left/right in '+count+' position '+(count===1?'cue':'cues')+
    ' ('+languages+') under “Coach a position”.';
}
