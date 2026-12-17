import React from 'react';
import {cleanup,fireEvent,render,screen,within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {FilmLibrary,useFilmLibrary} from './FilmLibrary';
import {listFilms,timeLabel,validateFilm,type LocalFilm} from './filmLibraryModel';

function DemoShell(){
  const library=useFilmLibrary();
  const [open,show]=React.useState(true);
  return <>
    <button onClick={()=>show(!open)}>{open?'Leave film room':'Film room'}</button>
    <button onClick={library.reset}>Reset demo</button>
    {open&&<FilmLibrary library={library}><p>Real teaching clips</p></FilmLibrary>}
  </>;
}
const button=(name:string|RegExp)=>screen.getByRole('button',{name});
const video=(name:string)=>new File(['football'],name,{type:'video/mp4',lastModified:1});
const details={folder:'Our team' as const,name:'Practice',date:'2026-01-02'};
const film:LocalFilm={...details,id:1,file:video('game.mp4'),marks:[{at:2,note:'Corner pressure'}],position:{current:0}};

describe('film organization',()=>{
  it('sorts by film date, searches notes and file names, and keeps folders separate',()=>{
    const second={...film,id:2,file:video('friday.mp4'),date:'2026-02-28',marks:[]};
    const films=[film,second,{...second,id:3,folder:'Next opponent' as const}];
    expect(listFilms(films,'Our team','')).toEqual([second,film]);
    expect(listFilms(films,'Our team','  CoRnEr   game  ')).toEqual([film]);
    expect(listFilms(films,'Our team','Feb 28 friday')).toEqual([second]);
    expect(listFilms(films,'Past opponents','friday')).toEqual([]);
    expect(timeLabel(3812.71)).toBe('1:03:32.7');
  });
  it('validates every file and rejects duplicate or blank imports in the same folder',()=>{
    expect(validateFilm([],details,[])).toMatch(/Choose/);
    expect(validateFilm([film.file,new File([],'empty.mp4',{type:'video/mp4'})],details,[])).toMatch(/empty/);
    expect(validateFilm([new File(['x'],'no.mp4',{type:'text/plain'})],details,[])).toMatch(/video/);
    expect(validateFilm([film.file,film.file],details,[])).toMatch(/already/);
    expect(validateFilm([video('game.mp4')],details,[film])).toMatch(/already/);
    expect(validateFilm([video('game.mp4')],{...details,folder:'Next opponent'},[film])).toBeUndefined();
  });
});

describe('coach film room',()=>{
  const create=vi.fn().mockReturnValue('blob:example'),revoke=vi.fn();
  beforeEach(()=>{
    vi.stubGlobal('URL',class extends URL{static createObjectURL=create;static revokeObjectURL=revoke;});
    vi.spyOn(HTMLMediaElement.prototype,'pause').mockImplementation(()=>{});
  });
  afterEach(()=>{
    cleanup();vi.unstubAllGlobals();vi.restoreAllMocks();vi.clearAllMocks();
  });

  it('keeps scout film and notes through navigation, then moves the clip and releases its URLs',async()=>{
    const user=userEvent.setup();
    const click=(name:string|RegExp)=>user.click(button(name));
    render(<DemoShell/>);
    expect(screen.getByText('Real teaching clips')).toBeVisible();
    await click('Next opponent');
    await click('Add film');
    await user.upload(screen.getByLabelText(/Video files/),[video('one.mp4'),video('two.mp4')]);
    await click('Open film');
    expect(screen.getByRole('alert')).toHaveTextContent(/opponent/);
    await user.type(screen.getByLabelText('Opponent'),'Valley');
    await click('Open film');
    expect(create).toHaveBeenCalledTimes(1);
    const v=screen.getByLabelText('Valley',{selector:'video'}) as HTMLVideoElement;
    expect(button('Mark moment')).toBeDisabled();
    Object.defineProperties(v,{duration:{value:90},videoWidth:{value:1280}});
    fireEvent.loadedMetadata(v);
    v.currentTime=7.43;
    await click('Mark moment');
    const note=screen.getByLabelText('Note at 0:07.4');
    expect(note).toHaveFocus();
    await user.type(note,'Check puller');
    await click('Mark moment');
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    await click('Back 5s');
    expect(v.currentTime).toBeCloseTo(2.43);
    await click('Return to 0:07.4');
    expect(v.currentTime).toBeCloseTo(7.43);
    await click('Half speed');
    expect(v.playbackRate).toBe(.5);
    await click('Remove moment at 0:07.4');
    await click('Undo');
    expect(screen.getByRole('textbox')).toHaveValue('Check puller');
    await click('Leave film room');
    expect(revoke).toHaveBeenCalledWith('blob:example');
    await click('Film room');
    expect(screen.getByRole('textbox')).toHaveValue('Check puller');
    await user.type(screen.getByRole('searchbox'),'puller');
    expect(within(screen.getByRole('complementary')).queryByText('two.mp4')).toBeNull();
    await click('Edit details');
    await user.selectOptions(screen.getByLabelText('Folder'),'Past opponents');
    await click('Save changes');
    expect(button('Past opponents')).toHaveAttribute('aria-pressed','true');
    expect(screen.getByRole('textbox')).toHaveValue('Check puller');
    await click('Remove film');
    await click('Remove from demo');
    expect(screen.queryByLabelText('Valley')).toBeNull();
    await click('Next opponent');
    expect(screen.getByText('two.mp4',{selector:'button small'})).toBeVisible();
    await click('Reset demo');
    expect(revoke).toHaveBeenCalledTimes(create.mock.calls.length);
    await click('Next opponent');
    expect(screen.queryByLabelText('Valley')).toBeNull();
  });

  it('supports a single practice file without metadata and handles an unsupported video',async()=>{
    const user=userEvent.setup();
    render(<DemoShell/>);
    await user.click(button('Our team'));
    await user.click(button('Add film'));
    await user.upload(screen.getByLabelText(/Video files/),video('Wednesday.mp4'));
    await user.click(button('Open film'));
    fireEvent.error(screen.getByLabelText('Wednesday',{selector:'video'}));
    expect(screen.getByRole('alert')).toHaveTextContent('H.264');
    await user.click(button('Teaching clips'));
    expect(revoke).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Real teaching clips')).toBeVisible();
  });
});
