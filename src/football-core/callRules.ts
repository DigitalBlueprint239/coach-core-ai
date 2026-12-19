// Staff examples for a single snap. Store the call and explicit pre/post-snap
// fields together. A loader must never repair or guess the missing half.
import type {PlayDocV4} from './playDocumentV4';
import type {CoverageId} from './types';
import {isLiveFront,supportsFrontCoverage} from './content/fronts';

export const defensiveCalls=[
  {id:'mike-fire',name:'MIKE fire',group:'Pressure'},
  {id:'will-fire',name:'WILL fire',group:'Pressure'},
  {id:'tex',name:'T–E twist',group:'Line games'},
  {id:'et',name:'E–T twist',group:'Line games'},
  {id:'roll-3',name:'Show 2 → Cover 3',group:'Disguise'},
  {id:'roll-2',name:'Show 3 → Cover 2',group:'Disguise'},
  {id:'man-free',name:'Show 3 → Man free',group:'Disguise'},
] as const;
type Pressure='mike-fire'|'will-fire'|'double-fire';
type Game='tex'|'et';
type Disguise='roll-3'|'roll-2'|'man-free';
export type CallParts={pressure?:Pressure;game?:Game;opposite?:Game;disguise?:Disguise};
type Games=Game|`${Game}+opp-${Game}`;
type Rush=Pressure|Games|`${Pressure}+${Games}`;
export type PackageId=Rush|Disguise|`${Rush}+${Disguise}`;

// Single calls retain their original IDs. Accept exactly one canonical
// serialization per combination so an import can't reorder or repeat tags.
export function composeCall({pressure,game,opposite,disguise}:CallParts):PackageId|undefined{
  if(opposite&&!game)return;
  return ([pressure,game,opposite&&'opp-'+opposite,disguise].filter(Boolean).join('+')||undefined) as PackageId|undefined;
}
const catalog=new Map<string,Readonly<CallParts>>();
for(const pressure of [undefined,'mike-fire','will-fire','double-fire'] as const)
  for(const game of [undefined,'tex','et'] as const)
    for(const opposite of [undefined,'tex','et'] as const){
      if(opposite&&!game)continue;
      for(const disguise of [undefined,'roll-3','roll-2','man-free'] as const){
        const id=composeCall({pressure,game,opposite,disguise});
        if(id)catalog.set(id,Object.freeze({pressure,game,opposite,disguise}));
      }
    }
