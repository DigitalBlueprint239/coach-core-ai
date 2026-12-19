import type {PlayDocV4} from './playDocumentV4';
import type {GapKind} from './gapIdentity';

// A separate staff-only call. Editing a library drawing or renaming it never
// opts it into a different blocking rule or opens a player lesson.
export function customRunKind(play:PlayDocV4):GapKind|undefined {
  switch(play?.concept?.id){
    case 'staff-gap-power@1':return 'power';
    case 'staff-gap-counter@1':return 'counter';
    case 'staff-gap-iso@1':return 'iso';
  }
}
export function isCustomRun(play:PlayDocV4){return customRunKind(play)!==undefined;}
