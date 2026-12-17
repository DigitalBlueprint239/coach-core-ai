import {useSyncExternalStore} from 'react';

const query='(max-width: 900px)';
function subscribe(update:()=>void){
  const media=window.matchMedia(query);
  media.addEventListener('change',update);
  return ()=>media.removeEventListener('change',update);
}
// Keep swipe and Tab order in sync with the visible order of the two columns.
export function useCompact(){
  return useSyncExternalStore(subscribe,()=>window.matchMedia(query).matches,()=>false);
}
