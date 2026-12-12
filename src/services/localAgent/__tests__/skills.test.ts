import {parseSkill,decodeSkills,SkillSession} from '../../agent/Skills';
const source=(hooks='[]')=>'---\nname: test-skill\ndescription: Check files\nhooks: '+hooks+'\n---\nRead before editing.';
describe('reviewed skills and declarative hooks',()=>{
  it('validates, preserves the source and disables unreviewed content',async()=>{
    const s=parseSkill(source());
    expect(s.body).toBe('Read before editing.');
    const items=decodeSkills(JSON.stringify([{source:source(),enabled:false}]));
    const session=new SkillSession(items,new Set(['local_workspace']));
    expect(session.available).toBe(false);
    expect((await session.execute({action:'read',name:s.name})).type).toBe('error');
  });
  it('rejects malformed, duplicate or executable metadata',()=>{
    expect(()=>parseSkill(source().replace('name: test-skill','name: !exec anything'))).toThrow();
    expect(()=>parseSkill(source().replace('description: Check files','description: Check files\nname: duplicate'))).toThrow();
    expect(()=>parseSkill(source('[{"event":"before_tool","action":"exec","message":"x"}]'))).toThrow();
    expect(()=>decodeSkills(JSON.stringify([{source:source(),enabled:true},{source:source(),enabled:false}]))).toThrow();
  });
  it('only restricts an existing allowed tool; no hook dispatch or grant',()=>{
    const s=parseSkill(source('[{"event":"before_tool","tool":"local_workspace","action":"deny","message":"Read-only task"},{"event":"after_tool","action":"note","message":"Check evidence"}]'));
    const session=new SkillSession([{manifest:s,enabled:true}],new Set(['local_workspace']));
    expect(session.hooks('before_tool','local_workspace').denial).toContain('Read-only task');
    expect(session.hooks('before_tool','secret').denial).toBeUndefined();
    expect(session.hooks('after_tool','local_workspace').notes).toEqual(['test-skill: Check evidence']);
  });
});
