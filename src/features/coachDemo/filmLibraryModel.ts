export const folders=['Our team','Next opponent','Past opponents'] as const;
export type Folder=typeof folders[number];
export type FilmSource='Teaching clips'|Folder;
export type FilmDetails={folder:Folder;name:string;date:string};
export type Moment={at:number;note:string};

// File objects, notes and playback positions live only in the current demo.
// Keep them out of Day, session storage, the study export and player lessons.
export type LocalFilm=FilmDetails&{
  id:number; file:File; marks:Moment[]; position:{current:number};
};

export function filmTitle(film:LocalFilm){
  return film.name||film.file.name.replace(/\.[^./]+$/,'')||film.file.name;
}

export function filmDate(date:string) {
  return date ? new Date(date+'T12:00:00').toLocaleDateString('en-US',{
    month:'short',day:'numeric',year:'numeric',
  }):'';
}

export function timeLabel(at:number){
  const seconds=Math.floor(at),m=Math.floor(seconds/60),s=String(seconds%60).padStart(2,'0');
  return (m>=60?Math.floor(m/60)+':'+String(m%60).padStart(2,'0'):m)+':'+s+'.'+Math.floor(at*10)%10;
}

export function validateFilm(files:File[],details:FilmDetails,others:LocalFilm[]){
  if(!files.length)return 'Choose at least one video from this device.';
  if(details.folder!=='Our team'&&!details.name.trim())return 'Enter the opponent’s name.';
  const known=new Set<string>();
  for(const file of files){
    if(!file.size||!(file.type.startsWith('video/')||(!file.type&&/\.(mp4|m4v|webm|mov)$/i.test(file.name)))){
      return file.name+' is empty or isn’t a video. Choose an MP4, MOV or WebM file.';
    }
    const key=JSON.stringify([file.name,file.size,file.lastModified]);
    if(known.has(key)||others.some(x=>x.folder===details.folder&&
      x.file.name===file.name&&x.file.size===file.size&&x.file.lastModified===file.lastModified)){
      return file.name+' is already in '+details.folder+'. Choose another file.';
    }
    known.add(key);
  }
}

export function listFilms(films:LocalFilm[],folder:Folder,query:string){
  const words=query.trim().toLowerCase().split(/\s+/);
  return films.filter(f=>{
    if(f.folder!==folder)return false;
    const text=[f.name,f.file.name,f.date,filmDate(f.date),...f.marks.map(m=>m.note)].join(' ').toLowerCase();
    return words.every(word=>text.includes(word));
  }).sort((a,b)=>b.date.localeCompare(a.date)||b.id-a.id);
}
