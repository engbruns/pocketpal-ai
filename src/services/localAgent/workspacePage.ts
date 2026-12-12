/** Generic directory pagination contract. No application-specific paths. */
export function workspacePage(args:Record<string,unknown>):string{
  const offset=args.offset===undefined?0:args.offset;
  const limit=args.limit===undefined?40:args.limit;
  const token=args.snapshot_token;
  if(typeof offset!=='number'||!Number.isSafeInteger(offset)||offset<0||offset>5000||
     typeof limit!=='number'||!Number.isSafeInteger(limit)||limit<1||limit>80)throw Error('Invalid directory page bounds');
  if(token!==undefined&&(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token)))throw Error('Invalid directory snapshot token');
  if(offset>0&&!token)throw Error('Use snapshot_token and next_offset from the previous directory page');
  return JSON.stringify({offset,limit,snapshot_token:token});
}
