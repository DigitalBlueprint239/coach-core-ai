// The identifiers match the AG design catalog. Each entry here has an authored
// fit, rush count and coverage. A front and its shell are separate choices.
export const liveFronts = [
  {id:'43-over', name:'4-3 Over', summary:'Four down, three linebackers. Strong 3-technique and a weak shade.'},
  {id:'nickel-425', name:'4-2-5 Nickel', summary:'Four down, two linebackers. Nickel aligns between the tackle and the second receiver.'},
  {id:'34-base', name:'3-4 Odd', summary:'Head-up nose and two ends. JACK is the fourth rusher off the weak edge.'},
  {id:'youth-53', name:'5-3 Youth', summary:'Five down with a head-up nose. Three linebackers underneath and three deep.'},
  {id:'goal-line-62', name:'6-2 Youth', summary:'Six down with two A-gap guards. Two linebackers underneath and three deep.'},
] as const;
export type FrontId=typeof liveFronts[number]['id'];
export const isLiveFront=(id?:string):id is FrontId=>liveFronts.some(item=>item.id===id);
export const frontName=(id?:string)=>liveFronts.find(item=>item.id===id)?.name??'Unrecognized front';
export function supportsFrontCoverage(id:string|undefined, coverage?:string):boolean{
  if(!isLiveFront(id)||!coverage||!/^cover-[0-4]$/.test(coverage))return false;
  if(id==='43-over'||coverage==='cover-3')return true;
  return (id==='nickel-425'||id==='34-base')&&(coverage==='cover-2'||coverage==='cover-4');
}
