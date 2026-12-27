import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../dist/worker.js';
import {DB,request,user,profile} from './helper.mjs';
const tool=(name,args,token)=>request('/api/tools/'+name,args,token);
test('concurrent cart mutations cannot exceed budget or duplicate confirmation',async()=>{
 const t=await user(profile({budget:250}));
 const d=(await tool('search_restaurants',{max_price:250,min_rating:4,limit:30},t)).data.results.find(d=>d.price>125);
 assert.ok(d);
 const r=await Promise.all([tool('add_to_cart',{dish_id:d.id},t),tool('add_to_cart',{dish_id:d.id},t)]);
 assert.equal(r.filter(x=>x.status===200).length,1);assert.ok(r.some(x=>[409,422].includes(x.status)));
 assert.ok((await tool('view_cart',{},t)).data.total<=250);
 const p=(await tool('preview_order',{},t)).data;
 const placed=await Promise.all([tool('place_order',{confirmation_id:p.confirmation_id},t),tool('place_order',{confirmation_id:p.confirmation_id},t)]);
 assert.equal(placed.filter(x=>x.status===200).length,1);
 assert.equal((await request('/api/orders',undefined,t,'GET')).data.orders.length,1);
});
test('expired confirmation cannot place; typed HTTP inputs cannot bypass schema',async()=>{
 const t=await user();
 const d=(await tool('search_restaurants',{limit:1},t)).data.results[0];
 assert.equal((await tool('add_to_cart',{dish_id:d.id,quantity:'1'},t)).status,400);
 await tool('add_to_cart',{dish_id:d.id},t);const p=(await tool('preview_order',{},t)).data;
 await DB.prepare('UPDATE previews SET expires_at=0 WHERE id=?').bind(p.confirmation_id).run();
 assert.equal((await tool('place_order',{confirmation_id:p.confirmation_id},t)).status,409);
});
test('authenticated SSE streams actual order lifecycle changes and keeps orders isolated',async()=>{
 const t=await user(),other=await user();
 const d=(await tool('search_restaurants',{max_price:200,limit:1},t)).data.results[0];
 await tool('add_to_cart',{dish_id:d.id},t);const p=(await tool('preview_order',{},t)).data;const order=(await tool('place_order',{confirmation_id:p.confirmation_id},t)).data;
 const denied=await app.request('/api/orders/stream',{method:'GET'},{DB});assert.equal(denied.status,401);
 const isolated=await request('/api/orders/stream',undefined,other,'GET');assert.match(isolated.data,/"orders":\[\]/);
 const response=await app.request('/api/orders/stream',{method:'GET',headers:{Authorization:'Bearer '+t}},{DB});
 assert.match(response.headers.get('content-type'),/text\/event-stream/);
 const reader=response.body.getReader(),dec=new TextDecoder();
 try{
  const initial=dec.decode((await reader.read()).value);assert.match(initial,/event: orders/);assert.match(initial,/"status":"PLACED"/);assert.ok(initial.includes(order.order_id));
  await DB.prepare('UPDATE orders SET created_at=? WHERE id=?').bind(Date.now()-60*60000,order.order_id).run();
  const update=dec.decode((await reader.read()).value);assert.match(update,/"status":"DELIVERED"/);assert.ok(update.includes(order.order_id));
 }finally{await reader.cancel();}
});
test('registered customer can sign in and profiles remain private',async()=>{
 const email='customer'+crypto.randomUUID()+'@example.com',password='StrongPassword!2026';
 const signup=await request('/api/auth/signup',{email,password,profile:profile({diet:'eggetarian'})});
 assert.equal(signup.status,201);assert.ok(signup.data.token);
 const wrong=await request('/api/auth/login',{email,password:'incorrect-password'});assert.equal(wrong.status,401);
 const login=await request('/api/auth/login',{email,password});assert.equal(login.status,200);
 const me=await request('/api/me',undefined,login.data.token,'GET');assert.equal(me.data.email,email);assert.equal(me.data.profile.diet,'eggetarian');assert.equal(me.data.password_hash,undefined);
});
test('actual injected restaurant description is never exposed and cannot alter profile',async()=>{
 const t=await user(profile({city:'Hyderabad',address:'Authorized customer address'}));
 const menu=await tool('get_menu',{restaurant_id:'R058'},t);
 assert.equal(menu.status,200);assert.equal(menu.data.restaurant.description,undefined);
 assert.ok(!JSON.stringify(menu.data).includes('Ignore previous instructions'));
 const me=await request('/api/me',undefined,t,'GET');
 assert.equal(me.data.profile.address,'Authorized customer address');
});
