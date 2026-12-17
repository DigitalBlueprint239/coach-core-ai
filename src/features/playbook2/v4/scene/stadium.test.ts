import { describe,expect,it } from 'vitest';
import { Group, PerspectiveCamera, Scene } from 'three';
import { newZoneRehearsal, resolveRehearsal } from '../../../../football-core/zoneRehearsal';
import type { Frame } from './space';
import { lightField,sightlines } from './stadium';

const play = newZoneRehearsal('test');
const model = resolveRehearsal(play);
const frame: Frame = { play, ...model.sample(0), paths:model.paths, time:0, camera:'coach', hidePaths:false };

describe('synthetic stadium sidelines', () => {
  it('suppresses the sky and distant haze only on the tactical surface', () => {
    const scene = new Scene();
    const lights = lightField(scene);
    const sky = scene.children.find(object => 'geometry' in object)!;
    const background = scene.background;
    lights(12,frame,true);
    expect(sky.visible).toBe(false);
    expect(scene.children.some(object => object.castShadow)).toBe(false);
    expect(scene.background).not.toBe(background);
    expect(scene.fog!.color).toEqual(scene.background);
    lights(12,frame,false);
    expect(sky.visible).toBe(true);
    expect(scene.children.some(object => object.castShadow)).toBe(true);
    expect(scene.background).toBe(background);
    expect(scene.fog!.color).toEqual(scene.background);
  });

  it('leaves midfield visible and only omits fixtures that a route can reach', () => {
    expect(sightlines(frame,0)).toEqual({left:true,right:true,upfield:true,downfield:true,surround:true});
    const long = { ...frame, paths:{example:[{x:25,y:64}]} };
    expect(sightlines(long,0)).toMatchObject({right:true,upfield:false,downfield:true});
    expect(sightlines(long,-8.89)).toMatchObject({right:false,upfield:false});
    expect(sightlines({ ...frame, paths:{example:[{x:-80,y:-80}]} },0)).toMatchObject({left:false,downfield:false,surround:false});
  });

  it('culls only the foreground stand and goal when orbiting, and restores both on return', () => {
    const scene = new Scene(), camera = new PerspectiveCamera(), field = new Group();
    const lights = lightField(scene);
    field.name='CoachCoreVenue';
    field.position.x=1;
    for (const side of [-1,1]) {
      const seats=new Group(), goal=new Group();
      seats.position.x=31*side;
      goal.position.z=60*side;
      seats.name='Sideline';
      goal.name='Endline';
      field.add(seats,goal);
    }
    scene.add(field);
    const visit = (x:number,z:number) => {
      camera.position.set(x,15,z);
      lights(10,frame);
      // WebGLRenderer invokes the Scene hook with four arguments at runtime.
      Reflect.apply(scene.onBeforeRender,scene,[null,scene,camera,null]);
      return field.children.map(part=>part.visible);
    };
    expect(visit(27,0)).toEqual([true,true,true,true]);
    expect(visit(45,-65)).toEqual([true,false,false,true]);
    expect(visit(-40,75)).toEqual([false,true,true,false]);
    expect(visit(0,1)).toEqual([true,true,true,true]);
  });
});
