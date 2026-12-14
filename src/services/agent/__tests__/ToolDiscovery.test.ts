import {ToolDiscovery} from '../ToolDiscovery';
import type {ToolDefinition} from '../../talents/types';
const schema=(name:string,description:string):ToolDefinition=>({type:'function',function:{name,description,parameters:{}}});
const definitions=[schema('local_workspace','files'),schema('local_shared_workspace','SAF shared files'),schema('local_terminal','terminal'),
  schema('local_device','battery'),schema('local_android','USB apps'),schema('local_termux','Termux Python Bash'),schema('local_autopie','AutoPie recipe'),schema('local_memory','archive'),schema('secret','hidden private tool')];
const names=definitions.map(d=>d.function.name).filter(n=>n!=='secret');
describe('run-local discovery',()=>{
  it('shortlists Russian intent, always preserves memory and never exposes a denied tool',()=>{
    const d=new ToolDiscovery(definitions,names,[{role:'user',content:'подключи ESP32 USB'}]);
    d.setActive([...names,'local_find_tools']);
    const visible=d.visible().map(x=>x.function.name);
    expect(visible).toContain('local_android');
    expect(visible).toContain('local_memory');
    expect(visible).toContain('local_find_tools');
    expect(visible).not.toContain('secret');
    expect(visible.length).toBeLessThan(definitions.length);
  });
  it('includes both workspace adapters for directory inventory',()=>{
    const d=new ToolDiscovery(definitions,names,[{role:'user',content:'Какая рабочая директория сейчас выбрана основной? Какие дополнительные директории тебе доступны?'}]);
    d.setActive([...names,'local_find_tools']);
    expect(d.visible().map(x=>x.function.name)).toEqual(expect.arrayContaining(['local_workspace','local_shared_workspace']));
  });
  it('offers general adapters for an unknown external program without granting tools',async()=>{
    const d=new ToolDiscovery(definitions,names,[{role:'user',content:'работа'}]);
    d.setActive([...names,'local_find_tools']);
    const result=await d.execute({query:'customcadxyz'});
    expect(result.summary).toContain('local_android');
    expect(result.summary).toContain('local_termux');
    expect(result.summary).not.toContain('secret');
    expect(d.visible().map(x=>x.function.name)).toContain('local_termux');
  });
  it('selects a discovered capability on the next turn and respects revoked tools',async()=>{
    const d=new ToolDiscovery(definitions,names,[{role:'user',content:'состояние батареи'}]);
    d.setActive([...names,'local_find_tools']);
    const result=await d.execute({query:'Termux Python'});
    expect(result.summary).toContain('local_termux');
    expect(d.visible().map(x=>x.function.name)).toContain('local_termux');
    d.setActive([...names.filter(n=>n!=='local_termux'),'local_find_tools']);
    expect(d.visible().map(x=>x.function.name)).not.toContain('local_termux');
    expect((await d.execute({query:'Termux Python'})).summary).not.toContain('local_termux');
  });
});
