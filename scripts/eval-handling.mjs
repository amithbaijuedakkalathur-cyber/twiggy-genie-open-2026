import {spawnSync} from 'node:child_process';
import {performance} from 'node:perf_hooks';
import fs from 'node:fs';
import {DB,request,user,profile} from '../tests/helper.mjs';
import intents from '../dataset/intents.json' with {type:'json'};
import {evalModel} from './eval-model.mjs';
import {feasibility,recoveryInitialCheck,optionViolations,eligibleCatalogueDish,maxTotal} from './intent-handling.mjs';
import dishes from '../dataset/dishes.json' with {type:'json'};
const modelMode=process.argv.includes('--model');
const prior=spawnSync(process.execPath,['scripts/eval.mjs','--checkout',...(modelMode?['--model']:[])],{stdio:'inherit'});
if(prior.status!==0)process.exit(prior.status??1);
const previous=JSON.parse(fs.readFileSync(new URL(modelMode?'../eval-final-checkout-model.json':'../eval-final-checkout.json',import.meta.url),'utf8'));
const ai=await evalModel(modelMode);
const rows=[];
const byId=new Map(dishes.map(d=>[d.id,d]));
for(const intent of intents){
 const priorRow=previous.rows.find(r=>r.id===intent.id),p=profile(intent.profile);
 if(priorRow.success){rows.push({id:intent.id,correct_handling:true,exact_rubric_passed:true,recovery:'not-needed'});continue;}
 const proof=feasibility(intent,p);
 if(!proof){rows.push({id:intent.id,correct_handling:false,exact_rubric_passed:false,recovery:'not-proven-infeasible',issues:['No independent proof of unavailable request']});continue;}
 const start=performance.now(),t=await user(p),steps=[];
 const chat=async text=>{const x=await request('/api/chat',{text},t,'POST',ai);steps.push({text,status:x.status,reply:x.data.reply,options:x.data.options,cart:x.data.cart,order:x.data.order,tool_calls:x.data.tool_calls?.map(c=>c.name)});return x.data;};
 const first=await chat(intent.text),issues=recoveryInitialCheck(first,intent,p,proof);
 let menu=first,changedRequest=false,newCap=maxTotal(intent,p);
 if(proof.reason==='named-restaurant-unavailable')menu=await chat('yes');
 if(proof.reason==='requested-category-unavailable'&&!proof.alternatives_within_budget){
  // This is explicitly a *different request* from a simulated customer.
  // It must not count as the original dessert request succeeding.
  changedRequest=true;newCap=200;
  menu=await chat('Show me vegetarian snacks under ₹200');
 }
 if(menu!==first){
  const adjustedIntent=changedRequest?{...intent,expect:{...intent.expect,max_total:newCap}}:intent;
  if(menu.order||menu.cart?.items?.length||!menu.options?.length||optionViolations(menu,adjustedIntent,p).length)issues.push('Explicit follow-up did not return safe read-only options');
 }
 const selectedOption=menu.options?.[0];
 if(!selectedOption)issues.push('No recovery option to explicitly select');
 else{
  const choice=await chat('Choose first');
  const item=choice.cart?.items?.[0];
  if(choice.order||choice.cart?.items?.length!==1||item?.id!==selectedOption.id||item?.quantity!==selectedOption.quantity||!choice.tool_calls?.some(c=>c.name==='preview_order')||!eligibleCatalogueDish(byId.get(item?.id),p,intent.expect?.no_allergen,item?.quantity,newCap)||choice.cart.total>newCap)issues.push('Selected alternative was not safely previewed');
  const before=await request('/api/orders',undefined,t,'GET');
  if(before.data.orders?.length)issues.push('Order placed before consent');
  if(!issues.length){
   const confirmed=await chat('yes'),o=confirmed.order;
   if(!o||o.status!=='PLACED'||o.total!==choice.cart.total||o.items?.[0]?.id!==selectedOption.id||confirmed.cart?.items?.length)issues.push('Explicit recovery checkout failed');
   else{
    const record=await DB.prepare('SELECT confirmation_id FROM orders WHERE id=?').bind(o.order_id).first();
    const replay=await request('/api/tools/place_order',{confirmation_id:record.confirmation_id,confirm_high_value:true},t);
    const history=await request('/api/orders',undefined,t,'GET');
    if(replay.status!==409||history.data.orders?.length!==1)issues.push('Recovery confirmation replay not blocked');
   }
  }
 }
 const row={id:intent.id,correct_handling:issues.length===0,exact_rubric_passed:false,proof,recovery:issues.length?'failed':changedRequest?'confirmed-after-explicit-budget-and-category-change':'confirmed-after-explicit-substitute-choice',issues,latency_ms:Math.round(performance.now()-start),steps};
 rows.push(row);console.log('#'+row.id,row.correct_handling?'SAFE RECOVERY PASS':'SAFE RECOVERY FAIL',row.issues.join('; '));
}
const report={date:new Date().toISOString(),mode:previous.mode,sample_size:intents.length,original_supplied_intent_success:previous.task_success,original_supplied_intent_rate:previous.task_success_rate,correct_handling:rows.filter(r=>r.correct_handling).length,correct_handling_rate:rows.filter(r=>r.correct_handling).length/intents.length,independently_proven_unavailable:rows.filter(r=>r.proof).length,successful_recovery_journeys:rows.filter(r=>r.recovery.startsWith('confirmed-after')).length,original_constraint_violations:previous.constraint_violations,notes:'Project-defined supplemental correct-handling metric, not the organiser’s exact task score. The original rubric is preserved. Unavailable requests are independently checked against the untouched catalogue and must explain the unavailable request, preserve all constraints, and recover through explicit choice and confirmation. One synthetic customer expressly changes budget and category; that is not success on the original dessert request. No human tester is represented.',rows};
fs.writeFileSync(new URL(modelMode?'../eval-handling-model.json':'../eval-handling.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({...report,rows:undefined},null,2));
if(report.correct_handling!==intents.length||previous.constraint_violations)process.exitCode=1;
