import { coachingSources } from '../../football-core/knowledge';
import { templatePoints } from '../../football-core/playEditsV4';
import type { RouteId } from '../../football-core/types';
import { formations } from './catalogFormations';
import type { Play } from './catalog';

const us='https://blogs.usafootball.com/blog/';
const youth='https://youthfootballonline.com/';
const school='https://scoutingacademy.com/itp-glossary-';
const clinics='https://www.glazierclinics.com/football-coach-resources/';
const source={
  ...Object.fromEntries(coachingSources.map(s=>[s.id,s.url])),
  spacing:us+'7510/detailing-the-spacing-concept',
  hank:us+'7736/teaching-the-quarterback-to-read-hank',
  ninetysix:us+'7019/learn-how-west-virginia-utilized-the-air-raid-concept-known-as-96',
  memphis:us+'5691/consider-using-these-plays-from-the-university-of-memphis-passing-game',
  scissors:us+'5054/how-nfl-teams-are-using-the-scissors-concept',
  load:us+'7594/how-andy-reid-is-stressing-defenses-with-a-4-strong-passing-concept',
  spot:us+'7279/here',
  yankee:us+'6266/how-to-create-explosive-passing-plays-with-the-yankee-concept',
  screens:us+'4577/why-screen-plays-can-work-so-well-in-the-nfl',
  rpoHeavy:us+'7248/learn-how-nfl-teams-utilize-rpo-s-from-heavier-personnel-groupings',
  short:us+'7300/coaches-notes-preview-adding-the-shallow-concept-to-your-passing-game',
  mill:school+'mills-concept/', ncaa:school+'ncaa-concept/', dagger:school+'dagger-concept/',
  shallow:school+'drive-concept/', trey:school+'counter-trey/',
  wing:us+'6633/reflections-from-a-wing-t-guru-part-1',
  zoneRead:us+'7029/learn-how-the-cincinnati-bearcats-compliment-the-inside-zone-play',
  diamond:us+'6204/check-out-how-north-dakota-state-s-diamond-power-read-has-contributed-to-the-bison-s-success',
  rocket:us+'7081/defeating-the-blitz-with-the-flexbone-rocket-toss-sweep',
  bone:us+'3597/the-philosophy-behind-the-flexbone-offense',
  power:clinics+'building-blocks-pro-gun-spread-power-read-option',
  midline:clinics+'building-blocks-pro-gun-spread-midline-option',
  speed:clinics+'running-a-successful-speed-option',
  pull:clinics+'dominate-outside-zone-run-game-with-pin-and-pull',
  series:youth+'offense/free-play-series-offense/',
  i:youth+'i-formation-offense-coaching-guide-for-youth-football/',
  jet:youth+'jet-series-out-of-11-personnel-3-play-series/',
  wish:youth+'shop/wishbone-offense-playbook-for-youth-football/',
  tank:youth+'beast-formation-offense-plays-playbooks-and-installation/',
  t:youth+'shop/t-formation-offense-clinic/',
} as Record<string,string>;

