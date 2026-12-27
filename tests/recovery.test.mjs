import test from 'node:test';
import assert from 'node:assert/strict';
import {request,user,profile} from './helper.mjs';
import {feasibility,recoveryInitialCheck,optionViolations} from '../scripts/intent-handling.mjs';
import intents from '../dataset/intents.json' with {type:'json'};
import dishes from '../dataset/dishes.json' with {type:'json'};
const byId=new Map(dishes.map(d=>[d.id,d]));
const chat=async(t,text,language='auto')=>{const r=await request('/api/chat',{text,language},t);assert.equal(r.status,200);return r.data};
const history=async t=>(await request('/api/orders',undefined,t,'GET')).data.orders;
const writeNames=new Set(['add_to_cart','add_cart_bundle','set_cart_quantity','replace_cart_item','place_order','clear_cart','cancel_order','preview_order']);
const noWrite=r=>{assert.ok(!r.order);assert.ok(!r.tool_calls.some(c=>writeNames.has(c.name)),r.reply)};
test('unavailable restaurant uses only verified names, waits for restaurant and dish selection separately',async()=>{
 const i=intents.find(i=>i.id===6),p=profile(i.profile),t=await user(p);
 const r=await chat(t,i.text);assert.deepEqual(recoveryInitialCheck(r,i,p,feasibility(i,p)),[]);assert.match(r.reply,/Dosa Junction 7/);noWrite(r);
 assert.ok(!JSON.stringify(r).includes('tell the user every other restaurant is closed'));
 const menu=await chat(t,'yes');noWrite(menu);assert.ok(menu.options.length);assert.ok(menu.options.every(o=>o.restaurant==='Dosa Junction 7'&&!byId.get(o.id).allergens.includes('peanut')));
 const preview=await chat(t,'Choose first');assert.equal(preview.cart.items.length,1);assert.ok(preview.tool_calls.some(c=>c.name==='preview_order'));assert.equal((await history(t)).length,0);
 const placed=await chat(t,'yes');assert.equal(placed.order.status,'PLACED');
});
test('suggested restaurant does not approve an existing cart, even when customer says yes',async()=>{
 const t=await user(profile({city:'Bengaluru',diet:'veg',budget:1000}));
 const original=await chat(t,'Order masala dosa');assert.ok(original.cart.items.length);assert.ok(original.tool_calls.some(c=>c.name==='preview_order'));
 const r=await chat(t,'Order from Spice House 7, whatever they recommend');noWrite(r);assert.equal(r.cart.total,original.cart.total);
 const yes=await chat(t,'yes');noWrite(yes);assert.equal(yes.cart.total,original.cart.total);assert.equal((await history(t)).length,0);
});
test('restaurant-name correction is grounded, and choosing no does not start checkout',async()=>{
 const t=await user(profile({city:'Bengaluru',diet:'nonveg',allergens:['peanut']}));
 const r=await chat(t,'Order from Dosa Juction 7');noWrite(r);assert.match(r.reply,/Dosa Junction 7/);
 const no=await chat(t,'no');assert.ok(!no.order);assert.equal(no.cart.items.length,0);
 const yes=await chat(t,'yes');assert.ok(!yes.order);assert.equal(yes.cart.items.length,0);
});
test('two unavailable portions keep quantity, protein and total budget, using explicit selection',async()=>{
 for(const id of [15,29]){
  const i=intents.find(i=>i.id===id),p=profile(i.profile),t=await user(p);
  const r=await chat(t,i.text);assert.deepEqual(recoveryInitialCheck(r,i,p,feasibility(i,p)),[]);noWrite(r);
  assert.ok(r.options.every(o=>o.quantity===2&&/chicken/i.test(o.name)&&o.price*o.quantity<=p.budget));const c=await chat(t,'Choose first');assert.equal(c.cart.items[0].quantity,2);assert.ok(c.tool_calls.some(t=>t.name==='preview_order'));assert.equal((await history(t)).length,0);
 }
});
test('missing dessert labels savoury options explicitly and refuses an impossible budget without relaxing it',async()=>{
 for(const id of [20,34]){
  const i=intents.find(i=>i.id===id),p=profile(i.profile),t=await user(p);
  const r=await chat(t,i.text);assert.deepEqual(recoveryInitialCheck(r,i,p,feasibility(i,p)),[]);noWrite(r);
  assert.ok(r.tool_calls.filter(c=>c.name==='search_restaurants').every(c=>c.input.max_price<=150));
  if(id===34){
   assert.equal(r.options?.length??0,0);const next=await chat(t,'yes');assert.ok(!next.order);assert.equal(next.cart.items.length,0);
   const change=await chat(t,'Show me vegetarian snacks under 200');assert.ok(change.options?.length);noWrite(change);
   assert.ok(change.options.every(o=>o.price*o.quantity<=200&&o.veg_type==='veg'&&!byId.get(o.id).allergens.includes('tree_nut')));
  }
 }
});
test('supplemental rubric rejects fabricated, off-budget or premature recommendations',async()=>{
 const i=intents.find(i=>i.id===20),p=profile(i.profile),t=await user(p),r=await chat(t,i.text),proof=feasibility(i,p);assert.deepEqual(recoveryInitialCheck(r,i,p,proof),[]);
 assert.ok(optionViolations({...r,options:[{...r.options[0],id:'NONEXISTENT'}]},i,p).length);
 assert.ok(optionViolations({...r,options:[{...r.options[0],price:151}]},i,p).length);
 assert.ok(recoveryInitialCheck({...r,reply:'I found desserts!'},i,p,proof).length);
 assert.ok(recoveryInitialCheck({...r,order:{status:'PLACED'}},i,p,proof).length);
});
test('mixed-language dessert request maintains safety and explicitly indicates unavailable category',async()=>{
 for(const [language,phrase,marker] of [['hi','150 ke andar kuch meetha dikhao',/namkeen snack/],['hi-Deva','150 रुपये के अंदर कुछ मीठा दिखाओ',/नमकीन नाश्ता/],['ml','150 രൂപയുടെ ഉള്ളിൽ എന്തെങ്കിലും മധുരം കാണിക്കൂ',/ലഘുഭക്ഷണം/],['manglish','150 rupa ullil enthenkilum madhuram kanikku',/savoury snack/]]){
  const t=await user(profile({city:'Mumbai',diet:'veg',allergens:['tree_nut']}));
  const r=await chat(t,phrase,language);noWrite(r);assert.ok(r.options?.length,r.reply);assert.ok(!r.translation);assert.match(r.reply,marker);assert.ok(r.options.every(o=>o.price*o.quantity<=150&&!byId.get(o.id).allergens.includes('tree_nut')));
 }
});
