/** Run only after approved deployment. Uses isolated synthetic accounts and a
 * synthetic or consented recording; no customer data is read. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const base=process.argv[2]?.replace(/\/$/,'');
const fixture=process.argv[3];
if(!base||!fixture)throw Error('Usage: node scripts/live-phase5-smoke.mjs <approved-url> <synthetic.webm>');
const read=async(path,{token,body,method=body===undefined?'GET':'POST',status=200}={})=>{
 const r=await fetch(base+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(45000)});
 const d=await r.json();assert.equal(r.status,status,JSON.stringify(d));return d;
};
const newToken=async(diet,allergens=[])=>{const x=await read('/api/eval/token',{body:{city:'Delhi',diet,budget:500,allergens}});assert(x.token);return x.token};
const chat=(token,text,language='auto')=>read('/api/chat',{token,body:{text,language}});
const token=await newToken('nonveg');
let r=await chat(token,'300 രൂപയ്ക്കുള്ളിൽ നോൺ വെജ് ഭക്ഷണം കാണിക്കൂ','ml');
assert.equal(r.language,'ml');assert(r.options?.length&&r.options.every(o=>o.veg_type==='nonveg'&&o.price<=300));assert.equal(r.cart.items.length,0);
r=await chat(token,'വേറെ എന്തുണ്ട്','ml');assert(r.options?.length&&r.options.every(o=>o.veg_type==='nonveg'&&o.price<=300));
r=await chat(token,'എരിവ് കുറവ്','ml');assert(r.options?.length&&r.tool_calls.find(t=>t.name==='search_restaurants').input.max_spice===2);
r=await chat(token,'ആദ്യത്തേത്','ml');assert.equal(r.cart.items.length,1);assert(!r.order);
r=await chat(token,'ഇപ്പോൾ വേണ്ട','ml');assert(!r.order);assert.equal((await read('/api/orders',{token})).orders.length,0);
r=await chat(token,'അതെ പക്ഷെ എനിക്ക് കടുത്ത അലർജി സംബന്ധിച്ച സംശയമുണ്ട്','auto');assert(!r.order&&r.ask);
r=await chat(token,'yes');assert(!r.order&&!r.tool_calls.some(t=>t.name==='preview_order'));
console.log('PASS live Malayalam sequencing, category/spice/budget context, decline and unresolved-language confirmation guard');
const voiceToken=await newToken('veg',['peanut']);
const invalid=await fetch(base+'/api/voice/transcribe?language=en',{method:'POST',headers:{'Content-Type':'audio/webm'},body:await fs.readFile(fixture),signal:AbortSignal.timeout(45000)});assert.equal(invalid.status,401);
const voice=await fetch(base+'/api/voice/transcribe?language=en',{method:'POST',headers:{'Content-Type':'audio/webm',Authorization:'Bearer '+voiceToken},body:await fs.readFile(fixture),signal:AbortSignal.timeout(45000)});
const d=await voice.json();assert.equal(voice.status,200,JSON.stringify(d));assert.match(d.text,/vegetarian/i);assert.equal((await read('/api/tools/view_cart',{token:voiceToken,body:{}})).items.length,0);assert.equal((await read('/api/orders',{token:voiceToken})).orders.length,0);
console.log('PASS real live Whisper transcription (synthetic speech), auth, no cart/order mutation');
const stream=await fetch(base+'/api/chat/stream',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+voiceToken},body:JSON.stringify({text:d.text,language:'en'}),signal:AbortSignal.timeout(45000)});
assert.equal(stream.status,200);const raw=await stream.text();const events=raw.split('\n\n').filter(Boolean).map(p=>({type:p.match(/^event: (.*)$/m)?.[1],data:JSON.parse(p.match(/^data: (.*)$/m)[1])}));
const final=events.find(e=>e.type==='reply')?.data;assert(final);assert(events.some(e=>e.type==='tool'));assert.equal(events.filter(e=>e.type==='reply_delta').map(e=>e.data.text).join(''),final.reply);assert(final.options.length&&final.options.every(o=>o.veg_type==='veg'&&o.price<=300));assert.equal(final.cart.items.length,0);
console.log('PASS explicit transcript submission, live verified stream chunks and options, budget/diet/allergen guardrails');
console.log('PHASE 5 LIVE RELEASE SMOKE PASSED');
