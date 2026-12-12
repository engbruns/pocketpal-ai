/** Generic CLI discovery: no domain-specific executable catalogue, no
 * invocation of the requested program, no shell interpolation of arguments.
 * The probe itself still executes in the external user's Termux environment. */
export function commandProbe(value:unknown):string{
  if(!Array.isArray(value)||value.length<1||value.length>20||
     value.some(v=>typeof v!=='string'||!/^[A-Za-z0-9_][A-Za-z0-9_.+-]{0,79}$/.test(v)))
    throw Error('Expected 1–20 executable basenames, without paths or shell syntax');
  const names=[...new Set(value as string[])];
  return [
    'for name in '+names.map(n=>"'"+n+"'").join(' ')+'; do',
    '  if command -v "$name" >/dev/null 2>&1; then',
    '    printf "%s\\tavailable\\n" "$name"',
    '  else',
    '    printf "%s\\tmissing\\n" "$name"',
    '  fi',
    'done',
    'printf "Discovery only: availability in this shell is not compatibility or successful execution.\\n"',
  ].join('\n');
}
export function commandTimeout(value:unknown):number{
  if(value===undefined)return 45;
  if(typeof value!=='number'||!Number.isSafeInteger(value)||value<10||value>600)
    throw Error('Expected timeout_seconds between 10 and 600');
  return value;
}
