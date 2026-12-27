import test from 'node:test';
import assert from 'node:assert/strict';
import {encodePcmWav} from '../web/voice-audio.ts';
import {recognitionConstructor,finalTranscript} from '../web/browser-speech.ts';

test('normalization encodes a mono 16-bit 16 kHz WAV with clipped sample values',()=>{
 const b=encodePcmWav(new Float32Array([-2,-.5,0,.5,2,NaN]));
 const v=new DataView(b);const ascii=(a,n)=>String.fromCharCode(...new Uint8Array(b,a,n));
 assert.equal(ascii(0,4),'RIFF');assert.equal(ascii(8,4),'WAVE');assert.equal(ascii(36,4),'data');
 assert.equal(v.getUint16(20,true),1);assert.equal(v.getUint16(22,true),1);assert.equal(v.getUint32(24,true),16000);assert.equal(v.getUint16(34,true),16);assert.equal(v.getUint32(40,true),12);
 assert.deepEqual(Array.from({length:6},(_,i)=>v.getInt16(44+i*2,true)),[-32768,-16384,0,16384,32767,0]);
});
test('browser native recognition compatibility and final-only transcript preserve Malayalam and Hindi',()=>{
 class VendorSpeechRecognition {}
 assert.equal(recognitionConstructor({webkitSpeechRecognition:VendorSpeechRecognition}),VendorSpeechRecognition);assert.equal(recognitionConstructor({}),undefined);
 const final=(text,complete=true)=>({0:{transcript:text},length:1,isFinal:complete});
 assert.equal(finalTranscript([final('എനിക്ക് ദോശ'),final(' വേണം '),final('not confirmed',false)]),'എനിക്ക് ദോശ വേണം');
 assert.equal(finalTranscript([final('मुझे खाना दिखाओ')]),'मुझे खाना दिखाओ');
 assert.equal(finalTranscript([final('yes',false)]),'');
});
