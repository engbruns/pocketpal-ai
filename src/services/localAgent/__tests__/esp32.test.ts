import {compilePlan,parseArtifacts,handoffPayload} from '../../agent/Esp32Plan';
describe('ESP32 external execution plan',()=>{
  it('requires explicit board and relative project and does not invent a USB driver',()=>{
    const p=compilePlan('termux_home','blink','esp32:esp32:esp32','build-123');
    expect(p.script).toContain("arduino-cli compile --fqbn 'esp32:esp32:esp32'");
    expect(p.script).toContain('sha256sum');expect(p.script).not.toContain('flash');
    expect(()=>compilePlan('termux_home','../other','esp32:esp32:esp32','build-123')).toThrow();
    expect(()=>compilePlan('termux_home','blink','unknown;command','build-123')).toThrow();
  });
  it('only hands off an artifact actually observed inside the unique build directory',()=>{
    const dir='/data/data/com.termux/files/home/LocalAgent/LocalAgentBuild/build-123';
    const sha='a'.repeat(64),path=dir+'/blink.ino.bin';
    const parsed=parseArtifacts('BUILD_DIR='+dir+'\n'+sha+'  '+path+'\n','build-123');
    expect(parsed.artifacts).toEqual([{path,sha256:sha}]);
    expect(handoffPayload({id:'build-123',fqbn:'esp32:esp32:esp32',...parsed},path,{device_id:1,vid:2,pid:3}).sha256).toBe(sha);
    expect(()=>parseArtifacts('BUILD_DIR='+dir+'\n'+sha+'  /other.bin','build-123')).toThrow();
  });
});
