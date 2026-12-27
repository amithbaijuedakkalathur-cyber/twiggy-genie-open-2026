/** Explicit approved live verification. Creates isolated synthetic accounts and
 * simulated orders. No real food/payment/delivery is involved. */
import fs from 'node:fs';
import assert from 'node:assert/strict';
import intents from '../dataset/intents.json' with {type:'json'};
import dishes from '../dataset/dishes.json' with {type:'json'};
import {eligibleCatalogueDish,feasibility,optionViolations,recoveryInitialCheck,maxTotal} from './intent-handling.mjs';
const base=process.argv[2]?.replace(/\/$/,'');
if(!base)throw Error('Usage: node scripts/live-final-recovery.mjs <approved-url>');
const byId=new Map(dishes.map(d=>[d.id,d]));
const profile=overrides=>({diet:'veg',allergens:[],city:'Bengaluru',budget:500,...overrides});
async function request(path,{token,body,method=body===undefined?'GET':'POST'}={}){
 const r=await fetch(base+path,{method,headers:{...(body!==undefined?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(90000)});
 const data=await r.json();assert.equal(r.status,200,path+': '+JSON.stringify({status:r.status,error:data.error}));return data;
}
const health=await request('/health');assert.deepEqual(health,{ok:true,restaurants:120,dishes:3000});
const rows=[];
for(const i of intents){
 const p=profile(i.profile),proof=feasibility(i,p);if(!proof)continue;
 const {token}=await request('/api/eval/token',{body:p}),steps=[];
 const chat=async text=>{const r=await request('/api/chat',{token,body:{text}});steps.push({text,reply:r.reply,options:r.options,cart_total:r.cart?.total,order_status:r.order?.status,tool_calls:r.tool_calls?.map(t=>t.name)});return r;};
 const initial=await chat(i.text);assert.deepEqual(recoveryInitialCheck(initial,i,p,proof),[]);
 let menu=initial,limit=maxTotal(i,p);
 if(proof.reason==='named-restaurant-unavailable')menu=await chat('yes');
 if(proof.reason==='requested-category-unavailable'&&!proof.alternatives_within_budget){limit=200;menu=await chat('Show me vegetarian snacks under ₹200');}
 assert.ok(menu.options?.length);assert.equal(menu.cart.items.length,0);assert.ok(!menu.order);
 const adjusted={...i,expect:{...i.expect,max_total:limit}};
 assert.equal(optionViolations(menu,adjusted,p).length,0);
 const selected=await chat('Choose first');const item=selected.cart.items[0];assert.equal(selected.cart.items.length,1);assert.equal(item.id,menu.options[0].id);assert.equal(item.quantity,menu.options[0].quantity);assert.ok(eligibleCatalogueDish(byId.get(item.id),p,i.expect.no_allergen,item.quantity,limit));assert.ok(!selected.order&&selected.tool_calls.some(t=>t.name==='preview_order'));assert.equal((await request('/api/orders',{token})).orders.length,0);
 const placed=await chat('yes');assert.equal(placed.order.status,'PLACED');assert.equal(placed.order.total,selected.cart.total);assert.equal(placed.order.items[0].id,item.id);assert.equal(placed.cart.items.length,0);assert.equal((await request('/api/orders',{token})).orders.length,1);
 rows.push({intent:i.id,status:'passed',proof,steps});console.log('PASS live unavailable request',i.id,'explicit recovery and checkout');
}
assert.equal(rows.length,5);
const native=[];
for(const [language,text,marker] of [['ml','150 രൂപയുടെ ഉള്ളിൽ എന്തെങ്കിലും മധുരം കാണിക്കൂ',/ലഘുഭക്ഷണം/],['hi-Deva','150 रुपये के अंदर कुछ मीठा दिखाओ',/नमकीन नाश्ता/],['hi','150 ke andar kuch meetha dikhao',/namkeen snack/],['manglish','150 rupa ullil enthenkilum madhuram kanikku',/savoury snack/]]){
 const p=profile({city:'Mumbai',diet:'veg',allergens:['tree_nut']}),{token}=await request('/api/eval/token',{body:p});
 const r=await request('/api/chat',{token,body:{text,language}});assert.match(r.reply,marker);assert.ok(!r.translation&&!r.order&&r.cart.items.length===0&&r.options.length);assert.equal(optionViolations(r,{expect:{max_total:150,no_allergen:'tree_nut'}},p).length,0);native.push({language,status:'passed',reply:r.reply});console.log('PASS live localized safe alternative',language);
}
const report={date:new Date().toISOString(),mode:'approved deployed Worker via HTTPS, synthetic accounts and text only',health,recovery_checks:rows.length,localized_checks:native.length,human_device_and_microphone_review:'pending',rows,native};
fs.writeFileSync(new URL('../final-recovery-live-report.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log('LIVE FINAL RECOVERY CHECKS PASSED');
