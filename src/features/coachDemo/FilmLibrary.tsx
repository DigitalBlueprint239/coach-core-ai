import React,{useEffect,useRef,useState} from 'react';
import {BookmarkPlus,CalendarDays,Clapperboard,History,LockKeyhole,Plus,Shirt,Trash2,Video} from 'lucide-react';
import {filmDate,filmTitle,folders,listFilms,timeLabel,validateFilm,
  type FilmDetails,type FilmSource,type Folder,type LocalFilm,type Moment} from './filmLibraryModel';
import './filmLibrary.css';

export function useFilmLibrary(){
  const [source,open]=useState<FilmSource>('Teaching clips');
  const [films,replace]=useState<LocalFilm[]>([]);
  const [current,remember]=useState<Partial<Record<Folder,number>>>({});
  const select=(folder:Folder,id:number)=>remember(byFolder=>({...byFolder,[folder]:id}));
  const serial=useRef(0);
  const save=(details:FilmDetails,files:File[],edit?:LocalFilm)=>{
    const added=edit?[{...edit,...details}]:files.map(file=>({
      ...details,id:++serial.current,file,marks:[],position:{current:0},
    }));
    replace(all=>[...added,...all.filter(f=>f.id!==edit?.id)]);
    select(details.folder,added[0].id);
    open(details.folder);
  };
  const mark=(id:number,marks:Moment[])=>replace(all=>all.map(f=>f.id===id?{...f,marks}:f));
  const remove=(id:number)=>replace(all=>all.filter(f=>f.id!==id));
  const teaching=()=>open('Teaching clips');
  return {source,open,films,current,select,save,mark,remove,teaching,
    reset:()=>{teaching();replace([]);remember({});}};
}
type Library=ReturnType<typeof useFilmLibrary>;
const sources={'Teaching clips':Clapperboard,'Our team':Shirt,'Next opponent':CalendarDays,'Past opponents':History};
const descriptions:Record<Folder,string>={
  'Our team':'Review a game or practice. Mark the plays your team needs to work on.',
  'Next opponent':'Study your next matchup. Mark formations and tendencies to prepare for.',
  'Past opponents':'Find earlier matchups and revisit the plays that gave your team trouble.',
};

export function FilmLibrary({library,children}:{library:Library;children:React.ReactNode}){
  const {source,open}=library;
  return <>
    <div role="group" className="film-sources" aria-label="Choose film">
      {(Object.keys(sources) as FilmSource[]).map(folder=>{
        const Icon=sources[folder];
        return <button key={folder} aria-pressed={folder===source} onClick={()=>open(folder)}>
          <Icon aria-hidden/>{folder}
        </button>;
      })}
    </div>
    {source==='Teaching clips'?children:<Shelf key={source} folder={source} library={library}/>}
  </>;
}

function Shelf({folder,library}:{folder:Folder;library:Library}){
  const {films,current,select,save,mark,remove}=library;
  const [editor,edit]=useState<'add'|LocalFilm>();
  const [query,search]=useState('');
  const all=listFilms(films,folder,'');
  const matching=query.trim()?listFilms(films,folder,query):all;
  const active=all.find(f=>f.id===current[folder])??all[0];
  const focusFilm=()=>requestAnimationFrame(()=>document.getElementById('film-title')?.focus());
  const add=<button className={active?'':'hub-primary'} onClick={()=>edit('add')}><Plus aria-hidden/>Add film</button>;
  return <div className="film-shelf">
    <p className="film-local"><LockKeyhole aria-hidden/>Use only authorized film. Anyone here can switch to coach. Videos and notes stay in this tab until refresh, reset or the end of a pilot task.</p>
    {editor?<FilmEditor folder={folder} films={films} initial={editor==='add'?undefined:editor}
        cancel={()=>{edit(undefined);focusFilm();}} submit={(details,files,existing)=>{
          save(details,files,existing);search('');edit(undefined);focusFilm();
        }}/>:
      !active?<div className="film-empty"><Video aria-hidden/><h2 id="film-title" tabIndex={-1}>{folder}</h2><p>{descriptions[folder]}</p>{add}</div>:
      <div className="film-workspace">
        <FilmViewer key={active.id} film={active} change={marks=>mark(active.id,marks)}
          edit={()=>edit(active)} remove={()=>{search('');remove(active.id);focusFilm();}}/>
        <aside className="film-index" aria-label={folder+' film'}>
          <div className="hub-line"><h2>{folder}</h2>{add}</div>
          <label>Find film
            <input type="search" value={query} onChange={e=>search(e.target.value)} placeholder="Team, date or note"/>
          </label>
          <div className="film-results">
            {matching.map(f=><button key={f.id} aria-pressed={f.id===active.id} onClick={()=>{
              select(folder,f.id);focusFilm();
            }}>
              <strong>{filmTitle(f)}</strong>
              <small>{[filmDate(f.date),f.file.name].filter(Boolean).join(' · ')}</small>
              {f.marks.length>0&&<small>{f.marks.length} marked {f.marks.length===1?'play':'plays'}</small>}
            </button>)}
            {!matching.length&&<p role="status">No matches in this folder. <button className="hub-link" onClick={()=>search('')}>Show all film</button></p>}
          </div>
        </aside>
      </div>}
  </div>;
}

