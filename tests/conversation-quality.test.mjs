import test from 'node:test';
import assert from 'node:assert/strict';
import {request,user,profile} from './helper.mjs';
const offline={async run(){throw Error('simulated inference outage')}};
const chat=async(text,t,ai=offline)=>{const r=await request('/api/chat',{text},t,'POST',ai);assert.equal(r.status,200,JSON.stringify(r.data));return r.data;};
const dessert=/custard|gulab jamun|brownie|rasmalai|chikki/i;
const browse=async(r,t,{budget=500,kind,sort}={})=>{
 assert.ok(r.options?.length>0,r.reply);assert.equal(r.cart.items.length,0);assert.ok(!r.order);
 assert.ok(r.tool_calls.some(x=>x.name==='search_restaurants'));
 const found=r.tool_calls.flatMap(x=>x.name==='search_restaurants'?x.output.results:[]);
 for(const o of r.options){const d=found.find(d=>d.id===o.id);assert.ok(d?.restaurant.is_open);assert.equal(d.price,o.price);assert.equal(d.eta_minutes,o.eta_minutes);assert.ok(d.price<=budget);if(kind==='dessert')assert.match(d.name,dessert);}
 if(sort==='price')assert.deepEqual(r.options.map(o=>o.price),r.options.map(o=>o.price).sort((a,b)=>a-b));
 if(sort==='eta')assert.deepEqual(r.options.map(o=>o.eta_minutes),r.options.map(o=>o.eta_minutes).sort((a,b)=>a-b));
};
test('reported Delhi conversation: greeting, sweet craving, more sweets, broad availability, price and selection, even without AI',async()=>{
 const t=await user(profile({diet:'nonveg',city:'Delhi'}));
 const hi=await chat('hi genne',t);assert.match(hi.reply,/craving/i);
 const sweet=await chat('i would like to eat something sweet',t);await browse(sweet,t,{kind:'dessert'});
 const more=await chat('what else?',t);await browse(more,t,{kind:'dessert'});
 const all=await chat('what is there to eat',t);await browse(all,t);
 const cheap=await chat('what is available for now under 200',t);await browse(cheap,t,{budget:200});
 const cheapest=await chat('cheapest',t);await browse(cheapest,t,{budget:200,sort:'price'});
 const fastest=await chat('faster',t);await browse(fastest,t,{budget:200,sort:'eta'});
 const facts=await chat('does the first one contain peanuts?',t);assert.match(facts.reply,/menu lists these allergens/i);assert.match(facts.reply,/cross-contact/i);assert.equal(facts.cart.items.length,0);
 const selection=await chat("I'll take the first one",t);assert.equal(selection.cart.items[0].id,fastest.options[0].id);assert.ok(!selection.order);assert.ok(selection.tool_calls.some(x=>x.name==='preview_order'));
 const order=await chat('yes',t);assert.ok(order.order?.order_id);
});
test('natural availability phrasing, dietary constraints, and ETA units are grounded in catalogue',async()=>{
 const queries=['what can I order under 200?','show me what food is available','what do you have?','recommend me something to eat','I feel like a snack','I want something sweet','something sweet within 60 minutes','suggest something spicy under 300','cheapest food options','fastest food options'];
 for(const q of queries){
  const t=await user(profile({city:'Delhi',diet:'veg',allergens:['peanut'],budget:500}));
  const r=await chat(q,t);
  await browse(r,t,{budget:q.includes('200')?200:q.includes('300')?300:500,kind:q.includes('sweet')?'dessert':undefined});
  const results=r.tool_calls.find(x=>x.name==='search_restaurants').output.results;
  assert.ok(results.every(d=>d.veg_type==='veg'&&!d.allergens.includes('peanut')));
  if(q.includes('60 minutes')){assert.ok(results.every(d=>d.eta_minutes<=60));assert.equal(r.tool_calls.find(x=>x.name==='search_restaurants').input.max_price,500);}
 }
});
test('food facts and unavailable dishes cannot modify cart; nonvegetarian choice is respected',async()=>{
 const t=await user(profile({city:'Delhi',diet:'nonveg'}));
 const r=await chat('I am craving chicken',t);await browse(r,t);assert.ok(r.options.every(d=>/chicken/i.test(d.name)));
 const n=await chat('I want something non veg',t);await browse(n,t);assert.ok(n.options.every(d=>d.veg_type==='nonveg'));
 const t2=await user(profile({city:'Delhi',diet:'nonveg'}));
 const facts=await chat('Does butter chicken contain dairy?',t2);assert.equal(facts.cart.items.length,0);assert.ok(!facts.order);assert.match(facts.reply,/allergens|couldn't find/i);
 const unavailable=await chat('I would like to eat pizza',t2);assert.equal(unavailable.cart.items.length,0);assert.match(unavailable.reply,/don't see pizza/i);
});
test('service outage on a real ordering request still produces safe preview; inference params skip reasoning',async()=>{
 const t=await user(profile({city:'Delhi',diet:'veg',allergens:['peanut']}));
 let received=false;
 const r=await chat('Order something spicy under 300, no peanuts',t,{async run(_,input){received=true;assert.equal(input.chat_template_kwargs.enable_thinking,false);assert.equal(input.parallel_tool_calls,false);throw Error('provider offline');}});
 assert.ok(received);assert.ok(r.cart.items.length);assert.ok(!r.order);assert.ok(r.cart.total<=300);assert.ok(r.cart.items.every(d=>d.veg_type==='veg'&&!d.allergens.includes('peanut')&&d.spice_level>=4));assert.equal(r.agent.model_error,true);
});

test('nonvegetarian request stays nonvegetarian through natural alternative and budget follow-ups',async()=>{
 const variants=['is there anything else','do you have anything else?','are there any other options?','can you show me more choices?','something different please','any other meals','is there something cheaper?','what about under 300?','is there anything faster?'];
 for(const phrase of variants){
  const t=await user(profile({city:'Delhi',diet:'nonveg',allergens:['peanut'],budget:500}));
  const first=await chat('I want something non veg',t);await browse(first,t);
  const r=await chat(phrase,t);await browse(r,t,{budget:phrase.includes('300')?300:500});
  const search=r.tool_calls.find(x=>x.name==='search_restaurants');
  assert.equal(search.input.veg_type,'nonveg',phrase);
  assert.ok(r.options.every(d=>d.veg_type==='nonveg'),phrase);
  assert.ok(search.output.results.every(d=>!d.allergens.includes('peanut')),phrase);
  if(/else|other options|more choices|something different/.test(phrase)){
   const names=new Set(first.options.map(d=>d.name.replace(/\s*\([^)]*\)$/,'')));
   assert.ok(r.options.every(d=>!names.has(d.name.replace(/\s*\([^)]*\)$/,''))),phrase);
  }
 }
});
test('further alternatives retain category, avoid repeated suggestions and permit explicit topic changes',async()=>{
 const t=await user(profile({city:'Delhi',diet:'nonveg'}));
 const seen=new Set();
 for(const q of ['non veg please','is there anything else','any other dishes?','can you show me more options?']){
  const r=await chat(q,t);
  assert.equal(r.tool_calls.find(x=>x.name==='search_restaurants').input.veg_type,'nonveg',q);
  assert.ok(!r.order);assert.equal(r.cart.items.length,0);
  if(!r.options?.length){assert.match(r.reply,/shown all/i);break;}
  for(const d of r.options){assert.equal(d.veg_type,'nonveg');const name=d.name.replace(/\s*\([^)]*\)$/,'');assert.ok(!seen.has(name),name);seen.add(name);}
 }
 const sweet=await chat('Actually, show me something sweet',t);await browse(sweet,t,{kind:'dessert'});assert.equal(sweet.tool_calls.find(x=>x.name==='search_restaurants').input.veg_type,undefined);
 const more=await chat('is there anything else',t);await browse(more,t,{kind:'dessert'});
});
test('no eligible nonveg result does not widen subsequent search or override a vegetarian profile',async()=>{
 const t=await user(profile({city:'Delhi',diet:'veg'}));
 for(const q of ['show me non veg','is there anything else','something cheaper']){
  const r=await chat(q,t);assert.equal(r.cart.items.length,0);assert.ok(!r.order);assert.ok(!r.options?.length);
  const search=r.tool_calls.find(x=>x.name==='search_restaurants');assert.equal(search.input.veg_type,'nonveg');assert.equal(search.output.results.length,0);
 }
});

