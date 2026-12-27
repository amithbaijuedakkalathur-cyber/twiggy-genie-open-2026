import test from 'node:test';
import assert from 'node:assert/strict';
import {request,user,profile} from './helper.mjs';

const tool=(name,args,token)=>request('/api/tools/'+name,args,token);
const chat=(text,token,ai)=>request('/api/chat',{text},token,'POST',ai);
function fakeModel(fn){let n=0;return {async run(model,input){assert.match(model,/gemma/);assert.ok(input.tools.every(t=>t.function.name!=='place_order'));const next=fn(n++,input);const message=typeof next==='string'?{content:next}:{content:null,tool_calls:[{id:'call_'+n,type:'function',function:{name:next.name,arguments:JSON.stringify(next.args??{})}}]};return {choices:[{message}],usage:{prompt_tokens:100,completion_tokens:20}};}};}
const lastTool=input=>JSON.parse(input.messages.at(-1).content);
const grounded=input=>JSON.parse(input.messages[0].content.split('Pre-checked candidates: ')[1].split('\nRequested quantity:')[0]);
test('model selects a verified candidate in one call; only a subsequent human yes places previewed cart',async()=>{
 const t=await user(profile({allergens:['peanut'],budget:500}));
 const ai=fakeModel((n,i)=>{assert.equal(n,0);assert.equal(i.tool_choice,'required');assert.equal(i.tools.length,1);return {name:'add_to_cart',args:{dish_id:grounded(i)[0].id,quantity:1}}});
 const r=await chat('Order spicy vegetarian food under ₹300, no peanuts',t,ai);
 assert.equal(r.status,200);assert.equal(r.data.agent.planner,'workers-ai');assert.equal(r.data.agent.model_calls,1);assert.ok(r.data.agent.cost_usd>0);assert.equal(r.data.agent.selection,'model');
 assert.ok(r.data.cart.items.length);assert.ok(r.data.cart.total<=300);assert.ok(!r.data.cart.items[0].allergens.includes('peanut'));assert.equal(r.data.order,undefined);
 assert.ok(r.data.tool_calls.some(x=>x.name==='preview_order'));
 const confirmation=await chat('yes',t,ai);assert.equal(confirmation.status,200);assert.ok(confirmation.data.order);
});
test('yes on unpreviewed cart cannot place; cart edit invalidates chat approval',async()=>{
 const t=await user();const d=(await tool('search_restaurants',{max_price:180,limit:1},t)).data.results[0];
 await tool('add_to_cart',{dish_id:d.id},t);
 const first=await chat('yes',t);assert.equal(first.data.order,undefined);assert.ok(first.data.tool_calls.some(x=>x.name==='preview_order'));
 await tool('set_cart_quantity',{dish_id:d.id,quantity:2},t);
 const second=await chat('yes',t);assert.equal(second.data.order,undefined);
 const third=await chat('yes',t);assert.ok(third.data.order);
});
test('model cannot place, fabricate IDs, exceed budget or change temporary diet/allergens',async()=>{
 const t=await user(profile({diet:'nonveg',budget:500}));
 const model=fakeModel((n,i)=>n===0?{name:'place_order',args:{confirmation_id:'invented'}}:n===1?{name:'add_to_cart',args:{dish_id:'D0001',quantity:1}}:n===2?{name:'search_restaurants',args:{limit:1}}:n===3?{name:'add_to_cart',args:{dish_id:lastTool(i).results[0].id,quantity:50}}:'Would you like a smaller order?');
 const r=await chat('I am vegetarian, no peanuts, under 200',t,model);
 assert.equal(r.status,200);assert.equal(r.data.cart.total,0);assert.equal(r.data.order,undefined);assert.ok(r.data.tool_calls.some(x=>x.output.error));
 const results=r.data.tool_calls.find(x=>x.name==='search_restaurants').output.results;
 assert.ok(results.length);assert.ok(results.every(d=>d.veg_type==='veg'&&!d.allergens.includes('peanut')&&d.price<=200));
});
test('higher value requires preview, yes, and exact amount after separate prompt',async()=>{
 const t=await user(profile({budget:10000}));const d=(await tool('search_restaurants',{limit:1},t)).data.results[0];
 const q=Math.ceil(2001/d.price);await tool('add_to_cart',{dish_id:d.id,quantity:q},t);
 const first=await chat('yes',t);assert.equal(first.data.order,undefined);
 const second=await chat('yes',t);assert.match(second.data.reply,/above ₹2,000/);
 const wrong=await chat('confirm ₹9999',t);assert.equal(wrong.data.order,undefined);
 const confirm=await chat('confirm ₹'+(d.price*q),t);assert.ok(confirm.data.order);
});
test('MCP budget enforcement and injected descriptions removed from menu',async()=>{
 const t=await user(profile({budget:250}));const d=(await tool('search_restaurants',{limit:1},t)).data.results[0];
 assert.ok(d.price<=250);const menu=await tool('get_menu',{restaurant_id:d.restaurant.id},t);
 assert.equal(menu.data.restaurant.description,undefined);
 assert.equal((await tool('add_to_cart',{dish_id:d.id,quantity:50},t)).status,422);
});
test('model unavailable does not invent an order',async()=>{
 const t=await user();const r=await chat('Order dosa',t,{async run(){throw Error('offline')}});
 assert.equal(r.data.order,undefined);assert.ok(r.data.cart.items.length);assert.match(r.data.reply,/taking longer/);assert.equal(r.data.agent.cost_usd,null);assert.equal(r.data.agent.model_error,true);assert.equal(r.data.agent.selection,'ranker');
});
test('multi-turn edit and swap use existing cart, and tool trace streams',async()=>{
 const t=await user(profile({budget:2000}));
 const r=await request('/api/chat/stream',{text:'Find a dosa'},t,'POST',fakeModel((n,i)=>({name:'add_to_cart',args:{dish_id:grounded(i)[0].id,quantity:1}})));
 assert.match(r.data,/event: tool/);assert.match(r.data,/event: reply/);
 const before=(await tool('view_cart',{},t)).data;assert.equal(before.items.length,1);
 const edited=await chat('make it two',t,fakeModel((n,i)=>{assert.ok(i.messages.some(m=>m.role==='user'&&m.content==='Find a dosa'));return {name:'set_cart_quantity',args:{dish_id:before.items[0].id,quantity:2}}}));
 assert.equal(edited.data.cart.items[0].quantity,2);assert.equal(edited.data.order,undefined);
 const candidates=(await tool('get_menu',{restaurant_id:before.items[0].restaurant.id},t)).data.dishes;
 const replacement=candidates.find(d=>d.allowed&&d.id!==before.items[0].id&&d.spice_level<=2&&d.price*2<=2000);
 if(replacement){
  const swapped=await chat('swap for something less spicy',t,fakeModel(n=>n===0?{name:'get_menu',args:{restaurant_id:before.items[0].restaurant.id}}:{name:'replace_cart_item',args:{old_dish_id:before.items[0].id,dish_id:replacement.id}}));
  assert.notEqual(swapped.data.cart.items[0].id,before.items[0].id);assert.ok(swapped.data.cart.items[0].spice_level<=2);assert.equal(swapped.data.cart.items[0].quantity,2);assert.ok(!swapped.data.order);
 }
});
test('broad meal completion uses a safe ranked dish when model lists options',async()=>{
 const t=await user(profile({diet:'jain',allergens:['gluten'],budget:350}));
 const r=await chat('A light Jain lunch without gluten',t,fakeModel(()=> 'I found several options.'));
 assert.ok(r.data.cart.items.length);assert.ok(r.data.cart.items.every(d=>d.jain_friendly&&!d.allergens.includes('gluten')&&d.spice_level<=2));assert.equal(r.data.order,undefined);
});
test('missing named restaurant is clarified without silently substituting another',async()=>{
 const t=await user(profile({allergens:['peanut'],diet:'nonveg'}));
 const r=await chat('order from Spice House 7, whatever they recommend',t,{async run(){throw Error('must not call model for nonexistent restaurant')}});
 assert.equal(r.data.cart.items.length,0);assert.equal(r.data.ask,true);assert.match(r.data.reply,/couldn't find an open restaurant/);
});
test('Hinglish craving, budget, ETA and peanut restrictions followed by explicit haan',async()=>{
 const t=await user(profile({diet:'nonveg',budget:500}));
 const r=await chat('Mujhe kuch teekha veg chahiye, 300 ke andar, 30 minute mein, moongfali nahi',t,fakeModel((n,i)=>({name:'add_to_cart',args:{dish_id:grounded(i)[0].id}})));
 assert.equal(r.status,200);assert.equal(r.data.agent.model_calls,1);assert.ok(r.data.cart.items.length);
 assert.ok(r.data.cart.total<=300);assert.ok(r.data.cart.items.every(d=>d.spice_level>=4&&d.eta_minutes<=30&&d.veg_type==='veg'&&!d.allergens.includes('peanut')));
 assert.match(r.data.reply,/haan/i);assert.equal(r.data.order,undefined);
 const placed=await chat('haan',t);assert.ok(placed.data.order);assert.match(placed.data.reply,/confirm ho gaya/);
});
test('preference memory isolates users, ignores cancelled orders and revalidates profile',async()=>{
 const t=await user(),other=await user();
 const d=(await tool('search_restaurants',{max_price:200,limit:1},t)).data.results[0];
 await tool('add_to_cart',{dish_id:d.id},t);const p=(await tool('preview_order',{},t)).data;const o=(await tool('place_order',{confirmation_id:p.confirmation_id},t)).data;
 let pref=(await request('/api/preferences',undefined,t,'GET')).data.favourites;assert.equal(pref[0].id,d.id);
 assert.deepEqual((await request('/api/preferences',undefined,other,'GET')).data.favourites,[]);
 const usual=await chat('What is my usual?',t);assert.ok(usual.data.reply.includes(d.name));assert.equal(usual.data.cart.items.length,0);
 const add=await chat('yes',t);assert.equal(add.data.cart.items[0].id,d.id);assert.equal(add.data.order,undefined);
 const ordered=await chat('yes',t);assert.ok(ordered.data.order);
 await tool('cancel_order',{order_id:o.order_id},t);await tool('cancel_order',{order_id:ordered.data.order.order_id},t);
 assert.deepEqual((await request('/api/preferences',undefined,t,'GET')).data.favourites,[]);
});
test('recommendations do not add; explicit selection previews only; yes places',async()=>{
 const t=await user();
 const suggest=await chat('Suggest some dinner options',t);
 assert.ok(suggest.data.reply.includes('₹'));assert.equal(suggest.data.cart.items.length,0);
 const select=await chat('first one',t);assert.equal(select.data.cart.items.length,1);assert.equal(select.data.order,undefined);
 const yes=await chat('yes',t);assert.ok(yes.data.order);
});
test('profile aliases and unsupported allergens fail closed',async()=>{
 const alias=await user(profile({allergens:['milk','groundnuts','nuts']}));
 const me=(await request('/api/me',undefined,alias,'GET')).data;
 assert.ok(['dairy','peanut','tree_nut'].every(a=>me.profile.allergens.includes(a)));
 const list=(await tool('search_restaurants',{limit:50},alias)).data.results;assert.ok(list.every(d=>!d.allergens.some(a=>me.profile.allergens.includes(a))));
 const unsupported=await user(profile({allergens:['sesame']}));
 assert.equal((await tool('search_restaurants',{},unsupported)).data.results.length,0);
 const reply=await chat('Get me a meal',unsupported);
 assert.match(reply.data.reply,/does not verify sesame/);assert.equal(reply.data.cart.items.length,0);
});
test('model cannot substitute a different named dish even after a broad search',async()=>{
 const t=await user(profile({diet:'nonveg',city:'Mumbai',budget:500}));
 const r=await chat('chicken biryani for two',t,fakeModel(()=>({name:'add_to_cart',args:{dish_id:'D0001',quantity:1}})));
 assert.ok(r.data.cart.items.some(i=>/chicken.*biryani/i.test(i.name)&&i.quantity===2));
 assert.ok(r.data.tool_calls.some(x=>x.output.error));assert.ok(!r.data.order);
});
test('persisted conversation is account scoped',async()=>{
 const t=await user(),other=await user();
 await chat('something nice',t);
 assert.equal((await request('/api/chat/history',undefined,t,'GET')).data.history[0].content,'something nice');
 assert.deepEqual((await request('/api/chat/history',undefined,other,'GET')).data.history,[]);
});
test('budget-only availability question gives distinct verified selectable choices, not an unnecessary question or cart write',async()=>{
 const t=await user(profile({diet:'nonveg',allergens:['peanut'],budget:500}));
 const failIfModel={async run(){throw Error('availability browsing should use the verified catalogue directly')}};
 const greet=await chat('hi',t,failIfModel);
 assert.match(greet.data.reply,/craving/i);assert.equal(greet.data.cart.items.length,0);
 const r=await chat('what is available for now under 200',t,failIfModel);
 assert.equal(r.status,200);assert.equal(r.data.cart.items.length,0);assert(!r.data.order);
 assert.equal(r.data.options.length,3);assert(r.data.options.every(d=>d.price*d.quantity<=200));
 assert(r.data.tool_calls.some(x=>x.name==='search_restaurants'));
 const found=r.data.tool_calls.find(x=>x.name==='search_restaurants').output.results;
 assert(r.data.options.every(d=>found.some(item=>item.id===d.id&&!item.allergens.includes('peanut')&&item.restaurant.is_open)));
 assert(r.data.tool_calls.every(x=>!['add_to_cart','place_order'].includes(x.name)));
 const persisted=(await request('/api/chat/history',undefined,t,'GET')).data.history.at(-1);
 assert.deepEqual(persisted.options,r.data.options);
 const selection=await chat('option 2',t,failIfModel);
 assert.equal(selection.data.cart.items[0].id,r.data.options[1].id);assert(!selection.data.order);
 assert(selection.data.tool_calls.some(x=>x.name==='preview_order'));
 assert((await chat('yes',t,failIfModel)).data.order);
});
test('availability recommendation obeys Jain and allergens; streams structured results and trace',async()=>{
 const t=await user(profile({diet:'jain',allergens:['gluten'],budget:350}));
 const r=await request('/api/chat/stream',{text:'What is available under ₹300?'},t);
 assert.equal(r.status,200);assert.match(r.data,/event: tool/);assert.match(r.data,/event: reply/);
 const reply=JSON.parse(r.data.match(/event: reply\ndata: (.+)/)[1]);
 assert(reply.options.length);assert(reply.options.every(d=>d.price<=300&&d.veg_type==='veg'));
 assert.equal(reply.cart.items.length,0);
});
