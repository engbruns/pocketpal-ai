export type RunStatus='unfinished'|'returned'|'budget'|'blocked'|'cancelled'|'failed'|'unknown';
export type Receipt={type:'begin'|'tool_start'|'tool_end'|'step'|'end';time:number;runId?:string;callId?:string;tool?:string;result?:string;status?:RunStatus;step?:number};
export type RunSummary={id:string;started:number;last:number;status:RunStatus;calls:number;pending:number;errors:number;corrupt:boolean};

/** Reconstruct only observable execution status, not completion of the task. */
export function summarizeJournal(raw:string,id:string):RunSummary {
  let started=0,last=0,calls=0,errors=0,corrupt=false;
  let status:RunStatus='unfinished';
  const pending=new Set<string>();
  for(const line of raw.split('\n').filter(Boolean)){
    try{
      const e=JSON.parse(line) as Receipt;
      if(typeof e.time!=='number'||!Number.isFinite(e.time))throw Error('invalid time');
      last=e.time;
      switch(e.type){
        case 'begin':if(started)throw Error('duplicate start');started=e.time;break;
        case 'tool_start':
          if(!e.callId||pending.has(e.callId))throw Error('invalid call id');
          pending.add(e.callId);calls++;break;
        case 'tool_end':
          if(!e.callId||!pending.delete(e.callId))throw Error('unpaired call');
          if(e.result==='error'||e.result==='unknown'||e.result==='blocked')errors++;
          if(e.result==='unknown')status='unknown';
          break;
        case 'step':break;
        case 'end':
          if(!e.status||!['returned','budget','blocked','cancelled','failed','unknown'].includes(e.status))throw Error('invalid terminal status');
          if(status!=='unknown')status=e.status;break;
        default:throw Error('unknown event');
      }
    }catch{corrupt=true;}
  }
  if(!started||pending.size>0||corrupt)status='unknown';
  return {id,started,last,status,calls,pending:pending.size,errors,corrupt};
}
