import type { Yards } from '../../../../football-core';
import type { TeachingMotion } from '../../../../football-core/teachingMotion';
import { solveChest, type BodyFrame, type Pose } from './body';
import type { gaitPlan } from './gaitPlan';
import { finishCue } from './finishPose';

type Plan = ReturnType<typeof gaitPlan>;
type Contact = BodyFrame['contacts'][number] & { id: string; role: string; chest?: Pose['Torso'] };

// One cursor-local set of shoulder poses, even when the view hides a member
// of a double team. The hand targets affect only the arms, so the torso
// sample is independent of the order in which the players are rendered.
export function pairedPads(plan: Plan, time: number, motion: TeachingMotion, positions: Record<string,Yards>) {
  const offense = new Map<string,Contact[]>(), defense = new Map<string,Contact[]>();
  const { play } = plan;
  function add(map: Map<string,Contact[]>, id: string, item: Contact) {
    const entries = map.get(id);
    if (entries) entries.push(item);
    else map.set(id,[item]);
  }
  for (const {offenseId,defenseId,weight} of motion.contacts) {
    const a = play.players.find(p=>p.id===offenseId);
    const d = play.defense?.defenders.find(p=>p.id===defenseId);
    if (!a || !d) continue;
    add(offense,offenseId,{
      id:defenseId, at:motion.defense[defenseId] ?? d.at, role:d.role, facing:motion.facingDefense[defenseId], weight,
    });
    if (!motion.enabled && !motion.pass) continue;
    add(defense,defenseId,{
      id:offenseId, at:positions[offenseId] ?? a.at, role:a.role, facing:motion.facing[offenseId], weight,
    });
  }
  const contacts = (id:string, attack:boolean) => (attack ? offense : defense).get(id) ?? [];
  if (!defense.size) return contacts;
  const attackPads = new Map<string,Pose['Torso']>(), defensePads = new Map<string,Pose['Torso']>();
  function attach(contact: Contact, attack: boolean) {
    const {id} = contact;
    const cache = attack ? attackPads : defensePads;
    let pose = cache.get(id);
    if (!pose) {
      const feet = (attack ? plan.offense : plan.defense).get(id);
      if (!feet) return;
      pose = solveChest({
        at:contact.at, facing:contact.facing ?? (attack ? 0 : Math.PI), role:contact.role,
        cue:finishCue(id,attack,time,positions,motion),
        attack, time, feet:feet(time), contacts:contacts(id,attack), fit:true, ball:motion.football,
      });
      cache.set(id,pose);
    }
    contact.chest = pose;
  }
  return (id: string, attack: boolean) => {
    const partners = contacts(id,attack);
    for (const other of partners) attach(other,!attack);
    return partners;
  };
}
