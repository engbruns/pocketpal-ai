/** Bounded validation of the JSON-schema subset used by local talents.
 * Native tool calling remains the sole parser of tool calls; this never
 * interprets free-form prose, Markdown or a model-produced executable block. */
export function parseToolArguments(raw:string, schema:Record<string,unknown>):Record<string,unknown>{
  if(raw.length>256000)throw Error('Arguments exceed local limit');
  const value:unknown=JSON.parse(raw||'{}');
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Tool arguments must be a JSON object');
  let visits=0;
  function check(v:unknown,s:Record<string,unknown>,path:string,depth:number){
    if(++visits>4096||depth>20)throw Error('Argument nesting/size limit');
    if(Array.isArray(s.enum)&&!s.enum.some(x=>x===v))throw Error(path+' is outside the allowed enum');
    const type=s.type;
    const matches=(t:unknown)=>{
      switch(t){
        case 'object':return v!==null&&typeof v==='object'&&!Array.isArray(v);
        case 'array':return Array.isArray(v);
        case 'string':return typeof v==='string';
        case 'boolean':return typeof v==='boolean';
        case 'integer':return typeof v==='number'&&Number.isSafeInteger(v);
        case 'number':return typeof v==='number'&&Number.isFinite(v);
        case 'null':return v===null;
        default:return true;
      }
    };
    if(type!==undefined&&!(Array.isArray(type)?type.some(matches):matches(type)))throw Error(path+' has wrong type');
    if(typeof v==='number'&&(!Number.isFinite(v)||(typeof s.minimum==='number'&&v<s.minimum)||(typeof s.maximum==='number'&&v>s.maximum)))throw Error(path+' outside numeric bounds');
    if(typeof v==='string'&&((typeof s.maxLength==='number'&&v.length>s.maxLength)||(typeof s.minLength==='number'&&v.length<s.minLength)))throw Error(path+' outside length bounds');
    if(Array.isArray(v)){
      if(typeof s.maxItems==='number'&&v.length>s.maxItems)throw Error(path+' too many items');
      const item=s.items&&typeof s.items==='object'&&!Array.isArray(s.items)?s.items as Record<string,unknown>:{};
      v.forEach((x,i)=>check(x,item,path+'['+i+']',depth+1));
    }else if(v!==null&&typeof v==='object'){
      const obj=v as Record<string,unknown>;
      const properties=s.properties&&typeof s.properties==='object'&&!Array.isArray(s.properties)?s.properties as Record<string,unknown>:{};
      if(Array.isArray(s.required))for(const k of s.required)if(typeof k==='string'&&!Object.prototype.hasOwnProperty.call(obj,k))throw Error(path+'.'+k+' is required');
      for(const [k,x] of Object.entries(obj)){
        if(['__proto__','prototype','constructor'].includes(k))throw Error('Unsafe argument property');
        const declared=Object.prototype.hasOwnProperty.call(properties,k);
        if(!declared&&s.additionalProperties===false)throw Error(path+'.'+k+' is not allowed');
        const rule=declared?properties[k]:s.additionalProperties;
        check(x,rule&&typeof rule==='object'&&!Array.isArray(rule)?rule as Record<string,unknown>:{},path+'.'+k,depth+1);
      }
    }
  }
  check(value,schema,'arguments',0);
  return value as Record<string,unknown>;
}
