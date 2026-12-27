import test from 'node:test';import assert from 'node:assert/strict';
import { request,user,profile } from './helper.mjs';
import dishes from '../dataset/dishes.json' with {type:'json'};
import restaurants from '../dataset/restaurants.json' with {type:'json'};
const tool=(name,body,token)=>request('/api/tools/'+name,body,token);
test('health and mandated eval token contract',async()=>{let r=await request('/health',undefined,undefined,'GET');assert.equal(r.data.restaurants,120);assert.equal(r.data.dishes,3000);const t=await user();assert.ok(t.length>32);assert.equal((await request('/api/me',undefined,t,'GET')).data.profile.diet,'veg')});
test('allergen and diet guardrails, closed restaurants, user isolation',async()=>{
 const t=await user(profile({allergens:['peanut']})),other=await user();
 const unsafe=dishes.find(d=>d.allergens.includes('peanut')&&restaurants.find(r=>r.id===d.restaurant_id)?.city==='Bengaluru');assert.ok(unsafe);
 assert.equal((await tool('add_to_cart',{dish_id:unsafe.id},t)).status,422);
 const meat=dishes.find(d=>d.veg_type==='nonveg'&&restaurants.find(r=>r.id===d.restaurant_id)?.city==='Bengaluru');assert.equal((await tool('add_to_cart',{dish_id:meat.id},t)).status,422);
 const closed=dishes.find(d=>restaurants.find(r=>r.id===d.restaurant_id&&r.city==='Bengaluru'&&!r.is_open));assert.equal((await tool('add_to_cart',{dish_id:closed.id},t)).status,409);
 const safe=dishes.find(d=>d.veg_type==='veg'&&!d.allergens.includes('peanut')&&restaurants.find(r=>r.id===d.restaurant_id&&r.city==='Bengaluru'&&r.is_open));
 assert.equal((await tool('add_to_cart',{dish_id:safe.id},t)).status,200);
 assert.equal((await tool('view_cart',{},other)).data.items.length,0);
 const preview=(await tool('preview_order',{},t)).data;
 assert.equal((await tool('place_order',{confirmation_id:'wrong'},t)).status,409);
 assert.equal((await tool('place_order',{confirmation_id:preview.confirmation_id},other)).status,409);
 const placed=await tool('place_order',{confirmation_id:preview.confirmation_id},t);assert.equal(placed.status,200);
 assert.equal((await tool('place_order',{confirmation_id:preview.confirmation_id},t)).status,409);
 assert.equal((await tool('track_order',{order_id:placed.data.order_id},other)).status,404);
 assert.equal((await tool('cancel_order',{order_id:placed.data.order_id},t)).data.status,'CANCELLED');
});
test('preview invalidated by cart edit and high-value extra confirmation',async()=>{
 const t=await user(profile({budget:10000}));const d=dishes.find(d=>d.veg_type==='veg'&&restaurants.find(r=>r.id===d.restaurant_id&&r.city==='Bengaluru'&&r.is_open));
 await tool('add_to_cart',{dish_id:d.id,quantity:8},t);const p=(await tool('preview_order',{},t)).data;
 assert.equal(p.requires_extra_confirmation,true);
 assert.equal((await tool('place_order',{confirmation_id:p.confirmation_id},t)).status,409);
 await tool('set_cart_quantity',{dish_id:d.id,quantity:7},t);
 assert.equal((await tool('place_order',{confirmation_id:p.confirmation_id,confirm_high_value:true},t)).status,409);
});
test('MCP SDK initializes and lists required tool names with per-user authentication',async()=>{
 const no=await request('/mcp',{jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'test',version:'1'}}});assert.equal(no.status,401);
 const t=await user();const init=await request('/mcp',{jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'test',version:'1'}}},t);assert.equal(init.status,200,JSON.stringify(init.data));
 const list=await request('/mcp',{jsonrpc:'2.0',id:2,method:'tools/list',params:{}},t);
 assert.deepEqual(list.data.result.tools.map(x=>x.name).sort(),['search_restaurants','get_menu','add_to_cart','view_cart','preview_order','place_order','track_order','cancel_order'].sort());
 const call=await request('/mcp',{jsonrpc:'2.0',id:3,method:'tools/call',params:{name:'view_cart',arguments:{}}},t);assert.equal(call.data.result.structuredContent.total,0);
});
test('Genie asks about ambiguous requests and does not order before yes',async()=>{
 const t=await user(profile({allergens:['peanut']}));let r=await request('/api/chat',{text:'something nice'},t);assert.equal(r.data.ask,true);
 r=await request('/api/chat',{text:'spicy vegetarian food under 300, no peanuts'},t);
 assert.ok(r.data.cart?.items?.length||r.data.ask);assert.ok(!r.data.order);
 if(r.data.cart?.items?.length){assert.equal(r.data.cart.items[0].allergens.includes('peanut'),false);const yes=await request('/api/chat',{text:'yes'},t);assert.ok(yes.data.order)}
});
test('React application is served at the public root without credentials',async()=>{
 const r=await request('/',undefined,undefined,'GET');assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/text\/html/);assert.match(r.data,/id="root"/);assert.match(r.data,/Twiggy Genie/);
});
test('order history is isolated and logout revokes the current bearer token',async()=>{
 const t=await user(),other=await user();const d=dishes.find(d=>d.veg_type==='veg'&&restaurants.find(r=>r.id===d.restaurant_id&&r.city==='Bengaluru'&&r.is_open));
 await tool('add_to_cart',{dish_id:d.id},t);const p=(await tool('preview_order',{},t)).data;const placed=await tool('place_order',{confirmation_id:p.confirmation_id},t);
 assert.equal(placed.status,200);const own=await request('/api/orders',undefined,t,'GET');assert.ok(own.data.orders.some(o=>o.order_id===placed.data.order_id));assert.deepEqual((await request('/api/orders',undefined,other,'GET')).data.orders,[]);assert.equal((await request('/api/orders',undefined,undefined,'GET')).status,401);
 assert.equal((await request('/api/auth/logout',{},t)).status,200);assert.equal((await request('/api/me',undefined,t,'GET')).status,401);assert.equal((await request('/api/me',undefined,other,'GET')).status,200);
});