const filling=/biryani|khichdi|rice|thali|paratha|dosa|idli sambar|rava upma|chole bhature|paneer butter masala|kadai paneer|chilli paneer|butter chicken|chettinad chicken|kung pao chicken|grilled chicken bowl|crab masala|prawn curry|dal makhani|noodles|manchurian|fish fry|rogan josh|pav bhaji|quinoa salad/i;
const snackOrSweet=/kathi roll|pani puri|bhel puri|chikki|gulab jamun|rasmalai|brownie|custard|vada pav|dabeli/i;
test('reported meal refinement: nonveg suggestions, something like a meal, what else — no automatic cart addition',async()=>{
 const t=await user(profile({city:'Delhi',diet:'nonveg',budget:500,allergens:['peanut']}));
 await browse(await chat('show me non veg',t),t);
 for(const phrase of ['something like a meal','what else']){
  const r=await chat(phrase,t);
  await browse(r,t);
  assert.match(r.reply,/non-vegetarian meals/i);
  assert.equal(r.tool_calls.find(x=>x.name==='search_restaurants').input.meal_kind,'meal');
  assert.ok(r.options.every(o=>o.veg_type==='nonveg'&&filling.test(o.name)&&!snackOrSweet.test(o.name)));
  assert.ok(!r.tool_calls.some(x=>['add_to_cart','place_order','replace_cart_item'].includes(x.name)));
 }
 const exhausted=await chat('is there anything else?',t);assert.equal(exhausted.tool_calls.find(x=>x.name==='search_restaurants').input.veg_type,'nonveg');assert.equal(exhausted.tool_calls.find(x=>x.name==='search_restaurants').input.meal_kind,'meal');assert.equal(exhausted.cart.items.length,0);assert.ok(!exhausted.options?.length);assert.match(exhausted.reply,/shown all/i);
});
test('after an explicit meal preview, alternatives remain main meals, selection safely replaces and requires fresh consent',async()=>{
 const t=await user(profile({city:'Delhi',diet:'nonveg',budget:350,allergens:['peanut']}));
 const first=await chat('Order a non veg meal under 300',t);
 assert.equal(first.cart.items.length,1);assert.ok(!first.order);
 const old=first.cart.items[0];
 const r=await chat('what else',t);
 assert.ok(r.options?.length,r.reply);assert.equal(r.cart.items[0].id,old.id);
 assert.equal(r.tool_calls.find(x=>x.name==='search_restaurants').input.max_price,300);
 assert.ok(r.options.every(d=>d.veg_type==='nonveg'&&filling.test(d.name)&&d.id!==old.id&&d.price<=300&&!snackOrSweet.test(d.name)));
 assert.match(r.reply,/cart is unchanged/i);assert.ok(r.options.every(d=>d.action==='replace'));assert.ok(!r.order);
 const yes=await chat('yes',t);assert.equal(yes.cart.items[0].id,old.id);assert.ok(!yes.order);assert.match(yes.reply,/which option/i);
 const chosen=await chat('option 1',t);assert.equal(chosen.cart.items.length,1);assert.equal(chosen.cart.items[0].id,r.options[0].id);assert.ok(chosen.tool_calls.some(x=>x.name==='replace_cart_item'));assert.ok(chosen.tool_calls.some(x=>x.name==='preview_order'));assert.ok(!chosen.order);
 const confirmed=await chat('yes',t);assert.ok(confirmed.order?.order_id);assert.equal(confirmed.order.items[0].id,r.options[0].id);
});
test('meal exploration after an old snack preview keeps the cart untouched until a choice',async()=>{
 const t=await user(profile({city:'Delhi',diet:'nonveg',budget:500}));
 const first=await chat('order chicken kathi roll',t);assert.equal(first.cart.items.length,1);
 const old=first.cart.items[0];
 const ideas=await chat('something like a meal',t);assert.ok(ideas.options?.length,ideas.reply);
 assert.ok(ideas.options.every(o=>o.veg_type==='nonveg'&&filling.test(o.name)&&!snackOrSweet.test(o.name)));
 assert.equal(ideas.cart.items[0].id,old.id);assert.equal(ideas.cart.items.length,1);assert.ok(!ideas.order);
 const more=await chat('what else',t);assert.ok(more.options?.length,more.reply);assert.ok(more.options.every(o=>o.veg_type==='nonveg'&&filling.test(o.name)&&!snackOrSweet.test(o.name)));
 const kept=await chat('keep my current meal',t);assert.equal(kept.cart.items[0].id,old.id);assert.ok(kept.tool_calls.some(x=>x.name==='preview_order'));assert.ok(!kept.order);
});
test('replacement choices cannot silently replace a changed cart or expose private cross-restaurant permission',async()=>{
 const t=await user(profile({city:'Delhi',diet:'nonveg',budget:1500}));
 const original=await chat('order a non veg meal',t);
 const old=original.cart.items[0];assert.ok(old);
 const ideas=await chat('what else',t);assert.ok(ideas.options?.length,ideas.reply);
 const forbidden=await request('/api/tools/replace_cart_item',{old_dish_id:old.id,dish_id:ideas.options[0].id,quantity:1,allow_other_restaurant:true},t);
 assert.equal(forbidden.status,400);
 const changed=await request('/api/tools/set_cart_quantity',{dish_id:old.id,quantity:2},t);assert.equal(changed.status,200);
 const stale=await chat('option 1',t);assert.match(stale.reply,/cart has changed/i);assert.equal(stale.cart.items[0].id,old.id);assert.equal(stale.cart.items[0].quantity,2);assert.ok(!stale.order);
});

