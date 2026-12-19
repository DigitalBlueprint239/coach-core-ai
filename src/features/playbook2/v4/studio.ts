import type { PlayDocV4 } from '../../../football-core';
import { gapKind } from '../../../football-core/gapIdentity';
import { ZONE_CLOCK } from '../../../football-core/runGame';
import { NOMINAL_SPEED_YD_PER_S } from '../../../football-core/timelineV4';
import type { Rehearsal } from '../../../football-core/zoneRehearsal';
import type { View } from './scene/space';

export const cameraNames: Record<View,string> = {
  broadcast: 'Follow the play', contact: 'Tackle close-up',
  player: 'Player close-up',
  feet: 'Footwork', receiver: 'Receiver close-up', coach: 'Coach angle', top: 'Overhead', end: 'End zone', side: 'Sideline',
  exchange: 'Handoff close-up', line: 'Line close-up', follow: 'Follow player', qb: 'QB view',
};

export type Cut = {
  title: string; cue: string; player: string; view: View;
  from: number; to: number; action: string; diagram?: boolean;
};

// Use the largest real heading change, ignoring duplicate and collinear
// waypoints. A straight route has no break. Time stays on the shared clock.
function routeCuts(play: PlayDocV4, model: Rehearsal, player: string): Cut[] {
  const track = model.routes.find(t => t.playerId === player);
  const role = play.players.find(p => p.id === player)?.role;
  if (!track || !role || !(track.endsAt > 0)) return [];
  let distance = 0, strongest = Math.PI/15, turn = 0;
  let heading: number | undefined;
  for (let i=1; i<track.path.length; i++) {
    const a = track.path[i-1], b = track.path[i];
    const length = Math.hypot(b.x-a.x,b.y-a.y);
    if (!length) continue;
    const angle = Math.atan2(b.y-a.y,b.x-a.x);
    if (heading !== undefined) {
      const delta = Math.acos(Math.cos(angle-heading));
      if (delta > strongest) {
        turn = distance / NOMINAL_SPEED_YD_PER_S;
        strongest = delta;
      }
    }
    heading = angle;
    distance += length;
  }
  const end = track.endsAt;
  const cuts: Cut[] = [{
    player, title:role+' release', view:'follow', from:0, to:Math.min(.52,(turn || end)*.56),
    action:'Inspect release', cue:'Find '+role+' at the snap. Which direction does the route start?',
  }];
  if (turn) cuts.push({
    player, title:role+' break', view:'receiver', from:Math.max(0,turn-.75), to:turn,
    action:'Inspect route break', cue:'Where does '+role+' change direction? Watch the plant at the turn.',
  });
  cuts.push({
    player, title:'Route spacing', view:'coach', from:Math.max(0,end-1.1), to:end, diagram:true,
    action:'Inspect spacing', cue:'Find '+role+' in gold. Check the space between the routes at the finish.',
  });
  return cuts;
}

