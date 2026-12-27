import test from 'node:test';
import assert from 'node:assert/strict';
import {user,profile,request} from './helper.mjs';

const breakfast=/masala dosa|idli sambar|medu vada|rava upma|aloo paratha|chole bhature|millet khichdi|sprouts chaat|vada pav|pav bhaji|dabeli|paneer tikka salad|quinoa salad/i;
const chat=async(t,text,language='auto',ai)=>{const r=await request('/api/chat',{text,language},t,'POST',ai);assert.equal(r.status,200,JSON.stringify(r.data));return r.data};
const mutations=r=>r.tool_calls.filter(t=>['add_to_cart','set_cart_quantity','replace_cart_item','place_order','clear_cart','cancel_order'].includes(t.name));
test('all three Malayalam breakfast phrases in the screenshots browse Delhi catalogue without translation prompts',async()=>{
 const token=await user(profile({city:'Delhi',diet:'nonveg',budget:500,allergens:['peanut']}));
 // Simulate the old session's earlier unresolved translation.
 const ai={async run(){return {choices:[{message:{content:'For breakfast.'}}]}}};
 await chat(token,'പ്രഭാതവേളയില്‍ ഇഷ്ടമുള്ള വിഭവങ്ങളുടെ തിരഞ്ഞെടുപ്പ്', 'auto',ai);
 for(const phrase of ['രാവിലെ കഴിക്കാൻ','രാവിലെ കഴിക്കാൻ പറ്റുന്ന ഭക്ഷണം','രാവിലെ കഴിക്കാൻ പറ്റുന്ന ഭക്ഷണങ്ങൾ ഏതെല്ലാം']){
  const r=await chat(token,phrase);
  assert.equal(r.language,'ml');assert.ok(!r.translation,r.reply);assert.ok(r.options?.length,r.reply);assert.ok(r.options.every(o=>breakfast.test(o.name)&&o.price<=500));assert.equal(r.tool_calls.find(t=>t.name==='search_restaurants').input.meal_kind,'breakfast');assert.equal(mutations(r).length,0);assert.equal(r.cart.items.length,0);
 }
});
test('Delhi missing dosa/medu vada and idli are reported honestly; a restaurant name is not a dish match',async()=>{
 const token=await user(profile({city:'Delhi',diet:'nonveg',budget:500}));
 for(const phrase of ['ദോശയും വടയും','ഇഡ്ഡലി സാമ്പാറും','4 ഇഡ്ഡലി']){
  const r=await chat(token,phrase);
  assert.equal(r.language,'ml');assert.ok(!r.translation,r.reply);assert.ok(r.tool_calls.some(t=>t.name==='search_restaurants'));assert.equal(mutations(r).length,0);assert.equal(r.cart.items.length,0);assert.match(r.reply,/Delhi|ഡൽഹി/);
  assert.ok(r.options?.every(o=>breakfast.test(o.name)&&!/dosa|idli|medu vada/i.test(o.name)&&o.price*o.quantity<=500)??true);
  if(phrase.startsWith('4 ')) assert.ok(r.options?.every(o=>o.quantity===4)??true);
 }
});
test('native Malayalam quantity requests prepare exactly four idli portions if real items fit',async()=>{
 const token=await user(profile({city:'Bengaluru',diet:'veg',budget:2000}));
 const r=await chat(token,'4 ഇഡ്ഡലി');
 assert.equal(r.language,'ml');assert.ok(!r.translation);assert.equal(r.cart.items.length,1,r.reply);assert.match(r.cart.items[0].name,/idli/i);assert.equal(r.cart.items[0].quantity,4);assert.ok(r.cart.total<=2000);assert.ok(!r.order);assert.ok(r.tool_calls.some(t=>t.name==='preview_order'));
 assert.equal((await request('/api/orders',undefined,token,'GET')).data.orders.length,0);
});
test('Manglish and Hindi breakfast requests browse breakfast choices without guessing or placing',async()=>{
 for(const phrase of ['ravile kazhikkan pattunna bhakshanam','नाश्ता दिखाओ','breakfast']){
  const token=await user(profile({city:'Delhi',diet:'nonveg',budget:500}));
  const r=await chat(token,phrase);assert.ok(r.options?.length,r.reply);assert.ok(r.options.every(o=>breakfast.test(o.name)));assert.equal(mutations(r).length,0);
 }
});
test('unfamiliar request may show conditional read-only translated matches, but option and yes are not consent',async()=>{
 const token=await user(profile({city:'Delhi',diet:'nonveg',budget:500,allergens:['peanut']}));
 const ai={async run(){return {choices:[{message:{content:'What is available for breakfast under 200?'}}]}}};
 const r=await chat(token,'പ്രഭാതവേളയിൽ ലഭിക്കുന്ന വിഭവങ്ങളുടെ പട്ടിക അറിയണം','auto',ai);
 assert.ok(r.translation);assert.ok(r.options?.length,r.reply);assert.ok(r.options.every(o=>o.price<=200&&breakfast.test(o.name)));assert.equal(mutations(r).length,0);
 for(const phrase of ['option 1','yes']){const next=await chat(token,phrase);assert.equal(mutations(next).length,0);assert.equal(next.cart.items.length,0);assert.ok(!next.order);}
 // Reviewing the exact translated phrase then gives selectable verified recommendations.
 const reviewed=await chat(token,r.translation);assert.ok(reviewed.options?.length,reviewed.reply);assert.ok(!reviewed.translation);assert.equal(mutations(reviewed).length,0);
});
test('unknown-language allergy/confirmation cannot advance existing checkout',async()=>{
 const token=await user(profile({city:'Bengaluru',budget:1000}));
 const initial=await chat(token,'Get me a masala dosa');assert.ok(initial.cart.items.length);
 const ai={async run(){return {choices:[{message:{content:'Yes but I may have a serious allergy'}}]}}};
 const r=await chat(token,'അതെ പക്ഷെ എനിക്ക് കടുത്ത അലർജി സംബന്ധിച്ച സംശയമുണ്ട്','auto',ai);assert.ok(r.translation);assert.ok(!r.options);assert.equal(mutations(r).length,0);
 const next=await chat(token,'അതെ');assert.equal(mutations(next).length,0);assert.ok(!next.order);
});
