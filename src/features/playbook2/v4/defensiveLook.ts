import {callName} from '../../../football-core/callRules';
import {frontName} from '../../../football-core/defense';
import {teachingLibrary} from '../../../football-core/library';
import type {PlayDocV4} from '../../../football-core/playDocumentV4';

// Keep the personnel and the coverage together wherever a saved look is shown.
// Never guess a front from the number of deep defenders.
export function defensiveLook(play:PlayDocV4){
  const d=play.defense;
  if(!d)return 'No defense';
  const coverage=teachingLibrary().coverages.find(c=>c.id===d.coverageId)?.name;
  return [d.frontId?frontName(d.frontId):'Unspecified front',d.rotation?undefined:coverage,d.packageId?callName(d.packageId):d.rotation?coverage+' → Cover '+d.rotation.slice(-1):undefined].filter(Boolean).join(' · ');
}
