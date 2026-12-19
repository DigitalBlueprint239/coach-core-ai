import React,{useId} from 'react';
import type {LessonLanguageChoice} from '../playbook2/v4/useLessonLanguage';
import './lessonLanguage.css';

export function LessonLanguage({choice}:{choice:LessonLanguageChoice}){
  const id=useId();
  return <div className="hub-lesson-language">
    <div>
      <label htmlFor={id}>Lesson language</label>
      <small id={id+'-scope'}>{choice.readOnly?'Cues in this view only':'Teaching cues only'}</small>
    </div>
    <select id={id} value={choice.es?'es':'en'} aria-describedby={id+'-scope'}
      onChange={event=>choice.language(event.target.value==='es')}>
      <option value="en" lang="en">English</option>
      <option value="es" lang="es">Español</option>
    </select>
    {choice.failed&&<small role="status">Language changed for this view only. Browser storage is unavailable.</small>}
  </div>;
}
