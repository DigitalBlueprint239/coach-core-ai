// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {families} from '../../football-core/filmInstall';
import {
  TEACH_STATUS,labelFor,playbookHint,searchTeachExamples,teachExamples,
} from './teachPlayCatalog';

const titles=(q:string)=>searchTeachExamples(q).map(e=>e.title);

describe('Teach a play catalog',()=>{
  it('lists exactly the seven recognizable teaching examples in a stable order',()=>{
    expect(teachExamples.map(e=>e.title)).toEqual(
      ['Inside Zone','Slant Flat','Counter','Lead','Power','Punt coverage','Punt block']);
    for (const e of teachExamples) expect(e.title).toBe(families[e.kind]);
    expect(new Set(teachExamples.map(e=>e.kind)).size).toBe(7);
  });
  it('keeps every alias unique across examples so a search never silently picks two',()=>{
    const seen=new Map<string,string>();
    for (const e of teachExamples) for (const alias of [e.title,...e.aliases]) {
      const key=alias.toLowerCase();
      expect(seen.get(key),alias).toBeUndefined();
      seen.set(key,e.kind);
    }
  });
  it('separates classroom use from publishable lessons and never marks anything reviewed',()=>{
    for (const e of teachExamples) {
      expect(e.capabilities.classroom).toBe(true);
      expect(e.status).toBe(TEACH_STATUS);
    }
    expect(TEACH_STATUS).toBe('Draft — Coach Verify');
    expect(teachExamples.filter(e=>e.capabilities.publishable).map(e=>e.kind)).toEqual(['inside-zone','slant-flat','counter','lead','power']);
    for (const e of teachExamples.filter(e=>!e.capabilities.publishable)) expect(e.capabilities.publishNote).toMatch(/classroom only/i);
    for (const e of teachExamples.filter(e=>e.capabilities.publishable)) expect(e.capabilities.publishNote).toMatch(/Practice/);
  });
  it('proves both punt searches',()=>{
    expect(titles('punt')).toEqual(['Punt coverage','Punt block']);
    expect(titles('Punt')).toEqual(['Punt coverage','Punt block']);
    expect(titles('punt coverage')).toEqual(['Punt coverage']);
    expect(titles('punt block')).toEqual(['Punt block']);
    expect(titles('  PUNT   BLOCK ')).toEqual(['Punt block']);
    expect(titles('punt rush')).toEqual(['Punt block']);
  });
  it('separates Power from Power Pass',()=>{
    expect(titles('Power')).toEqual(['Power']);
    expect(titles('power o')).toEqual(['Power']);
    expect(titles('Power Pass')).toEqual([]);
    const hint=playbookHint('Power Pass');
    expect(hint?.message).toMatch(/not one of the seven teaching examples/);
    expect(hint?.playbook).toContain('Power Pass');
    expect(hint?.message).not.toMatch(/Power ·|gap run example/);
    expect(playbookHint('Power')).toBeUndefined();
  });
  it('finds the common shorthand and abbreviations',()=>{
    expect(titles('IZ')).toEqual(['Inside Zone']);
    expect(titles('iso')).toEqual(['Lead']);
    expect(titles('slant')).toEqual(['Slant Flat']);
    expect(titles('')).toHaveLength(7);
    expect(titles('nothing like this')).toEqual([]);
  });
  it('labels the entry for the person using it and hides it from players and families',()=>{
    const iz=teachExamples[0];
    expect(labelFor(iz,'Coach')).toBe('Teach Inside Zone');
    expect(labelFor(iz,'Coordinator')).toBe('Propose Inside Zone');
    expect(labelFor(iz,'Assistant')).toBe('Walk through Inside Zone');
    expect(labelFor(iz,'Player')).toBeUndefined();
    expect(labelFor(iz,'Parent')).toBeUndefined();
    expect(iz.unit).toBe('Offense');
    expect(teachExamples.find(e=>e.kind==='punt-block')?.unit).toBe('Special teams');
  });
});
