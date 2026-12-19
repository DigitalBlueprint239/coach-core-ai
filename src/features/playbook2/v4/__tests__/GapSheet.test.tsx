import React from 'react';
import {cleanup,render} from '@testing-library/react';
import {afterEach,describe,expect,it} from 'vitest';
import {newGapPlay} from '../../../../football-core/gapPlays';
import {flipPlay,setDefensiveFront} from '../../../../football-core/playEditsV4';
import {FieldSheetV4} from '../FieldSheetV4';

afterEach(cleanup);
describe('saved run diagrams',()=>{
  it.each(['counter','power','iso'] as const)('draws %s through contact and mirrors the puller',kind=>{
    const call=newGapPlay(kind);
    const {container,rerender}=render(<FieldSheetV4 play={call} readOnly/>);
    const track=(r:string)=>container.querySelector('[data-run-track="'+r+'"]')?.getAttribute('d');
    const before=track('RB');
    expect(before).toBeTruthy();
    expect(track('FB')).toBeTruthy();
    expect(!!track('LG')).toBe(kind!=='iso');
    rerender(<FieldSheetV4 play={flipPlay(call)} readOnly/>);
    expect(track('RB')).toBeTruthy();
    expect(track('RB')).not.toEqual(before);
    expect(track('LG')).toBeUndefined();
    expect(container.querySelector('[aria-label*="Called handoff"]')).toBeTruthy();
    expect(container.querySelector('[aria-label*="no assignment"]')).toBeNull();
    expect(!!track('RG')).toBe(kind!=='iso');
    rerender(<FieldSheetV4 play={setDefensiveFront(call,'nickel-425')} readOnly/>);
    expect(container.querySelector('[data-run-track]')).toBeNull();
  });
});