export const allCalls=Array.from(catalog.keys()) as PackageId[];
export function isCall(id:unknown):id is PackageId{return typeof id==='string'&&catalog.has(id);}
export function callParts(id?:string):Readonly<CallParts>{return catalog.get(id??'')??{};}
export function callName(id?:string){
  if(!id)return 'Base';
  if(!isCall(id))return 'Unknown call';
  return id.split('+').map(key=>{
    if(key==='double-fire')return 'MIKE + WILL fire';
    if(key.startsWith('opp-'))return 'opposite '+(key==='opp-tex'?'T–E':'E–T');
    return defensiveCalls.find(c=>c.id===key)!.name;
  }).join(' + ');
}
export function isGame(id?:string){return !!callParts(id).game;}
export function supportsCall(play:PlayDocV4,id:string){
  const front=play.defense?.frontId;
  if(!isLiveFront(front)||!isCall(id))return false;
  const run=play.concept?.id==='inside-zone@1'&&play.concept.family==='run';
  if(!run&&play.concept?.family!=='pass'&&!play.install&&!play.protection)return false;
  const {pressure,opposite,disguise}=callParts(id);
  if((opposite||pressure==='double-fire')&&(front==='goal-line-62'||front==='youth-53'))return false;
  if(disguise&&(run||front==='goal-line-62'||front==='youth-53'))return false;
  if(pressure&&(front==='goal-line-62'||(front==='youth-53'&&pressure!=='mike-fire')))return false;
  return true;
}
export function gamePlayers(play:PlayDocV4){
  const odd=play.defense?.frontId==='34-base';
  const inner=odd?'DE-W':'DT-S',outer=odd?'JACK':'DE-S';
  return callParts(play.defense?.packageId).game==='et'?{first:outer,loop:inner}:{first:inner,loop:outer};
}
// Name each pair by role. The first game is weak on Odd and strong
// on the four-down fronts. Mirroring the offense mirrors those tracks.
export function gamePairs(play:PlayDocV4){
  const {game,opposite}=callParts(play.defense?.packageId);
  const pairs:{first:string;loop:string;game:Game}[]=[];
  if(game)pairs.push({...gamePlayers(play),game});
  if(opposite){
    const outside=play.defense?.frontId==='34-base'?'DE-S':'DE-W';
    pairs.push(opposite==='tex'?{first:'NT',loop:outside,game:opposite}:{first:outside,loop:'NT',game:opposite});
  }
  return pairs;
}
export function fireGap(frontId:string|undefined,id?:string){
  return callParts(id).pressure==='mike-fire'?'strong A':frontId==='34-base'?'weak A':'weak B';
}
export function fireRoles(id?:string):('MIKE'|'WILL')[]{
  const {pressure}=callParts(id);
  return pressure==='double-fire'?['MIKE','WILL']:pressure==='mike-fire'?['MIKE']:pressure==='will-fire'?['WILL']:[];
}
// The extra game crosses an off-ball rusher's gap. His second step
// follows the crossing linemen instead of running through the loop.
export function trailingBlitz(play:PlayDocV4){
  const id=play.defense?.packageId;
  if(!callParts(id).opposite)return;
  const role=play.defense?.frontId==='34-base'?'MIKE':'WILL';
  return fireRoles(id).includes(role)?role:undefined;
}
export function callFocus(play:PlayDocV4){
  const id=play.defense?.packageId;
  const {disguise}=callParts(id);
  return [...gamePairs(play).flatMap(pair=>[pair.first,pair.loop]),...fireRoles(id),...(disguise?['FS','SS']:[])];
}
export function callCues(play:PlayDocV4){
  const id=play.defense?.packageId;
  const {disguise}=callParts(id),rush=fireRoles(id),front=play.defense?.frontId;
  const run=play.concept?.family==='run';
  const both=rush.length===2;
  const trail=trailingBlitz(play);
  const charge=rush.map(who=>{
    const gap=fireGap(front,who==='MIKE'?'mike-fire':'will-fire');
    return who===trail?who+' waits for the wrap, then fills '+gap+'.':who+' attacks the '+gap+' gap.';
  }).join(' ');
  const count=both||front==='youth-53'?
    disguise==='roll-2'?'Six rush, three underneath and two deep.':
    disguise==='man-free'?'Six rush. Four match the receivers, one protects the post. No low helper.':
    'Six rush, two underneath and three deep.':
    disguise==='roll-2'?'Five rush, four underneath and two deep.':
    disguise==='man-free'?'Five rush, four match, one low helper and one deep safety.':'Five rush, three underneath and three deep.';
  const pressure=!charge?'':charge+' '+(run?'Check the free defender. The handoff stays called.':count);
  const pairs=gamePairs(play);
  const exchange=!pairs.length?'':pairs.map(({first,loop,game})=>first+' goes first. '+loop+' wraps '+(game==='tex'?'inside':'outside')+'.').join(' ')+
    (run?' Check the new run fits.':pairs.length===2?' Watch both exchanges together.':' Watch the blockers exchange rushers.');
  const turn=disguise==='roll-2'?'Start with one high safety. Both corners take the flats and the safeties split the deep field.':
    disguise==='roll-3'?(front==='43-over'&&!both?
    'Show two high. SS rotates down strong and FS takes the deep middle.':
    'Show two high. FS rotates down weak and SS takes the deep middle.'):
    disguise==='man-free'?'Start in Cover 3. Match releases in man coverage with a free safety over the top.':'';
  return {Pressure:pressure,Exchange:exchange,Rotation:turn};
}
export function packageHint(play:PlayDocV4){
  return Object.values(callCues(play)).filter(Boolean).join(' ');
}
export function startingShell(play:PlayDocV4,id:PackageId):CoverageId{
  const cover=play.defense?.coverageId;
  const {pressure,game,disguise}=callParts(id);
  if(game&&!pressure&&!disguise&&play.concept?.family!=='run'&&(cover==='cover-2'||cover==='cover-4')&&supportsFrontCoverage(play.defense?.frontId,cover))return cover;
  return disguise==='roll-3'?'cover-2':'cover-3';
}
export function rotation(id:PackageId):CoverageId|undefined{
  const {disguise}=callParts(id);
  return disguise==='roll-2'?'cover-2':disguise==='roll-3'?'cover-3':disguise==='man-free'?'cover-1':undefined;
}
export function defensiveCallIssue(play:PlayDocV4):string|undefined{
  const d=play.defense,id=d?.packageId;
  if(!d||id===undefined)return;
  if(!isCall(id)||!supportsCall(play,id))return 'Choose a defensive call supported by this front and play.';
  const roles=fireRoles(id);
  const ids=roles.map(role=>d.defenders.find(x=>x.role===role)?.id);
  const actors=callFocus(play);
  if(d.coverageId!==startingShell(play,id)||d.rotation!==rotation(id)||
    new Set(actors).size!==actors.length||actors.some(role=>d.defenders.filter(x=>x.role===role).length!==1)||
    (ids.length?(d.pressureIds?.length!==ids.length||ids.some((expected,i)=>!expected||d.pressureIds?.[i]!==expected)):d.pressureIds!==undefined))
    return 'The rush or coverage does not match this call. Select the defensive call again.';
  if(play.hot||play.installPolicy||play.releases?.length||
    Object.keys(play.staffOverrides?.choices??{}).some(k=>k.startsWith('inside-zone-')))
    return 'Clear the prior hot answer, film choices and releases before installing a defensive call.';
  if(play.concept?.family!=='run'&&play.protection?.kind==='big-on-big')
    return 'Select six-man half slide or full slide before using this defensive call.';
}
