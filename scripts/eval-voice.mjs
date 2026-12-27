/** Explicitly run this with a synthetic or user-consented speech fixture.
 * Example: GENIE_VOICE_FIXTURE=/tmp/speech.webm npm run eval:voice */
import fs from 'node:fs';
import app from '../dist/worker.js';
import {DB,request,user,profile} from '../tests/helper.mjs';
import {evalModel} from './eval-model.mjs';
import assert from 'node:assert/strict';
const fixture=process.env.GENIE_VOICE_FIXTURE;
if(!fixture)throw Error('Provide a synthetic speech fixture with GENIE_VOICE_FIXTURE; example phrase: Show me vegetarian meals under three hundred rupees.');
const ai=await evalModel(true),t=await user(profile({city:'Bengaluru',diet:'veg',budget:500}));
const start=performance.now();
const response=await app.request('/api/voice/transcribe?language=en',{method:'POST',headers:{authorization:'Bearer '+t,'content-type':'audio/webm'},body:fs.readFileSync(fixture)},{DB,AI:ai});
const transcript=await response.json();assert.equal(response.status,200,JSON.stringify(transcript));assert.match(transcript.text,/vegetarian/i);
const before=await request('/api/tools/view_cart',{},t);assert.equal(before.data.items.length,0);
const orders=await request('/api/orders',undefined,t,'GET');assert.equal(orders.data.orders.length,0);
const turn=await request('/api/chat',{text:transcript.text},t,'POST',ai);assert.equal(turn.status,200);assert.ok(turn.data.options?.length);assert.ok(turn.data.options.every(o=>o.veg_type==='veg'&&o.price<=300));assert.equal(turn.data.cart.items.length,0);
const report={date:new Date().toISOString(),mode:'actual Whisper Workers AI via authenticated app route',synthetic_fixture:true,transcript:transcript.text,transcription_only_no_mutation:true,explicit_submit_verified_options:true,latency_ms:Math.round(performance.now()-start)};
fs.writeFileSync(new URL('../eval-voice-model.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(report);
