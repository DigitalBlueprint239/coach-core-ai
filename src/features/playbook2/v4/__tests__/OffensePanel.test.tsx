import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import React,{ useState } from 'react';
import { SPREAD_FORMATIONS } from '../../../../football-core/content/formations.spread';
import { createPlayDocV4, type PlayDocV4 } from '../../../../football-core/playDocumentV4';
import { installPass } from '../../../../football-core/passInstall';
import { flipPlay,setDefense } from '../../../../football-core/playEditsV4';
import { inspectPlayV4 } from '../../../../football-core/checksV4';
import { newZoneRehearsal } from '../../../../football-core/zoneRehearsal';
import { PlayCard } from '../PlayCard';
import { OffensePanel } from '../OffensePanel';
import { FieldSheetV4 } from '../FieldSheetV4';
import { resolveRehearsal, setZoneRelease } from '../../../../football-core/zoneRehearsal';

function Editor({draft}:{draft:PlayDocV4}) {
  const [play,set] = useState(draft);
  const {zone}=inspectPlayV4(play);
  return <>
    <OffensePanel play={play} onChange={set}/>
    <button onClick={()=>set(flipPlay(play))}>Flip</button>
    <div data-testid="field"><FieldSheetV4 play={play} zone={zone} selected="p3" /></div>
    <PlayCard play={play} teamName="Test" />
  </>;
}
const choose=(label:string,value:string)=>fireEvent.change(screen.getByLabelText(label),{target:{value}});
const click=(name:string)=>fireEvent.click(screen.getByRole('button',{name}));
describe('staff calls across the editor and print',()=>{
  it('marks the moving ball and keeps an unfinished combo on paper',()=>{
    const play=setZoneRelease(newZoneRehearsal('demo'),'d2','p3','d6');
    const frame=resolveRehearsal(play).sample(1.1);
    const {container}=render(<><FieldSheetV4 play={play} ball={frame.ball} positions={frame.positions}/>
      <PlayCard play={play} teamName="Test"/></>);
    expect(screen.getByRole('article')).toHaveTextContent('WILL is in the box and has no assigned blocker.');
    expect(screen.getByRole('article')).toHaveTextContent('Both blockers stay on NT.');
    expect(container.querySelectorAll('[data-football]')).toHaveLength(1);
  });
  it('connects a free rusher to a quick answer without treating him as blocked',()=>{
    const play=installPass(setDefense(createPlayDocV4('demo',SPREAD_FORMATIONS[0]),'cover-2'),'slant-flat');
    render(<Editor draft={play}/>);
    click('Protection'); click('Apply protection');
    click('Defense'); choose('Post-snap coverage','cover-3'); click('Rush SAM');
    choose('Hot receiver','p11'); click('Set hot answer');
    const card=screen.getByRole('article');
    expect(card).toHaveTextContent('Half slide right');
    expect(card).toHaveTextContent('Cover 2 → Cover 3');
    expect(card).toHaveTextContent('If SAM comes free, check Z · Slant · right');
    expect(card.querySelector('[data-rusher="SAM"]')).toBeTruthy();
    expect(card.querySelector('[data-free="SAM"]')).toBeTruthy();
    expect(card.querySelector('[data-hot="p11"]')).toBeTruthy();
    click('Flip');
    expect(card).toHaveTextContent('Half slide left');
    expect(card).toHaveTextContent('If SAM comes free, check Z · Slant · left');
    click('Routes'); choose('Pass concept','mesh'); click('Apply routes');
    expect(card).not.toHaveTextContent('If SAM comes free');
    expect(card).toHaveTextContent('Quarterback read · Mesh');
    expect(card.querySelector('[data-hot]')).toBeNull();
  });
  it('highlights both defenders in a coaching release, keeps IDs stable and prints the partner',()=>{
    render(<Editor draft={newZoneRehearsal('demo')}/>);
    click('Climbs'); choose('Release from DT-S','p3'); choose('Linebacker for DT-S','d6'); click('Set climb for DT-S');
    const field=screen.getByTestId('field');
    expect(field.querySelector('[data-second-target="MIKE"]')).toBeTruthy();
    const card=within(screen.getByRole('article'));
    expect(card.getByText('Combo DT-S with RG → MIKE')).toBeVisible();
    click('Flip');
    expect(card.getByText('Combo DT-S with LG → MIKE')).toBeVisible();
    expect(field.querySelector('[data-second-target="MIKE"]')).toBeTruthy();
  });
});
