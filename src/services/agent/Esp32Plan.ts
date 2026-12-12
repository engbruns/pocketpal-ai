import {workspacePath} from '../localAgent/path';

export type BuildRoot='termux_home'|'shared_documents';
export type FirmwareArtifact={path:string;sha256:string};
const quote=(s:string)=>"'"+s.replace(/'/g,"'\\''")+"'";
export const PROBE_SCRIPT='set -u\nfor cmd in arduino-cli pio python termux-usb sha256sum; do if command -v "$cmd" >/dev/null 2>&1; then printf "%s=available\\n" "$cmd"; else printf "%s=missing\\n" "$cmd"; fi; done\nif command -v arduino-cli >/dev/null 2>&1; then arduino-cli version; arduino-cli core list; fi\nif command -v pio >/dev/null 2>&1; then pio --version; fi\nif command -v python >/dev/null 2>&1; then python -m esptool version 2>/dev/null || true; fi\nprintf "USB fd compatibility is not established by this probe.\\n"';
export function compilePlan(root:unknown,project:unknown,fqbn:unknown,id:string){
  if(root!=='termux_home'&&root!=='shared_documents')throw Error('Choose Termux home or shared Documents/LocalAgent');
  if(typeof fqbn!=='string'||!/^esp32:esp32:[A-Za-z0-9_.-]{1,80}$/.test(fqbn))throw Error('Choose an explicit installed ESP32 FQBN, not inferred from USB VID/PID');
  if(!/^[a-z0-9-]{8,70}$/.test(id))throw Error('Invalid build id');
  const rel=workspacePath(project);
  if(/[\r\n]/.test(rel))throw Error('Invalid project path');
  const base=root==='termux_home'?'"$HOME/LocalAgent"':"'/sdcard/Documents/LocalAgent'";
  const script=[
    'set -eu','base='+base,'project="$base"/'+quote(rel),'out="$base/LocalAgentBuild/'+id+'"',
    'test -d "$project"','command -v arduino-cli >/dev/null','command -v sha256sum >/dev/null',
    'mkdir -p "$base/LocalAgentBuild"','test ! -e "$out"','mkdir "$out"',
    'if ! arduino-cli compile --fqbn '+quote(fqbn)+' --output-dir "$out" "$project" >"$out/build.log" 2>&1; then tail -n 40 "$out/build.log"; exit 1; fi',
    'printf "BUILD_DIR=%s\\n" "$out"',
    'find "$out" -maxdepth 1 -type f -name "*.bin" -exec sha256sum {} +',
  ].join('\n');
  return {root:root as BuildRoot,project:rel,fqbn,id,script};
}
export function parseArtifacts(stdout:string,id:string):{directory:string;artifacts:FirmwareArtifact[]}{
  const lines=stdout.split(/\r?\n/),dirs=lines.filter(x=>x.startsWith('BUILD_DIR=')).map(x=>x.slice(10));
  if(dirs.length!==1||!dirs[0].endsWith('/LocalAgentBuild/'+id)||!dirs[0].startsWith('/'))throw Error('Missing build directory receipt');
  const directory=dirs[0],artifacts:FirmwareArtifact[]=[];
  for(const line of lines){
    const m=/^([a-f0-9]{64})\s+[* ]?(.+\.bin)$/.exec(line);
    if(!m)continue;
    if(!m[2].startsWith(directory+'/')||m[2].slice(directory.length+1).includes('/')||artifacts.some(x=>x.path===m[2]))throw Error('Unexpected artifact path');
    artifacts.push({sha256:m[1],path:m[2]});
  }
  if(artifacts.length===0||artifacts.length>20)throw Error('No bounded firmware artifact receipt');
  return {directory,artifacts};
}
export function handoffPayload(build:{id:string;fqbn:string;artifacts:FirmwareArtifact[]},artifact:string,usb:{device_id:number;vid:number;pid:number}){
  const found=build.artifacts.find(a=>a.path===artifact);
  if(!found)throw Error('Select an artifact from the successful build');
  if(![usb.device_id,usb.vid,usb.pid].every(Number.isSafeInteger))throw Error('Select a connected USB device');
  return {build_id:build.id,fqbn:build.fqbn,artifact:found.path,sha256:found.sha256,usb,
    requirements:'External programmer must obtain its own USB permission, verify exact target/firmware layout and SHA-256, then report actual readback or serial verification. A .bin file alone is not a complete flash layout.'};
}
