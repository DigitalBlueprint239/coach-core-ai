import {flightSeconds} from './passTarget';
import {gap as distance} from './throwFlight';
import type {Yards} from './types';

// Nominal flight time in this animation. Solve for the moving receiver's position
// at arrival, including a break or stop that occurs while the pass is in the air.
export function lead(receiver: (t:number)=>Yards, from: Yards, release: number) {
  let arrival = release;
  for (let i = 0; i < 8; i++) {
    const yards = distance(from, receiver(arrival));
    arrival = release + flightSeconds(yards);
  }
  return { arrival, aim: receiver(arrival) };
}

// A defender at the line of scrimmage belongs to the pressure read.
export function laneRoom(at:Yards, from:Yards, aim:Yards) {
  const dx = aim.x - from.x, dy = aim.y - from.y;
  const depth = Math.max(1, dx * dx + dy * dy);
  const along = ((at.x - from.x) * dx + (at.y - from.y) * dy) / depth;
  // A short throw must clear underneath help. A deep ball can go over it.
  const min = dy > 16 ? .80 : .61;
  const k = Math.max(min, Math.min(1, along));
  return distance(at, { x: from.x + k * dx, y: from.y + k * dy });
}