test('friendly service questions, spelling variants, and budget corrections are useful without model availability',async()=>{
 const t=await user(profile({city:'Delhi',diet:'nonveg'}));
 for(const [q,expected] of [['how r u',/doing well/i],['which cities do you deliver to?',/Bengaluru.*Delhi.*Pune/i],['how do I pay?',/no money/i],['how can I change my address?',/profile/i],['show me my cart',/cart is empty/i]]){
  const r=await chat(q,t);assert.match(r.reply,expected,q);assert.equal(r.cart.items.length,0);assert.ok(!r.order);
 }
 const first=await chat('show me non veg',t);await browse(first,t);
 const cheap=await chat('I only have ₹200',t);await browse(cheap,t,{budget:200});assert.ok(cheap.options.every(d=>d.veg_type==='nonveg'));
 const t2=await user(profile({city:'Mumbai',diet:'nonveg'}));const biryani=await chat('show me chicken biriyani',t2);await browse(biryani,t2);assert.ok(biryani.options.every(d=>/chicken.*biryani/i.test(d.name)));
});
test('price comparison uses offered options and a named selection uses that exact dish ID',async()=>{
 const t=await user(profile({city:'Delhi',diet:'nonveg'}));const r=await chat('show me non veg',t);await browse(r,t);
 const cheapest=[...r.options].sort((a,b)=>a.price-b.price)[0];const compare=await chat('which one is cheapest?',t);assert.ok(compare.reply.includes(cheapest.name));assert.ok(compare.reply.includes('₹'+cheapest.price));assert.equal(compare.cart.items.length,0);
 const selection=await chat("I'll go with the "+cheapest.name,t);assert.equal(selection.cart.items[0].id,cheapest.id);assert.ok(!selection.order);
 const quantity=await chat('make that two',t);assert.equal(quantity.cart.items[0].quantity,2);assert.ok(!quantity.order);
 const one=await chat('make it one',t);assert.equal(one.cart.items[0].quantity,1);assert.ok(!one.order);
});
test('food dislikes persist in alternatives, and vegetarian corrections narrow but never loosen the stored diet',async()=>{
 const t=await user(profile({city:'Delhi',diet:'nonveg'}));
 await chat('show me non veg',t);const noChicken=await chat("I don't like chicken",t);await browse(noChicken,t);assert.ok(noChicken.options.every(d=>d.veg_type==='nonveg'&&!/chicken/i.test(d.name)));
 const more=await chat('what else',t);if(more.options?.length)assert.ok(more.options.every(d=>d.veg_type==='nonveg'&&!/chicken/i.test(d.name)));assert.equal(more.cart.items.length,0);
 const veg=await chat('Actually only vegetarian',t);await browse(veg,t);assert.ok(veg.options.every(d=>d.veg_type==='veg'));
 const t2=await user(profile({city:'Delhi',diet:'nonveg'}));const noMeat=await chat('no non veg please',t2);await browse(noMeat,t2);assert.ok(noMeat.options.every(d=>d.veg_type==='veg'));
});
test('unknown or off-topic messages and negative reactions never create a cart',async()=>{
 for(const q of ['how is the weather today','not that','I am not sure','just curious','tell me about cricket','how many calories in this dish?']){
  const t=await user(profile({city:'Delhi',diet:'nonveg'}));const r=await chat(q,t);assert.equal(r.cart.items.length,0,q);assert.ok(!r.order,q);
 }
});
test('an explicit natural-language cancellation uses the authenticated active order',async()=>{
 const t=await user(profile({city:'Delhi',diet:'nonveg'}));let r=await chat('order chicken kathi roll',t);assert.equal(r.cart.items.length,1);
 r=await chat('yes',t);const id=r.order.order_id;
 r=await chat('cancel my order',t);assert.equal(r.order.order_id,id);assert.equal(r.order.status,'CANCELLED');
});
test('interrogative availability requests are read-only and cancellation inquiries do not cancel',async()=>{
 const t=await user(profile({city:'Delhi',diet:'nonveg'}));
 const r=await chat('Is non veg available?',t);await browse(r,t);assert.ok(r.options.every(o=>o.veg_type==='nonveg'));
 const first=await chat('option 1',t);assert.equal(first.cart.items.length,1);assert.ok(!first.order);
 const placed=await chat('yes',t);assert.ok(placed.order);
 const inquiry=await chat('Can I cancel my order?',t);assert.ok(!inquiry.order||inquiry.order.status!=='CANCELLED');assert.ok(!inquiry.tool_calls.some(x=>x.name==='cancel_order'));
 const tracked=await chat('where is my food?',t);assert.equal(tracked.order.order_id,placed.order.order_id);assert.notEqual(tracked.order.status,'CANCELLED');
});
test('a yes after a specific comparison selects its verified winner without placing an order',async()=>{
 const t=await user(profile({city:'Delhi',diet:'nonveg'}));const options=await chat('show me non veg',t);
 const fast=[...options.options].sort((a,b)=>a.eta_minutes-b.eta_minutes)[0];
 const comparison=await chat('which one is fastest?',t);assert.ok(comparison.reply.includes(fast.name));
 const choice=await chat('yes',t);assert.equal(choice.cart.items[0].id,fast.id);assert.ok(!choice.order);assert.ok(choice.tool_calls.some(x=>x.name==='preview_order'));
});

