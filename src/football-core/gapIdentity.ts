import type {PlayDocV4} from './playDocumentV4';
import type {Formation,OffenseRole} from './types';

export const gapCalls={
  counter:{id:'counter-gf@1',name:'Counter GF',source:'weak_right',formation:'Weak I',offset:-2},
  power:{id:'power-o@1',name:'Power O',source:'i_right',formation:'I Right',offset:0},
  iso:{id:'lead-iso@1',name:'Lead Iso',source:'strong_right',formation:'Strong I',offset:2},
} as const;
export type GapKind=keyof typeof gapCalls;
export const isGapId=(id?:string):id is GapKind=>!!id&&Object.hasOwn(gapCalls,id);
export function gapKind(play:PlayDocV4):GapKind|undefined{
  return (Object.keys(gapCalls) as GapKind[]).find(k=>gapCalls[k].id===play.concept?.id);
}

// One 21-personnel drawing shared by the play catalog and executable template.
export function gapFormation(kind:GapKind):Formation{
  const c=gapCalls[kind];
  const marks:[OffenseRole,number,number?][]=[
    ['LT',-4],['LG',-2],['C',0],['RG',2],['RT',4],['QB',0,-1.7],
    ['FB',c.offset,c.offset?-3.6:-3.8],['RB',0,-6.5],['X',-18],['Y',6],['Z',18,-1.6],
  ];
  return {id:c.source,name:c.formation,personnel:'21',strength:'right',levels:['youth','jv','varsity'],
    verification:{status:'draft',sources:[],note:'Staff example. Verify the installed front and gap assignments.'},
    players:marks.map(([role,x,y])=>({role,at:{x,y:y??-.5},onLine:y===undefined}))};
}
