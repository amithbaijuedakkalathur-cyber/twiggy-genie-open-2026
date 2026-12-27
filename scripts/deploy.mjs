import fs from 'node:fs/promises';
const {CLOUDFLARE_API_TOKEN,CF_ACCOUNT_ID,CF_D1_ID,CF_WORKER_NAME='twiggy-genie-open-2026'}=process.env;
if(!CLOUDFLARE_API_TOKEN||!CF_ACCOUNT_ID||!CF_D1_ID)throw Error('Set CLOUDFLARE_API_TOKEN, CF_ACCOUNT_ID and CF_D1_ID in the environment');
const source=await fs.readFile(new URL('../dist/worker.js',import.meta.url));
const form=new FormData();
form.set('metadata',new Blob([JSON.stringify({main_module:'worker.js',compatibility_date:'2026-12-26',compatibility_flags:['nodejs_compat'],bindings:[{name:'DB',type:'d1',database_id:CF_D1_ID},{name:'AI',type:'ai'}]})],{type:'application/json'}));
form.set('worker.js',new Blob([source],{type:'application/javascript+module'}),'worker.js');
const base=`https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/workers/scripts/${CF_WORKER_NAME}`;
for(const [url,method,body] of [[base,'PUT',form],[base+'/subdomain','POST',JSON.stringify({enabled:true})]]){
 const res=await fetch(url,{method,headers:{Authorization:`Bearer ${CLOUDFLARE_API_TOKEN}`,...(typeof body==='string'?{'Content-Type':'application/json'}:{})},body});
 const result=await res.json();if(!res.ok||!result.success)throw Error(`Deploy step failed (${res.status}): ${JSON.stringify(result.errors)}`);
}
console.log(`Deployed https://${CF_WORKER_NAME}.<your-workers-subdomain>.workers.dev/`);