// Named routes reuse the existing V4 library. Custom arrays are absolute (x,y)
// waypoints in yards for concept-specific movement. Only the key paths are
// shown. Multiple tracks may be complementary fakes, pulls or option branches.
type Track = RouteId | [RouteId,number] | [number,number][];
function study(id:string,name:string,formationId:string,family:string,summary:string,
  refs:string, tracks:Record<string,Track>, ...aliases:string[]):Play {
  const formation=formations.find(f=>f.id===formationId)!;
  const routes=Object.entries(tracks).map(([role,track])=>{
    const {x,y}=formation.players.find(p=>p.role===role)!;
    const points=[{x,y}];
    if(typeof track!=='string' && Array.isArray(track[0])) {
      for(const [u,v] of track as [number,number][]) points.push({x:u,y:v});
    }else{
      const [key,depth]=typeof track==='string'?[track]:track as [RouteId,number];
      for(const pt of templatePoints(key,x<0?'left':'right',depth)) points.push({x:x+pt.x,y:y+pt.y});
    }
    return {role,points};
  });
  return {id,name,formationId,family,summary,sources:refs.split(' ').map(key=>source[key]),routes,aliases};
}
const pass='Pass', run='Run', fake='Play action', opt='Option', rpo='RPO', screen='Screen';
const wing='off-uc-wing-t', spread='doubles', trips='trips-right', pistol='pistol_right';
const bunch='gun_bunch_right', stack='gun_stack_right', split='pro_gun_right', flex='off-uc-flexbone';
const heavy='off-sg-heavy', snug='off-sb-deuce-close', twins='off-sb-big-twins';
const jet:[number,number][]=[[-1,-3.5],[0,-3.9],[7,-3.1],[12,0],[14,6]];
export const additions:Play[]=[
  study('snag','Snag',bunch,pass,'Build a triangle to the right. Follow the corner above the spot and the quick flat underneath.','spot',
    {Z:'snag',Y:'corner',H:[[12,-.7],[18,1]],X:'hitch'},'spot','triangle'),
  study('spacing','Bunch Spacing',bunch,pass,'Z widens with the speed out. Y sits over the ball and H settles between the two. Check the weak pair before the snap.','spacing',
    {Z:['out',8],Y:[[7,2],[0,6]],H:[[7,1],[9,6],[8,6]],X:'snag',RB:[[-9,-2],[-17,1]]},'Omaha'),
  study('hank','Hank','trey-right',pass,'Find the tight end sitting over the ball. Check how the two hooks and two fast flats stretch underneath coverage.','hank',
    {TE:[[3,3],[0,7]],X:'curl',Z:'curl',H:'flat',RB:[[-9,-2],[-19,1]]},'over the ball'),
  study('air-96','Air Raid 96','empty',pass,'Compare three curls at different widths. The two shoot routes pull underneath defenders toward each sideline.','ninetysix',
    {X:['curl',14],Z:['curl',11],RB:[[10,2],[8,10],[7,9]],H:'arrow',Y:'arrow'},'all curl'),
  study('concept-dagger','Dagger',spread,pass,'Y takes the seam. Z cuts into the space underneath it while H crosses shallow from the far side.','dagger',
    {Z:['dig',16],Y:'seam',H:['drag',5],X:'go'}),
  study('concept-levels','Levels',stack,pass,'Compare the two in-breakers. The point player Y works deeper while Z breaks underneath from the stack.','short shallow',
    {Y:['dig',13],Z:['dig',7],X:'go',H:'out'}),
  study('concept-double-slant','Double Slants','off-pistol-doubles',pass,'The inside receiver breaks first. Compare the next window for the wider slant.','rpoHeavy',
    {Z:['slant',8],Y:['slant',5],X:['slant',8],H:['slant',5]},'double slant'),
  study('drive','Drive','off-sg-ace-2x2',pass,'From the same side, Z runs shallow and Y bends underneath the safeties. Compare the linebacker’s depth.','shallow',
    {Z:['drag',5],Y:['dig',13],X:'go',H:'out'}),
  study('shallow-cross','Shallow Cross','off-pistol-doubles',pass,'Y crosses behind the defensive line. H enters from the other side on a deeper in route.','short',
    {Y:['drag',5],H:['dig',13],Z:'go',X:'post'},'air raid'),
  study('mills','Mills','off-pistol-trips',pass,'Compare the high post with the dig beneath it. Identify which break draws the safety downhill.','mill trips',
    {Z:[[18,10],[6,21]],H:['dig',13],Y:'flat',X:'hitch'},'post dig'),
  study('ncaa','NCAA','off-sg-ace-2x2',pass,'Trace the post across the safety, the intermediate dig and the opposite shallow crossing underneath.','ncaa',
    {X:[[-18,9],[-4,21]],H:['dig',13],Y:['drag',5],Z:'go'},'post dig drag','628'),
  study('scissors','Scissors',spread,pass,'Watch the post and corner exchange lanes at different depths. Check the spacing where their paths cross.','scissors',
    {Z:['deep-post',19],Y:['switch-corner',16],X:'hitch',H:'flat'},'617 switch'),
  study('slot-fade','Slot Fade with Back Seam','off-pistol-doubles',pass,'The outside hitch clears space beyond the slot. Follow the back up the seam and check the safety’s leverage.','memphis',
    {Z:'hitch',Y:[[12,3],[20,19]],RB:[[4,-1],[5,15]],H:'out',X:'go'},'66'),
  study('double-post','Double Post',trips,pass,'The inside post crosses first. Look for separation between the two posts with the outside receiver working short.','memphis',
    {Z:'hitch',H:['deep-post',21],Y:['deep-post',14],X:'go'}),
  study('load','Post Wheel Flood','off-sg-empty-quads',pass,'Count from outside in. The post and wheel exchange lanes above a deep out and an underneath flat.','load',
    {Z:[[21,9],[10,20]],H:'wheel',F:['out',13],Y:'flat',X:'hitch'},'4 strong','load'),
  study('switch','Stack Switch Verticals',stack,pass,'Follow the point player inside to the seam. Z climbs outside him while the weak pair hold their vertical lanes.','four',
    {Y:[[13,3],[10,19]],Z:[[19,2],[20,19]],X:'go',H:'seam'},'switch release'),
  study('dragon-over','Dragon Over','trey-right',pass,'Check the hook player over the tight end, then the conflict between Z on the slant and H in the flat.','slant',
    {TE:'sit-over',Z:'slant',H:['arrow',3],X:'hitch'}),
  study('yankee','Yankee','ace_right',fake,'Hold the run look while one receiver crosses underneath the deep post from the opposite side.','yankee',
    {RB:[[0,-4],[3,-1]],QB:[[0,-4],[0,-8]],X:[[-18,10],[1,23]],Z:[[15,5],[3,12],[-13,16]]},'post over'),
  study('te-throwback','Tight End Throwback',pistol,fake,'Show stretch left and boot right. The tight end delays and crosses back left while the back wheels.','memphis',
    {QB:[[0,-5],[7,-6]],RB:[[-2,-5],[-10,-2],[-13,11]],Y:[[6,1],[4,2],[-7,7]],LG:[[-1,-2],[5,-2],[7,0]]},'boot'),
  study('power-pass','Power Pass','off-uc-power-i',fake,'Show the same strong-side downhill action. Compare Y breaking high with the fullback leaking into the flat.','i',
    {QB:[[0,-3],[4,-5]],RB:[[1,-3],[4,0]],FB:[[4,-1.8],[11,1]],Y:'corner',X:'post'}),
  study('boot','Bunch Boot',bunch,fake,'Fake the toss toward the bunch. Follow the quarterback back left with a low outlet and a crossing route.','series',
    {QB:[[1,-6],[-6,-6]],RB:[[1,-6],[9,-4]],X:'go',H:[[4,-2],[-3,0],[-10,2]],Y:[[8,4],[-6,10]]},'bootleg'),
  study('bubble-zone','Zone Bubble',spread,rpo,'Count the perimeter before comparing the back’s run track with Y drifting behind the line. Confirm local downfield restrictions.','rpo',
    {Y:[[16,-2.8],[20,-3]],RB:[[0,-4.5],[3,0],[3,5]]},'inside zone bubble alert'),
  study('oz-slants','Wide Zone Double Slants',twins,rpo,'The tight ends align left. Compare the outside run to that side against the two slants away from it.','rpoHeavy',
    {RB:[[-1,-4],[-6,-1],[-10,3]],X:['slant',5],Z:['slant',8]},'outside zone'),
  study('zone-stick','Zone Stick',heavy,rpo,'Track the back left. Compare the space over Y on the opposite side with the release by Z.','rpoHeavy',
    {RB:[[0,-4],[-3,0],[-3,5]],Y:'stick',Z:'go'},'inside zone stick'),
  study('slow-screen','Back Screen','trips-right',screen,'Show a decoy on the trips side and let the back release underneath to the left. Mark where he receives behind the line.','screens',
    {Y:[[13,-3],[17,-3]],RB:[[-3,-3],[-8,-2],[-13,3]],QB:[[0,-8]]},'slow screen','double screen'),
  study('tunnel','Bubble Fake Tunnel',trips,screen,'Compare the slot widening behind the line with the outside receiver retracing inward for the screen.','screens',
    {H:[[16,-2.7],[21,-3.3]],Z:[[19,.4],[15,-1.5],[12,-1.4],[9,4]]},'jailbreak'),
  study('power','Power O','i_right',run,'Trace the fullback to the edge first. The left guard pulls inside him and the runner follows the guard.','gap i',
    {FB:[[4,-2],[7,.5]],LG:[[-1,-2],[3,-2],[5,3]],RB:[[1,-3],[4,-1],[5,5]]},'guard wrap'),
  study('counter','Counter GF','weak_right',run,'The runner shows a step left. Follow the left guard to the edge and the fullback turning up inside.','gap',
    {LG:[[-2,-2],[3,-2],[7,.5]],FB:[[2,-3],[4,0],[4,4]],RB:[[-1,-5],[2,-3],[4,4]]},'counter wrap'),
  study('counter-trey','Counter Trey',snug,run,'Watch the two backside linemen exchange jobs. The guard goes to the edge and the tackle follows inside.','trey',
    {LG:[[-2,-2],[4,-2],[7,.5]],LT:[[-4,-2.6],[3,-2.6],[5,3]],RB:[[-1,-5],[3,-2],[4,3]]},'GT counter'),
  study('iso','Lead Iso','strong_right',run,'Identify the linebacker in the intended gap and compare the fullback’s path with the tailback’s entry.','series i',
    {FB:[[2.6,0],[3,4]],RB:[[1,-4],[2.6,0],[3,6]]},'isolation'),
  study('fb-dive','Fullback Dive','off-uc-i-twins',run,'Watch the quick handoff inside. The tailback continues away from the fullback’s entry.','series',
    {FB:[[-1,0],[-1,5]],RB:[[4,-4],[8,-3]]}),
  study('toss','Toss Sweep','pro_right',run,'The right back takes width early. Compare the fullback’s path with the toss lane outside the tight end.','i series',
    {RB:[[6,-5],[10,-3],[13,4]],FB:[[3,-2],[8,0],[11,3]],QB:[[1,-2.5],[3,-3]]}),
  study('duo','Duo','ace_right',run,'Track the downhill handoff and identify the linebacker who can change the runner’s exit. Confirm the double teams against the actual front.','duo',
    {QB:[[0,-3.5]],RB:[[.6,-3.5],[1,0],[1,5]],RG:[[2,1],[1.5,3]],RT:[[3,1],[3,4]]}),
  study('stretch','Outside Zone',pistol,run,'Press the outside hip of the tight end before choosing an exit. The path shows one possible bend.','combo',
    {RB:[[1,-4.4],[6,-1],[5,4]],Y:[[7,.5],[8,3]],RT:[[5,.5],[6,3]]},'wide zone','stretch'),
  study('pin-pull','Pin and Pull','off-pistol-strong',run,'Compare the perimeter path with the first puller. Who pins and who pulls depends on the front.','pull',
    {RB:[[1,-4],[7,-2],[11,5]],FB:[[6,-1],[10,3]],RG:[[3,-2],[6,-1],[8,2]],RT:[[3,1]]}),
  study('split-zone','Split Zone','off-sg-y-off',run,'The back presses right while Y crosses behind the line toward the opposite edge. Check the backside defender.','zoneRead split',
    {RB:[[0,-4],[3,0],[4,5]],Y:[[1,-2],[-5,-1],[-6,.5]]},'slice'),
  study('end-around','Split Zone End Around',split,run,'Fake inside to the back, then exchange with Z coming back across the formation. The fullback leads opposite the fake.','split',
    {RB:[[1,-4],[3,1]],Z:[[8,-5],[1,-6],[-8,-4],[-13,4]],FB:[[-4,-4],[-8,-1],[-10,3]]},'misdirection'),
  study('buck','Buck Sweep',wing,run,'Hold the fullback fake inside as the halfback sweeps behind two pulling guards. Check their order at the edge.','wing series',
    {FB:[[1,0],[1,4]],RB:[[3,-3],[8,-2],[10,5]],RG:[[3,-1.6],[8,-1],[10,.5]],LG:[[-1,-2],[6,-2],[8,3]]},'Wing-T'),
  study('trap','Fullback Trap',wing,run,'Use the same backfield start as Buck Sweep. Follow the short guard pull and fullback through the interior.','wing',
    {FB:[[1,0],[1,5]],LG:[[-1,-1.6],[2,0],[3,1]],RB:[[3,-3],[9,-2]]}),
  study('belly','Belly',wing,run,'Compare the halfback’s lead path to the fullback bending toward the split-end side. Watch the wing carry out the sweep action.','wing',
    {RB:[[-4,0],[-4,4]],FB:[[-2,-3],[-3,0],[-4,5]],WB:[[2,-4],[-6,-5],[-10,-2]]}),
  study('jet','Jet Sweep','off-sg-ace-2x2',run,'H crosses the quarterback’s face at speed. Follow the back to the edge ahead of the sweep.','jet',
    {H:[[-5,-4],[0,-4.4],[8,-3],[13,4]],RB:[[6,-2],[10,2]]},'fly sweep'),
  study('jet-q-power','Jet Fake QB Power','off-sg-ace-2x2',run,'H continues wide without the ball. Trace the quarterback behind the pulling guard inside the sweep look.','jet',
    {H:[[-5,-4],[0,-4.4],[9,-3]],QB:[[2,-4],[4,0],[4,5]],LG:[[-1,-2],[3,-2],[4,3]],RB:[[5,-2],[7,1]]}),
  study('jet-q-counter','Jet Fake QB Counter','off-sg-ace-2x2',run,'The quarterback shows the jet exchange before returning left behind the guard and wrapping back.','jet gap',
    {H:[[-5,-4],[0,-4.4],[9,-3]],QB:[[1,-5],[-3,-3],[-4,4]],RG:[[1,-2],[-5,-1],[-6,1]],RB:[[-2,-3],[-4,3]]}),
  study('wildcat-lead','Wildcat Lead Sweep','off-spec-wildcat',run,'The direct-snap player keeps outside behind the back. Compare their paths as they turn upfield.','series',
    {WC:[[-2,-5],[-9,-3],[-13,4]],RB:[[-10,-1],[-12,4]]}),
  study('beast-power','Beast Power','beast',run,'Locate the three backs offset to the right. The direct-snap runner follows them into the strong-side crease.','tank',
    {RB:[[2,-4],[5,-1],[5,4]],FB:[[4,0],[4,4]],HB:[[6,0],[6,3]],WB:[[8,0],[9,2]]}),
  study('t-counter-lead','T Counter Lead','straight-t',run,'The right halfback shows a step wide before coming back left behind the fullback. Watch the other halfback carry out the fake.','t gap',
    {RB:[[4,-3],[0,-3],[-4,0],[-4,5]],FB:[[-2,-2],[-4,3]],HB:[[0,-5],[6,-4],[8,-1]]}),
  study('jumbo-dive','Jumbo Lead Dive','off-spec-jumbo',run,'Check both tight ends and the extra wing before the snap. Compare the short lead track to the tailback’s aiming point.','series',
    {FB:[[1,0],[1,2]],RB:[[.8,-3],[1,3]],W:[[7,0],[7,2]]}),
  study('wish-trap','Wishbone Trap','off-uc-wishbone',run,'The fullback hits the interior behind a short pull. Follow the trailing halfback on the option fake.','wish',
    {FB:[[1,0],[1,4]],LG:[[-1,-2],[2,0],[3,1]],HB:[[2,-6],[9,-5]],QB:[[2,-3],[6,-2]]}),
  study('rocket','Rocket Toss',flex,run,'Track the motioning A-back past the fullback and out to the right. Compare pitch timing to the wing turning upfield.','rocket',
    {A:[[-3,-4],[1,-5],[8,-4],[13,3]],B:[[9,0],[11,4]],FB:[[1,0],[1,4]]}),
  study('veer','Inside Veer',flex,opt,'Locate the dive track first. If the quarterback pulls, distinguish his path from the trailing pitch back’s wider lane.','bone',
    {FB:[[3,0],[3,5]],QB:[[2,-2],[6,-1],[8,4]],A:[[-2,-5],[4,-5],[11,-3],[14,3]]},'triple option'),
  study('speed','Speed Option','off-pistol-doubles',opt,'The quarterback attacks the edge without a dive fake. Keep the pitch relationship visible outside and behind him.','speed',
    {QB:[[5,-2],[8,1],[9,5]],RB:[[6,-5],[11,-2],[14,4]]}),
  study('midline','Midline Option',split,opt,'Follow the back through the centerline. The quarterback’s alternate path stays just outside the interior read.','midline',
    {RB:[[.5,-3],[0,0],[0,5]],QB:[[0,-4],[3,0],[3,5]],FB:[[1,-2],[4,3]]}),
  study('zone-read','Zone Read','off-pistol-trips',opt,'Compare the back pressing right with the quarterback exiting left. Identify the backside edge before discussing the keep.','zoneRead',
    {RB:[[1,-4],[3,0],[4,5]],QB:[[0,-4],[-5,-2],[-8,4]]},'read option'),
  study('diamond-read','Diamond Power Read','off-pistol-diamond',opt,'Two backs lead outside for the sweep. Track the other branch inside behind the pulling guard.','diamond power',
    {HB:jet,FB:[[7,-1],[10,3]],RB:[[4,-3],[8,1]],QB:[[1,-4],[4,0],[4,4]],LG:[[-1,-2],[3,-2],[5,3]]},'inverted veer'),
  study('jet-wheel','Jet Post Wheel','off-sg-trips-te-wing',fake,'Follow the fake to the wing coming left. The split end runs the post and the back climbs up the same sideline.','series',
    {H:[[4,-3],[0,-4.5],[-9,-2]],X:[[-18,9],[-8,19]],RB:[[-7,-2],[-16,1],[-20,16]]}),
];
