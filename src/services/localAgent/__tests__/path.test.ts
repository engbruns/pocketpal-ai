import {workspacePath} from '../path';
describe('local agent workspace path',()=>{
  it('accepts nested relative filenames',()=>expect(workspacePath('test/hello.txt')).toBe('test/hello.txt'));
  it('accepts root only for listing',()=>{expect(workspacePath('.',true)).toBe('');expect(()=>workspacePath('.')).toThrow();});
  it.each(['../secret','a/../b','/etc/passwd','a//b','a\\b','.hidden','file:uri',''])('rejects %s',p=>expect(()=>workspacePath(p)).toThrow());
});
