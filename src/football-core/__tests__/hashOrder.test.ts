import {describe,expect,it} from 'vitest';
import {plays} from '../../features/coachDemo/catalog';
import {practiceLooks,practicePlay} from '../../features/coachDemo/rehearsal';
import {confirmProgression,inspectPlayV4} from '../checksV4';
import {liveFronts} from '../defense';
import {installCheck,isPaused} from '../installCheck';
import {installedRead} from '../passInstall';
import {flipPlay,movePlayer,setBall,setMotion,setRouteDepth,setRoutePoints} from '../playEditsV4';
import type {PlayDocV4} from '../playDocumentV4';
import {fieldCenterX} from '../receiverSplits';
import {FIELD_PROFILES} from '../playDocumentV4';

const call=plays.find(c=>c.id==='slant-flat')!;
const seed=practicePlay(call)!;
const player=(p:PlayDocV4,role:string)=>p.players.find(x=>x.role===role)!;
const edit=(p:PlayDocV4,role:string)=>setRouteDepth(p,player(p,role).id,8);
const spot=(p:PlayDocV4,hash:PlayDocV4['ball']['hash'])=>setBall(p,hash,'fit-library');

describe('Explicit editor hash changes after a route edit',()=>{
  it.each(liveFronts)('keeps all 22 in bounds and preserves route depth in either order on $id',({id})=>{
    for(const mirror of [false,true]) for(const {play} of practiceLooks(call,mirror,id)){
      for(const role of ['X','Z']) for(const hash of ['left','right'] as const){
        const edited=edit(play,role);
        const moved=spot(edited,hash);
        expect(moved).toEqual(edit(spot(play,hash),role));
        expect(moved.assignments).toEqual(edited.assignments);
        expect(moved.read).toEqual([]);
        expect(installedRead(moved)).toBeUndefined();
        const field=FIELD_PROFILES[moved.fieldProfileId];
        const center=fieldCenterX(field,hash);
        const starters=[...moved.players,...moved.defense!.defenders];
        expect(starters).toHaveLength(22);
        expect(starters.every(p=>Math.abs(p.at.x-center)<field.widthYd/2)).toBe(true);
        expect(spot(moved,'middle')).toEqual(edited);
        expect(flipPlay(moved)).toEqual(spot(flipPlay(edited),hash==='left'?'right':'left'));
      }
    }
  });

  it('clears a coach-confirmed progression and requires another review after moving the ball',()=>{
    const confirmed=confirmProgression(edit(seed,'Z'),['X','Z'].map(role=>player(seed,role).id));
    expect(confirmed.read).toHaveLength(2);
    expect(spot(confirmed,'middle')).toBe(confirmed);
    const moved=spot(confirmed,'right');
    expect(moved.read).toEqual([]);
    expect(inspectPlayV4(moved).qb.kind).toBe('review');
    expect(isPaused(installCheck(moved),'player-check')).toBe(true);
  });

  it('preserves custom splits, freehand routes, motion and edited defenders even when placement blocks teaching',()=>{
    const edited=edit(seed,'Z');
    const x=player(edited,'X');
    const custom=structuredClone(edited);
    custom.defense!.defenders[0].at.y+=1;
    for(const drawing of [
      movePlayer(edited,x.id,{...x.at,x:-20}),
      setRoutePoints(edited,x.id,[{x:0,y:5},{x:2,y:9}]),
      setMotion(edited,player(edited,'H').id,'across'),
      custom,
    ]){
      const moved=spot(drawing,'left');
      expect(moved.players).toEqual(drawing.players);
      expect(moved.assignments).toEqual(drawing.assignments);
      if(drawing===custom) expect(moved.defense).toEqual(drawing.defense);
      expect(installCheck(moved).findings.some(f=>f.ruleLocator==='sideline-buffer')).toBe(true);
    }
  });
});
