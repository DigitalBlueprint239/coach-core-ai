import { describe, it, expect } from 'vitest';
import { PASS_CONCEPTS } from '../content/concepts.pass';
import { SPREAD_FORMATIONS } from '../content/formations.spread';
import { assignRoute, flipPlay, playFromConceptV4, setBall, setDefense } from '../playEditsV4';
import { validatePlayDocV4, type PlayDocV4 } from '../playDocumentV4';
import { confirmProgression, inspectPlayV4 } from '../checksV4';

const draft = () => setDefense(playFromConceptV4('demo', PASS_CONCEPTS.find(c=>c.id==='smash')!,
  SPREAD_FORMATIONS.find(f=>f.id==='doubles')!).play, 'cover-2');
describe('offensive calls on a saved revision', () => {
  it.each([
    {install:{id:'mesh',version:2}},
    {protection:{kind:'slide',side:'right'}},
    {protection:{kind:'full-slide',side:'center'}},
    {releases:[{playerId:'p1',partnerId:'p1',defenderId:'d2',linebackerId:'d6'}]},
    {releases:[{playerId:'p1',partnerId:'p2',defenderId:'d2',linebackerId:'unknown'}]},
    {hot:{playerId:'p1',defenderId:'d6',key:'bad'}},
  ])('rejects a malformed call %j', addition => {
    expect(validatePlayDocV4({...draft(),...addition})).not.toEqual([]);
  });
  it.each([{pressureIds:['d6','d6']},{pressureIds:['d3']},{rotation:'cover-9'},{pressureIds:['not-in-look']}])(
    'rejects a malformed look %j', extra => {
      const p=draft();
      expect(validatePlayDocV4({...p,defense:{...p.defense,...extra}})).not.toEqual([]);
    });
  it('reflects calls without changing rusher or release identities and reverses exactly', () => {
    const p=draft();
    const configured: PlayDocV4={...p,protection:{kind:'half-slide',side:'left'},defense:{...p.defense!,pressureIds:['d6'],rotation:'cover-3'}};
    expect(validatePlayDocV4(configured)).toEqual([]);
    const other=flipPlay(configured);
    expect(other.protection?.side).toBe('right');
    expect(other.defense?.pressureIds).toEqual(['d6']);
    expect(flipPlay(other)).toEqual(configured);
  });
  it('binds selected reads to the rotation, rusher and protection, including after reopening', () => {
    const p=confirmProgression(draft(),['p8']);
    for (const delta of [{pressureIds:['d6']},{rotation:'cover-1'}]) {
      expect(inspectPlayV4({...p,defense:{...p.defense!,...delta}} as PlayDocV4).qb.kind).toBe('review');
    }
    expect(inspectPlayV4({...p,protection:{kind:'full-slide',side:'left'}}).qb.kind).toBe('review');
  });
  it('drops a stored quick answer after a new route, ball spot or front', () => {
    const p=draft();
    const loaded={...p,defense:{...p.defense!,pressureIds:['d5']},hot:{playerId:'p8',defenderId:'d5',key:'v1-1234567890abcdef'}};
    for(const edit of [assignRoute(loaded,'p10','go'),setBall(loaded,'right'),setDefense(loaded,'cover-1')]){
      expect(edit).not.toHaveProperty('hot');
    }
    expect(setDefense({...p,releases:[{playerId:'p3',partnerId:'p4',defenderId:'d2',linebackerId:'d6'}]},'cover-3')).not.toHaveProperty('releases');
  });
});