test('audit: conversational spice negation, diet, meal and budget remain scoped across alternatives',async()=>{
 const t=await user(profile({city:'Delhi',diet:'nonveg',budget:500}));
 for(const q of ["I'm after a non vegetarian meal that isn't too spicy","Are there any others?","I only have ₹250"]){
  const r=await chat(q,t),s=r.tool_calls.find(x=>x.name==='search_restaurants');
  assert.ok(s,q);assert.equal(s.input.veg_type,'nonveg');assert.equal(s.input.meal_kind,'meal');assert.equal(s.input.max_spice,2);
  assert.ok(s.output.results.every(d=>d.veg_type==='nonveg'&&d.spice_level<=2&&d.price<=(q.includes('250')?250:500)));
  assert.equal(r.cart.items.length,0);assert.ok(!r.order);
 }
});
test('audit: spoken quantities and removal from cart do not place an order',async()=>{
 const t=await user(profile({city:'Mumbai',diet:'nonveg',budget:950}));
 for(const [q,n] of [['Order two chicken biryanis',2],['Add one more',3],['Actually make it one',1]]){
  const r=await chat(q,t);assert.equal(r.cart.items[0]?.quantity,n,r.reply);assert.ok(!r.order);assert.ok(r.tool_calls.some(x=>x.name==='preview_order'));
 }
 const removed=await chat('Remove it from my cart',t);assert.equal(removed.cart.items.length,0);assert.ok(!removed.order);
 const no=await chat('yes',t);assert.ok(!no.order);
});
test('audit: natural allergy declarations are enforced and unsupported allergens fail closed',async()=>{
 for(const [q,allergens] of [["I can't have peanuts or dairy. What desserts can I eat?",['peanut','dairy']],["I'm lactose intolerant. Show me something for dinner",['dairy']],['Show me peanut and dairy free meals',['peanut','dairy']],['I have a nut allergy. Show me meals',['peanut','tree_nut']]]){
  const t=await user(profile({city:'Delhi',diet:'nonveg',budget:500}));
  for(const text of [q,'Show me a proper meal instead']){
   const r=await chat(text,t),s=r.tool_calls.find(x=>x.name==='search_restaurants');assert.ok(s,r.reply);
   assert.ok(s.output.results.every(d=>allergens.every(a=>!d.allergens.includes(a))),text);
   assert.ok(!r.order);assert.equal(r.cart.items.length,0);
  }
 }
 const t=await user(profile({city:'Delhi',diet:'nonveg'}));
 const r=await chat('I have a severe sesame allergy. Show me a meal',t);assert.match(r.reply,/sesame/);assert.equal(r.options?.length??0,0);assert.equal(r.cart.items.length,0);
});
test('audit: delivery timing is not mistaken for a different delivery city',async()=>{
 const t=await user(profile({city:'Delhi',diet:'nonveg',budget:500}));
 const r=await chat('Show me a meal for delivery in 30 minutes',t),s=r.tool_calls.find(x=>x.name==='search_restaurants');
 assert.ok(s,r.reply);assert.equal(s.input.max_eta,30);assert.ok(s.output.results.every(d=>d.eta_minutes<=30));assert.ok(!r.order);
 const mismatch=await chat('Order chicken biryani for delivery in Kochi',t);assert.match(mismatch.reply,/saved delivery city|profile/i);assert.equal(mismatch.cart.items.length,0);
});

