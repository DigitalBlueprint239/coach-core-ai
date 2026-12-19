import {useContext,useState,useSyncExternalStore} from 'react';
import {lessonLanguageKey,readStored,StaffAccount,subscribeStaff,writeStored} from './staffStorage';

const inactive=()=>()=>{};
// The preference affects teaching cues only. A staff walkthrough can preview
// either language without saving a team choice or editing a Staff Rulebook.
export function useLessonLanguage(teamId:string, readOnly:boolean, enabled=true){
  const account=useContext(StaffAccount);
  const key=lessonLanguageKey(account,teamId);
  const stored=useSyncExternalStore(enabled?subscribeStaff:inactive,()=>enabled?readStored(key):null,()=>null);
  const [preview,show]=useState<{key:string;es:boolean;stored:string|null;readOnly:boolean}>();
  const local=enabled&&preview?.key===key&&preview.stored===stored&&preview.readOnly===readOnly?preview:undefined;
  function language(es:boolean){
    if(!enabled)return;
    if(readOnly||!writeStored(key,es?'es':'en'))show({key,es,stored,readOnly});
    else show(undefined);
  }
  return {es:local?.es??(stored==='es'),language,readOnly,failed:!!local&&!readOnly,reset:()=>show(undefined)};
}

export type LessonLanguageChoice=ReturnType<typeof useLessonLanguage>;
