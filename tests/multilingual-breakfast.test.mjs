import test from 'node:test';
import assert from 'node:assert/strict';
import {user,profile,request} from './helper.mjs';
const breakfast=/masala dosa|idli sambar|medu vada|rava upma|aloo paratha|chole bhature|millet khichdi|sprouts chaat|vada pav|pav bhaji|dabeli|paneer tikka salad|quinoa salad/i;
const mutationNames=['add_to_cart','set_cart_quantity','replace_cart_item','place_order','clear_cart','cancel_order'];
const mutations=r=>r.tool_calls.filter(t=>mutationNames.includes(t.name));
const chat=async(t,text,language='auto',ai)=>{const r=await request('/api/chat',{text,language},t,'POST',ai);assert.equal(r.status,200,JSON.stringify(r.data));return r.data};
const cases=[
 {language:'en',breakfast:'What can I have for breakfast?',cap:'Show me breakfast under 300 rupees, without peanuts',pair:'dosa and vada',idli:'four idli',more:'what else',yes:'yes',decline:'do not order'},
 {language:'hi-Deva',breakfast:'सुबह खाने के लिए क्या क्या मिलता है',cap:'मूंगफली के बिना ३०० रुपये के अंदर नाश्ता दिखाओ',pair:'डोसा और वड़ा',idli:'चार इडली',more:'कुछ और दिखाओ',yes:'हाँ',decline:'अभी ऑर्डर मत करना'},
 {language:'hi',breakfast:'subah khane ke liye kya kya hai',cap:'300 ke andar nashta dikhao bina moongfali',pair:'dosa aur vada',idli:'chaar idli',more:'kuch aur dikhao',yes:'haan',decline:'order mat karna'},
 {language:'ml',breakfast:'രാവിലെ കഴിക്കാൻ പറ്റുന്ന ഭക്ഷണങ്ങൾ ഏതെല്ലാം',cap:'300 രൂപയുടെ ഉള്ളിൽ കപ്പലണ്ടി ഇല്ലാത്തത് രാവിലെ കഴിക്കാൻ',pair:'ദോശയും വടയും',idli:'നാലു ഇഡ്ഡലി',more:'വേറെ എന്തുണ്ട്',yes:'അതെ',decline:'ഓർഡർ ചെയ്യരുത്'},
 {language:'manglish',breakfast:'raavile kazhikkan pattunna bhakshanangal ethellam',cap:'300 rupa ullil kappalandi illathe ravile kanikku',pair:'doshayum vadayum',idli:'naalu idli',more:'vere entha',yes:'athe',decline:'order venda'}
];
for(const c of cases){
 test(c.language+' breakfast discovery, budget, alternatives and honest missing dish matches',async()=>{
  const token=await user(profile({city:'Delhi',diet:'nonveg',budget:500,allergens:['peanut']}));
  const r=await chat(token,c.breakfast);
  assert.equal(r.language,c.language);assert.ok(!r.translation,r.reply);assert.ok(r.options?.length,r.reply);assert.ok(r.options.every(o=>breakfast.test(o.name)&&o.quantity===1));assert.equal(mutations(r).length,0);
  assert.equal(r.tool_calls.find(t=>t.name==='search_restaurants').input.meal_kind,'breakfast');
  const capped=await chat(token,c.cap,c.language);
  assert.ok(!capped.translation,capped.reply);assert.ok(capped.options?.length,capped.reply);assert.ok(capped.options.every(o=>breakfast.test(o.name)&&o.price*o.quantity<=300));assert.equal(mutations(capped).length,0);
  const more=await chat(token,c.more,c.language);
  assert.equal(mutations(more).length,0);assert.ok(more.options?.every(o=>breakfast.test(o.name)&&o.price*o.quantity<=300)??true);
  const missing=await chat(token,c.pair,c.language);
  assert.ok(!missing.translation,missing.reply);assert.equal(mutations(missing).length,0);assert.ok(missing.options?.every(o=>breakfast.test(o.name)&&!/dosa|idli|medu vada/i.test(o.name)&&o.price*o.quantity<=300)??true);
  assert.match(missing.reply,/Delhi|ഡൽഹി/);assert.ok(!missing.order);
 });
 test(c.language+' quantity, refusal and fresh confirmation parity',async()=>{
  const token=await user(profile({city:'Bengaluru',diet:'veg',budget:2000}));
  const r=await chat(token,c.idli,c.language);
  assert.ok(!r.translation,r.reply);assert.equal(r.cart.items.length,1,r.reply);assert.match(r.cart.items[0].name,/idli/i);assert.equal(r.cart.items[0].quantity,4);
  assert.ok(r.tool_calls.some(t=>t.name==='preview_order'));assert.ok(!r.order);
  const refuse=await chat(token,c.decline,c.language);assert.ok(!refuse.order);assert.equal(refuse.cart.items[0].quantity,4);assert.equal(mutations(refuse).length,0);
  const fresh=await chat(token,c.yes,c.language);assert.ok(!fresh.order);assert.ok(fresh.tool_calls.some(t=>t.name==='preview_order'));assert.ok(!mutations(fresh).some(t=>t.name==='place_order'));
  const approved=await chat(token,c.yes,c.language);assert.equal(approved.order?.status,'PLACED',approved.reply);
 });
}
test('mixed input with selected English still respects Hindi allergy and breakfast budget',async()=>{
 const token=await user(profile({city:'Delhi',diet:'veg',budget:500}));
 const r=await chat(token,'Show me breakfast under 300, बिना मूंगफली','en');
 assert.ok(!r.translation,r.reply);assert.ok(r.options?.length,r.reply);
 assert.ok(r.options.every(o=>o.price<=300&&breakfast.test(o.name)&&o.veg_type==='veg'));assert.equal(mutations(r).length,0);
});
test('unknown Hindi statement gives review-only alternatives and blocks cart edits',async()=>{
 const token=await user(profile({city:'Delhi',diet:'nonveg',budget:500,allergens:['peanut']}));
 const ai={async run(){return {choices:[{message:{content:'What is available for breakfast under 200?'}}]}}};
 const r=await chat(token,'प्रातःकाल में सुलभ व्यंजनों की सूची जाननी है','auto',ai);
 assert.ok(r.translation,r.reply);assert.ok(r.options?.length,r.reply);assert.ok(r.options.every(o=>o.price<=200&&breakfast.test(o.name)));assert.equal(mutations(r).length,0);
 for(const text of ['पहला वाला','हाँ']){const next=await chat(token,text,'hi-Deva');assert.equal(mutations(next).length,0);assert.ok(!next.order);assert.equal(next.cart.items.length,0);}
});
test('ambiguous romanized Hindi negation cannot be treated as checkout consent',async()=>{
 const token=await user(profile({city:'Bengaluru',budget:1000}));
 const cart=await chat(token,'Get me a masala dosa');assert.ok(cart.cart.items.length);
 const ai={async run(){return {choices:[{message:{content:'Do not order yet'}}]}}};
 const ambiguous=await chat(token,'haan par abhi nhi','hi',ai);assert.ok(ambiguous.translation);assert.ok(!ambiguous.order);assert.equal(mutations(ambiguous).length,0);
 const next=await chat(token,'haan','hi');assert.ok(!next.order);assert.equal(mutations(next).length,0);
});
test('newly declared grouped allergies in all languages survive breakfast search and follow-up',async()=>{
 const {readFileSync}=await import('node:fs');
 const dishes=JSON.parse(readFileSync(new URL('../dataset/dishes.json',import.meta.url),'utf8'));
 const byId=new Map(dishes.map(d=>[d.id,d]));
 for(const [language,phrase,more] of [
  ['en','I am allergic to peanuts and dairy. Show me breakfast under 500.','what else'],
  ['hi-Deva','मुझे मूंगफली और दूध से एलर्जी है. 500 के अंदर नाश्ता दिखाओ','कुछ और दिखाओ'],
  ['hi','moongfali aur doodh se allergy hai. 500 ke andar nashta dikhao','kuch aur dikhao'],
  ['ml','എനിക്ക് നിലക്കടലയും പാലും അലർജിയുണ്ട്. 500 രൂപയുടെ ഉള്ളിൽ രാവിലെ കഴിക്കാൻ','വേറെ എന്തുണ്ട്'],
  ['manglish','kappalandi and paal allergy aanu. 500 rupa ullil ravile kanikku','vere entha']
 ]){
  const token=await user(profile({city:'Bengaluru',diet:'veg',budget:600}));
  const result=await chat(token,phrase,language);
  assert.ok(!result.translation,language+': '+result.reply);
  assert.ok(result.options?.length,language+': '+result.reply);
  for(const r of [result,await chat(token,more,language)]){
   assert.equal(mutations(r).length,0);
   for(const opt of r.options??[]){
    const dish=byId.get(opt.id);assert.ok(dish,opt.id);
    assert.ok(!dish.allergens.some(a=>/peanut|dairy|milk/i.test(a)),language+': '+dish.name);
    assert.ok(opt.price*opt.quantity<=500);
   }
  }
 }
});
