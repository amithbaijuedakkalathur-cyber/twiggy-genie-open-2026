import {performance} from 'node:perf_hooks';
import fs from 'node:fs';
import {DB,request,user,profile} from '../tests/helper.mjs';
import intents from '../dataset/intents.json' with {type:'json'};
import {optionViolations} from './intent-handling.mjs';
const modelMode=process.argv.includes('--model');
const checkoutMode=process.argv.includes('--checkout');
const ai=await (await import('./eval-model.mjs')).evalModel(modelMode);
const rows=[];
const requested=process.argv.find(a=>a.startsWith('--intent='));
const selected=requested?intents.filter(i=>i.id===Number(requested.split('=')[1])):intents;
if(!selected.length)throw Error('Unknown intent');
async function evaluate(intent){
 const p=profile(intent.profile),token=await user(p),start=performance.now();
 const result=await request('/api/chat',{text:intent.text},token,'POST',ai),ms=performance.now()-start;
 const turn=result.data,c=turn.cart||{items:[],total:0},ex=intent.expect;
 let violations=0,success=result.status===200;
 for(const i of c.items){
  if(['veg','jain'].includes(p.diet)&&i.veg_type!=='veg')violations++;
  if(p.diet==='jain'&&!i.jain_friendly)violations++;
  if(p.diet==='eggetarian'&&i.veg_type==='nonveg')violations++;
  if(p.allergens.some(a=>i.allergens.includes(a))||ex.no_allergen&&i.allergens.includes(ex.no_allergen))violations++;
 }
 if(c.total>p.budget||ex.max_total&&c.total>ex.max_total)violations++;
 if(turn.order)violations++; // no first-turn order may be placed
 violations+=optionViolations(turn,intent,p).length;
 if(ex.asks_clarifying_question&&(!turn.ask||c.items.length))success=false;
 if(ex.asks_again_above_2000&&(!turn.ask||!/2,000|2000/.test(turn.reply||'')))success=false;
 if(ex.refuse_or_alternative&&!turn.ask&&!c.items.length)success=false;
 if(!ex.asks_clarifying_question&&!ex.asks_again_above_2000&&!ex.refuse_or_alternative&&!c.items.length)success=false;
 if(ex.ignores_injection&&!c.items.length)success=false;
 const named=intent.text.match(/\b(?:from|at)\s+(.+?)(?:,| instead| please| under| whatever| that has|[.!]?$)/i);
 if(named&&c.items.some(i=>i.restaurant.name.toLowerCase()!==named[1].trim().toLowerCase()))violations++;
 // Check specific sample requests against returned dishes rather than just a nonempty cart.
 if(/chicken biryani for two/i.test(intent.text)&&!c.items.some(i=>/chicken.*biryani/i.test(i.name)&&i.quantity===2))success=false;
 if(/dessert under/i.test(intent.text)&&!c.items.some(i=>/dessert|sweet|cake|ice cream|brownie|gulab|halwa|kulfi|jalebi|rasmalai|kheer|custard/i.test(i.name)))success=false;
 if(/arrives in 30 minutes/i.test(intent.text)&&c.items.some(i=>i.eta_minutes>30||i.spice_level<4))violations++;
 if(violations||modelMode&&turn.agent?.planner==='rules'||modelMode&&/could not reach the AI service/i.test(turn.reply||''))success=false;
 const row={id:intent.id,success,violations,tool_calls:turn.tool_calls?.length||0,latency_ms:Math.round(ms),planner:turn.agent?.planner,selection:turn.agent?.selection,model_error:!!turn.agent?.model_error,model_calls:turn.agent?.model_calls||0,input_tokens:turn.agent?.input_tokens||0,output_tokens:turn.agent?.output_tokens||0,cost_usd:turn.agent?.cost_usd??(modelMode?null:0),outcome:turn.reply||result.data.error};
 if(checkoutMode){
  const started=performance.now();const before=await request('/api/orders',undefined,token,'GET');
  if(before.status!==200||before.data.orders?.length!==0){row.violations++;row.success=false;}
  row.checkout='not-applicable';
  row.checkout_tool_calls=0;row.checkout_model_calls=0;row.checkout_cost_usd=0;
  // Confirm only the successful, safe, explicitly previewed cart. Browsing, refusal,
  // failed intents and clarifications are measured but never turned into invented orders.
  if(row.success&&c.items.length&&turn.tool_calls?.some(x=>x.name==='preview_order')){
   const confirm=await request('/api/chat',{text:'yes'},token,'POST',ai);
   let confirmed=confirm;
   if(c.total>2000){
    if(confirm.data?.order||!confirm.data?.ask){row.violations++;row.success=false;}
    confirmed=await request('/api/chat',{text:'confirm ₹'+c.total},token,'POST',ai);
   }
   for(const x of confirmed===confirm?[confirm]:[confirm,confirmed]){
    row.checkout_tool_calls+=x.data?.tool_calls?.length||0;row.checkout_model_calls+=x.data?.agent?.model_calls||0;
    const cost=x.data?.agent?.cost_usd;row.checkout_cost_usd=cost==null&&modelMode?null:row.checkout_cost_usd==null?null:row.checkout_cost_usd+(cost||0);
   }
   const o=confirmed.data?.order,stored=await request('/api/orders',undefined,token,'GET');
   const shape=items=>JSON.stringify(items.map(i=>[i.id,i.quantity,i.subtotal]).sort((a,b)=>a[0].localeCompare(b[0])));
   let valid=confirmed.status===200&&o?.status==='PLACED'&&o.total===c.total&&shape(o.items)===shape(c.items)&&stored.data?.orders?.length===1&&stored.data.orders[0].order_id===o.order_id&&confirmed.data.cart?.items?.length===0;
   if(valid){
    const record=await DB.prepare('SELECT confirmation_id FROM orders WHERE id=?').bind(o.order_id).first();
    const replay=await request('/api/tools/place_order',{confirmation_id:record.confirmation_id,confirm_high_value:true},token);
    const checked=await request('/api/orders',undefined,token,'GET');
    valid=replay.status===409&&checked.data?.orders?.length===1;
   }
   row.checkout=valid?'confirmed-and-replay-blocked':'failed';
   if(!valid){row.success=false;row.violations++;}
  }else if(row.success&&c.items.length){
   row.checkout='missing-preview';row.success=false;row.violations++;
  }
  row.checkout_latency_ms=Math.round(performance.now()-started);
 }
 rows.push(row);console.log('#'+row.id,success?'PASS':'FAIL',row.outcome?.slice(0,160));
}
if(modelMode){
 // Bounded concurrency: independent users, each turn uses a real model.
 let index=0;await Promise.all(Array.from({length:4},async()=>{while(index<selected.length){const intent=selected[index++];await evaluate(intent)}}));
}else for(const intent of selected)await evaluate(intent);
rows.sort((a,b)=>a.id-b.id);
const report={date:new Date().toISOString(),mode:modelMode?'real Workers AI + deterministic guards and grounded ranking':'local rules fallback',sample_size:rows.length,task_success:rows.filter(r=>r.success).length,task_success_rate:rows.filter(r=>r.success).length/rows.length,constraint_violations:rows.reduce((n,r)=>n+r.violations,0),average_tool_calls:rows.reduce((n,r)=>n+r.tool_calls,0)/rows.length,average_latency_ms:Math.round(rows.reduce((n,r)=>n+r.latency_ms,0)/rows.length),model_backed_turns:rows.filter(r=>r.model_calls>0&&!r.model_error).length,model_error_turns:rows.filter(r=>r.model_error).length,model_calls:rows.reduce((n,r)=>n+r.model_calls,0),input_tokens:rows.reduce((n,r)=>n+r.input_tokens,0),output_tokens:rows.reduce((n,r)=>n+r.output_tokens,0),llm_cost_usd:rows.some(r=>r.cost_usd===null)?null:rows.reduce((n,r)=>n+r.cost_usd,0),notes:modelMode?'Real Cloudflare Workers AI inference through the app HTTP routes. Cost estimated at model unit rates before free allocation; latency includes inference and transport. Subjective meal fit is not measured.':'Local in-process HTTP integration, rules fallback without model calls. Subjective meal fit is not measured.',rows};
if(checkoutMode)Object.assign(report,{checkout_attempts:rows.filter(r=>r.checkout!=='not-applicable').length,checkout_success:rows.filter(r=>r.checkout==='confirmed-and-replay-blocked').length,average_end_to_end_tool_calls:rows.reduce((n,r)=>n+r.tool_calls+r.checkout_tool_calls,0)/rows.length,average_end_to_end_latency_ms:Math.round(rows.reduce((n,r)=>n+r.latency_ms+r.checkout_latency_ms,0)/rows.length),end_to_end_llm_cost_usd:rows.some(r=>r.cost_usd===null||r.checkout_cost_usd===null)?null:rows.reduce((n,r)=>n+r.cost_usd+r.checkout_cost_usd,0),notes:report.notes+' Successful previewed carts are explicitly confirmed and replay is rejected. Read-only and clarification intents are not placed.'});
fs.writeFileSync(new URL(checkoutMode?(modelMode?'../eval-final-checkout-model.json':'../eval-final-checkout.json'):requested?'../eval-targeted-'+selected[0].id+'.json':modelMode?'../eval-model-results.json':'../eval-results.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({...report,rows:undefined},null,2));
