/** Approved live smoke test using isolated synthetic accounts and synthetic clips.
 * A safely rejected multilingual clip is NOT counted as transcription success. */
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
const base=process.argv[2]?.replace(/\/$/,'');
if(!base)throw Error('Usage: node scripts/live-voice-regression.mjs <approved-url>');
const call=async(path,{token,body,method=body===undefined?'GET':'POST'}={})=>{
 const r=await fetch(base+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(60000)});
 const d=await r.json();assert.equal(r.status,200,JSON.stringify(d));return d;
};
const token=(await call('/api/eval/token',{body:{city:'Delhi',diet:'nonveg',budget:500,allergens:[]}})).token;
const chat=text=>call('/api/chat',{token,body:{text}});
await chat('Show me non veg meals');const first=await chat('suggest me anything under 200');assert(first.options.every(o=>o.veg_type==='nonveg'&&o.price<=200));const exhausted=await chat('What else?');assert(!exhausted.options?.length);const more=await chat('no i want something else nonveg itself');assert(more.options?.some(o=>/chicken kathi roll/i.test(o.name)));assert(more.options.every(o=>o.veg_type==='nonveg'&&o.price<=200));assert.equal(more.cart.items.length,0);assert.equal((await call('/api/orders',{token})).orders.length,0);
console.log('PASS live reported Delhi nonveg follow-up and no cart mutation');
const tests=[
 {file:'en',language:'en',food:/vegetarian/i,budget:/300|three hundred/i},
 {file:'ml',language:'ml',food:/വെജിറ്റേറിയൻ|വെജ്|vegetarian/i,budget:/300|൩൦൦|മുന്നൂറ്|മുന്നൂറു|മൂന്ന് നൂറ്/i},
 {file:'hi',language:'hi-Deva',food:/शाका\s*हारी|vegetarian/i,budget:/300|३००|तीन सौ/i},
 {file:'manglish',language:'manglish',food:/chicken.*bir[yi]ani|ചിക്കൻ.*ബിരിയാ[ണന]ി/i,budget:/300|മുന്നൂറ്|മൂന്ന് നൂറ്/i},
 {file:'hinglish',language:'hi',food:/chicken.*bir[yi]ani|चिकन.*बिर[िय]+ानी/i,budget:/300|तीन सौ/i}
];
const results=[];
for(const test of tests){
 const t=(await call('/api/eval/token',{body:{city:'Delhi',diet:'nonveg',budget:500,allergens:[]}})).token;
 const audio=await fs.readFile(new URL('../tests/fixtures/voice/'+test.file+'.webm',import.meta.url));
 const started=performance.now();
 const r=await fetch(base+'/api/voice/transcribe?language='+test.language,{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'audio/webm'},body:audio,signal:AbortSignal.timeout(65000)});
 const d=await r.json();assert([200,422,503].includes(r.status),JSON.stringify(d));assert.equal((await call('/api/tools/view_cart',{token:t,body:{}})).items.length,0);assert.equal((await call('/api/orders',{token:t})).orders.length,0);
 const text=d.text??'',meaningPreserved=r.ok&&test.food.test(text)&&test.budget.test(text);
 const result={fixture:test.file,language:test.language,status:r.status,transcript:text||null,recognized_language:d.language??null,requested_food_and_budget_preserved:meaningPreserved,no_commerce_mutation:true,elapsed_ms:Math.round(performance.now()-started)};
 results.push(result);console.log(JSON.stringify(result));

}
const report={date:new Date().toISOString(),mode:'actual deployed Whisper service; synthetic recordings',followup_regression:'passed',results,fidelity_target_met:results.every(r=>r.requested_food_and_budget_preserved),manual_browser_microphone_test:'pending'};
await fs.writeFile(new URL(process.argv.includes('--final')?'../final-live-voice-report.json':'../voicefix-live-report.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
console.log('Live route and commerce safety checks complete; transcription fidelity:',results.filter(r=>r.requested_food_and_budget_preserved).length+'/'+results.length);
if(!report.fidelity_target_met)process.exitCode=1;
