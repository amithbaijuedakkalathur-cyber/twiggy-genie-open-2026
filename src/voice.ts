import {Problem,type DB} from './core';
import {validLanguage,type ChatLanguage} from './languages';
import type {AiBinding} from './genie';
const MAX_BYTES=2_000_000;
export const VOICE_MODEL='@cf/openai/whisper-large-v3-turbo';
// Indian-language modes use the spoken native-language hint, including mixed
// speech. In low-quality cases, retry with automatic language detection.
export function speechLanguage(value:ChatLanguage){return value==='hi'||value==='hi-Deva'?'hi':value==='ml'||value==='manglish'?'ml':value==='en'?'en':undefined;}
export async function transcribe(request:Request,db:DB,userId:string,ai?:AiBinding){
 if(!ai)throw new Problem(503,'Voice recognition is temporarily unavailable. You can still type your message.');
 const language=new URL(request.url).searchParams.get('language')??'auto';
 if(!validLanguage(language))throw new Problem(400,'Choose a supported voice language');
 const mime=(request.headers.get('content-type')??'').split(';')[0].toLowerCase();
 if(!['audio/webm','audio/mp4','audio/ogg','audio/wav','audio/x-wav','audio/mpeg','audio/aac','video/webm','video/mp4'].includes(mime))throw new Problem(415,'Unsupported audio format');
 if(Number(request.headers.get('content-length')??0)>MAX_BYTES)throw new Problem(413,'Voice clip is too large');
 if(!request.body)throw new Problem(400,'Record a short voice message first');
 const chunks:Uint8Array[]=[];let count=0;
 const reader=request.body.getReader();
 try{while(true){const {done,value}=await reader.read();if(done)break;count+=value.length;if(count>MAX_BYTES){await reader.cancel();throw new Problem(413,'Voice clip is too large');}chunks.push(value);}}
 finally{reader.releaseLock();}
 if(count<64)throw new Problem(400,'Voice clip is too short');
 const bytes=new Uint8Array(count);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
 // Check common container signatures, not just a client-supplied MIME label.
 const ascii=(start:number,end:number)=>String.fromCharCode(...bytes.subarray(start,end));
 if(!(bytes[0]===0x1a&&bytes[1]===0x45&&bytes[2]===0xdf&&bytes[3]===0xa3||ascii(4,8)==='ftyp'||ascii(0,4)==='OggS'||ascii(0,4)==='RIFF'&&ascii(8,12)==='WAVE'||ascii(0,3)==='ID3'||bytes[0]===0xff&&(bytes[1]&0xe0)===0xe0))throw new Problem(400,'The recording format was not recognized');
 // Per-account fixed window. Atomic upsert works across Worker instances.
 const now=Date.now(),cutoff=now-600_000;
 const allowed=await db.prepare('INSERT INTO voice_limits(user_id,window_start,count) VALUES(?,?,1) ON CONFLICT(user_id) DO UPDATE SET count=CASE WHEN window_start<=? THEN 1 ELSE count+1 END,window_start=CASE WHEN window_start<=? THEN excluded.window_start ELSE window_start END WHERE window_start<=? OR count<12 RETURNING count').bind(userId,now,cutoff,cutoff,cutoff).first();
 if(!allowed)throw new Problem(429,'Voice limit reached. Please type your message or try again in a few minutes.');
 let binary='';for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
 const audio=btoa(binary),hint=speechLanguage(language);
 async function recognize(lang:string|undefined,vad:boolean,timeout:number){
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{
   const r=await Promise.race([ai!.run(VOICE_MODEL,{audio,task:'transcribe',vad_filter:vad,...(lang?{language:lang}:{})}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),timeout);})]);
   return r?.result??r;
  }finally{if(timer)clearTimeout(timer);}
 }
 function usable(response:any,requested?:string){const text:string=typeof response?.text==='string'?response.text.trim():'';
  const segments=Array.isArray(response?.segments)?response.segments:[];
  const silence=segments.length>0&&segments.every((s:any)=>typeof s.no_speech_prob==='number'&&s.no_speech_prob>=0.85);
  const scores=segments.map((s:any)=>s.avg_logprob).filter((n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n));
  const lowQuality=scores.length>0&&scores.reduce((a:number,b:number)=>a+b,0)/scores.length<-1.1;
  // A forced Malayalam/Hindi decoder must not hand the customer unrelated
  // Cyrillic, Georgian, Thai etc. Accept both native and Latin food vocabulary.
  const wrongScript=Array.from(text).some(c=>/\p{L}/u.test(c)&&!/\p{Script=Latin}/u.test(c)&&!(requested==='ml'?/\p{Script=Malayalam}/u:requested==='hi'?/\p{Script=Devanagari}/u:requested==='en'?/a^/:/[\p{Script=Malayalam}\p{Script=Devanagari}]/u).test(c));
  const replacementCharacter=text.includes('\uFFFD');
  const words=text.toLowerCase().match(/[\p{L}\p{N}]+/gu)??[];
  const repeated=words.some((_,i)=>[1,2,3,4,5,6,7,8].some(n=>i+3*n<=words.length&&words.slice(i,i+n).join(' ')===words.slice(i+n,i+2*n).join(' ')&&words.slice(i,i+n).join(' ')===words.slice(i+2*n,i+3*n).join(' ')));
  const excessiveCompression=segments.some((s:any)=>typeof s.compression_ratio==='number'&&s.compression_ratio>2.4);
  const wrongAutoLanguage=(hint==='ml'||hint==='hi')&&!requested&&response?.transcription_info?.language&&!['en',hint].includes(response.transcription_info.language);
  return !silence&&!lowQuality&&!wrongScript&&!wrongAutoLanguage&&!replacementCharacter&&!repeated&&!excessiveCompression&&/[\p{L}\p{N}]/u.test(text)?text:'';
 }
 try{
  // Short clips can lose quiet syllables (especially Indian languages) during
  // voice activity detection. Decode all of the short clip by default.
  const totalTimeout=Math.min(ai.timeoutMs??38000,120000),started=Date.now();
  let response:any,failed=false,attempts=1;
  try{response=await recognize(hint,false,Math.min(totalTimeout,25000));}
  catch{failed=true;}
  let transcript=usable(response,hint),usedHint=hint;
  // One bounded retry only if there was no usable text. Try auto for an
  // explicitly chosen language, or the native hint for a mixed-language mode.
  if(!transcript&&totalTimeout-(Date.now()-started)>2000){
   usedHint=undefined;attempts++;
   try{response=await recognize(usedHint,!hint,Math.min(15000,totalTimeout-(Date.now()-started)));failed=false;transcript=usable(response,usedHint);}
   catch{failed=true;}
  }
  if(!transcript&&failed)throw new Problem(503,'Voice recognition could not finish. Try the microphone again, or type your message.');
  if(!transcript)throw new Problem(422,'I did not hear a clear message. Select your spoken language, try browser speech recognition if available, or type it.');
  const info=response?.transcription_info;
  const recognized=typeof info?.language==='string'&&/^[a-z]{2,3}$/.test(info.language)?info.language:usedHint;
  return {text:transcript.slice(0,1000),recognition_attempts:attempts,...(recognized?{language:recognized}:{}),...(recognized?{language_auto_detected:!usedHint}:{}),...(typeof info?.language_probability==='number'&&!usedHint?{language_confidence:Math.max(0,Math.min(1,info.language_probability))}:{})};
 }catch(e){if(e instanceof Problem)throw e;throw new Problem(503,'Voice recognition could not finish. Try the microphone again, or type your message.');}
}
