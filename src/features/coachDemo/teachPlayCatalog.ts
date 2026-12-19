import {families,type FilmKind} from '../../football-core/filmInstall';
import {plays,searchPlays} from './catalog';

// The seven teaching examples behind "Teach a play". Titles come from the football-core
// families so the menu can never drift from Coach all 22. Every example stays
// "Draft — Coach Verify" until qualified staff review it. Opening an example is
// classroom use only. Sending a lesson to a player happens in Practice, through the
// recipient-named approval, never from this menu.
export const TEACH_STATUS='Draft — Coach Verify' as const;
export type TeachViewer='Coach'|'Coordinator'|'Assistant'|'Player'|'Parent';
export type TeachIntent='classroom';
export type TeachCapabilities={
  // Coach all 22 walkthrough for staff and a classroom screen.
  classroom:true;
  // A saved revision of this example can be prepared for a named player in Practice.
  publishable:boolean;
  publishNote:string;
};
export type TeachExample={
  kind:FilmKind;
  title:string;
  aliases:string[];
  unit:'Offense'|'Special teams';
  phase:'Run'|'Pass'|'Kick'|'Return';
  // Position groups whose jobs the walkthrough highlights first. Display only.
  focus:string[];
  capabilities:TeachCapabilities;
  status:typeof TEACH_STATUS;
};

const playable:TeachCapabilities={classroom:true,publishable:true,
  publishNote:'Can be sent to one named player from Practice after coach approval.'};
const classroom:TeachCapabilities={classroom:true,publishable:false,
  publishNote:'Unit walkthrough · classroom only. No player lesson path yet.'};
const example=(kind:FilmKind,aliases:string[],unit:TeachExample['unit'],phase:TeachExample['phase'],
  focus:string[],capabilities:TeachCapabilities):TeachExample=>
  ({kind,title:families[kind],aliases,unit,phase,focus,capabilities,status:TEACH_STATUS});

// Aliases are deliberately conservative. Related but different plays (Duo, Counter Trey,
// Power Pass, Dragon Over, punt shield protection) are not aliases of these examples.
export const teachExamples:readonly TeachExample[]=[
  example('inside-zone',['IZ','zone','inside zone run'],'Offense','Run',['RB','OL','QB'],playable),
  example('slant-flat',['slant','flat','quick slant'],'Offense','Pass',['WR','RB','QB'],playable),
  example('counter',['counter gf','guard fullback counter'],'Offense','Run',['RB','OL'],playable),
  example('lead',['iso','lead iso','isolation'],'Offense','Run',['FB','RB','OL'],playable),
  example('power',['power o','gap power'],'Offense','Run',['OL','FB','RB'],playable),
  example('punt-coverage',['punt cover','punt team','cover the punt'],'Special teams','Kick',['Gunners','Punter'],classroom),
  example('punt-block',['punt rush','block the punt','punt return block'],'Special teams','Return',['Rushers','Returner'],classroom),
];

export const normalizeQuery=(q:string)=>q.toLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9]+/g,' ').trim();
// These are shortcuts into the existing V4 playbook, separate
// from FilmBoard classroom examples. Each opens an editable base play.
// Practice still checks the actual front, hash and coach decisions.
// A classroom example and its editable Playbook play have different
// identifiers. Use the actual play id for every handoff, including Lead Iso.
const rehearsalIds:Partial<Record<FilmKind,string>>={
  'inside-zone':'inside-zone@1','slant-flat':'slant-flat',
  counter:'counter',power:'power',lead:'iso',
};
export function teachingRehearsal(kind:FilmKind) {
  const id=rehearsalIds[kind];
  return id?plays.find(p=>p.id===id):undefined;
}

const passCues:Record<string,string>={
  smash:'High or low on the corner',
  'curl-flat':'Curl inside the flat defender',
  mesh:'Two crossers at different depths',
  'four-verticals':'Seams and outside releases',
  flood:'Three levels to one side',
  stick:'Inside stop and quick flat',
  scissors:'Post and corner exchange lanes',
  'double-post':'Two posts at different depths',
  'dragon-over':'Tight end over the ball, then slant or flat',
  'concept-dagger':'Seam clears space for the deep dig',
};
const passes=plays.filter(p=>Object.hasOwn(passCues,p.id)).map(p=>({
  id:p.id,title:p.name,aliases:p.aliases,cue:passCues[p.id],
}));
export function searchPassRehearsals(query:string){
  const terms=normalizeQuery(query).split(' ').filter(Boolean);
  return passes.filter(p=>[p.title,...p.aliases].some(phrase=>{
    const words=normalizeQuery(phrase).split(' ');
    return terms.every(term=>words.some(word=>word.startsWith(term)));
  }));
}

const vocabulary=(e:TeachExample)=>[e.title,e.kind,...e.aliases].map(normalizeQuery);

// Every typed word must begin a word of the same title or alias. "punt" matches both
// punt examples, "punt block" only one, and "power pass" none, because no Power
// alias contains "pass".
export function searchTeachExamples(query=''):TeachExample[]{
  const terms=normalizeQuery(query).split(' ').filter(Boolean);
  if(!terms.length)return [...teachExamples];
  return teachExamples.filter(e=>vocabulary(e).some(phrase=>{
    const words=phrase.split(' ');
    return terms.every(term=>words.some(word=>word.startsWith(term)));
  }));
}

// When a search finds no teaching example, say whether the Playbook has a play by
// that name so the coach is not left guessing, without presenting it as an example.
export function playbookHint(query:string):{message:string;playbook:string[]}|undefined{
  if(!normalizeQuery(query)||searchTeachExamples(query).length)return undefined;
  const playbook=searchPlays(query).map(p=>p.name).slice(0,3);
  const named=query.trim();
  return {playbook,message:playbook.length
    ?named+' is not one of the seven teaching examples. Open it from the Playbook: '+playbook.join(', ')+'.'
    :named+' is not one of the seven teaching examples.'};
}

const verbs:Partial<Record<TeachViewer,string>>={Coach:'Teach',Coordinator:'Propose',Assistant:'Walk through'};
// Players and families never browse unreviewed examples.
export function labelFor(e:TeachExample,viewer:TeachViewer):string|undefined{
  const verb=verbs[viewer];
  return verb&&verb+' '+e.title;
}
