import React from 'react';
import { ArrowUpRight, Crosshair } from 'lucide-react';
import { motionCurve } from '../../../football-core/motionCurve';
import { filmExchange } from '../../../football-core/filmExchangeData';
import { ZONE_CLOCK } from '../../../football-core/runGame';
import { NOMINAL_SPEED_YD_PER_S as speed, type TimelineTrack } from '../../../football-core/timelineV4';
import { BLOCK_FILM, BLOCK_CONTACT_PHASE } from './scene/filmBlockData';
import { FILM_CUT } from './scene/filmCutData';
import { FILM_STRIDE } from './scene/filmStrideData';
import { routeBreaks } from './scene/filmMotion';
import type { SwingWindow } from './scene/plants';
import { FILM_BRAKE, BRAKE_PEAK_PHASE } from './scene/filmBrakeData';

const load = BLOCK_FILM.map(k=>k.blocker);
const lean = FILM_CUT.map(k=>k[0]);
const mesh = ZONE_CLOCK.mesh, give = ZONE_CLOCK.handoff;

type Study = {
  title:string; cue:string; url:string; credit:string; landmark:string;
  values:readonly number[]; start:number; span:number; marker:number;
};

function selectStudy(zone:boolean, role:string, route?:TimelineTrack, swing?:SwingWindow):Study|undefined {
  if (zone && /^(RB|QB)$/.test(role)) return {
    title:'Covering hand', cue:'Watch the top glove accelerate across the pocket as the back takes over.',
    credit:'Army–Navy · 58.26 s', url:'https://www.dvidshub.net/video/947000/125th-army-navy-football-game-b-roll',
    values:filmExchange, start:mesh, span:give-mesh,
    marker:mesh+(give-mesh)*14/22, landmark:'Halfway across',
  };
  if (zone && /^(C|LT|RT|LG|RG)$/.test(role)) return {
    title:'Blocker dip', cue:'The curve follows helmet drop in a perimeter block. Spacing determines when these players meet.',
    credit:'Naples · 55.32 s', url:'https://www.dvidshub.net/video/939802/afn-naples-naples-middle-high-school-football-b-roll',
    values:load, start:.30-BLOCK_CONTACT_PHASE/1.45, span:1/1.45,
    marker:.30, landmark:'Film contact',
  };
  if (zone || !route || route.lengthYd<2.5) return;
  if(swing) return {
    title:'Heel recovery', cue:'Watch the heel rise behind the hip. The opposite arm drives forward as the knee comes through.',
    credit:'Atlanta Falcons · 2.30 s · CC BY 3.0',
    url:'https://commons.wikimedia.org/wiki/File:Minicamp_day_1_highlights_of_WR_Calvin_Ridley.webm',
    values:FILM_STRIDE, ...swing, marker:swing.start+swing.span*5/16, landmark:'Early lift',
  };
  for (const distance of routeBreaks(route.path)) {
    if(distance<1 || route.lengthYd-distance<1) continue;
    return {
      title:'Shoulder turn', cue:'Watch the shoulders change direction over the outside plant. Flip the route to compare sides.',
      credit:'Atlanta Falcons · 16.72 s · CC BY 3.0',
      url:'https://commons.wikimedia.org/wiki/File:Minicamp_day_1_highlights_of_TE_Eric_Saubert.webm',
      values:lean, start:(distance-1.2)/speed, span:2.4/speed,
      marker:distance/speed, landmark:'Route break',
    };
  }
  const marker = (route.lengthYd-.62)/speed;
  return {
    title:'Braking posture', cue:'Follow the hips down as the steps shorten. The flag runner turns out of the gather.',
    credit:'Stuttgart flag · 72.57 s', url:'https://www.dvidshub.net/video/866633/army-vs-navy-flag-football-b-roll',
    values:FILM_BRAKE, start:marker-2.75*BRAKE_PEAK_PHASE/speed, span:2.75/speed,
    marker, landmark:'Lowest point',
  };
}

type Props = {role:string; zone:boolean; route?:TimelineTrack; swing?:SwingWindow; time:number; seek:(time:number)=>void};

export function FilmReference({role,zone,route,time,seek,swing}:Props) {
  const study=React.useMemo(()=>selectStudy(zone,role,route,swing),[zone,role,route,swing]);
  if (!study) return null;
  const {marker,start,span,values}=study;
  const progress=Math.max(0,Math.min(1,(time-start)/span));
  const x=(phase:number)=>6+268*phase;
  const y=(value:number)=>47-39*value;
  const path=values.map((v,i)=>[x(i/(values.length-1)),y(v)].join(',')).join(' ');
  return <section className="ccr-source" aria-label="Film reference">
    <div className="ccr-kicker">Film reference</div>
    <h3>{study.title}</h3>
    <svg viewBox="0 0 280 56" aria-hidden="true">
      <path d="M6 8H274 M6 27.5H274 M6 47H274" stroke="#32465b" strokeDasharray="3 4"/>
      <polyline points={path} fill="none" stroke="#80dcd4" strokeWidth="2.5" strokeLinejoin="round"/>
      <path d={`M${x(progress)} 3v50`} stroke="#ffa05d"/>
      <circle cx={x(progress)} cy={y(motionCurve(values,progress))} r="4.5" fill="#ffa05d" stroke="#101c2b"/>
    </svg>
    <small>Relative motion · Aligned to play time</small>
    <p>{study.cue}</p>
    <button type="button" onClick={()=>seek(marker)}>
      <Crosshair size={16}/>{study.landmark}<span>{marker.toFixed(2)} s</span>
    </button>
    <a href={study.url} target="_blank" rel="noreferrer">{study.credit} <ArrowUpRight aria-hidden="true" size={15}/></a>
  </section>;
}
