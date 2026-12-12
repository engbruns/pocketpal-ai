import {workspacePage} from '../workspacePage';
describe('generic folder pagination',()=>{
  it('uses a bounded first page',()=>{
    expect(JSON.parse(workspacePage({}))).toEqual({offset:0,limit:40});
  });
  it('requires an observed snapshot for continuation',()=>{
    const token='a'.repeat(64);
    expect(JSON.parse(workspacePage({offset:40,snapshot_token:token,limit:20}))).toEqual({offset:40,limit:20,snapshot_token:token});
    for(const args of [{offset:1},{offset:5001},{offset:0.5},{limit:81},{snapshot_token:'invalid'}])expect(()=>workspacePage(args)).toThrow();
  });
});
