import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../dist/worker.js';
import {DB,user,profile,request} from './helper.mjs';
const voiceModel='@cf/openai/whisper-large-v3-turbo';
const voiceBytes=new Uint8Array(128);voiceBytes.set(new TextEncoder().encode('RIFF'),0);voiceBytes.set(new TextEncoder().encode('WAVE'),8);
const voiceRequest=async(token,ai,opts={})=>{
 const res=await app.request('/api/voice/transcribe?language='+(opts.language??'auto'),{method:'POST',headers:{'Content-Type':opts.mime??'audio/wav',...(token?{Authorization:'Bearer '+token}:{})},body:opts.audio??voiceBytes},{DB,...(ai?{AI:ai}:{})});
 return {status:res.status,data:await res.json()};
};
test('voice transcribes with authenticated user, chosen locale, correct input, and no ordering side effect',async()=>{
 const t=await user(profile({budget:1000}));const setup=await request('/api/chat',{text:'Get me a masala dosa'},t);assert.ok(setup.data.cart.items.length===1);
 const ai={async run(model,input){assert.equal(model,voiceModel);assert.equal(input.task,'transcribe');assert.equal(input.language,'ml');assert.equal(input.vad_filter,false);assert.deepEqual(Buffer.from(input.audio,'base64'),Buffer.from(voiceBytes));return {text:'അതെ'};}};
 const result=await voiceRequest(t,ai,{language:'ml'});assert.equal(result.status,200);assert.equal(result.data.text,'അതെ');
 const orders=await request('/api/orders',undefined,t,'GET');assert.equal(orders.data.orders.length,0);
 const cart=await request('/api/tools/view_cart',{},t);assert.equal(cart.data.items.length,1);
 const placed=await request('/api/chat',{text:result.data.text,language:'ml'},t);assert.equal(placed.data.order.status,'PLACED');
});
test('voice endpoint requires auth, rejects invalid mime, container, locale and oversized data, handles outage',async()=>{
 const t=await user(),ai={async run(){throw Error('unavailable')}};
 assert.equal((await voiceRequest(null,ai)).status,401);
 assert.equal((await voiceRequest(t,ai,{mime:'text/plain'})).status,415);
 assert.equal((await voiceRequest(t,ai,{audio:new Uint8Array(128)})).status,400);
 assert.equal((await voiceRequest(t,ai,{language:'unknown'})).status,400);
 assert.equal((await voiceRequest(t,ai,{audio:new Uint8Array(2_000_001)})).status,413);
 assert.equal((await voiceRequest(t,ai)).status,503);
 assert.equal((await voiceRequest(t,undefined)).status,503);
 assert.equal((await voiceRequest(t,{async run(){return {text:''}}})).status,422);
});
test('voice limit is per account; one account cannot exhaust another',async()=>{
 const a=await user(),b=await user(),ai={async run(){return {text:'Show me meals'};}};
 for(let i=0;i<12;i++)assert.equal((await voiceRequest(a,ai)).status,200);
 assert.equal((await voiceRequest(a,ai)).status,429);assert.equal((await voiceRequest(b,ai)).status,200);
});
test('language selection, partial untranslated consent and proposal cannot order; translation is editable text only',async()=>{
 const t=await user(profile({budget:1000}));
 const r=await request('/api/chat',{text:'Get me a masala dosa'},t);assert.ok(r.data.cart.items.length);
 const model={async run(){return {choices:[{message:{content:'Yes, but I need to check an allergy first'}}],usage:{prompt_tokens:20,completion_tokens:12}};}};
 const unknown=await request('/api/chat',{text:'അതെ പക്ഷെ എനിക്ക് കടുത്ത അലർജി സംബന്ധിച്ച സംശയമുണ്ട്',language:'auto'},t,'POST',model);
 assert.equal(unknown.status,200);assert.equal(unknown.data.language,'ml');assert.ok(unknown.data.translation);assert.ok(!unknown.data.order);
 const yes=await request('/api/chat',{text:'yes'},t);assert.ok(!yes.data.order);assert.ok(!yes.data.tool_calls.some(t=>t.name==='preview_order'));assert.match(yes.data.reply,/review|rephrase/i);
 const invalid=await request('/api/chat',{text:'hello',language:'xx'},t);assert.equal(invalid.status,400);
});
test('stream sends verified reply chunks in order and final metadata in the selected language',async()=>{
 const token=await user(profile({city:'Delhi',diet:'nonveg'}));const res=await request('/api/chat/stream',{text:'300 രൂപയ്ക്കുള്ളിൽ നോൺ വെജ് ഭക്ഷണം കാണിക്കൂ',language:'ml'},token);
 assert.equal(res.status,200);
 const events=res.data.split('\n\n').filter(Boolean).map(part=>({type:part.match(/^event: (.*)$/m)?.[1],data:JSON.parse(part.match(/^data: (.*)$/m)[1])}));
 const reply=events.find(e=>e.type==='reply').data;const chunks=events.filter(e=>e.type==='reply_delta').map(e=>e.data.text);
 assert.ok(chunks.length>1);assert.equal(chunks.join(''),reply.reply);assert.equal(reply.language,'ml');assert.ok(reply.options.length);assert.ok(events.some(e=>e.type==='tool'));
});
test('same-restaurant meal pairing is read-only, replacement and addition consent stay separate',async()=>{
 const t=await user(profile({city:'Bengaluru',diet:'veg',budget:1200}));const first=await request('/api/chat',{text:'Get me a masala dosa'},t);const main=first.data.cart.items[0];
 const options=await request('/api/chat',{text:'What goes well with this?'},t);
 assert.equal(options.data.cart.items.length,1);assert.ok(options.data.options.length);assert.ok(options.data.options.every(o=>o.action==='append'&&o.restaurant===main.restaurant.name&&o.price+first.data.cart.total<=1200));
 await request('/api/tools/set_cart_quantity',{dish_id:main.id,quantity:2},t);
 const stale=await request('/api/chat',{text:'option 1'},t);assert.match(stale.data.reply,/cart changed/i);assert.equal(stale.data.cart.items.length,1);assert.ok(!stale.data.order);
});
test('spoken budget words are parsed as a currency limit, not number of portions',async()=>{
 const t=await user(profile({city:'Delhi',diet:'nonveg',budget:500}));
 const r=await request('/api/chat',{text:'Show me non veg meals under three hundred rupees'},t);assert.ok(r.data.options.length);assert.ok(!r.data.order);assert.equal(r.data.cart.items.length,0);assert.equal(r.data.tool_calls.find(x=>x.name==='search_restaurants').input.max_price,300);
 assert.ok(r.data.options.every(o=>o.quantity===1&&o.veg_type==='nonveg'&&o.price<=300));
});
test('unavailable named dish may show closely related options, but never adds one without selection',async()=>{
 const t=await user(profile({city:'Delhi',diet:'nonveg',budget:500}));const r=await request('/api/chat',{text:'Order chicken biryani'},t);
 assert.equal(r.data.cart.items.length,0);assert.ok(!r.data.order);assert.match(r.data.reply,/couldn.t find chicken biryani/i);
 assert.ok(r.data.options?.length);assert.ok(r.data.options.every(o=>o.veg_type==='nonveg'&&/chicken/i.test(o.name)&&o.price<=500));
});