function FilmEditor({folder,films,initial,cancel,submit}:{
  folder:Folder;films:LocalFilm[];initial?:LocalFilm;cancel:()=>void;submit:Library['save'];
}){
  const [target,move]=useState(folder);
  const [error,report]=useState<string>();
  const title=useRef<HTMLHeadingElement>(null);
  useEffect(()=>title.current?.focus(),[]);
  return <form className="film-editor" noValidate onSubmit={e=>{
    e.preventDefault();
    const form=e.currentTarget;
    const data=new FormData(form);
    const files=initial?[initial.file]:Array.from((form.elements.namedItem('filmFiles') as HTMLInputElement).files??[]);
    const details={folder:target,name:String(data.get('game')).trim(),date:String(data.get('date'))};
    const message=validateFilm(files,details,films.filter(f=>f.id!==initial?.id));
    if(message){report(message);return;}
    submit(details,files,initial);
  }}>
    <h2 tabIndex={-1} ref={title}>{initial?'Edit film details':'Add film to '+folder}</h2>
    {initial?<label>Folder
      <select value={target} onChange={e=>move(e.target.value as Folder)}>
        {folders.map(name=><option key={name}>{name}</option>)}
      </select>
    </label>:<label>Video files
      <input type="file" multiple required name="filmFiles" accept="video/*,.mp4,.mov,.m4v,.webm"/>
      <small>Choose one or more videos from the same game or practice.</small>
    </label>}
    <label>{target==='Our team'?'Game or practice name (optional)':'Opponent'}
      <input name="game" required={target!=='Our team'} defaultValue={initial?.name} maxLength={80} autoComplete="off"
        placeholder={target==='Our team'?'Friday practice':'Team name'}/>
    </label>
    <label>Film date (optional)<input type="date" name="date" defaultValue={initial?.date}/></label>
    {error&&<p role="alert">{error}</p>}
    <div className="hub-line"><button type="button" onClick={cancel}>Cancel</button>
      <button type="submit" className="hub-primary">{initial?'Save changes':'Open film'}</button>
    </div>
  </form>;
}

