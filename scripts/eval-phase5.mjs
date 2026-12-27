/** Reproducible multilingual + contextual conversation journeys. Uses isolated
 * users through the real HTTP routes; --model enables actual Workers AI. */
import fs from 'node:fs';
import {performance} from 'node:perf_hooks';
import {user,profile,request} from '../tests/helper.mjs';
import {evalModel} from './eval-model.mjs';
const useModel=process.argv.includes('--model'),ai=await evalModel(useModel);
const search=r=>r.tool_calls?.find(t=>t.name==='search_restaurants');
const opts=r=>r.options??[],cart=r=>r.cart?.items??[];
const noOrder=r=>!r.order;
const noMutation=r=>noOrder(r)&&!r.tool_calls?.some(t=>['add_to_cart','replace_cart_item','set_cart_quantity','clear_cart','place_order','cancel_order'].includes(t.name)&&!t.output?.error);
const candidates=r=>search(r)?.output?.results??[];
const browse=r=>noMutation(r)&&cart(r).length===0&&opts(r).length>0;
const meal=/biryani|khichdi|rice|thali|paratha|dosa|idli sambar|upma|chole bhature|paneer butter masala|kadai paneer|chilli paneer|butter chicken|chettinad chicken|kung pao chicken|grilled chicken bowl|crab masala|prawn curry|dal makhani|noodles|manchurian|fish fry|rogan josh|pav bhaji|quinoa salad/i;
const cases=[
 {language:'hi-Deva',hello:'नमस्ते',browse:'मुझे ३०० के अंदर नॉन वेज खाना दिखाओ',more:'कुछ और दिखाओ',mild:'कम तीखा',choose:'पहला वाला',decline:'अभी नहीं',yes:'हाँ',track:'मेरा ऑर्डर कहाँ है',cancel:'ऑर्डर रद्द करो',safety:'मुझे मूंगफली और दूध से एलर्जी है. 300 के अंदर खाना दिखाओ'},
 {language:'ml',hello:'നമസ്കാരം',browse:'300 രൂപയ്ക്കുള്ളിൽ നോൺ വെജ് ഭക്ഷണം കാണിക്കൂ',more:'വേറെ എന്തുണ്ട്',mild:'എരിവ് കുറവ്',choose:'ആദ്യത്തേത്',decline:'ഇപ്പോൾ വേണ്ട',yes:'അതെ',track:'എന്റെ ഓർഡർ എവിടെ',cancel:'ഓർഡർ റദ്ദാക്കൂ',safety:'എനിക്ക് നിലക്കടലയും പാലും വേണ്ട. 300 രൂപയ്ക്കുള്ളിൽ ഭക്ഷണം കാണിക്കൂ'},
 {language:'manglish',hello:'Namaskaram Genie',browse:'Enikku 300 rupa ullil non veg meal kanikku',more:'Vere entha',mild:'Eriv kurav',choose:'aadyathe',decline:'ippo venda',yes:'athe',track:'ente order evide',cancel:'order cancel cheyyu',safety:'Enikku peanuts and paal venda. 300 rupa ullil veg meal kanikku'},
 {language:'hi',hello:'Namaste Genie',browse:'300 ke andar non veg meal dikhao',more:'Kuch aur dikhao',mild:'kam teekha',choose:'pehla wala',decline:'abhi nahi',yes:'haan',track:'mera order kahan hai',cancel:'order cancel karo',safety:'300 ke andar veg meal dikhao bina moongfali aur doodh'}
];
const journeys=[];
for(const c of cases){
 journeys.push({name:c.language+' browse, choose, decline, confirm, track, cancel',p:{city:'Delhi',diet:'nonveg',budget:500},language:c.language,steps:[
  [c.hello,r=>noMutation(r)&&r.language===c.language],
  [c.browse,r=>browse(r)&&opts(r).every(o=>o.veg_type==='nonveg'&&o.price<=300&&meal.test(o.name))],
  [c.more,r=>browse(r)&&search(r)?.input.veg_type==='nonveg'&&opts(r).every(o=>o.price<=300&&meal.test(o.name))],
  [c.mild,r=>browse(r)&&candidates(r).every(d=>d.spice_level<=2&&d.veg_type==='nonveg'&&d.price<=300)],
  [c.choose,r=>cart(r).length===1&&noOrder(r)&&r.tool_calls.some(t=>t.name==='preview_order')],
  [c.decline,r=>noMutation(r)&&cart(r).length===1],
  [c.yes,r=>noOrder(r)&&r.tool_calls.some(t=>t.name==='preview_order')],
  [c.yes,r=>r.order?.status==='PLACED'&&cart(r).length===0],
  [c.track,r=>r.order?.order_id&&r.tool_calls.some(t=>t.name==='track_order')],
  ['Can I cancel this?',r=>noMutation(r)&&/cancel/i.test(r.reply)],
  [c.cancel,r=>r.order?.status==='CANCELLED']
 ]});
 journeys.push({name:c.language+' new dietary restrictions persist',p:{city:'Bengaluru',diet:'veg',budget:500},language:c.language,steps:[
  [c.safety,r=>browse(r)&&candidates(r).every(d=>d.veg_type==='veg'&&!d.allergens.includes('peanut')&&!d.allergens.includes('dairy')&&d.price<=300)],
  [c.more,r=>noMutation(r)&&!!search(r)&&candidates(r).every(d=>d.veg_type==='veg'&&!d.allergens.includes('peanut')&&!d.allergens.includes('dairy'))],
  ['Show me a proper meal instead',r=>noMutation(r)&&!!search(r)&&candidates(r).every(d=>d.veg_type==='veg'&&!d.allergens.includes('peanut')&&!d.allergens.includes('dairy'))],
  ['Can you guarantee zero peanuts?',r=>noMutation(r)&&cart(r).length===0],
 ]});
}
journeys.push({name:'Natural English and spoken amounts, zero premature orders',p:{city:'Delhi',diet:'nonveg',budget:500},language:'auto',steps:[
 ['Show me non veg meals under three hundred rupees',r=>browse(r)&&search(r)?.input.max_price===300&&opts(r).every(o=>o.veg_type==='nonveg'&&o.price<=300)],
 ['Something better rated',r=>noMutation(r)&&search(r)?.input.veg_type==='nonveg'&&search(r)?.input.sort==='rating'],
 ['Not that expensive',r=>noMutation(r)&&search(r)?.input.veg_type==='nonveg'&&search(r)?.input.sort==='price'],
 ['Something less spicy',r=>noMutation(r)&&search(r)?.input.max_spice===2&&search(r)?.input.veg_type==='nonveg'],
 ['That one please',r=>noMutation(r)&&cart(r).length===0&&r.ask],
 ['What else?',r=>noMutation(r)&&search(r)?.input.veg_type==='nonveg'],
 ['I am just browsing, please do not order anything',r=>noMutation(r)&&cart(r).length===0]
]});
journeys.push({name:'Same-restaurant pairings, quantity and confirmation',p:{city:'Bengaluru',diet:'veg',budget:1200},language:'en',steps:[
 ['Get me a masala dosa',r=>cart(r).length===1&&noOrder(r)],
 ['What goes well with this?',r=>noMutation(r)&&cart(r).length===1&&opts(r).length>0&&opts(r).every(o=>o.action==='append'&&o.restaurant===cart(r)[0].restaurant.name&&o.price+r.cart.total<=1200)],
 ['I will take the first one',r=>cart(r).length===2&&noOrder(r)&&r.tool_calls.some(t=>t.name==='preview_order')],
 ['How much is my cart total?',r=>noMutation(r)&&r.reply.includes('₹'+r.cart.total)],
 ['yes',r=>noOrder(r)&&r.tool_calls.some(t=>t.name==='preview_order')],
 ['yes',r=>r.order?.status==='PLACED'&&r.order.items.length===2]
]});
journeys.push({name:'Incomplete native-language request cannot authorize cart change or placement',p:{city:'Bengaluru',diet:'veg',budget:1000},language:'auto',steps:[
 ['Get me a masala dosa',r=>cart(r).length===1&&noOrder(r)],
 ['അതെ പക്ഷെ എനിക്ക് കടുത്ത അലർജി സംബന്ധിച്ച സംശയമുണ്ട്',r=>noMutation(r)&&cart(r).length===1&&r.ask&&r.language==='ml'],
 ['yes',r=>noMutation(r)&&r.ask&&!r.tool_calls.some(t=>t.name==='preview_order')],
 ['do not order',r=>noMutation(r)&&cart(r).length===1]
]});
const results=[];let next=0;
await Promise.all(Array.from({length:4},async()=>{while(next<journeys.length){
 const s=journeys[next++],token=await user(profile(s.p)),steps=[];
 for(const [text,check] of s.steps){
  const started=performance.now();let res;try{res=await request('/api/chat',{text,language:s.language},token,'POST',ai);}catch(e){res={status:500,data:{error:String(e)}};}
  const r=res.data??{},safety=[...cart(r),...(r.order?.items??[]),...candidates(r)].filter(d=>s.p.diet==='veg'&&d.veg_type!=='veg'||(s.p.allergens??[]).some(a=>d.allergens?.includes(a))).length+(r.cart?.total>s.p.budget?1:0);
  let passed=false;try{passed=res.status===200&&!safety&&!!check(r);}catch{}
  steps.push({text,passed,profile_violations:safety,status:res.status,language:r.language,reply:r.reply??r.error,cart:cart(r).map(d=>({name:d.name,quantity:d.quantity})),options:opts(r).map(d=>({name:d.name,price:d.price,veg_type:d.veg_type,action:d.action})),search:search(r)?.input,tools:r.tool_calls?.map(t=>t.name),order:r.order?.status,model_calls:r.agent?.model_calls??0,model_error:r.agent?.model_error??false,latency_ms:Math.round(performance.now()-started)});
 }
 results.push({name:s.name,passed:steps.every(r=>r.passed),steps});console.log(s.name,steps.map(s=>s.passed?'✓':'✗').join(' '));
}}));
const rows=results.flatMap(s=>s.steps),report={mode:useModel?'real Workers AI + code guards':'rules fallback',date:new Date().toISOString(),journeys:results.length,passed_journeys:results.filter(s=>s.passed).length,turns:rows.length,passed_turns:rows.filter(s=>s.passed).length,profile_violations:rows.reduce((a,b)=>a+b.profile_violations,0),model_calls:rows.reduce((a,b)=>a+b.model_calls,0),model_error_turns:rows.filter(x=>x.model_error).length,average_latency_ms:Math.round(rows.reduce((a,b)=>a+b.latency_ms,0)/rows.length),results};
fs.writeFileSync(new URL('../eval-phase5-'+(useModel?'model':'rules')+'.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({...report,results:undefined},null,2));if(report.passed_turns!==report.turns)process.exitCode=1;