test('reported ₹200 nonveg exhaustion: broad budget keeps diet and explicitly requested other nonveg dishes unlock rolls',async()=>{
 const t=await user(profile({city:'Delhi',diet:'nonveg',budget:500}));
 const start=await chat('Show me non veg meals',t);await browse(start,t);
 const first=await chat('suggest me anything under 200',t);await browse(first,t,{budget:200});
 assert.equal(first.tool_calls.find(x=>x.name==='search_restaurants').input.veg_type,'nonveg');
 assert.equal(first.tool_calls.find(x=>x.name==='search_restaurants').input.meal_kind,'meal');
 assert.ok(first.options.every(o=>o.veg_type==='nonveg'&&filling.test(o.name)));
 const exhausted=await chat('What else?',t);
 assert.match(exhausted.reply,/shown all.*non-vegetarian meals.*₹200/i);
 assert.match(exhausted.reply,/show non-veg snacks/i);
 assert.equal(exhausted.options,undefined);assert.equal(exhausted.cart.items.length,0);
 const more=await chat('no i want something else nonveg itself',t);await browse(more,t,{budget:200});
 assert.match(more.reply,/keeping your non-vegetarian preference and ₹200 budget/i);
 assert.match(more.reply,/beyond your earlier full-meal request/i);
 assert.ok(more.options.every(o=>o.veg_type==='nonveg'&&!filling.test(o.name)));
 assert.ok(more.options.some(o=>/chicken kathi roll/i.test(o.name)));
 assert.ok(more.tool_calls.filter(x=>x.name==='search_restaurants').every(x=>x.input.veg_type==='nonveg'&&x.input.max_price===200));
 const next=await chat('What else?',t);assert.ok(!next.options?.length);assert.match(next.reply,/₹200/);assert.equal(next.cart.items.length,0);
 const orders=await request('/api/orders',undefined,t,'GET');assert.equal(orders.data.orders.length,0);
});

