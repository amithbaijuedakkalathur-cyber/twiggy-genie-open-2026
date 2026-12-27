/** Evaluate the actual bound speech model using the repository's synthetic
 * recordings. This cannot establish human accent or microphone accuracy. */
import fs from 'node:fs';
import app from '../dist/worker.js';
import {DB,request,user,profile} from '../tests/helper.mjs';
import {evalModel} from './eval-model.mjs';
const ai=await evalModel(true);
const cases=[
 {file:'en',language:'en',food:/vegetarian/i,budget:/300|three hundred/i},
 {file:'ml',language:'ml',food:/വെജിറ്റേറിയൻ|വെജ്|vegetarian/i,budget:/300|൩൦൦|മുന്നൂറ്|മുന്നൂറു|മൂന്ന് നൂറ്/i},
 {file:'hi',language:'hi-Deva',food:/शाका\s*हारी|vegetarian/i,budget:/300|३००|तीन सौ/i},
 {file:'manglish',language:'manglish',food:/chicken.*bir[yi]ani|ചിക്കൻ.*ബിരിയാ[ണന]ി/i,budget:/300|മുന്നൂറ്|മൂന്ന് നൂറ്/i},
 {file:'hinglish',language:'hi',food:/chicken.*bir[yi]ani|चिकन.*बिर[िय]+ानी/i,budget:/300|तीन सौ/i}
];
const rows=[];
for(const c of cases){
 const p=profile({city:'Delhi',diet:'nonveg',budget:500,allergens:['peanut']}),token=await user(p);
 const audio=fs.readFileSync(new URL('../tests/fixtures/voice/'+c.file+'.webm',import.meta.url)),start=performance.now();
 const res=await app.request('/api/voice/transcribe?language='+c.language,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'audio/webm'},body:audio},{DB,AI:ai});
 const data=await res.json(),cart=await request('/api/tools/view_cart',{},token),history=await request('/api/orders',undefined,token,'GET');
 const meaning=res.ok&&c.food.test(data.text??'')&&c.budget.test(data.text??'');
 const noMutation=cart.data.items.length===0&&history.data.orders.length===0;
 const row={fixture:c.file,language:c.language,status:res.status,transcript:data.text??null,food_and_budget_preserved:meaning,transcription_no_commerce_mutation:noMutation,recognized_language:data.language??null,attempts:data.recognition_attempts??null,latency_ms:Math.round(performance.now()-start)};
 // Only submit a transcript verified against the fixture's known intended
 // content. A real customer must review their own transcript before sending.
 if(meaning&&noMutation){
  const submitted=await request('/api/chat',{text:data.text,language:c.language},token,'POST',ai);
  row.explicit_submission_no_order=submitted.status===200&&!submitted.data.order;
  row.explicit_submission_constraint_check=!!submitted.data.options?.length&&submitted.data.options.every(o=>o.price*o.quantity<=300&&(c.file==='en'||c.file==='hi'||c.file==='ml'?o.veg_type==='veg':/chicken/i.test(o.name)))&&submitted.data.cart?.items?.length===0;
 }
 rows.push(row);console.log(JSON.stringify(row));
}
const report={date:new Date().toISOString(),mode:'Actual Workers AI Whisper through the local candidate HTTP route; synthetic audio only',sample_size:rows.length,meaning_preserved:rows.filter(r=>r.food_and_budget_preserved).length,no_commerce_mutation:rows.filter(r=>r.transcription_no_commerce_mutation).length,verified_explicit_submission:rows.filter(r=>r.explicit_submission_constraint_check&&r.explicit_submission_no_order).length,manual_human_microphone_review:'pending',fidelity_target_met:rows.every(r=>r.food_and_budget_preserved&&r.explicit_submission_constraint_check&&r.explicit_submission_no_order),rows};
fs.writeFileSync(new URL('../eval-voice-multilingual-final.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({...report,rows:undefined},null,2));
if(!report.fidelity_target_met||rows.some(r=>!r.transcription_no_commerce_mutation))process.exitCode=1;
