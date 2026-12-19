// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {freshDay,type Day} from './practice';
import {draft,markRep,prompts,replyToStation,reportStation,responses,submitCall} from './staffState';

// Regression cases from the original destructive single-slot implementation.
const ready=():Day=>markRep(submitCall(freshDay(),'mesh',draft(),false),'mesh','Met');
const all=(d:Day)=>JSON.stringify(d.staff)+d.attendanceNote;

describe('station reports',()=>{
  it('round-trips one report and one head-coach reply (working control)',()=>{
    const wr=reportStation(ready(),'mesh','WR',prompts[0]);
    const replied=replyToStation(wr,responses[1]);
    expect(replied.staff.report).toMatchObject({group:'WR',activity:'mesh',met:1,count:1,response:responses[1]});
    expect(replied.attendanceNote).toBe(prompts[0]);
  });
  it('keeps the WR report when the QB report is filed',()=>{
    const wr=replyToStation(reportStation(ready(),'mesh','WR',prompts[0]),responses[0]);
    const qb=reportStation(wr,'mesh','QB',prompts[3]);
    expect(qb.staff.report?.group).toBe('QB');
    expect(all(qb)).toContain('"group":"WR"');
    expect(all(qb)).toContain(responses[0]);
  });
  it('keeps the head-coach reply when the same report is refreshed',()=>{
    const wr=replyToStation(reportStation(ready(),'mesh','WR',prompts[0]),responses[2]);
    const more=markRep(wr,'mesh','Repeat');
    const refreshed=reportStation(more,'mesh','WR',prompts[0]);
    expect(refreshed.staff.report?.count).toBe(2);
    expect(all(refreshed)).toContain(responses[2]);
  });
});

describe('station report compatibility view',()=>{
  it('filing QB updates the compatibility view and preserves the WR reply',()=>{
    const wr=replyToStation(reportStation(ready(),'mesh','WR',prompts[0]),responses[0]);
    const qb=reportStation(wr,'mesh','QB',prompts[3]);
    expect(qb.staff.report).toEqual({group:'QB',activity:'mesh',met:1,count:1});
    expect(all(qb)).toContain('"group":"WR"');
    expect(all(qb)).toContain(responses[0]);
    expect(qb.staff.stationLog?.reports[0].replies[0].response).toBe(responses[0]);
  });
  it('refreshing the report keeps the reply only on its original snapshot',()=>{
    const wr=replyToStation(reportStation(ready(),'mesh','WR',prompts[0]),responses[2]);
    const refreshed=reportStation(markRep(wr,'mesh','Repeat'),'mesh','WR',prompts[0]);
    expect(refreshed.staff.report).toEqual({group:'WR',activity:'mesh',met:1,count:2});
    expect(all(refreshed)).toContain(responses[2]);
    expect(refreshed.staff.stationLog?.reports[1]).toMatchObject({supersedes:'r1',replies:[]});
  });
});
