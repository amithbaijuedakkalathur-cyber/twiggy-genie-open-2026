/** Convert a recorded clip to the interoperable 16 kHz mono PCM-WAV format.
 * If a browser cannot decode its recorder's container, keep the original clip. */
export function encodePcmWav(samples:Float32Array,sampleRate=16000):ArrayBuffer{
 const output=new ArrayBuffer(44+samples.length*2),view=new DataView(output);
 const chars=(offset:number,s:string)=>{for(let i=0;i<s.length;i++)view.setUint8(offset+i,s.charCodeAt(i));};
 chars(0,'RIFF');view.setUint32(4,output.byteLength-8,true);chars(8,'WAVE');chars(12,'fmt ');
 view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,sampleRate,true);
 view.setUint32(28,sampleRate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);
 chars(36,'data');view.setUint32(40,samples.length*2,true);
 for(let i=0;i<samples.length;i++){const s=Math.max(-1,Math.min(1,Number.isFinite(samples[i])?samples[i]:0));view.setInt16(44+i*2,Math.round(s<0?s*32768:s*32767),true);}
 return output;
}
/** Improve quiet speech capture without aggressively boosting near-silence.
 * Remove DC bias, gently normalize speech RMS with a bounded gain and leave
 * the original timing/phonemes intact. Add short silence at both edges. */
export function conditionVoiceSamples(input:Float32Array,sampleRate=16000):Float32Array{
 if(!input.length)return input;
 let sum=0;for(const v of input)sum+=Number.isFinite(v)?v:0;
 const mean=sum/input.length;let sq=0,peak=0;
 for(const raw of input){const v=(Number.isFinite(raw)?raw:0)-mean;sq+=v*v;peak=Math.max(peak,Math.abs(v));}
 const rms=Math.sqrt(sq/input.length);
 const gain=rms<0.003||peak===0?1:Math.min(3,Math.max(1,0.09/rms),0.92/peak);
 const pad=Math.round(sampleRate*.12),out=new Float32Array(input.length+2*pad);
 for(let i=0;i<input.length;i++){const v=(Number.isFinite(input[i])?input[i]:0)-mean;out[pad+i]=Math.max(-1,Math.min(1,v*gain));}
 return out;
}
export async function normalizeVoiceRecording(audio:Blob):Promise<Blob>{
 if(typeof AudioContext==='undefined'||typeof OfflineAudioContext==='undefined')return audio;
 let context:AudioContext|undefined;
 try{
  context=new AudioContext();
  const decoded=await context.decodeAudioData(await audio.arrayBuffer());
  // MediaRecorder stops at 20 seconds; allow a small scheduling margin.
  if(!Number.isFinite(decoded.duration)||decoded.duration<=0||decoded.duration>22)return audio;
  const offline=new OfflineAudioContext(1,Math.max(1,Math.ceil(decoded.duration*16000)),16000);
  const source=offline.createBufferSource();source.buffer=decoded;source.connect(offline.destination);source.start();
  const resampled=await offline.startRendering(),samples=resampled.getChannelData(0);
  return new Blob([encodePcmWav(conditionVoiceSamples(samples))],{type:'audio/wav'});
 }catch{return audio;}finally{if(context)await context.close().catch(()=>{});}
}
