import React,{useState} from 'react';
import {pauseLabel} from '../playbook2/v4/preSnapCue';
import type {card,LessonReview} from './studioLesson';

type Lesson=NonNullable<ReturnType<typeof card>>;

export function LessonStill({lesson:{still,position,event,time}}:{lesson:Lesson}){
  const {players,ball}=still;
  const you=players.find(p=>p.selected);
  if(!you)return null;
  const points=ball?[...players,ball]:players;
  const left=Math.min(...points.map(p=>p.x)),right=Math.max(...points.map(p=>p.x));
  const high=Math.max(0,...points.map(p=>p.y)),low=Math.min(0,...points.map(p=>p.y));
  const scale=Math.min(448/(right-left||1),152/(high-low||1));
  const x=(v:number)=>240+(v-(right+left)/2)*scale;
  const y=(v:number)=>92-(v-(high+low)/2)*scale;
  const place=you.y===0?'on the line':Math.abs(you.y).toFixed(1)+' yards '+(you.y>0?'beyond':'behind')+' the line';
  return <figure className="lesson-still">
    <figcaption><strong>{event} · {pauseLabel(time)}</strong> <span>Gold ring · You ({position})</span></figcaption>
    <svg viewBox="0 0 480 184" role="img" aria-label={'Paused field. You are '+position+', '+place+'. Offense moves up the field. Circles are offense and crosses are defense.'}>
      {Array.from({length:Math.ceil(92/scale/5)+1},(_,i)=>i*5).flatMap(v=>v?[v,-v]:[0]).map(v=>
        <line key={v} x1="0" x2="480" y1={y(v)} y2={y(v)} stroke={v?'#41817e':'#a9eae7'} strokeDasharray={v?'':'6 4'}/>)}
      {players.map((p,i)=>p.defense?
        <path key={i} transform={'translate('+x(p.x)+' '+y(p.y)+')'} d="M-3.1 -3.1 3.1 3.1 M3.1 -3.1 -3.1 3.1" stroke="#fff" strokeLinecap="round" strokeWidth="2.7"/>:
        <circle key={i} cx={x(p.x)} cy={y(p.y)} r="4.6" fill="#65ecdc" stroke="#123e40" strokeWidth="1.4"/>)}
      {ball&&<ellipse cx={x(ball.x)} cy={y(ball.y)} rx="4" ry="2.5" fill="#be622b" stroke="#fff" strokeWidth="1.25"/>}
      <circle cx={x(you.x)} cy={y(you.y)} r="10" stroke="#ffdd73" strokeWidth="3" fill="none"/>
    </svg>
    <div>○ Offense moves up · × Defense · Dashed line marks the snap</div>
  </figure>;
}

export function ReviewResult({review:{job,key}}:{review:LessonReview}){
  return <p><b>Coach review · {Number(job)+Number(key)} of 2</b><br/>
    Assignment {job?'identified':'needs work'} · First key or landmark {key?'identified':'needs work'}
  </p>;
}

export function ReviewReply({reply,name,review}:{
  reply:NonNullable<Lesson['response']>;name:string;review:(choice:LessonReview|'walkthrough')=>void;
}){
  const [job,setJob]=useState(''),[key,setKey]=useState('');
  return <section className="lesson-reply" aria-label="Player response">
    <h3>{name} · Player response</h3>
    {reply.help&&(reply.walkthrough?<p role="status">Walkthrough confirmed for practice.</p>:
      <><p>Asked for a walkthrough at practice.</p>
        <button type="button" onClick={()=>review('walkthrough')}>Confirm walkthrough for practice</button></>)}
    {reply.answer&&<>
      <p>“{reply.answer}”</p>
      {reply.review?<ReviewResult review={reply.review}/>:<>
        <div className="moment-fields">
          <label>Assignment<select value={job} onChange={e=>setJob(e.target.value)}>
            <option value="">Choose a result</option><option value="yes">Identified</option><option value="no">Needs work</option>
          </select></label>
          <label>First key or landmark<select value={key} onChange={e=>setKey(e.target.value)}>
            <option value="">Choose a result</option><option value="yes">Identified</option><option value="no">Needs work</option>
          </select></label>
        </div>
        <button type="button" className="hub-primary" disabled={!job||!key}
          onClick={()=>review({job:job==='yes',key:key==='yes'})}>Share review with {name}</button>
      </>}
    </>}
  </section>;
}