test('Indian speech modes use native recognition hints and expose recognition metadata; auto detection does not force English',async()=>{
 const t=await user();
 for(const [requested,hint,transcript] of [['ml','ml','എനിക്ക് ഭക്ഷണം കാണിക്കൂ'],['manglish','ml','എനിക്ക് chicken biryani കാണിക്കൂ'],['hi','hi','मुझे chicken biryani दिखाओ'],['hi-Deva','hi','मुझे खाना दिखाओ'],['auto',undefined,'എനിക്ക് ഭക്ഷണം കാണിക്കൂ']]){
  const ai={async run(model,input){assert.equal(model,voiceModel);assert.equal(input.language,hint);assert.equal(input.vad_filter,false);return {text:transcript,transcription_info:{language:hint??'ml',language_probability:0.92},segments:[{avg_logprob:-0.3,no_speech_prob:0} ]}}};
  const r=await voiceRequest(t,ai,{language:requested});assert.equal(r.status,200);assert.equal(r.data.text,transcript);assert.equal(r.data.language,hint??'ml');assert.equal(r.data.language_auto_detected,!hint);assert.equal(r.data.language_confidence,hint?undefined:0.92);
 }
 assert.equal((await request('/api/tools/view_cart',{},t)).data.items.length,0);assert.equal((await request('/api/orders',undefined,t,'GET')).data.orders.length,0);
});

test('poor Malayalam output is retried once with auto detection; nonsense and repeated hallucinations are rejected',async()=>{
 const t=await user();let calls=0;
 const good={async run(_,input){calls++;if(calls===1){assert.equal(input.language,'ml');return {text:'ენილთ!',segments:[{avg_logprob:-1.4}]};}assert.equal(input.language,undefined);return {text:'എനിക്ക് ദോശ വേണം',transcription_info:{language:'ml',language_probability:0.94},segments:[{avg_logprob:-0.25}]}}};
 const r=await voiceRequest(t,good,{language:'ml'});assert.equal(r.status,200);assert.equal(r.data.text,'എനിക്ക് ദോശ വേണം');assert.equal(r.data.language_auto_detected,true);assert.equal(calls,2);
 for(const bad of [{text:'�ັ�ັ�ຶັ',segments:[{avg_logprob:-0.5}]},{text:'move move move move',segments:[{avg_logprob:-0.2}]},{text:'എനിക്ക് ഭക്ഷണം വേണം',segments:[{avg_logprob:-2.0}]},{text:'yes',segments:[{no_speech_prob:0.95}]}]){
  calls=0;const r=await voiceRequest(t,{async run(){calls++;return bad;}},{language:'ml'});assert.equal(r.status,422);assert.equal(calls,2);
 }
 assert.equal((await request('/api/orders',undefined,t,'GET')).data.orders.length,0);
});

test('spoken Malayalam and Hindi rupee amounts survive transcript submission as budget caps',async()=>{
 const cases=[['ml','എനിക്ക് മുന്നൂറ് രൂപയ്ക്കുള്ളിൽ വെജിറ്റേറിയൻ ഭക്ഷണം കാണിക്കൂ'],['hi-Deva','मुझे तीन सौ रुपये के अंदर शाकाहारी खाना दिखाओ']];
 for(const [language,text] of cases){const t=await user(profile({city:'Bengaluru',diet:'veg',budget:500,allergens:['peanut']}));const r=await request('/api/chat',{text,language},t);
  assert.equal(r.status,200);assert.ok(r.data.options?.length,r.data.reply);assert.equal(r.data.tool_calls.find(x=>x.name==='search_restaurants').input.max_price,300);assert.ok(r.data.options.every(x=>x.price<=300&&x.veg_type==='veg'));assert.equal(r.data.cart.items.length,0);assert.ok(!r.data.order);
 }
});
