import test from 'node:test';
import assert from 'node:assert/strict';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import app from '../dist/worker.js';
import {DB,user,profile} from './helper.mjs';
test('standalone MCP SDK client connects, lists typed tools, searches, previews and places',async()=>{
 const t=await user(profile({diet:'veg',allergens:['peanut'],budget:500}));
 const transport=new StreamableHTTPClientTransport(new URL('http://localhost/mcp'),{requestInit:{headers:{Authorization:'Bearer '+t}},fetch:(input,init)=>app.request(input,init,{DB})});
 const client=new Client({name:'twiggy-integration-client',version:'1.0'});
 try{
  await client.connect(transport);
  const list=await client.listTools();assert.equal(list.tools.length,8);assert.ok(list.tools.every(t=>t.inputSchema&&t.outputSchema));
  const found=await client.callTool({name:'search_restaurants',arguments:{max_price:250,limit:2}});assert.equal(found.isError,undefined);const d=found.structuredContent.results[0];assert.ok(d);assert.ok(d.price<=250);assert.equal(d.veg_type,'veg');assert.ok(!d.allergens.includes('peanut'));
  const added=await client.callTool({name:'add_to_cart',arguments:{dish_id:d.id,quantity:1}});assert.equal(added.structuredContent.total,d.price);
  const p=await client.callTool({name:'preview_order',arguments:{}});assert.ok(p.structuredContent.confirmation_id);
  const placed=await client.callTool({name:'place_order',arguments:{confirmation_id:p.structuredContent.confirmation_id}});assert.equal(placed.structuredContent.status,'PLACED');
 }finally{await client.close();}
});
