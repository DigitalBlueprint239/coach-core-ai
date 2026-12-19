import {afterEach,describe,expect,it,vi} from 'vitest';
import fixture from './__fixtures__/legacy-station-report-fixture.json';
import {freshDay,type Day} from './practice';
import {decode,restore,save} from './session';
import {currentReports,reportHistory,validStationLog} from './stationHistory';
import {markRep,periodKey,POSITION_COACH,prompts,replyToStation,reportStation,responses,stationLog,totals} from './staffState';

const key=periodKey(1);
const file=(day:Day,group:string,author=POSITION_COACH)=>reportStation(day,key,group,prompts[0],author);
const reload=(day:Day)=>decode(JSON.stringify({day,role:'Coach'}))!.day;
afterEach(()=>{vi.restoreAllMocks();sessionStorage.clear();});
describe('station sessions',()=>{
  it('files independent WR, QB and OL totals with replies in reverse order and no lost snapshots',()=>{
    let d=freshDay();
    d=file(markRep(d,key,'Met','WR'),'WR');
    d=file(markRep(d,key,'Repeat','QB'),'QB');
    d=file(markRep(d,key,'Met','OL'),'OL');
    for(const i of [3,2,1])d=replyToStation(d,responses[i-1],'r'+i);
    d=reload(d);
    expect(stationLog(d).reports.map(r=>[r.group,r.met,r.count,r.replies[0].response]))
      .toEqual([['WR',1,1,responses[0]],['QB',0,1,responses[1]],['OL',1,1,responses[2]]]);
    d=file(markRep(d,key,'Repeat','WR'),'WR');
    expect(save({role:'Coach',day:d})).toBe(true);
    const restored=restore().day;
    const history=stationLog(restored);
    expect(currentReports(history).map(r=>r.id)).toEqual(['r4','r2','r3']);
    expect(history.reports[3]).toMatchObject({id:'r4',supersedes:'r1',count:2,met:1,replies:[]});
    expect(history.reports[0].replies[0]).toMatchObject({response:responses[0]});
    expect(totals(restored,key,'WR')).toMatchObject({count:2,met:1});
    expect(totals(restored,key,'QB')).toMatchObject({count:1,met:0});
    expect(totals(restored,key,'OL')).toMatchObject({count:1,met:1});
    expect(totals(restored,key).count).toBe(4);
  });
  it('keeps different authors and activities independent even for the same group',()=>{
    let d=file(markRep(freshDay(),key,'Met','WR','Coach A'),'WR','Coach A');
    d=file(markRep(d,key,'Repeat','WR','Coach B'),'WR','Coach B');
    d=markRep(d,key,'Undo','WR','Coach B');
    d=reload(markRep(d,periodKey(2),'Met','WR','Coach B'));
    expect(currentReports(stationLog(d)).map(r=>[r.author,r.count,r.met])).toEqual([['Coach A',1,1],['Coach B',1,0]]);
    expect(totals(d,key,'WR','Coach A').count).toBe(1);
    expect(totals(d,key,'WR','Coach B').count).toBe(0);
    expect(totals(d,periodKey(2),'WR','Coach B').count).toBe(1);
  });
  it('migrates legacy once without inventing a coach, moving a reply or claiming old reps',()=>{
    const legacy=reload({...freshDay(),...fixture.legacy} as Day);
    expect(stationLog(legacy)).toEqual(fixture.expectedFromLegacy);
    expect(replyToStation(legacy,responses[3],'r1')).toBe(legacy);
    expect(reportStation(legacy,'mesh','QB',prompts[1]).staff.report?.count).toBe(0);
    expect(totals(legacy,'mesh','WR').count).toBe(0);
    const next=reload(reportStation(markRep(legacy,'mesh','Repeat','WR'),'mesh','WR',prompts[0],POSITION_COACH));
    expect(stationLog(next).reports).toHaveLength(2);
    expect(stationLog(next).reports[0]).toEqual(fixture.expectedFromLegacy.reports[0]);
    expect(stationLog(next).reports[1]).toMatchObject({count:1,met:0,replies:[]});
    expect(stationLog(next).reports[1].supersedes).toBeUndefined();
  });
  it('validates IDs, matching supersession, report mirrors and practice scope before restoring',()=>{
    const d=file(file(file(freshDay(),'WR'),'QB'),'WR');
    const good=stationLog(replyToStation(d,responses[0],'r2'));
    for(const change of [{id:'r20'},{supersedes:'r2'},{supersedes:undefined}]){
      const reports=good.reports.map((r,i)=>i===2?{...r,...change}:r);
      expect(validStationLog({...good,reports})).toBe(false);
    }
    const broken=JSON.parse(JSON.stringify(good));
    broken.reports[1].replies[0].id='r1-a1';
    expect(validStationLog(broken)).toBe(false);
    const raw=JSON.stringify({day:d,role:'Coach'});
    expect(decode(raw.replace('practice-2026-12-15','other'))).toBeUndefined();
    expect(decode(raw.replace('"report":{"group":"WR"','"report":{"group":"QB"'))).toBeUndefined();
  });
  it('retains the previous valid session when quota or validation prevents writes',()=>{
    const saved=file(freshDay(),'WR');
    expect(save({role:'Assistant',day:saved})).toBe(true);
    expect(save({role:'Assistant',day:{...saved,attendanceNote:'invalid'}})).toBe(false);
    vi.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw new Error('Quota exceeded')});
    expect(save({role:'Coach',day:file(saved,'QB')})).toBe(false);
    expect(restore()).toMatchObject({role:'Assistant',day:saved});
  });
  it('preserves each prior reply across 5 periods × 8 groups × 5 notes × 4 replies and restore',()=>{
    const base=freshDay();
    const groups=['Team',...new Set(base.roster.map(p=>p.pos))];
    let checked=0;
    for(const activity of base.done.map((_,i)=>periodKey(i)))for(const group of groups){
      const observed=markRep(base,activity,'Met',group);
      for(const note of prompts)for(const response of responses){
        const filed=reportStation(observed,activity,group,note,POSITION_COACH);
        const answered=replyToStation(filed,response,'r1');
        const changed=markRep(answered,activity,'Repeat',group);
        const restored=reload(reportStation(changed,activity,group,note,POSITION_COACH));
        const [original,current]=stationLog(restored).reports;
        expect(original).toMatchObject({activity,group,note,count:1,met:1,replies:[{response}]});
        expect(current).toMatchObject({activity,group,note,count:2,met:1,supersedes:'r1',replies:[]});
        expect(totals(restored,activity,group)).toEqual({count:2,met:1,repeat:1});
        checked++;
      }
    }
    expect(checked).toBe(800);
  });
  it('preserves all 800 refreshes, with replies only on the original snapshots',()=>{
    let day=freshDay();
    const groups=['WR','QB','OL','DL'];
    for(const group of groups)day=replyToStation(file(markRep(day,key,'Met',group),group),responses[1]);
    for(let i=0;i<800;i++){
      const group=groups[i%4];
      day=file(markRep(day,key,i%3===0?'Met':'Repeat',group),group);
      if(i%100===99)day=reload(day);
    }
    const log=stationLog(day);
    expect(log.reports).toHaveLength(804);
    for(const current of currentReports(log)){
      const history=reportHistory(log,current);
      expect(history).toHaveLength(201);
      expect(current.count).toBe(201);
      expect(history[0].replies[0].response).toBe(responses[1]);
      expect(history.slice(1).every(r=>!r.replies.length)).toBe(true);
    }
  });
});
