export async function evalModel(enabled){
 if(!enabled)return undefined;
 if(process.env.GENIE_EVAL_ADAPTER)return (await import(process.env.GENIE_EVAL_ADAPTER)).default;
 const {CLOUDFLARE_API_TOKEN,CF_ACCOUNT_ID}=process.env;
 if(!CLOUDFLARE_API_TOKEN||!CF_ACCOUNT_ID)throw Error('Set CLOUDFLARE_API_TOKEN (Workers AI permission) and CF_ACCOUNT_ID for model eval');
 return {timeoutMs:90000,async run(model,input){
  const res=await fetch('https://api.cloudflare.com/client/v4/accounts/'+CF_ACCOUNT_ID+'/ai/run/'+model,{method:'POST',headers:{authorization:'Bearer '+CLOUDFLARE_API_TOKEN,'content-type':'application/json'},body:JSON.stringify(input),signal:AbortSignal.timeout(90000)});
  if(!res.ok)throw Error('Workers AI request failed: '+res.status);
  const out=await res.json();if(!out.success)throw Error('Workers AI request failed');return out.result;
 }};
}
