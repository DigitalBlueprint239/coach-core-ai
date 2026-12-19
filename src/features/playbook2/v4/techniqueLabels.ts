import {dlTechniques, type TechniqueStyle} from '../../../football-core/dlTechniques';
import type {PlayDocV4} from '../../../football-core/playDocumentV4';
import type {StaffRulebook} from '../../../football-core/staffRulebook';
import {terminologyFor} from '../../../football-core/terminology';

export function shortTechniqueCode(code:string):string {
  return code === 'Wide 9' ? 'W9' : code;
}

/** Stable IDs connect the marker to its original alignment even during a stunt. */
export function techniqueLabels(play:PlayDocV4, style:TechniqueStyle, staff?:StaffRulebook, season?:string) {
  const names = staff && season ? terminologyFor(staff, season, 'defense') : undefined;
  return new Map(dlTechniques(play,style).map(t => {
    const alias = names?.[t.role];
    const role = alias && alias !== t.role ? alias + ' (' + t.role + ')' : t.role;
    const short = shortTechniqueCode(t.code);
    const name = [role, t.ambiguous ? undefined : t.code + ' technique', t.description].filter(Boolean).join(' · ');
    return [t.id, {code:t.code, short, name}] as const;
  }));
}