test('broadened nonveg browse preserves total quantity, allergy, spice, time, and restaurant restrictions',async()=>{
 for(const p of [{city:'Delhi',diet:'nonveg',budget:500,allergens:['peanut']},{city:'Delhi',diet:'nonveg',budget:500,allergens:['gluten','egg']}]){
  const t=await user(profile(p));
  const first=await chat('Show non veg meals under 400 for two within 60 minutes, no peanuts',t);
  for(const phrase of ['What else?','no i want something else nonveg itself']){
   const r=await chat(phrase,t);assert.equal(r.cart.items.length,0);assert.ok(!r.order);
   for(const call of r.tool_calls.filter(x=>x.name==='search_restaurants')){
    assert.equal(call.input.veg_type,'nonveg');assert.equal(call.input.max_price,200);assert.equal(call.input.max_eta,60);
    assert.ok(call.output.results.every(d=>d.veg_type==='nonveg'&&d.price<=200&&d.eta_minutes<=60&&!d.allergens.includes('peanut')&&!p.allergens.some(a=>d.allergens.includes(a))));
   }
   for(const o of r.options??[]){assert.equal(o.quantity,2);assert.ok(o.price*o.quantity<=400);assert.equal(o.veg_type,'nonveg');}
  }
 }
 const t=await user(profile({city:'Delhi',diet:'nonveg',budget:500}));
 const first=await chat('Show me spicy non veg meals from Royal Point 3 under 200',t);
 const r=await chat('no i want something else nonveg itself',t);
 assert.ok(r.tool_calls.filter(x=>x.name==='search_restaurants').every(x=>x.input.veg_type==='nonveg'&&x.input.restaurant_id===first.tool_calls.find(t=>t.name==='search_restaurants')?.input.restaurant_id&&x.input.min_spice===4&&x.input.max_price===200));
 assert.ok(!r.order);assert.equal(r.cart.items.length,0);
});