function FilmViewer({film,change,edit,remove}:{
  film:LocalFilm;change:(marks:Moment[])=>void;edit:()=>void;remove:()=>void;
}){
  const {file,marks,position}=film;
  const [ready,loaded]=useState(false),[failed,fail]=useState(false),[confirm,ask]=useState(false);
  const [lastRemoved,remember]=useState<Moment>();
  const [slow,halfSpeed]=useState(false);
  const video=useRef<HTMLVideoElement>(null);
  const notes=useRef(new Map<number,HTMLTextAreaElement>());
  const pending=useRef<number|undefined>(undefined);
  useEffect(()=>{
    const v=video.current!;
    let url:string;
    try{url=URL.createObjectURL(file);}catch{fail(true);return;}
    v.src=url;
    return ()=>{
      v.removeAttribute('src');
      URL.revokeObjectURL(url);
    };
  },[file]);
  useEffect(()=>{
    if(pending.current!==undefined){
      notes.current.get(pending.current)?.focus();
      pending.current=undefined;
    }
  },[marks]);
  const canSeek=ready&&!failed;
  const seek=(t:number)=>{
    const v=video.current!;
    v.pause();
    v.currentTime=Math.min(v.duration,Math.max(0,t));
    position.current=v.currentTime;
  };
  const addMark=(m:Moment)=>{
    remember(undefined);
    const existing=marks.find(x=>timeLabel(x.at)===timeLabel(m.at));
    if(existing){notes.current.get(existing.at)?.focus();return;}
    pending.current=m.at;
    change([...marks,m].sort((a,b)=>a.at-b.at));
  };
  return <article className="film-viewer" aria-labelledby="film-title">
    <div className="hub-line">
      <div><h2 id="film-title" tabIndex={-1}>{filmTitle(film)}</h2>
        <small>{[filmDate(film.date),file.name].filter(Boolean).join(' · ')}</small></div>
      <button className="hub-link" onClick={edit}>Edit details</button>
    </div>
    <video ref={video} aria-label={filmTitle(film)} muted controls playsInline preload="metadata"
      disablePictureInPicture disableRemotePlayback
      onLoadedMetadata={e=>{
        const v=e.currentTarget;
        if(!v.videoWidth||!Number.isFinite(v.duration)||!v.duration){fail(true);return;}
        if(position.current>0&&position.current<v.duration)v.currentTime=position.current;
        loaded(true);
      }} onError={()=>fail(true)}
      onRateChange={e=>halfSpeed(e.currentTarget.playbackRate===.5)}
      onTimeUpdate={e=>{position.current=e.currentTarget.currentTime;}}/>
    {failed?<p role="alert">This browser can’t play that video. Try adding an MP4 with H.264 video.</p>:
      <div className="film-transport">
        <button disabled={!canSeek} onClick={()=>seek(video.current!.currentTime-5)}>Back 5s</button>
        <button disabled={!canSeek} onClick={()=>seek(video.current!.currentTime+5)}>Forward 5s</button>
        <button disabled={!canSeek} aria-pressed={slow} onClick={()=>{video.current!.playbackRate=slow?1:.5;}}>Half speed</button>
        <button className="hub-primary" disabled={!canSeek} onClick={()=>{
          const v=video.current!;
          v.pause();
          addMark({at:v.currentTime,note:''});
        }}><BookmarkPlus aria-hidden/>Mark moment</button>
      </div>}
    {marks.length>0&&<div className="film-marks">
      <div className="hub-line"><h3>Marked moments</h3><small>Notes save as you type in this tab.</small></div>
      {marks.map(m=><div className="film-mark" key={m.at}>
        <button disabled={!canSeek} aria-label={'Return to '+timeLabel(m.at)} onClick={()=>seek(m.at)}>{timeLabel(m.at)}</button>
        <textarea aria-label={'Note at '+timeLabel(m.at)} value={m.note} maxLength={200} rows={1} autoComplete="off" placeholder="Add a note (optional)"
          ref={el=>{if(el)notes.current.set(m.at,el);else notes.current.delete(m.at);}}
          onChange={e=>change(marks.map(x=>x===m?{...m,note:e.target.value}:x))}/>
        <button aria-label={'Remove moment at '+timeLabel(m.at)} onClick={()=>{
          remember(m);change(marks.filter(x=>x!==m));
        }}><Trash2 aria-hidden/></button>
      </div>)}
    </div>}
    {lastRemoved&&<p role="status">Moment removed. <button className="hub-link" onClick={()=>addMark(lastRemoved)}>Undo</button></p>}
    {confirm?<div className="hub-line"><p>Remove this film and its notes from the demo? Your original file stays on this device.</p>
      <button onClick={()=>ask(false)}>Cancel</button><button onClick={remove}>Remove from demo</button></div>:
      <button className="hub-link" onClick={()=>ask(true)}>Remove film</button>}
  </article>;
}
