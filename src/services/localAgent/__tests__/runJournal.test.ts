import {summarizeJournal} from '../../agent/RunReceipts';
const lines=(...events:Record<string,unknown>[])=>events.map((e,i)=>JSON.stringify({time:i+1,...e})).join('\n')+'\n';
describe('run journal status',()=>{
  it('does not claim completed effect from a returned tool or model answer',()=>{
    const r=summarizeJournal(lines({type:'begin'},{type:'tool_start',callId:'a'},{type:'tool_end',callId:'a',result:'returned'},{type:'end',status:'returned'}),'run');
    expect(r.status).toBe('returned');expect(r.pending).toBe(0);expect(r.calls).toBe(1);
  });
  it('marks process death with pending effects unknown and never replays',()=>{
    const r=summarizeJournal(lines({type:'begin'},{type:'tool_start',callId:'a'}),'run');
    expect(r.status).toBe('unknown');expect(r.pending).toBe(1);
  });
  it('marks torn, unmatched or unknown receipts as unknown',()=>{
    expect(summarizeJournal(lines({type:'begin'})+'{"broken":','run').corrupt).toBe(true);
    expect(summarizeJournal(lines({type:'begin'},{type:'tool_end',callId:'a',result:'returned'}),'run').status).toBe('unknown');
    expect(summarizeJournal(lines({type:'begin'},{type:'tool_start',callId:'a'},{type:'tool_end',callId:'a',result:'unknown'},{type:'end',status:'returned'}),'run').status).toBe('unknown');
  });
});
