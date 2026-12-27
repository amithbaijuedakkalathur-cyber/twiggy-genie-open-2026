/** Parse SSE across arbitrary network chunk boundaries; do not drop UTF-8 fragments. */
export async function readEvents(response:Response,onEvent:(type:string,data:any)=>void,signal?:AbortSignal){
 if(!response.ok){let error='Request failed';try{error=(await response.json()).error||error;}catch{}throw Error(error);}
 if(!response.body)throw Error('Empty response');
 const reader=response.body.getReader(),decoder=new TextDecoder();
 let buffer='';
 function process(part:string){
  const type=part.match(/^event: ?(.+)$/m)?.[1]??'message';
  const raw=part.split(/\r?\n/).filter(x=>x.startsWith('data:')).map(x=>x.slice(5).replace(/^ /,'')).join('\n');
  if(!raw)return;
  const data=JSON.parse(raw);if(type==='error')throw Error(data.error||'Request failed');
  onEvent(type,data);
 }
 try{
  while(!signal?.aborted){
   const {done,value}=await reader.read();if(done)break;
   buffer+=decoder.decode(value,{stream:true});const parts=buffer.split(/\r?\n\r?\n/);buffer=parts.pop()||'';
   for(const part of parts)process(part);
  }
  buffer+=decoder.decode();if(buffer.trim()&&!signal?.aborted)process(buffer);
 }finally{try{await reader.cancel();}catch{}reader.releaseLock();}
}
