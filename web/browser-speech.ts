/** Web Speech recognition is an optional browser-provided alternative.
 * Its implementation can use the browser vendor's network service; it is not
 * claimed to be an offline/local transcription service. */
export type RecognitionResult={isFinal:boolean;length:number;[index:number]:{transcript:string}};
export type BrowserRecognition={
 lang:string;continuous:boolean;interimResults:boolean;maxAlternatives:number;
 onstart:(()=>void)|null;onend:(()=>void)|null;
 onerror:((event:{error:string})=>void)|null;
 onresult:((event:{results:ArrayLike<RecognitionResult>})=>void)|null;
 start:()=>void;stop:()=>void;abort:()=>void;
};
type RecognitionConstructor=new()=>BrowserRecognition;
export function recognitionConstructor(host:unknown):RecognitionConstructor|undefined{
 const h=host as {SpeechRecognition?:RecognitionConstructor;webkitSpeechRecognition?:RecognitionConstructor}|undefined;
 return h?.SpeechRecognition??h?.webkitSpeechRecognition;
}
export function finalTranscript(results:ArrayLike<RecognitionResult>){
 return Array.from(results).filter(r=>r.isFinal&&r.length>0).map(r=>r[0].transcript.trim()).filter(Boolean).join(' ').slice(0,1000);
}

/** Preserve alternate browser hypotheses as editable suggestions. Each
 * suggestion is supplied by the speech engine; none is sent automatically. */
export function transcriptAlternatives(results:ArrayLike<RecognitionResult>){
 const complete=Array.from(results).filter(r=>r.isFinal&&r.length>0);
 const primary=finalTranscript(results);
 const alternatives:string[]=[];
 for(let index=1;index<=2;index++){
  const candidate=complete.map(r=>(r[index]??r[0]).transcript.trim()).filter(Boolean).join(' ').slice(0,1000);
  if(candidate&&candidate!==primary&&!alternatives.includes(candidate))alternatives.push(candidate);
 }
 return alternatives;
}
