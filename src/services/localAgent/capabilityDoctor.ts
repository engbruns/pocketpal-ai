import NativeLocalTerminal from '../../specs/NativeLocalTerminal';
import {RUNTIME_VERSION} from './chatModes';

type Probe={state:'observed'|'unavailable'|'error';details?:Record<string,unknown>};
async function probe(action:()=>Promise<string>,select:(data:any)=>Record<string,unknown>):Promise<Probe>{
  try{return {state:'observed',details:select(JSON.parse(await action()))};}
  catch{return {state:'error'};}
}
/** Read-only, explicitly user-triggered. No network, external execution,
 * permission requests, raw paths, app lists, tool arguments or credentials. */
export async function capabilityReport(){
  const native=NativeLocalTerminal;
  const absent:Probe={state:'unavailable'};
  const runtime=native&&typeof native.runtimeInfo==='function'?await probe(()=>native.runtimeInfo(),v=>({
    runtime_fingerprint:typeof v.runtime_fingerprint==='string'&&/^[a-f0-9]{64}$/.test(v.runtime_fingerprint)?v.runtime_fingerprint:null,
    android_api:Number.isInteger(v.android_api)?v.android_api:null,
  })):absent;
  const saf=native?await probe(()=>native.listWorkspaces(),v=>{
    if(!Array.isArray(v.roots))throw Error('Missing roots');
    return {selected:v.roots.length,available:v.roots.filter((x:any)=>x.available===true).length,writable:v.roots.filter((x:any)=>x.available===true&&x.write===true).length};
  }):absent;
  const external=native?await probe(()=>native.termuxStatus(),v=>({termux_installed:v.installed===true,termux_permission:v.permission===true,autopie_installed:v.autopie_installed===true,execution_tested:false})):absent;
  const screen=native?await probe(()=>native.screenStatus(),v=>({service_enabled:v.service_enabled===true,armed:v.armed===true})):absent;
  const usb=native?await probe(()=>native.deviceInventory('usb',''),v=>{
    if(!Array.isArray(v.devices))throw Error('Missing devices');
    return {connected:v.devices.length,permission:v.devices.filter((x:any)=>x.permission===true).length,programmer_tested:false};
  }):absent;
  return {schema:1,js_version:RUNTIME_VERSION,local_native_present:!!native,runtime,saf,external,screen,usb,notice:'Capability observations only. Not a functional acceptance test.'};
}
