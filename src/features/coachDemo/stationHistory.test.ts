// @vitest-environment node
import {describe,expect,it} from 'vitest';
import fixture from './__fixtures__/legacy-station-report-fixture.json';
import {freshDay} from './practice';
import {draft,markRep,prompts,replyToStation,reportStation,responses,submitCall,totals,type StaffState} from './staffState';
import {
  currentReports,emptyStationLog,fileStationReport,fromLegacy,isSuperseded,replyToReport,reportHistory,
  validStationLog,type StationLog,
} from './stationHistory';

type Step=(typeof fixture.scenario)[number];
const run=(steps:Step[],log:StationLog=emptyStationLog())=>steps.reduce((acc,s)=>'reportId' in s&&s.reportId
  ?replyToReport(acc,s.reportId,s.author,s.response,s.at)
  :fileStationReport(acc,s as Extract<Step,{op:'file'}>&{practiceId:string;activity:string;group:string;note:string;met:number;count:number}),log);

describe('additive station-report history (adapter contract)',()=>{
  it('migrates the legacy single slot without losing the head-coach reply',()=>{
    const log=fromLegacy(fixture.legacy.staff as Pick<StaffState,'report'>,fixture.legacy.attendanceNote,fixture.context);
    expect(log).toEqual(fixture.expectedFromLegacy);
    expect(validStationLog(log)).toBe(true);
  });
  it('matches the legacy fixture produced by the live single-slot code',()=>{
    const live=replyToStation(reportStation(markRep(submitCall(freshDay(),'mesh',draft(),false),'mesh','Met'),'mesh','WR',prompts[0]),responses[1]);
    expect(live.staff.report).toEqual(fixture.legacy.staff.report);
    expect(live.attendanceNote).toBe(fixture.legacy.attendanceNote);
  });
  it('keeps WR and QB reports apart, replies in reverse order, and a refresh supersedes without erasing',()=>{
    const log=run(fixture.scenario);
    expect(log).toEqual(fixture.expectedAfterScenario.log);
    expect(currentReports(log).map(r=>r.id)).toEqual(fixture.expectedAfterScenario.currentReportIds);
    expect(log.reports.filter(r=>isSuperseded(log,r.id)).map(r=>r.id)).toEqual(fixture.expectedAfterScenario.superseded);
    expect(reportHistory(log,log.reports[0]).map(r=>r.id)).toEqual(['r1','r3']);
    expect(validStationLog(JSON.parse(JSON.stringify(log)))).toBe(true);
  });
  it('freezes rep totals at filing time and keeps live totals separate',()=>{
    let day=markRep(submitCall(freshDay(),'mesh',draft(),false),'mesh','Met');
    const log=fileStationReport(emptyStationLog(),{practiceId:'p',activity:'mesh',group:'WR',author:'A',note:prompts[0],...totals(day,'mesh'),at:1});
    day=markRep(day,'mesh','Repeat');
    expect(totals(day,'mesh').count).toBe(2);
    expect(log.reports[0]).toMatchObject({met:1,count:1});
  });
  it('rejects unknown notes, responses, report ids and malformed logs',()=>{
    const base=run(fixture.scenario.slice(0,1));
    expect(fileStationReport(base,{practiceId:'p',activity:'mesh',group:'WR',author:'A',note:'free text',met:0,count:0,at:1})).toBe(base);
    expect(fileStationReport(base,{practiceId:'p',activity:'mesh',group:'WR',author:'A',note:prompts[0],met:2,count:1,at:1})).toBe(base);
    expect(replyToReport(base,'r9','Head coach',responses[0],2)).toBe(base);
    expect(replyToReport(base,'r1','Head coach','anything',2)).toBe(base);
    expect(fromLegacy({},'',{practiceId:'p',at:0})).toEqual(emptyStationLog());
    for (const broken of [null,[],{...base,schema:'v0'},{...base,seq:0},
      {...base,reports:[{...base.reports[0],supersedes:'r0'}]},{...base,reports:[{...base.reports[0],extra:1}]},
      {...base,reports:[base.reports[0],base.reports[0]]}]) expect(validStationLog(broken)).toBe(false);
  });
});
