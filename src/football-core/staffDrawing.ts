import type {PlayDocV4} from './playDocumentV4';
import {isCustomRun} from './customRunIdentity';

export const staffDrawing=(p:PlayDocV4)=>p.concept?.id==='custom-pass@1'||isCustomRun(p);