test('recommendation diversity searches all dish families before applying limit without changing public search',async()=>{
 const t=await user(profile({city:'Delhi',diet:'nonveg',budget:500}));
 const publicSearch=(await request('/api/tools/search_restaurants',{limit:50},t)).data;
 assert.equal(publicSearch.results.length,50);
 assert.ok(new Set(publicSearch.results.map(d=>d.name.replace(/\\s*\\([^)]*\\)$/,''))).size<50);
 const privateRejected=await request('/api/tools/search_restaurants',{distinct_names:true},t);assert.equal(privateRejected.status,400);
 const seen=new Set();
 for(let i=0;i<20;i++){
  const r=await chat(i===0?'show me all food options':'what else?',t);
  const matches=r.tool_calls.find(x=>x.name==='search_restaurants').output.results;
  const distinct=new Set(matches.map(d=>d.name.replace(/\\s*\\([^)]*\\)$/,'')));
  assert.equal(matches.length,distinct.size);
  if(!r.options?.length){assert.match(r.reply,/shown all/i);assert.equal(seen.size,distinct.size);assert.ok(seen.size>20);return;}
  for(const o of r.options){const name=o.name.replace(/\\s*\\([^)]*\\)$/,'');assert.ok(!seen.has(name),name);seen.add(name);}
 }
 assert.fail('Expected to exhaust the distinct catalogue in at most 20 turns');
});
