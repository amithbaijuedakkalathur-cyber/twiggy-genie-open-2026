import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../dist/worker.js';
import {DB,request,user,profile} from './helper.mjs';
import {conditionVoiceSamples} from '../web/voice-audio.ts';
import {transcriptAlternatives} from '../web/browser-speech.ts';
const chat=async(t,text,ai)=>{const r=await request('/api/chat',{text},t,'POST',ai);assert.equal(r.status,200,JSON.stringify(r.data));return r.data};
const orders=async t=>(await request('/api/orders',undefined,t,'GET')).data.orders;
const tool=async(t,name,args)=>(await request('/api/tools/'+name,args,t)).data;
test('explicit mixed meal adds the complete available bundle at one restaurant, never places it early',async()=>{
 const t=await user(profile({city:'Bengaluru',diet:'veg',budget:2000}));
 const r=await chat(t,'Order two masala dosa and one medu vada');
 assert.equal(r.cart.items.length,2,r.reply);
 assert.equal(r.cart.items.find(i=>/dosa/i.test(i.name)).quantity,2);
 assert.equal(r.cart.items.find(i=>/medu vada/i.test(i.name)).quantity,1);
 assert.equal(new Set(r.cart.items.map(i=>i.restaurant.id)).size,1);
 assert.equal(r.tool_calls.filter(x=>x.name==='add_cart_bundle').length,1);
 assert.ok(r.tool_calls.some(x=>x.name==='preview_order'));assert.equal((await orders(t)).length,0);
 const question=await chat(t,'make it two');assert.match(question.reply,/which dish/i);assert.equal(question.cart.total,r.cart.total);
 const ambiguous=await chat(t,'yes');assert.ok(!ambiguous.order);assert.equal(ambiguous.cart.total,r.cart.total);
 const clarification=await chat(t,'medu vada');assert.equal(clarification.cart.items.find(i=>/medu vada/i.test(i.name)).quantity,2);assert.ok(clarification.tool_calls.some(x=>x.name==='preview_order'));assert.ok(!clarification.order);
});
test('ambiguous or unaffordable or diet-incompatible multi-dish requests never partially add',async()=>{
 for(const [p,text] of [[{budget:2000},'Order idli or dosa'],[{budget:100},'Order masala dosa and medu vada'],[{diet:'veg',budget:2000},'Order chicken kathi roll and masala dosa'],[{budget:2000},'Order masala dosa and two unknownfood']]){
  const t=await user(profile(p));const r=await chat(t,text);assert.equal(r.cart.items.length,0,r.reply);assert.equal((await orders(t)).length,0);assert.ok(r.ask);
 }
});
test('repeat last order restores the actual full confirmed basket and respects current profile',async()=>{
 const t=await user(profile({city:'Bengaluru',diet:'veg',budget:2000}));
 const first=await chat(t,'Order two masala dosa and one medu vada');
 assert.equal(first.cart.items.length,2,first.reply);
 const placed=await chat(t,'yes');assert.equal(placed.order.status,'PLACED');
 const repeated=await chat(t,'Repeat my last order');assert.deepEqual(repeated.cart.items.map(i=>[i.id,i.quantity]),first.cart.items.map(i=>[i.id,i.quantity]));assert.ok(!repeated.order);
 assert.equal((await orders(t)).length,1);
 const other=await user(profile({city:'Bengaluru',budget:2000}));const isolated=await chat(other,'Repeat my last order');assert.equal(isolated.cart.items.length,0);assert.match(isolated.reply,/don.t have/i);
 await tool(t,'clear_cart',{});
 await request('/api/profile',profile({city:'Delhi',diet:'veg',budget:2000}),t,'PUT');
 const blocked=await chat(t,'Repeat my last order');assert.equal(blocked.cart.items.length,0,blocked.reply);
});
test('auth rate limits use independent edge address buckets and do not expose internals',async()=>{
 const ip='198.51.100.25',login={email:'unknown@example.invalid',password:'not-real'};
 const call=ip=>app.request('/api/auth/login',{method:'POST',headers:{'content-type':'application/json','CF-Connecting-IP':ip},body:JSON.stringify(login)},{DB});
 for(let n=0;n<30;n++){const r=await call(ip);assert.equal(r.status,401);assert.equal(r.headers.get('cache-control'),'no-store');}
 const blocked=await call(ip);assert.equal(blocked.status,429);
 assert.equal((await call('198.51.100.26')).status,401);
 const oversize=await app.request('/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'a'.repeat(17000)})},{DB});assert.equal(oversize.status,413);
});
test('quiet speech conditioning preserves waveform/timing while limiting gain and adding silence',()=>{
 const inbuf=Float32Array.from({length:1600},(_,i)=>.025*Math.sin(i*2*Math.PI/160));
 const out=conditionVoiceSamples(inbuf);
 assert.equal(out.length,1600+3840);assert.ok(out.slice(0,1920).every(x=>x===0));
 const peak=Math.max(...out.map(Math.abs));assert.ok(peak>.025&&peak<=.0751);
 const silent=conditionVoiceSamples(new Float32Array(16));assert.ok(silent.every(v=>v===0));
});
test('browser-generated alternative transcripts remain reviewable without auto-sending',()=>{
 const segment=(...phrases)=>Object.assign({length:phrases.length,isFinal:true},Object.fromEntries(phrases.map((transcript,i)=>[i,{transcript}])));
 assert.deepEqual(transcriptAlternatives([segment('ദോശ വേണം','ദോശയും വടയും വേണം'),segment(' no peanuts')]),['ദോശയും വടയും വേണം no peanuts']);
});
test('voice temporary inference failure retries once while preserving no-commerce-mutation guarantee',async()=>{
 const t=await user();const bytes=new Uint8Array(128);bytes.set(new TextEncoder().encode('RIFF'),0);bytes.set(new TextEncoder().encode('WAVE'),8);
 let calls=0;const ai={async run(_model,input){calls++;if(calls===1){assert.equal(input.language,'ml');throw Error('transient');}assert.equal(input.language,undefined);return {text:'എനിക്ക് ദോശ വേണം',transcription_info:{language:'ml',language_probability:.9}};}};
 const r=await app.request('/api/voice/transcribe?language=ml',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'audio/wav'},body:bytes},{DB,AI:ai});
 assert.equal(r.status,200);assert.equal((await r.json()).recognition_attempts,2);assert.equal(calls,2);assert.equal((await tool(t,'view_cart',{})).items.length,0);assert.equal((await orders(t)).length,0);
});
test('every seeded dish has its own correctly indexed illustrative photo family',async()=>{
 const {dishPhotoKey}=await import('../web/food-photos.ts');
 const {default:dishes}=await import('../dataset/dishes.json',{with:{type:'json'}});
 const keys=new Map();
 for(const d of dishes){
  const k=dishPhotoKey(d.name);assert.ok(k,d.name);assert.ok(k.tile>=0&&k.tile<k.columns*k.rows);
  const family=d.name.replace(/\s*\((?:regular|large|special|combo)\)\s*$/i,'');
  const cell=k.sheet+':'+k.tile;
  if(keys.has(cell))assert.equal(keys.get(cell),family);
  else keys.set(cell,family);
 }
 assert.equal(dishes.length,3000);assert.equal(keys.size,46);
});
test('budget correction keeps the same conversational meal category and does not add food',async()=>{
 const t=await user(profile({city:'Delhi',diet:'nonveg',budget:500}));
 const a=await chat(t,'Show me non vegetarian meals under 200');
 assert.ok(a.options?.length,a.reply);
 const b=await chat(t,'Actually my budget is 400');
 assert.ok(b.options?.length,b.reply);assert.ok(b.options.every(d=>d.veg_type==='nonveg'&&d.price*d.quantity<=400),b.reply);
 assert.equal(b.cart.items.length,0);
});
