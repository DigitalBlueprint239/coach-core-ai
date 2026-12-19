import React from 'react';
import {cleanup,render} from '@testing-library/react';
import {afterEach,expect,it} from 'vitest';
import {starter} from '../../football-core/filmInstall';
import {duplicatePlayDocV4} from '../../football-core/playDocumentV4';
import {clearDrafts,readDraft,saveDraft} from './coachDraftStore';
import {plays} from './catalog';
import {practicePlay} from './rehearsal';
import {approve,prepare} from './studioLesson';
import {PrintedMoments} from './StudioPractice';

afterEach(()=>{cleanup();clearDrafts();});

it('prints the named recipient only on the matching approved staff lesson',()=>{
  const play=practicePlay(plays.find(p=>p.id==='slant-flat')!)!;
  const copy=duplicatePlayDocV4({...play,installPolicy:starter('slant-flat',0)},'slant-flat','Print test');
  const saved=saveDraft(copy,{kind:'new'});
  const draft=prepare(readDraft(saved.id)!,{
    selected:'p6',time:1.06,camera:'end',three:true,teaching:false,clean:false,tactical:true,hidden:false,wide:true,
  },12);
  const {container,rerender}=render(<PrintedMoments rows={[draft]}/>);
  expect(container).toHaveTextContent('Staff draft');
  expect(container).not.toHaveTextContent('Alex Price');
  const approved=approve(draft,'Coach');
  rerender(<PrintedMoments rows={[approved]}/>);
  expect(container).toHaveTextContent('Approved · Lesson 1 · #12 Alex Price');
  rerender(<PrintedMoments rows={[{...approved,recipient:28}]}/>);
  expect(container).toHaveTextContent('Print paused');
  expect(container).not.toHaveTextContent(/Alex Price|Jordan Ellis/);
});
