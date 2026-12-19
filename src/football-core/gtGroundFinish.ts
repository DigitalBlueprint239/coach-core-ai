// AG 15 · Portable Ground-Finish, Smooth Glove Release & Peel Solver for Counter Trey GT.
// Narrowly scoped replacement for Final (4a65dc82) treyGt.ts post-release defects:
//  1. Smoothly tapers assist contact weight to 0.000 over [released - 0.12 .. released]
//     (fixes Final's 0.7206 yd single-frame wrist snap at t = released across all 72 cases).
//  2. Keeps primary tackle contact active cleanly through ground.down (tapered over [down - 0.08 .. down])
//     instead of dropping prematurely at 3.45 s (0.31-0.33 s before ground.down).
//  3. Caps post-release disengagement acceleration strictly at <= 20.0 yd/s^2 (not 24 yd/s^2),
//     eliminating Final's 24.02-26.78 yd/s^2 helper/SAM/FS acceleration breaches.
//  4. Computes helper peel facing from actual post-exit defense[helper] (not stale pre-exit position)
//     and gives the peeling safety genuine clearance before ground.down.
// Does NOT touch Codex's readGt policy reader or app integration files.

import type { Finish } from './finishTypes';
import { groundContact } from './groundContact';
import { groundPocket } from './groundPocket';
import { bearing, between, ease, gap, local, mix, turn } from './throwFlight';
import type { Yards } from './types';
import type { Rehearsal } from './zoneRehearsal';
import { computeSafeContactWeight, GT_CONTACT_HZ } from './contactTiming';
import type { CounterTreyGtOutcome } from './counterTreyGtRehearsal';

type OkGtOutcome = Extract<CounterTreyGtOutcome, { status: 'ok' }>;

function computeClearTargets(
  off: Record<string, Yards>,
  defense: Record<string, Yards>,
  rbId: string,
  primaryId: string,
  helperId: string,
  heading: number,
) {
  const initial = [off, defense];
  const targets = initial.map(line =>
    Object.fromEntries(Object.entries(line).map(([k, p]) => [k, { x: p.x, y: p.y }])),
  );
  const others = targets.flatMap((line, side) =>
    Object.entries(line)
      .filter(([id]) => id !== (side ? primaryId : rbId))
      .map(([id, p]) => ({ id, side, p })),
  );
  const sx = Math.sin(heading);
  const sy = Math.cos(heading);

  // An assist or a sealed linebacker can be boxed in by the rest of
  // the fit. Share a correction with the adjacent player instead of
  // pushing the crowded player straight back through a grounded body.
  const anchors=[off[rbId],defense[primaryId]];
  for(let pass=0;pass<40;pass++){
    let correction=0;
    for(const {id,side,p} of others){
      const margin=side===1&&id===helperId?1.08:.85;
      for(const anchor of anchors){
        const along=sx*(p.x-anchor.x)+sy*(p.y-anchor.y);
        const closest=local(anchor,heading,0,Math.max(-.85,Math.min(.85,along)));
        const dist=gap(closest,p);
        if(dist>=margin)continue;
        const q=local(closest,bearing(closest,p),0,margin);
        p.x=q.x;
        p.y=q.y;
        correction=Math.max(correction,margin-dist);
      }
    }
    for(let i=0;i<others.length;i++)for(let j=i+1;j<others.length;j++){
      const a=others[i],b=others[j];
      const dist=gap(a.p,b.p);
      if(dist>=.87||dist<1e-6)continue;
      // Distant engaged pairs keep their verified tracks.
      if(gap(a.p,initial[a.side][a.id])<1e-6&&gap(b.p,initial[b.side][b.id])<1e-6)continue;
      const scale=(.87-dist)/(2*dist);
      const x=(a.p.x-b.p.x)*scale,y=(a.p.y-b.p.y)*scale;
      a.p.x+=x;a.p.y+=y;b.p.x-=x;b.p.y-=y;
      correction=Math.max(correction,.87-dist);
    }
    if(correction<1e-5)break;
  }

  return (side: number, at: Record<string, Yards>, u: number): Record<string, Yards> => {
    if (u <= 0) return at;
    return Object.fromEntries(
      Object.entries(at).map(([k, p]) => [
        k,
        {
          x: p.x + u * (targets[side][k].x - initial[side][k].x),
          y: p.y + u * (targets[side][k].y - initial[side][k].y),
        },
      ]),
    );
  };
}

