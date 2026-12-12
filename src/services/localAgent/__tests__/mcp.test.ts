import {McpSession,validateMcpUrl} from '../../agent/McpSession';
const url='https://example.test/mcp';
const response=(body:unknown,status=200,session?:string)=>({ok:status<300,status,url,redirected:false,
  headers:{get:(k:string)=>k.toLowerCase()==='content-type'?'application/json':k.toLowerCase()==='mcp-session-id'?session??null:null},
  text:async()=>JSON.stringify(body)}) as unknown as Response;
const answer=(id:number,result:unknown)=>({jsonrpc:'2.0',id,result});
describe('optional MCP client',()=>{
  it('only accepts configured secure or loopback endpoints',()=>{
    expect(validateMcpUrl(url)).toBe(url);
    expect(validateMcpUrl('http://127.0.0.1:9999/mcp')).toContain('127.0.0.1');
    for(const bad of ['http://example.test/mcp','file:///tmp/x','https://a:b@example.test/mcp','https://example.test/mcp?token=secret'])expect(()=>validateMcpUrl(bad)).toThrow();
  });
  it('negotiates, lists, and calls only a consented tool with matching schema',async()=>{
    const wire=jest.fn(async(_url:unknown,init?:RequestInit)=>{
      const req=JSON.parse(String(init?.body));
      if(req.method==='initialize')return response(answer(req.id,{protocolVersion:'2025-11-25',capabilities:{tools:{}},serverInfo:{name:'fixture'}}),200,'abc');
      if(req.method==='notifications/initialized')return response({},202);
      if(req.method==='tools/list')return response(answer(req.id,{tools:[{name:'echo',description:'Echo',inputSchema:{type:'object',properties:{text:{type:'string'}},required:['text'],additionalProperties:false}}]}));
      return response(answer(req.id,{content:[{type:'text',text:'hello'}]}));
    });
    const consent=jest.fn(async()=>{});
    const m=new McpSession({url,enabled:true},async()=>undefined,consent,wire as unknown as typeof fetch);
    expect((await m.execute({action:'call',name:'echo',arguments:{text:'x'}})).type).toBe('error');
    expect(wire).not.toHaveBeenCalled();
    expect((await m.execute({action:'list'})).type).toBe('text');
    expect((await m.execute({action:'list',name:'echo'})).summary).toContain('input_schema');
    expect((await m.execute({action:'call',name:'echo',arguments:{text:3}})).type).toBe('error');
    expect((await m.execute({action:'call',name:'echo',arguments:{text:'x'}})).type).toBe('text');
    expect(consent).toHaveBeenCalledTimes(2);
    expect(wire).toHaveBeenCalledTimes(4);
    expect(wire.mock.calls[3][1]?.headers).toMatchObject({'Mcp-Session-Id':'abc','MCP-Protocol-Version':'2025-11-25'});
  });
  it('never sends a request after refusal',async()=>{
    const wire=jest.fn();
    const m=new McpSession({url,enabled:true},async()=>undefined,async()=>{throw Object.assign(Error('no'),{code:'user_declined'});},wire);
    expect(await m.execute({action:'list'})).toMatchObject({type:'error',errorCode:'user_declined'});
    expect(wire).not.toHaveBeenCalled();
  });
});
