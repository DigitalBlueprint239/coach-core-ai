// Compose the complete pairs with bars above each image. Do not crop the play.
const fs=require('node:fs'),{resolve}=require('node:path'),{spawnSync}=require('node:child_process');
const assert=require('node:assert/strict');
const root=resolve(process.env.CC_LIVE_OUTPUT), file=resolve(root,'Matched.mp4');
const read=sub=>JSON.parse(fs.readFileSync(resolve(root,sub,'matched/results.json'),'utf8'));
const before=read('before'),after=read('.');
assert.deepEqual(after.shots,before.shots);
assert.equal(before.browser,after.browser);
assert.equal(after.frames,before.frames);
const {width:w,height:h}=before.shots[0].clip;
const title={'inside-zone@1':'Inside Zone','slant-flat':'Slant Flat',smash:'Smash'};
const angle={coach:'All 22',end:'End zone',qb:'QB view',contact:'Contact',broadcast:'Follow the play'};
const row=42;
const filters=[]; // pad each original independently below
const print=(txt,x,y,color,when='1')=>"drawtext=fontfile='C\\:/Windows/Fonts/arialbd.ttf':fontsize=22:fontcolor="+color+":x="+x+":y="+y+":text='"+txt+"':enable='"+when+"'";
filters[0]='[0:v]pad=iw:ih+'+row+':0:'+row+':color=0x101f33[old];[1:v]pad=iw:ih+'+row+':0:'+row+':color=0x101f33[new];[old][new]vstack=inputs=2';
filters.push(print('BEFORE',18,11,'0xb7cadb'),print('COACH CORE AI    /    COACHING STUDIO',18,h+row+11,'0x8af2e2'));
for(const s of before.shots){
  assert.equal(s.clip.width,w);assert.equal(s.clip.height,h);
  const label=title[s.id]+'    /    Cover 3    /    '+angle[s.view]+'    /    '+s.speed+'x';
  for(const y of [11,h+row+11])filters.push(print(label,'w-tw-18',y,'white','between(n,'+s.first+','+s.end+')'));
}
const run=(tool,args)=>{
  const out=spawnSync(tool,args,{cwd:root,encoding:'utf8',maxBuffer:2000000});
  if(out.status!==0)throw Error((out.stderr||out.error).toString().slice(-1400));
  return out.stdout;
};
run('ffmpeg',['-loglevel','error','-y','-framerate','24','-i','before/matched/f%04d.jpg',
  '-framerate','24','-i','matched/f%04d.jpg','-filter_complex',filters.join(','),
  '-an','-c:v','libx264','-preset','fast','-threads','4','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',file]);
const stream=JSON.parse(run('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=codec_name,width,height,duration,nb_frames,avg_frame_rate','-of','json',file])).streams[0];
assert.equal(Number(stream.nb_frames),after.frames);
assert.equal(stream.height,2*(h+row));assert.equal(stream.width,w);
run('ffmpeg',['-v','error','-xerror','-i',file,'-f','null','-']);
run('ffmpeg',['-v','error','-y','-ss','21.15','-i',file,'-frames:v','1','-s','760x786','proof.jpg']);
console.log(JSON.stringify(stream));
