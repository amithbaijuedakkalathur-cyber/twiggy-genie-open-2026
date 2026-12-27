import {orderHistory,type Ctx} from './core';
const terminal=new Set(['DELIVERED','CANCELLED']);
/** Bounded authenticated stream: clients reconnect while tracking an active order. */
export function orderEvents(ctx:Ctx,interval=4000,duration=24000){
 let stopped=false,timer:ReturnType<typeof setTimeout>|undefined,wake:(()=>void)|undefined;
 const encoder=new TextEncoder();
 return new ReadableStream<Uint8Array>({
  async start(controller){
   const until=Date.now()+duration;
   let previous='';
   try{
    while(!stopped){
     const orders=await orderHistory(ctx);
     if(stopped)break;
     const fingerprint=JSON.stringify(orders.map(o=>[o.order_id,o.status]));
     if(fingerprint!==previous){controller.enqueue(encoder.encode('event: orders\ndata: '+JSON.stringify({orders})+'\n\n'));previous=fingerprint;}
     if(!orders.some(o=>!terminal.has(o.status))||Date.now()>=until)break;
     await new Promise<void>(resolve=>{wake=resolve;timer=setTimeout(resolve,Math.min(interval,Math.max(1,until-Date.now())));});
     wake=undefined;
    }
   }catch{if(!stopped)controller.enqueue(encoder.encode('event: error\ndata: {"error":"Could not refresh orders"}\n\n'));}
   finally{if(!stopped)controller.close();}
  },
  cancel(){stopped=true;if(timer)clearTimeout(timer);wake?.();}
 });
}
