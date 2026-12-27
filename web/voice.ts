import {useEffect,useRef,useState} from 'react';
import {voiceLocales,type ChatLanguage} from '../src/languages';
import {normalizeVoiceRecording} from './voice-audio';
import {recognitionConstructor,finalTranscript,transcriptAlternatives,type BrowserRecognition} from './browser-speech';
export type VoiceTranscript={text:string;language?:string;language_auto_detected?:boolean;language_confidence?:number;recognition_attempts?:number;alternatives?:string[]};
type VoiceStatus='idle'|'requesting'|'recording'|'transcribing';
type VoiceSession={recorder?:MediaRecorder;recognition?:BrowserRecognition;stream?:MediaStream;timer?:ReturnType<typeof setInterval>;endTimer?:ReturnType<typeof setTimeout>;abort?:AbortController;cancelled:boolean};
/** One short recording. Audio is uploaded only after the user stops recording.
 * A transcript is never submitted to chat automatically. */
export function useVoice({token,language,browserLanguage,enabled,onTranscript,onError}:{token:string|null;language:ChatLanguage;browserLanguage?:ChatLanguage;enabled:boolean;onTranscript:(result:VoiceTranscript)=>void;onError:(message:string)=>void}){
 const [status,setStatus]=useState<VoiceStatus>('idle'),[seconds,setSeconds]=useState(0);
 const session=useRef<VoiceSession|null>(null);
 const stop=()=>{const s=session.current;if(s?.recorder?.state==='recording')s.recorder.stop();if(s?.recognition){if(s.timer)clearInterval(s.timer);try{setStatus('transcribing');s.recognition.stop();if(session.current===s)s.endTimer=setTimeout(()=>{if(session.current===s&&!s.cancelled){cancel();onError('Browser speech recognition timed out. Try server recognition or type your message.');}},10000);}catch{cancel();onError('Browser speech recognition stopped unexpectedly. Try server recognition.');}}};
 function cancel(){const s=session.current;if(s){s.cancelled=true;if(s.timer)clearInterval(s.timer);if(s.endTimer)clearTimeout(s.endTimer);s.abort?.abort();try{s.recognition?.abort();}catch{}if(s.recorder?.state==='recording')s.recorder.stop();s.stream?.getTracks().forEach(t=>t.stop());session.current=null;}setStatus('idle');setSeconds(0);}
 useEffect(()=>{if(!enabled||!token)cancel();return cancel;},[enabled,token]);
 const BrowserSpeech=typeof window!=='undefined'?recognitionConstructor(window):undefined;
 const browserSupported=!!BrowserSpeech;
 const preferBrowser=browserSupported&&['ml','manglish','hi','hi-Deva'].includes(language);
 function startBrowser(){
  if(!BrowserSpeech||!token||session.current)return;
  const s:VoiceSession={cancelled:false};session.current=s;setSeconds(0);setStatus('requesting');
  let transcript='',alternatives:string[]=[];
  try{const rec=new BrowserSpeech();s.recognition=rec;rec.lang=voiceLocales[browserLanguage??language];rec.continuous=true;rec.interimResults=false;rec.maxAlternatives=3;
   rec.onstart=()=>{if(s.cancelled)return;setStatus('recording');const started=Date.now();s.timer=setInterval(()=>{const elapsed=Math.floor((Date.now()-started)/1000);setSeconds(elapsed);if(elapsed>=20)stop();},250);};
   rec.onresult=e=>{if(!s.cancelled){transcript=finalTranscript(e.results);alternatives=transcriptAlternatives(e.results);}};
   rec.onerror=e=>{if(!s.cancelled){cancel();onError(e.error==='not-allowed'?'Browser microphone permission denied. Allow access or type your message.':'Browser speech recognition is unavailable or did not hear you. Try server recognition.');}};
   rec.onend=()=>{if(s.cancelled)return;if(s.timer)clearInterval(s.timer);if(s.endTimer)clearTimeout(s.endTimer);session.current=null;setStatus('idle');setSeconds(0);if(transcript)onTranscript({text:transcript,language:rec.lang.split('-')[0],language_auto_detected:false,alternatives});else onError('No clear speech detected. Try server recognition or record again.');};
   rec.start();
  }catch{cancel();onError('Browser speech recognition could not start. Try server recognition.');}
 }
 const supported=typeof navigator!=='undefined'&&!!navigator.mediaDevices?.getUserMedia&&typeof MediaRecorder!=='undefined';
 async function start(){
  if(!supported){onError('Microphone recording is not available in this browser. Use your keyboard’s microphone or type your message.');return;}
  if(!token||session.current)return;
  const s:VoiceSession={cancelled:false};session.current=s;setSeconds(0);setStatus('requesting');
  try{
   const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}});s.stream=stream;
   if(s.cancelled){stream.getTracks().forEach(t=>t.stop());return;}
   const preferred=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(t=>MediaRecorder.isTypeSupported(t));
   const recorder=new MediaRecorder(stream,preferred?{mimeType:preferred,audioBitsPerSecond:64000}:{audioBitsPerSecond:64000});s.recorder=recorder;
   const chunks:Blob[]=[];
   recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
   recorder.onerror=()=>{if(!s.cancelled){cancel();onError('Recording failed. Please try again or type your message.');}};
   recorder.onstop=async()=>{
    if(s.timer)clearInterval(s.timer);stream.getTracks().forEach(t=>t.stop());
    if(s.cancelled)return;
    const audio=new Blob(chunks,{type:recorder.mimeType||chunks[0]?.type||'audio/webm'});
    if(audio.size<64){cancel();onError('That recording was too short. Please try again.');return;}
    setStatus('transcribing');s.abort=new AbortController();
    try{
     const normalized=await normalizeVoiceRecording(audio);if(s.cancelled)return;
     const response=await fetch('/api/voice/transcribe?language='+encodeURIComponent(language),{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':normalized.type},body:normalized,signal:s.abort.signal});
     const data=await response.json();if(!response.ok)throw Error(data.error??'Voice recognition failed');
     if(!s.cancelled&&typeof data.text==='string')onTranscript(data as VoiceTranscript);
    }catch(e){if(!s.cancelled)onError((e as Error).message);}
    finally{if(!s.cancelled){session.current=null;setStatus('idle');setSeconds(0);}}
   };
   recorder.start();setStatus('recording');const started=Date.now();s.timer=setInterval(()=>{const elapsed=Math.floor((Date.now()-started)/1000);setSeconds(elapsed);if(elapsed>=20)stop();},250);
  }catch(e){if(s.cancelled)return;cancel();onError((e as Error).name==='NotAllowedError'?'Microphone permission was denied. Allow access in your browser settings, or type your message.':'Could not start the microphone. Please type your message or try again.');}
 }
 return {status,seconds,supported,browserSupported,preferBrowser,start,startBrowser,stop,cancel};
}
export function speakReply(text:string,language:ChatLanguage,onError:(message:string)=>void,onEnd:()=>void){
 if(!('speechSynthesis' in window)||typeof SpeechSynthesisUtterance==='undefined'){onError('Read-aloud is unavailable on this device.');onEnd();return;}
 const locale=voiceLocales[language];const voices=window.speechSynthesis.getVoices();const voice=voices.find(v=>v.lang.toLowerCase()===locale.toLowerCase())??voices.find(v=>v.lang.toLowerCase().startsWith(locale.split('-')[0]));
 if(voices.length&&!voice&&locale!=='en-IN'){onError('A voice for this language is not installed on your device. You can still read Genie’s reply.');onEnd();return;}
 window.speechSynthesis.cancel();const utterance=new SpeechSynthesisUtterance(text);utterance.lang=locale;if(voice)utterance.voice=voice;utterance.rate=.95;utterance.onend=onEnd;utterance.onerror=e=>{if(e.error!=='canceled'&&e.error!=='interrupted')onError('Read-aloud could not play on this device.');onEnd();};window.speechSynthesis.speak(utterance);
}
