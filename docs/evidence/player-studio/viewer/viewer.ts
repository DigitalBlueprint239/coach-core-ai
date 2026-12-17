import '@fontsource/public-sans/latin-400.css';
import '@fontsource/public-sans/latin-700.css';
import '@fontsource/public-sans/latin-900.css';
import './viewer.css';
import { Group, Matrix4, Mesh, MeshDepthMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, RepeatWrapping,
  Scene, ShadowMaterial, TextureLoader, Vector3, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { loadAthletes, makeAthletes } from '../../../../src/features/playbook2/v4/scene/athlete';
import { uniformMaterial } from '../../../../src/features/playbook2/v4/scene/uniformMaterial';
import { lightField } from '../../../../src/features/playbook2/v4/scene/stadium';
import { gaitPlan } from '../../../../src/features/playbook2/v4/scene/gaitPlan';
import { makeFootball, footballRoll } from '../../../../src/features/playbook2/v4/scene/footballMesh';
import { newZoneRehearsal } from '../../../../src/football-core/zoneRehearsal';
import knit from '../../../../scripts/blender/knit.png';

const el = (id:string) => document.getElementById(id)!;
const poses = [
  {role:'QB',time:.32,title:'Quarterback',cue:'Look at the hand position as the quarterback secures the snap.',center:.89,focus:1.265},
  {role:'X',time:1.02,title:'Wide receiver',cue:'Follow the drive knee and opposite arm through a running stride.',center:.88,focus:1.32},
  {role:'RG',time:.49,title:'Right guard',cue:'Inspect the guard’s base, pad level and hand placement at the point of contact.',center:.73,focus:1.04},
];

async function start() {
  const stage = el('stage');
  const renderer = new WebGLRenderer({ antialias:true, alpha:true });
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=PCFShadowMap;
  stage.append(renderer.domElement);
  renderer.domElement.setAttribute('aria-label','3D player. Drag to rotate or pinch to zoom.');
  const scene = new Scene();
  lightField(scene);
  scene.background=null;
  for (const part of scene.children) {
    if (part.isMesh) part.visible=false; // Replace the stadium dome with the studio backdrop.
    if (part.isDirectionalLight && part.castShadow) {
      Object.assign(part.shadow.camera,{left:-2,right:2,top:2,bottom:-2});
      part.shadow.camera.updateProjectionMatrix();
    }
  }
  const floor = new Mesh(new PlaneGeometry(22,22),new ShadowMaterial({opacity:.55,color:0x020b19}));
  floor.receiveShadow=true;
  floor.rotation.x=-Math.PI/2;
  scene.add(floor);
  const camera = new PerspectiveCamera(34,1,.03,100);
  const controls = new OrbitControls(camera,renderer.domElement);
  controls.enablePan=false;
  controls.minDistance=.47;
  controls.maxDistance=9;
  controls.maxPolarAngle=1.59;
  const [data,map] = await Promise.all([loadAthletes(),new TextureLoader().loadAsync(knit)]);
  map.wrapS=map.wrapT=RepeatWrapping;
  map.flipY=false;
  map.anisotropy=4;
  const depth=new MeshDepthMaterial();
  const group=new Group();
  const player=makeAthletes(group,data,depth,map);
  const ball=makeFootball(depth);
  scene.add(group,ball);
  const plan=gaitPlan(newZoneRehearsal('offline','strong'),true);
  const finishes=new WeakMap();
  let pose=0, angle=0, look=0;
  function render() { renderer.render(scene,camera); }
  function present() {
    const {role,title,time,cue}=poses[pose];
    const id=plan.play.players.find(p=>p.role===role)!.id;
    const {positions,motion}=plan.at(time);
    const at=positions[id], facing=motion.facing[id]??0;
    const contacts=motion.contacts.filter(c=>c.offenseId===id).map(c=>({
      at:motion.defense[c.defenseId],weight:c.weight,facing:motion.facingDefense[c.defenseId],
    }));
    player.reset();
    player.pose(new Matrix4(), {at,facing,role,attack:true,time,feet:plan.offense.get(id)!(time),
      fit:true,contacts,ball:motion.football});
    player.finish();
    const mesh=group.children.find(o=>o.visible)!;
    if (!finishes.has(mesh)) {
      const game=uniformMaterial(mesh.material.map,false);
      finishes.set(mesh,{game,generated:mesh.material});
    }
    const {game,generated}=finishes.get(mesh);
    game.dress(role,true);
    mesh.material=look ? generated : game.material;
    ball.visible=role==='QB' && !!motion.football;
    if (ball.visible) {
      const b=motion.football!;
      ball.position.set(b.x-at.x,b.height,at.y-b.y).applyAxisAngle(new Vector3(0,1,0),facing);
      ball.rotation.set(b.pitch,facing-b.yaw,footballRoll(time,b.exchangeSide),'YXZ');
    }
    el('title').textContent=title;
    el('cue').textContent=cue;
    el('tag').textContent=role+'  /  '+(look?'Generated knit':'Game texture');
    stage.dataset.mesh=mesh.uuid;
    stage.dataset.finish=String(look);
    stage.dataset.pose=role;
    render();
  }
  function frame(){
    const detail=angle===1;
    const spec=poses[pose];
    const offset=pose===2 ? -.26 : detail ? -.135 : -.06;
    controls.target.set(0,detail?spec.focus:spec.center,offset);
    const direction=new Vector3(angle===2 ? -.23 : .46,detail ? .06 : .15,angle===2 ? 1 : -1).normalize();
    const d=(detail ? 1.87 : pose===2 ? 3.17 : 3.74)*Math.max(1,.78/camera.aspect);
    camera.position.copy(controls.target).addScaledVector(direction,d);
    controls.update();
    render();
  }
  function row(id:string,choose:(i:number)=>void){
    const buttons=[...el(id).querySelectorAll('button')];
    const select=(i:number)=>buttons.forEach((b,k)=>b.setAttribute('aria-pressed',String(k===i)));
    buttons.forEach((b,i)=>b.onclick=()=>{select(i);choose(i);});
    select(0);
  }
  row('poses',i=>{pose=i;present();frame();});
  row('looks',i=>{look=i;present();});
  row('angles',i=>{angle=i;frame();});
  el('reset').onclick=()=>el('angles').querySelector('button')!.click();
  for(const [name,mult] of [['minus',1.24],['plus',1/1.24]] as const){
    el(name).onclick=()=>{camera.position.sub(controls.target).multiplyScalar(mult).add(controls.target);controls.update();};
  }
  el('tris').textContent=(data.faces.length/3).toLocaleString('en-US')+' triangles';
  el('bones').textContent=data.layout.length+' joints';
  el('live').textContent='Drag to orbit · Scroll or pinch to zoom';
  controls.addEventListener('change',render);
  function resize(){
    camera.aspect=stage.clientWidth/stage.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(stage.clientWidth,stage.clientHeight,false);
    frame();
  }
  present();
  resize();
  new ResizeObserver(resize).observe(stage);
  stage.dataset.ready='true';
}
start().catch(error=>{
  console.error(error);
  el('live').textContent='Could not load the player. Open this file in a WebGL 2 browser.';
});
