import {initLlama} from 'llama.rn';
import {LocalCompletionEngine} from '../../api/completionEngines';
import type {CompletionEngine} from '../../utils/completionTypes';
export type WorkerHandle={engine:CompletionEngine;release:()=>Promise<void>};
/** A separate, bounded CPU context, owned by the active remote chat lease.
 * No global model selection, no persistent context, no remote fallback. */
export async function openLocalWorker(path:string):Promise<WorkerHandle>{
  if(!path)throw Error('Local GGUF path is missing');
  const context=await initLlama({model:path,n_ctx:4096,n_batch:128,n_gpu_layers:0});
  return {engine:new LocalCompletionEngine(context),release:async()=>{await context.release();}};
}
