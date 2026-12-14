import {commandProbe,commandTimeout} from '../../agent/ExternalCommands';
describe('generic external executor discovery',()=>{
  it('accepts arbitrary executable names without a domain catalogue',()=>{
    const script=commandProbe(['python','ffmpeg','arduino-cli','freecadcmd','custom-tool.2','python']);
    expect(script).toContain("'python' 'ffmpeg' 'arduino-cli' 'freecadcmd' 'custom-tool.2'");
    expect(script).toContain('command -v "$name"');
    expect(script).not.toContain('arduino-cli compile');
  });
  it('rejects injection, paths, flags and invalid sizes',()=>{
    for(const input of [[],['foo; echo x'],['$(id)'],['/bin/sh'],['../x'],['--help'],['a b'],Array(21).fill('x'),[3]])expect(()=>commandProbe(input)).toThrow();
  });
  it('bounds general command timeouts without selecting them by task',()=>{
    expect(commandTimeout(undefined)).toBe(45);
    expect(commandTimeout(600)).toBe(600);
    for(const n of [9,601,NaN,10.5,'100'])expect(()=>commandTimeout(n)).toThrow();
  });
});

describe('native RUN_COMMAND callback contract',()=>{
  it('uses the public Termux pending intent extra, not its internal service key',()=>{
    const source=require('fs').readFileSync('android/app/src/main/java/com/pocketpalai/LocalExternalBridge.kt','utf8');
    expect(source).toContain('.putExtra("com.termux.RUN_COMMAND_PENDING_INTENT",callback)');
    expect(source).not.toContain('.putExtra("pendingIntent",callback)');
  });
});
