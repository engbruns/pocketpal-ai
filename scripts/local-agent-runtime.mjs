import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
// Hash native code, native bridge specs, dependencies, build transforms and non-code assets.
// The working tree must be a clean checkout of the intended commit.
const entries = execFileSync('git',['ls-files','-s','-z'],{maxBuffer:16*1024*1024}).toString().split('\0').filter(Boolean);
const native = entries.filter(e => {
  const p = e.slice(e.indexOf('\t')+1);
  return /^(android\/|patches\/|src\/specs\/|src\/assets\/|scripts\/local-agent-runtime\.mjs$)/.test(p)
    || /^(package\.json|yarn\.lock|babel\.config\.js|metro\.config\.js|react-native\.config\.js|app\.json)$/.test(p)
    || (p.startsWith('src/') && !/\.(tsx?|jsx?|mjs|cjs|md)$/.test(p));
});
console.log(createHash('sha256').update(native.sort().join('\0')).digest('hex'));
