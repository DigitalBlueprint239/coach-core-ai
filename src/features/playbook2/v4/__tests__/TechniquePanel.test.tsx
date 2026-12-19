// @vitest-environment jsdom
import React from 'react';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import {SPREAD_FORMATIONS} from '../../../../football-core/content/formations.spread';
import {createPlayDocV4} from '../../../../football-core/playDocumentV4';
import {setDefense} from '../../../../football-core/playEditsV4';
import {createStaffRulebook,exportStaffRulebook,importStaffRulebook,setStaffTerm,setTechniqueStyle,techniqueStyle} from '../../../../football-core/staffRulebook';
import {dlTechniques} from '../../../../football-core/dlTechniques';
import {FrontStrip, TechniquePanel, TechniqueSettings} from '../TechniquePanel';
import {readInstall} from '../useInstall';
import {StaffAccount} from '../staffStorage';

const trey=setDefense(createPlayDocV4('demo-tech',SPREAD_FORMATIONS.find(f=>f.id==='trey-right')!), 'cover-3');
const play={...trey,defense:{...trey.defense!,defenders:trey.defense!.defenders.map(d=>d.role==='DE-S'?{...d,at:{x:6.25,y:1.3}}:d)}};
afterEach(()=>{cleanup();vi.restoreAllMocks();localStorage.clear();});
it('round trips the staff numbering, leaves independent terms and future seasons alone and skips a no-op',()=>{
  const rb=createStaffRulebook(play.teamId,play.ruleProfileId);
  const named=setStaffTerm(rb,'2026','defense','NT','Anchor');
  const revised=setTechniqueStyle(named,'2026','sequential');
  expect(revised.version).toBe(named.version+1);
  expect(setTechniqueStyle(revised,'2026','sequential')).toBe(revised);
  const restored=importStaffRulebook(exportStaffRulebook(revised));
  expect(techniqueStyle(restored,'2026')).toBe('sequential');
  expect(techniqueStyle(restored,'2027')).toBe('classic');
  expect(restored.seasons['2026'].terminology).toEqual(named.seasons['2026'].terminology);
  expect(techniqueStyle(setTechniqueStyle(restored,'2026','classic'),'2026')).toBe('classic');
  expect(()=>setTechniqueStyle(rb,'__proto__','classic')).toThrow();
});
it('changes an attached tight end shade between 7 and 6i without changing play geometry or another account',()=>{
  const before=readInstall(play,'coach');
  render(<StaffAccount.Provider value="coach"><TechniqueSettings play={play}/><TechniquePanel play={play} active onToggle={vi.fn()}/></StaffAccount.Provider>);
  expect(dlTechniques(play).some(t=>t.code==='7')).toBe(true);
  const list=screen.getByRole('list',{name:'Defensive line alignments'});
  expect(list).toHaveTextContent('7Inside shoulder of right tight end');
  fireEvent.change(screen.getByLabelText('Tight end techniques'),{target:{value:'sequential'}});
  expect(list).toHaveTextContent('6iInside shoulder of right tight end');
  expect(readInstall(play,'coach').projected).toEqual(before.projected);
  expect(readInstall(play,'coach').check).toEqual(before.check);
  expect(readInstall(play,'other').staff).toEqual(before.staff);
  expect(before.saveBook(setTechniqueStyle(before.staff,before.jurisdiction.season,'sequential'))).toBe(false);
});
it('reports failed saves, keeps the original value and does not show success',()=>{
  render(<TechniqueSettings play={play}/>);
  vi.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw new Error('Quota');});
  const picker=screen.getByLabelText('Tight end techniques');
  fireEvent.change(picker,{target:{value:'sequential'}});
  expect(picker).toHaveValue('classic');
  expect(screen.getByText(/Could not save the numbering/)).toBeTruthy();
  expect(screen.queryByText('Defensive line numbering saved.')).toBeNull();
});
it('lets a coach inspect the line without moving a player or changing the call',()=>{
  const before=JSON.stringify(play);
  const {container}=render(<FrontStrip play={play} style="classic"/>);
  fireEvent.click(screen.getByRole('button',{name:/^NT · 1/}));
  expect(container.querySelector('.dl-caption')).toHaveTextContent('At the snap · Left shoulder of center');
  expect(JSON.stringify(play)).toEqual(before);
});
