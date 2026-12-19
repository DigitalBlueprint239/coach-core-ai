import { describe, expect, it } from 'vitest';
import { plays } from '../../features/coachDemo/catalog';
import { practiceLooks } from '../../features/coachDemo/rehearsal';
import { confirmProgression, inspectPlayV4 } from '../checksV4';
import { liveFronts } from '../defense';
import { installCheck, isPaused, resolveStaffPlay } from '../installCheck';
import { jurisdictionForPlay } from '../jurisdiction';
import { resolveLivePlay } from '../livePlay';
import { FIELD_PROFILES, type PlayDocV4, validatePlayDocV4 } from '../playDocumentV4';
import { jobOf, setBall } from '../playEditsV4';
import { motionIssues, motionPaths, sampleMotion, setPreSnapMove } from '../preSnapPath';
import { answerGate, createStaffRulebook } from '../staffRulebook';

const presets = ['jet','orbit','across','return','shift'] as const;
const spots = ['left','middle','right'] as const;
const roles = ['H','Y','RB','X','Z'] as const;
const off = (p:PlayDocV4, role:string) => p.players.find(q=>q.role===role)!;
const looks = (id:string, mirror:boolean, front:string) =>
  practiceLooks(plays.find(play=>play.id===id)!, mirror, front);

// Test-fixture choices only. None of these decisions are set by the movement tool.
function staffFor(stock:PlayDocV4) {
  const jurisdiction = jurisdictionForPlay(stock);
  let staff = createStaffRulebook(stock.teamId,jurisdiction.id);
  for (let n=0; n<6; n++) {
    const gate = installCheck(stock,{jurisdiction,staff}).findings.find(f=>f.nodeId && f.options?.length);
    if (!gate) break;
    staff = answerGate(staff,gate,gate.options![0]);
  }
  return {staff,jurisdiction};
}

describe.each(['slant-flat','inside-zone@1'])('%s movement defaults', id=>{
  for (const front of liveFronts) for (const mirror of [false,true]) {
    it(front.id + (mirror?' mirrored':' original'), ()=>{
      const catalog = looks(id,mirror,front.id);
      // Prevent a withdrawn look from silently shrinking the matrix.
      const expected = front.id==='43-over' ? (id==='slant-flat' ? [0,1,2,3,4] : [1,2,3,4]) :
        front.id==='nickel-425'||front.id==='34-base' ? [2,3,4] : [3];
      expect(catalog.map(l=>l.id)).toEqual(expect.arrayContaining(expected.map(n=>'cover-'+n)));
      const problems:string[] = [];
      for (const look of catalog) for (const hash of spots) {
        const stock = setBall(look.play,hash);
        const ctx = staffFor(stock);
        const baseline = installCheck(stock,ctx);
        const label = [look.id,hash].join(' ');
        if (isPaused(baseline,'3d')) {
          problems.push([label,'baseline',...baseline.findings.map(f=>f.message)].join(' '));
          continue;
        }
        const field = FIELD_PROFILES[stock.fieldProfileId];
        const center = (hash==='middle' ? 0 : hash==='left' ? 1 : -1)*field.hashFromCenterYd;
        for (const role of roles) for (const kind of presets) {
          const p = off(stock,role);
          if ((role==='X'||role==='Z') && kind!=='shift') continue;
          const row = [label,role,kind].join(' ');
          const draft = setPreSnapMove(stock,p.id,{kind});
          const issues = motionIssues(draft);
          if (issues.length) {
            problems.push([row,...issues.map(i=>i.message)].join(' '));
            continue;
          }
          expect(validatePlayDocV4(draft),row).toEqual([]);
          expect(jobOf(draft,p.id),row).toEqual(jobOf(stock,p.id));
          const move = motionPaths(draft)[0];
          expect(sampleMotion(move,0),row).toEqual(p.at);
          // Refitting a split may translate, but must never rewrite, a saved
          // path. Check both other spots including boundary-to-field orbits.
          for (const target of spots) {
            if (target===hash) continue;
            const shifted = setBall(draft,target);
            expect(shifted.assignments,row).toBe(draft.assignments);
            expect(motionIssues(shifted),row+' to '+target).toEqual([]);
          }
          // Use a separate sampling frequency from the authoring guard.
          let clearance = Infinity;
          const others = stock.players.filter(q=>q.id!==p.id);
          for (let t=move.timing.startsAt; t<=0; t+=1/61) {
            const at = sampleMotion(move,t);
            clearance = Math.min(clearance,field.widthYd/2-Math.abs(at.x-center));
            for (const q of others) clearance = Math.min(clearance,Math.hypot(q.at.x-at.x,q.at.y-at.y));
          }
          expect(clearance,row).toBeGreaterThanOrEqual(.65);
          const pass = id==='slant-flat';
          const called = pass ? confirmProgression(draft,[off(draft,'Z').id,off(draft,'Y').id]) : draft;
          if (pass) expect(inspectPlayV4(called).qb.kind,row).toBe('coach');
          const result = installCheck(called,ctx);
          if (isPaused(result,'3d') || isPaused(result,'player-check')) {
            problems.push([row,...result.findings.map(f=>f.message)].join(' '));
            continue;
          }
          const rep = resolveLivePlay(resolveStaffPlay(called,ctx.staff,ctx.jurisdiction));
          expect(rep.finish?.kind,row).toBe(pass?'pass':'run');
          expect(Object.keys(rep.jobs),row).toHaveLength(11);
          expect(rep.sample(0).positions[p.id],row).toEqual(p.at);
          const t = (move.timing.startsAt+move.timing.endsAt)/2;
          expect(rep.sample(t).positions[p.id],row).toEqual(sampleMotion(move,t));
          for (const at of [t,0,rep.duration]) {
            const positions = [...Object.values(rep.sample(at).positions), ...Object.values(rep.liveMotion!(at).defense)];
            expect(positions.length===22 && positions.every(q=>Number.isFinite(q.x)&&Number.isFinite(q.y)),row).toBe(true);
          }
        }
      }
      expect(problems).toEqual([]);
    },60000);
  }
});