// These are editorial windows onto the original sampler. Overlapping windows
// deliberately replay part of the same action from a different perspective.
export function breakdown(play: PlayDocV4, model: Rehearsal, selected: string): Cut[] {
  const f=model.finish;
  if (f?.kind==='pass') {
    const qb=f.qbId, player=f.targetId, broken=f.result==='incomplete';
    const focus=play.players.find(p=>p.id===selected);
    const line=focus&&/^(LT|LG|C|RG|RT)$/.test(focus.role);
    const detail:Cut[]=line?[{
      title:'Protection',view:'line',player:selected,from:0,to:f.release,action:'Inspect protection',
      cue:model.jobs[selected].detail,
    }]:selected===qb?[]:routeCuts(play,model,selected).filter(c=>c.to<=f.release && !c.diagram);
    return [
      ...detail,
      {title:'QB read',view:'qb',player:qb,from:.05,to:f.readAt,action:'Inspect read',cue:'Which defender changes the throwing window?'},
      {title:'Release',view:'player',player:qb,from:Math.max(0,f.readAt-.34),to:f.release+.10,action:'Inspect throw',cue:f.reason},
      {title:broken?'Contested pass':'Catch',view:'broadcast',player,from:f.release-.08,to:f.arrival,action:'Track the pass',cue:'Watch the ball into the receiver’s hands.'},
      {title:broken?'Breakup':'Pursuit',view:'broadcast',player,from:f.arrival-.16,to:f.whistle,action:'Inspect finish',cue:model.events.at(-1)!.detail},
    ];
  }
  const gap=gapKind(play);
  if (gap) {
    const role=(name:string)=>play.players.find(p=>p.role===name);
    const qb=role('QB'),rb=role('RB');
    const give=model.events.find(e=>e.label==='Handoff');
    const fit=model.events.find(e=>e.label==='Lead'||e.label==='Kick-out');
    const finish=model.events.find(e=>e.label==='Wrap'||e.label==='Press');
    if(!qb||!rb||!give||!fit||!finish||!model.sample(0).ball)return [];
    const front=play.players.find(p=>model.jobs[p.id]?.target===(gap==='iso'?'MIKE':'DE-S'));
    const lead=role(model.jobs[rb.id].target??'');
    const blocker=play.players.find(p=>p.id===selected&&
      play.defense?.defenders.some(d=>d.role===model.jobs[p.id]?.target));
    if(!lead||!front)return [];
    const cuts:Cut[]=[
      {title:'QB perspective',view:'qb',player:qb.id,from:0,to:give.t,action:'Inspect QB view',cue:model.jobs[qb.id].detail},
      {title:'Exchange',view:'exchange',player:rb.id,from:0,to:give.t,action:'Inspect handoff',cue:give.detail},
      {title:fit.label,view:'follow',player:front.id,from:0,to:fit.t,action:'Inspect '+fit.label.toLowerCase(),cue:model.jobs[front.id].detail},
      {title:finish.label,view:'follow',player:lead.id,from:give.t,to:finish.t,action:'Inspect '+finish.label.toLowerCase(),cue:finish.detail},
    ];
    if(blocker&&blocker!==front&&blocker!==lead)cuts.unshift({
      title:blocker.role+' block',view:'line',player:selected,from:0,to:finish.t,action:'Inspect block',cue:model.jobs[selected].detail,
    });
    if(f?.kind==='run')cuts.push({
      title:'Pursuit',view:'broadcast',player:rb.id,from:finish.t-.12,to:f.whistle,action:'Inspect finish',cue:f.reason,
    });
    return cuts;
  }
  if (!model.zone) return routeCuts(play,model,selected);
  const id = (role: string) => play.players.find(p => p.role === role)?.id;
  const rb = id('RB'), qb = id('QB');
  if (!rb || !qb || !model.sample(0).ball) return [];
  const focus = play.players.find(p => p.id === selected);
  const blocker = (focus && model.jobs[focus.id]?.target && focus.id) ||
    play.players.find(p => p.role === 'C' && model.jobs[p.id]?.target)?.id ||
    play.players.find(p => model.jobs[p.id]?.target)?.id;
  const { combo, handoff, landmark } = ZONE_CLOCK;
  const target = blocker && model.jobs[blocker].target;
  const climber = target && play.players.find(p=>model.jobs[p.id]?.target === target && model.jobs[p.id].secondTarget);
  return [
    { title: 'Line play', view: 'line', player: blocker, from: 0, to: combo, action: 'Inspect line',
      cue: blocker ? model.jobs[blocker].title : '' },
    { title: 'QB perspective', view: 'qb', player: qb, from: .10, to: handoff, action: 'Inspect QB view',
      cue: 'Watch the snap into the hands, then find the back.' },
    { title: 'Exchange', view: 'exchange', player: rb, from: .24, to: handoff, action: 'Inspect handoff',
      cue: 'Who has possession as the runner crosses the QB?' },
    ...(climber ? [{ title: 'Second level', view: 'line', player: climber.id, from: combo, to: landmark,
      action: 'Inspect climb', cue: model.jobs[climber.id].detail }] : []),
    { title: 'Landmark', view: 'follow', player: rb, from: handoff, to: landmark, action: 'Inspect landmark',
      cue: 'Track the back to the aiming point. The cut is still open.' },
    ...(f ? [{title:'Pursuit',view:'broadcast',player:rb,from:landmark-.12,to:f.whistle,
      action:'Inspect finish',cue:f.reason}] : []),
  ].filter(c => c.player) as Cut[];
}

export type Isolation = 'team' | 'assignment' | 'offense' | 'defense';
export function isolate(play: PlayDocV4, model: Rehearsal, id: string, unit: Isolation) {
  if (unit === 'team') return;
  const all = play.players;
  const defenders = play.defense?.defenders ?? [];
  const offense = new Set<string>(), defense = new Set<string>();
  const focus = all.find(p => p.id === id);
  if (unit === 'assignment' && focus) {
    offense.add(id);
    const response=model.preSnap?.reaction;
    if (response?.status==='ready' && id===response.moverId) {
      for (const defender of response.ids) defense.add(defender);
    }
    const f=model.finish;
    if (f && (id===f.qbId || id===f.targetId)) {
      for (const p of all) if (p.id===f.qbId || p.id===f.targetId || p.role==='C') offense.add(p.id);
      if (f.keyId) defense.add(f.keyId);
      if (f.tacklerId) defense.add(f.tacklerId);
    }
    if (gapKind(play)&&model.liveMotion&&['QB','RB'].includes(focus.role)) {
      // A gap runner keys an offensive lead block, not a defensive target.
      const roles=new Set(['QB','RB','C','FB']);
      for (const p of all) if (model.jobs[p.id]?.target==='DE-S'||model.jobs[p.id]?.target==='MIKE') roles.add(p.role);
      for (const p of all) if(roles.has(p.role))offense.add(p.id);
      for (const d of defenders) if (['DE-S','MIKE'].includes(d.role)) defense.add(d.id);
    }
    const mark = model.jobs[id]?.target;
    if (mark) {
      const targets = new Set([mark]);
      for (const p of all) {
        const job = model.jobs[p.id];
        if (job?.target !== mark) continue;
        offense.add(p.id);
        if (job.secondTarget) targets.add(job.secondTarget);
      }
      for (const p of defenders) if (targets.has(p.role)) defense.add(p.id);
    } else if (model.zone && model.sample(0).ball && ['QB','RB'].includes(focus.role)) {
      for (const p of all) if (['QB','RB','C'].includes(p.role)) offense.add(p.id);
    }
  } else if (unit === 'offense') for (const p of all) offense.add(p.id);
  else if (unit === 'defense') for (const p of defenders) defense.add(p.id);
  if (!offense.size && !defense.size) return;
  const showBall = unit === 'offense' || (unit === 'assignment' && (focus?.role === 'QB' || focus?.role === 'RB' || model.finish?.targetId===id));
  return { offense, defense, showBall };
}

export function cutTime(cut: Cut, elapsedMs: number, speed: number) {
  const run = (cut.to - cut.from) * 1000 / speed;
  const t = Math.max(0,elapsedMs - 250);
  return { time: t >= run ? cut.to : cut.from + speed*t/1000, done: t >= run + 950 };
}