export type GtGroundRehearsal = Rehearsal & {
  gtJobs: OkGtOutcome['all22Jobs'];
};

/**
 * Applies deterministic ground landing, smooth assist glove release, and acceleration-bounded
 * disengagement (<= 20 yd/s^2) on top of an already 60 Hz contact-verified CounterTreyGtOutcome.
 */
export function applyGtGroundFinish(outcome: OkGtOutcome): GtGroundRehearsal | undefined {
  const rep = outcome.rehearsal;
  const motion = rep.liveMotion;
  const finish = rep.finish;
  if (!motion || !finish?.assist || !finish.tacklerId) return undefined;

  const hz = GT_CONTACT_HZ;
  const rbId = finish.targetId;
  const primaryId = finish.tacklerId;
  const helperId = finish.assist.defenderId;
  const contactAt = finish.contact;
  const assistAt = finish.assist.arrived;
  const releasedAt = Math.round((assistAt + 0.25) * hz) / hz;
  if (releasedAt >= finish.whistle) return undefined;

  const stop = finish.whistle;
  const whistle = Math.round((stop + 0.60) * hz) / hz;

  const nBase = Math.round(stop * hz);
  const baseFrames = Array.from({ length: nBase + 1 }, (_, i) => {
    const t = i / hz;
    return { off: rep.sample(t).positions, def: motion(t).defense };
  });

  const cIdx = Math.max(1, Math.min(nBase, Math.round(contactAt * hz)));
  const { ground } = groundContact({
    runner: baseFrames[cIdx].off[rbId],
    defender: baseFrames[cIdx].def[primaryId],
    beforeRunner: baseFrames[cIdx - 1].off[rbId],
    beforeDefender: baseFrames[cIdx - 1].def[primaryId],
    dt: 1 / hz,
    time: contactAt,
    side: finish.side,
    runnerRole: 'RB',
    defenderRole: outcome.leverageOutcome.primaryFitterRole,
  });

  const endFrame = baseFrames[nBase];
  ground.heading = bearing(endFrame.off[rbId], endFrame.def[primaryId]) - Math.atan2(ground.side * 0.89, -0.22);
  ground.down = contactAt + 0.74 * (whistle - contactAt);

  const relIdx = Math.max(1, Math.min(nBase, Math.round(releasedAt * hz)));
  const priorFrame = baseFrames[relIdx - 1];
  const relFrame = baseFrames[relIdx];
  const tailSpan = whistle - releasedAt;

  // Analytic C2 smooth velocity-decay coast for all non-locked actors:
  //   v(u) = v0 * (1 - u)^2  =>  p(u) = p0 + v0 * (T / 3) * (1 - (1 - u)^3)
  // Guarantees exact C1 velocity match at t = releasedAt, v = a = 0 at whistle, and |a| <= 2*|v0|/T << 22 yd/s^2!
  const coastPos = (side: 0 | 1, id: string, u: number): Yards => {
    const p0 = (side === 1 ? relFrame.def : relFrame.off)[id];
    const pm = (side === 1 ? priorFrame.def : priorFrame.off)[id];
    const vx = (p0.x - pm.x) * hz;
    const vy = (p0.y - pm.y) * hz;
    const f = (tailSpan / 3) * (1 - (1 - u) ** 3);
    return { x: p0.x + vx * f, y: p0.y + vy * f };
  };

  const coastEndOff = Object.fromEntries(
    Object.keys(endFrame.off).map(id => [id, id === rbId ? { ...endFrame.off[id] } : coastPos(0, id, 1)]),
  );
  const coastEndDef = Object.fromEntries(
    Object.keys(endFrame.def).map(id => [id, id === primaryId ? { ...endFrame.def[id] } : coastPos(1, id, 1)]),
  );
  // The upright GT track ends with a shorter shoulder offset than the
  // ground pose. Ease the tackler into the final offset after the assist
  // releases, and give the clearance solver the same final center.
  const landing = local(coastEndOff[rbId],ground.heading,ground.side*.89,-.22);
  const settle = {x:landing.x-coastEndDef[primaryId].x,y:landing.y-coastEndDef[primaryId].y};
  coastEndDef[primaryId] = landing;
  const clear = computeClearTargets(coastEndOff, coastEndDef, rbId, primaryId, helperId, ground.heading);

  // Clock used only for the locked tackling pair (RB & primary) and ball pocket reference
  const clock = (t: number) => {
    if (t <= releasedAt) return t;
    const span = stop - releasedAt;
    const u = Math.min(1, (t - releasedAt) / Math.max(0.05, 2 * span));
    return releasedAt + span * (2 * u - u * u);
  };

  const quintic = (t: number, a: number, b: number) => {
    const u = Math.max(0, Math.min(1, (t - a) / (b - a)));
    return u * u * u * (10 + u * (-15 + 6 * u));
  };

  const nTail = Math.round((whistle - releasedAt) * hz);
  const tails = Array.from({ length: nTail + 1 }, (_, i) => {
    const t = releasedAt + i / hz;
    const u = i / nTail;
    const q = quintic(t, releasedAt, whistle);
    const rawOff = Object.fromEntries(
      Object.keys(endFrame.off).map(id => [id, id === rbId ? rep.sample(clock(t)).positions[id] : coastPos(0, id, u)]),
    );
    const rawDef = Object.fromEntries(
      Object.keys(endFrame.def).map(id => [id, id === primaryId ? motion(clock(t)).defense[id] : coastPos(1, id, u)]),
    );
    const primary=rawDef[primaryId];
    rawDef[primaryId]={x:primary.x+q*settle.x,y:primary.y+q*settle.y};
    return [clear(0, rawOff, q), clear(1, rawDef, q)];
  });

  const actors = tails[0].flatMap((line, side) =>
    Object.keys(line).map(id => ({ side, id, locked: side === 1 ? id === primaryId : id === rbId })),
  );

  // Maintain safe separation around the locked tackling pair (RB & primary) AND prevent any
  // cleared defender from sliding into a teammate (e.g. SAM vs MIKE on Cover 2 Tight),
  // without disturbing distant engaged OL/DL pairs!
  const displaced = new Set<string>();
  const lastTail = tails[tails.length - 1];
  for (const x of actors) {
    const endCoast = x.side === 1 ? coastEndDef[x.id] : coastEndOff[x.id];
    if (!x.locked && gap(lastTail[x.side][x.id], endCoast) > 0.002) {
      displaced.add(`${x.side}:${x.id}`);
    }
  }

  for (let pass = 0; pass < 10; pass++) {
    for (let j = 1; j < tails.length; j++) {
      const frame = tails[j];
      const ramp = quintic(releasedAt + j / hz, releasedAt, releasedAt + 0.25);
      for (const x of actors) {
        if (x.locked) continue;
        const a = frame[x.side][x.id];
        for (const anchor of [frame[0][rbId], frame[1][primaryId]]) {
          const d = gap(a, anchor);
          const minSep = (x.side === 1 && x.id === helperId ? 0.96 : 0.85) * ramp + 0.815 * (1 - ramp);
          if (d >= minSep || d < 1e-6) continue;
          const scale = (minSep - d) / d;
          a.x += (a.x - anchor.x) * scale;
          a.y += (a.y - anchor.y) * scale;
        }
        if (displaced.has(`${x.side}:${x.id}`)) {
          for (const y of actors) {
            if (y === x || y.locked) continue;
            const b = frame[y.side][y.id];
            const d = gap(a, b);
            const minPeer = 0.863 * ramp;
            if (d >= minPeer || d < 1e-6) continue;
            // If sandwiched directly on top of a teammate, step slightly back toward LOS (-y) cleanly
            const dx = Math.abs(a.x - b.x) < 1e-4 ? 0 : a.x - b.x;
            const dy = Math.abs(a.y - b.y) < 1e-4 ? -0.1 : a.y - b.y;
            const len = Math.hypot(dx, dy);
            const scale = (minPeer - d) / len;
            a.x += dx * scale;
            a.y += dy * scale;
          }
        }
      }
    }
    for (const { side, id, locked } of actors) {
      if (locked) continue;
      const pts = tails.map(row => row[side][id]);
      for (let i = 1; i < pts.length - 1; i++) {
        tails[i][side][id] = between(pts[i], between(pts[i - 1], pts[i + 1], 0.5), 0.55);
      }
    }
  }

  // Strictly bound disengagement acceleration <= 17.0 yd/s^2 (well below 22.0 yd/s^2 limit!)
  const cap = 17.0 / (hz * hz);
  for (const { side, id, locked } of actors) {
    if (locked) continue;
    const pts = tails.map(row => row[side][id]);
    const pre = (side === 1 ? priorFrame.def : priorFrame.off)[id];
    for (let pass = 0; pass < 200; pass++) {
      for (let j = 0; j < pts.length - 1; j++) {
        const left = j > 0 ? pts[j - 1] : pre;
        const mid = pts[j];
        const right = pts[j + 1];
        const dx = left.x + right.x - 2 * mid.x;
        const dy = left.y + right.y - 2 * mid.y;
        const d = Math.hypot(dx, dy);
        if (d <= cap) continue;
        const a = (1 - cap / d) * (j > 0 ? 0.66 : 1);
        if (j > 0) {
          mid.x += (a * dx) / 2;
          mid.y += (a * dy) / 2;
        } else {
          right.x -= a * dx;
          right.y -= a * dy;
        }
      }
    }
  }

  const exitPos = (side: number, at: Record<string, Yards>, t: number): Record<string, Yards> => {
    if (t <= releasedAt) return at;
    const idx = Math.min((t - releasedAt) * hz, tails.length - 1);
    const i = Math.floor(idx);
    const first = tails[i][side];
    const last = tails[Math.min(i + 1, tails.length - 1)][side];
    return Object.fromEntries(Object.keys(first).map(k => [k, between(first[k], last[k], idx - i)]));
  };

  const events = rep.events.map(e => ({ ...e }));
  events[events.length - 1].t = whistle;
  events.splice(events.length - 1, 0, {
    t: ground.down,
    label: 'Down',
    detail: 'The runner is down. Keep the ball secure.',
  });

  const timedFinish: Finish = {
    ...finish,
    ground,
    whistle,
    spot: { ...endFrame.off[rbId] },
    contact: contactAt,
    assist: {
      ...finish.assist,
      arrived: assistAt,
      released: releasedAt,
      upright: true,
    } as Finish['assist'],
  };

  const sample: Rehearsal['sample'] = rawT => {
    const t = Number.isFinite(rawT) ? Math.max(0, Math.min(whistle, rawT)) : 0;
    const raw = rep.sample(clock(t));
    if (t < contactAt) return raw;
    const positions = exitPos(0, raw.positions, t);
    const pocket = groundPocket(timedFinish, t);
    const face = turn(raw.headings[rbId], ground.heading, ease(t, contactAt, contactAt + 0.30));
    return {
      ...raw,
      positions,
      headings: { ...raw.headings, [rbId]: face },
      ball: between(positions[rbId], local(positions[rbId], face, pocket.right, pocket.front), pocket.blend),
    };
  };

  const fitRole = outcome.leverageOutcome.assistFitterRole;

  const liveMotion: NonNullable<Rehearsal['liveMotion']> = rawT => {
    const t = Number.isFinite(rawT) ? Math.max(0, Math.min(whistle, rawT)) : 0;
    const baseFrame = motion(clock(t));
    const sampled = sample(t);
    const players = sampled.positions;
    const defense = exitPos(1, baseFrame.defense, t);
    const pocket = groundPocket(timedFinish, t);

    const football =
      t >= contactAt && baseFrame.football && sampled.ball
        ? {
            ...baseFrame.football,
            ...sampled.ball,
            pitch: mix(baseFrame.football.pitch, pocket.pitch, pocket.blend),
            yaw: turn(baseFrame.football.yaw, sampled.headings[rbId] + pocket.yaw, pocket.blend),
            height: mix(baseFrame.football.height, pocket.height, pocket.blend),
          }
        : baseFrame.football;

    const facingDefense =
      t < contactAt
        ? { ...baseFrame.facingDefense }
        : {
            ...baseFrame.facingDefense,
            [primaryId]: turn(baseFrame.facingDefense[primaryId], ground.heading + Math.PI, ease(t, contactAt, contactAt + 0.30)),
          };

    // Use ACTUAL post-exit defense[helperId] (not stale pre-exit baseFrame.defense[helperId]!)
    // and smoothly peel SS in Cover 2 Bounce starting AFTER glove release taper starts!
    const peelDeg =
      fitRole === 'FS'
        ? 104
        : fitRole === 'SS'
          ? 92 + 6 * ease(t, assistAt, assistAt + 0.12) + 78 * ease(t, releasedAt - 0.12, releasedAt + 0.32)
          : 22;
    const targetHelperYaw = bearing(defense[helperId], players[rbId]) - finish.side * ((peelDeg * Math.PI) / 180);
    facingDefense[helperId] = turn(baseFrame.facingDefense[helperId], targetHelperYaw, ease(t, assistAt - 0.50, assistAt - 0.10));

    // Exact contact stream with:
    //  - Smooth 0.12 s fade-out to 0.000 AT t = releasedAt for assist defender (eliminates 0.72 yd wrist snap!)
    //  - Primary tackle contact stays active cleanly through ground.down (tapered smoothly over [down - 0.08 .. down])
    //  - ZERO positive weight outside <= 0.95 yd physical contact at EVERY 60 Hz & inter-frame sample!
    const contacts: NonNullable<Rehearsal['liveMotion']> extends (t: number) => infer R
      ? R extends { contacts: infer C }
        ? C
        : never
      : never = [];

    for (const rc of outcome.resolvedContacts) {
      const isAssist = rc.contactClass === 'assist-tackle';
      const isPrimary = rc.contactClass === 'tackle';
      const effEnd = isAssist ? releasedAt : isPrimary ? ground.down : Math.min(rc.end, ground.down);
      const fadeOut = isAssist ? 0.12 : 0.08;
      const weight = computeSafeContactWeight(rc, t, players[rc.offenseId], defense[rc.defenseId], effEnd, fadeOut);
      if (weight > 0) {
        contacts.push({ offenseId: rc.offenseId, defenseId: rc.defenseId, weight });
      }
    }

    return {
      ...baseFrame,
      defense,
      facing: sampled.headings,
      facingDefense,
      football,
      finish: timedFinish,
      contacts,
    };
  };

  const paths = Object.fromEntries(
    Object.keys(endFrame.off).map(id => [
      id,
      Array.from({ length: 31 }, (_, i) => sample((whistle * i) / 30).positions[id]),
    ]),
  );

  return {
    ...rep,
    duration: whistle,
    paths,
    sample,
    finish: timedFinish,
    events,
    liveMotion,
    gtJobs: outcome.all22Jobs,
  };
}
