import {DISHES} from './data';
export type Language='en'|'hi';
export const isHinglish=(text:string)=>/\b(mujhe|chahiye|bina|nahi|nahin|haan|hanji|karo|kar do|teekha|tikha|mein|wala|andar|se kam|mera|meri|bhookh|kitna|pichla|dobara|jaldi|kuch|khana|bhejo)\b/i.test(text);
const spokenNumbers:Record<string,number>={zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90};
function spokenAmount(raw:string){let total=0,part=0;for(const w of raw.replace(/-/g,' ').split(/\s+/)){if(w==='and')continue;if(w==='hundred')part=(part||1)*100;else if(w==='thousand'){total+=(part||1)*1000;part=0;}else if(w in spokenNumbers)part+=spokenNumbers[w];else return raw;}return String(total+part);}
function normalizeSpokenAmounts(text:string){
 const word=Object.keys(spokenNumbers).concat(['hundred','thousand','and']).join('|');
 return text.replace(new RegExp('\\b(under|below|within|less than|up to|budget of|budget is|in|around|about)\\s+((?:(?:'+word+')(?:[ -]+|\\b)){1,7})(?=\\s*(?:rupees?|rs\\.?|minutes?|mins?|hours?|hrs?|₹|[,.!?]|$))','g'),(_m,prefix,amount)=>prefix+' '+spokenAmount(amount.trim()));
}
export function normalizedRequest(text:string){
 return normalizeSpokenAmounts(text.toLowerCase().replace(/[‘’]/g,"'"))
 .replace(/\b(?:biriyani|biriani|briyani|biryaani)\b/g,'biryani')
 .replace(/\b(?:nonvegetarian|non[ -]?vegeterian|non[ -]?vegitarian)\b/g,'non veg')
 .replace(/\b(?:vegeterian|vegitarian)\b/g,'vegetarian')
 .replace(/\b(?:idly|iddli|idlyes)\b/g,'idli')
 .replace(/\b(?:for breakfast|morning food|morning meal|(?:food|meals?) (?:to eat )?in the morning|food for the morning)\b/g,'breakfast')
 .replace(/\b(?:dosai|dosha)\b/g,'dosa')
 .replace(/\b(?:panner|paner)\b/g,'paneer')
 .replace(/\b(?:noodels|noodls)\b/g,'noodles')
 .replace(/\b(?:pav baji|pav bhaji)\b/g,'pav bhaji')
 .replace(/\b(?:not more than|no more than|at most)\s+(?=₹?\s*\d)/g,'under ')
 .replace(/\b(?:i can spend|i can only spend|my limit is)\s+(?:₹\s*|rs\.?\s*)?(\d[\d,]*)(?![\d,])/g,'under ₹$1')
 .replace(/\bi (?:only )?have\s+(?:₹\s*|rs\.?\s*)(\d[\d,]*)/g,'under ₹$1')
 .replace(/\bi (?:only )?have\s+(\d[\d,]*)(?:\s*(?:rupees?|bucks?|rs\.?))?(?=[.!?]*\s*$)/g,'under ₹$1')
 .replace(/\b(?:half an hour|half a hour)\b/g,'30 minutes')
 .replace(/\b(?:asap|as soon as possible)\b/g,'quick delivery')
 .replace(/(\d[\d,]*)\s*(?:rs\.?|rupees?|rupaye|₹)?\s*(?:ke andar|se kam|tak)\b/g,'under ₹$1')
 .replace(/(\d+)\s*(min(?:ute)?s?)\s*(?:mein|me)\b/g,'within $1 minutes')
 .replace(/\b(?:kam|thoda kam)\s+(?:teekha|tikha)\b/g,'less spicy')
 .replace(/\b(?:teekha|tikha)\b/g,'spicy')
 .replace(/\b(?:kuch)\s+(?:spicy|masaledar)\b/g,'something spicy')
 .replace(/\b(?:bina|without)\s+/g,'without ')
 .replace(/\b(?:do kar do|do bana do|2 kar do|double kar do)\b/g,'make it two')
 .replace(/\b(?:mera usual|pichla order|meri usual)\b/g,'my usual')
 .replace(/\b(?:dairy|doodh|milk|peanuts?|moongfali|groundnuts?|anda|egg|soy|gluten|wheat|nuts?)\s+(?:nahi|nahin|mat)\b/g,'without $1')
 .replace(/\bmoongfali\b/g,'peanuts').replace(/\bdoodh\b/g,'dairy').replace(/\banda\b/g,'egg')
 .replace(/\b(?:order mat karo|abhi order nahi(?: karna)?|order nahi karna|mat mangao)\b/g,'do not order')
 .replace(/\b(?:dikhao|dikhana)\b/g,'show me')
 .replace(/\b(?:chahiye|bhejo|mangao|order karo)\b/g,'want order')
 .replace(/\bkhana\b/g,'food');
}
const names=[...new Set(DISHES.map(d=>d.name.replace(/\s*\(.+\)$/,'').toLowerCase())),'chicken biryani','dosa','paneer','biryani','fried rice','noodles','idli','medu vada','rava upma','upma','vada'].sort((a,b)=>b.length-a.length);
/** Recognize conjunctions between distinct catalogue foods. Quantities are
 * associated with each dish rather than applying a single count to all. */
export function namedMealItems(t:string){
 const allowed=names.filter(n=>!['paneer','biryani','fried rice','noodles'].includes(n));
 const escape=(word:string)=>word.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 const term=new RegExp(String.raw`\b(?:`+allowed.map(escape).join('|')+String.raw`)s?\b`,'g');
 const items=[] as {query:string;quantity:number;index:number;end:number}[];
 const start=t.search(/\b(?:order|add|get me|bring|send|want)\b/);
 const request=start<0?t:t.slice(start);
 const ends=request.match(/\b(?:under|below|within|less than|up to|without|avoid|allergic to|no|from)\b/);
 // A restriction or restaurant name after the food list is not another dish.
 const foodText=ends?request.slice(0,ends.index):request;
 for(const match of foodText.matchAll(term)){
  const index=match.index!,end=index+match[0].length;
  const query=allowed.find(n=>match[0]===n||match[0]===n+'s')!;
  const q=foodText.slice(0,index).match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s*(?:x\s*|portions? of\s+|plates? of\s+|servings? of\s+)?$/)?.[1];
  items.push({query:query==='vada'?'medu vada':query==='upma'?'rava upma':query,quantity:q?(spokenNumbers[q]??Number(q)):1,index,end});
 }
 if(items.length<2)return;
 const between=items.slice(1).map((item,i)=>foodText.slice(items[i].end,item.index));
 if(!between.every(value=>/\b(?:and|with|plus|or)\b|,/.test(value)))return;
 return {items,alternative:between.some(value=>/\bor\b/.test(value))};
}
const dessert=/\b(?:fruit custard|gulab jamun|chocolate brownie|rasmalai|peanut chikki)\b/i;
const snacks=/\b(?:bhel puri|pani puri|dabeli|medu vada|vada pav|sprouts chaat|idli sambar|rava upma|kathi roll|paneer tikka salad|quinoa salad)\b/i;
const substantial=/\b(?:biryani|khichdi|rice|thali|paratha|dosa|idli sambar|rava upma|chole bhature|paneer butter masala|kadai paneer|chilli paneer|butter chicken|chettinad chicken|kung pao chicken|grilled chicken bowl|crab masala|prawn curry|dal makhani|noodles|manchurian|fish fry|rogan josh|pav bhaji|quinoa salad)\b/i;
const breakfast=/\b(?:masala dosa|idli sambar|medu vada|rava upma|aloo paratha|chole bhature|millet khichdi|sprouts chaat|vada pav|pav bhaji|dabeli|paneer tikka salad|quinoa salad)\b/i;
export type MealKind='dessert'|'meal'|'snack'|'breakfast';
export const dishFamily=(name:string)=>name.toLowerCase().replace(/\s*\([^)]*\)$/,'');
// A matching restaurant name is not evidence that it serves the requested dish.
export function matchesFoodQuery(name:string,query?:string){
 if(!query)return true;
 if(query==='seafood')return /\b(?:fish|prawn|crab|shrimp|seafood)\b/i.test(name);
 if(query==='dosa')return /\bdosa\b/i.test(name);
 return name.toLowerCase().includes(query.toLowerCase());
}
export function isBreakfastDishQuery(query?:string){
 return !!query&&/\b(?:dosa|idli|medu vada|upma|paratha|vada pav|chole bhature)\b/.test(query);
}
export function matchesKind(name:string,kind?:MealKind){return kind==='breakfast'?breakfast.test(name):kind==='dessert'?dessert.test(name):kind==='meal'?substantial.test(name):kind==='snack'?snacks.test(name):true;}
// Separate exploration from actual cart changes. A food question is not permission to add.
export const isExplicitOrder=(t:string)=>/(?:^\s*(?:please\s+)?(?:order|add|bring|send|put|get me)\b|\b(?:want (?:to )?order|would like to order|(?:can|could|would|will) you (?:please )?(?:order|add|get me|bring me|send me)|add (?:it|that|this) to (?:my |the )?cart|bring me|send me)\b)/.test(t)&&!/\b(?:don't|do not|never)\s+(?:order|add|send|put)\b/.test(t);
export const isFactRequest=(t:string)=>!/^\s*(?:is|are)\b[^.!?]*\bavailable\b/.test(t)&&/^(?:please (?:tell me|check) )?(?:does |is |are |how (?:much|long|spicy|many)|what (?:are|is) (?:the )?(?:ingredients|allergens|price|cost|rating|delivery time)|what's (?:in|the price|the cost)|what is in|can you (?:check|tell me) (?:if|whether|the price|the ingredients))/.test(t);
export const isBrowseRequest=(t:string)=>
 /\b(?:show(?: me| some)?|suggest(?:ion|ions)?|recommend(?:ation|ations)?|options?|what (?:can|should|is|are|do|have|kind of)|what['’]s|which (?:dish|food|one)|compare|anything available|available|on the menu|what else|what about|any (?:meals?|food|desserts?|snacks?|sweets?|dishes)|do you have|can i (?:get|have|see)|could i (?:get|have|see)|is there|are there|what is there|what food|let me see|browse|list the|list some|looking for|i'm after|i am after|thinking of|considering|just looking|just browsing|do not need a delivery yet|don't need a delivery yet)\b/.test(t)
 && !isExplicitOrder(t)&&!/\b(?:swap|replace|change|remove|cancel|track)\b/.test(t);
export const isBroadBrowse=(t:string)=>isBrowseRequest(t)&&/\b(?:available|under|below|within|budget|menu|food|eat|meal|snack|anything|what(?:'s| is) there|what (?:can|should) i (?:get|eat|have|order)|what do you have|what have you got|what(?:'s| is) good|what else|what (?:do you|can you) (?:offer|recommend)|options|suggestions|recommendations|show me|suggest something|recommend something|browse|cheapest|fastest|quickest|recommend me|suggest me)\b/.test(t);
// Category refinements are explorations, not permission to add a dish.
export const wantsVegetarian=(t:string)=>/\b(?:no|without|avoid|not|don't want|do not want)\s+(?:any\s+)?(?:non[- ]?veg(?:etarian)?|meat)\b/.test(t);
export const asksForDietRefinement=(t:string)=>!isExplicitOrder(t)&&(/\b(?:actually|instead|only|just|make that|rather|i meant|meant)\s+(?:a\s+)?(?:non[- ]?veg(?:etarian)?|veg(?:etarian)?)\b/.test(t)||/\b(?:non[- ]?veg(?:etarian)?|veg(?:etarian)?)\s+only\b/.test(t)||wantsVegetarian(t));
export function excludedFoods(t:string):string[]{
 const terms=['chicken','mutton','fish','prawn','crab','seafood','paneer','biryani','rice','dosa','idli','medu vada','vada','upma','paratha','noodles','egg','potato','aloo'];
 const negations=[...t.matchAll(/\b(?:no|without|avoid|not|don't (?:want|like)|do not (?:want|like))\s+(?:any\s+)?([^.!?;]+?)(?=\b(?:please|but|under|within|instead|for lunch|for dinner)\b|[.!?;]|$)/g)].map(m=>m[1]);
 return [...new Set(terms.filter(n=>negations.some(group=>new RegExp(String.raw`(?:^|(?:,|\band\b|\bor\b)\s*)(?:any\s+)?`+n+String.raw`(?:es|s)?\b`).test(group))).flatMap(n=>n==='seafood'?['fish','prawn','crab']:n==='rice'?['rice','biryani','khichdi']:n==='potato'||n==='aloo'?['potato','aloo']:n))];
}
export const isMealRefinement=(t:string)=>!isExplicitOrder(t)&&/\b(?:something like (?:a |an )?(?:meal|lunch|dinner|breakfast)|something (?:more )?(?:filling|substantial|hearty)|something for (?:lunch|dinner|breakfast)|comfort food|comforting meal|(?:a |some |more of a )?(?:proper|full|hearty|filling|substantial) meal|more of a meal|rather have (?:a |an )?meal|meal instead|just a meal)\b/.test(t);
export const isCraving=(t:string)=>isMealRefinement(t)||/\b(?:crav(?:e|ing)|in the mood|feel like|would like (?:to eat|something)|want something|fancy|something (?:sweet|savou?ry|light|healthy|wholesome|filling|hot|mild)|sweet tooth|dessert cravings?|a snack|a quick bite|comfort food|something comforting|hungry for|looking for|thinking of|considering|i'm after|i am after|kuch (?:meetha|namkeen))\b/.test(t);
// Relative follow-ups refer to the active food search, not a new generic menu.
export const asksForAlternatives=(t:string)=>!/\b(?:no more|nothing else|that's all|thats all)\b/.test(t)&&/\b(?:anything else|something else|what else|which else|any others?|what other|some other|(?:more|other|different|alternative|additional) (?:options?|choices?|dishes?|meals?|suggestions?|recommendations?|food|items?)|(?:show|give|suggest|recommend)(?: me)? (?:a[n]? )?(?:more|another|different)(?: one)?|another (?:one|option|dish|choice)|something different|anything different|something better|anything better|better options?|another suggestion|any alternatives?|any more|not (?:that|this|those)(?: one)?|don't like (?:that|this|those)|skip that|kuch aur)\b/.test(t);
export const isBrowseContinuation=(t:string)=>!isExplicitOrder(t)&&(asksForAlternatives(t)||isMealRefinement(t)||asksForDietRefinement(t)||excludedFoods(t).length>0||/\b(?:cheaper|cheapest|less expensive|not that expensive|too expensive|lowest price|faster|fastest|quicker|quickest|more affordable|lower price|less spicy|milder|not so spicy|better rated|highest rated)\b/.test(t)||/^(?:(?:what|how) about |actually,? |instead,? )?(?:under|below|within|less than|up to|(?:my (?:new )?)?budget (?:of|is))\s/.test(t));
export const isBudgetBrowse=(t:string)=>isBroadBrowse(t)&&[...t.matchAll(/\b(?:under|below|within|less than|up to|budget(?: of| is)?|maximum|max)\s*(?:₹|rs\.?\s*)?\d[\d,]*/g)].some(m=>!/^\s*(?:minutes?|mins?|hours?|hrs?)\b/.test(t.slice((m.index??0)+m[0].length)));
export const isFoodTalk=(t:string)=>isBroadBrowse(t)||isCraving(t)||/\b(?:food|meal|lunch|dinner|breakfast|snack|dessert|sweet|spicy|savou?ry|eat|hungry|restaurant|menu|dish|cuisine|something to eat|takeaway|delivery|khana|meetha)\b/.test(t);
export type MealIntent={query?:string;cuisine?:string;kind?:MealKind;quantity:number;quantityExplicit:boolean;recommendOnly:boolean;sort?:'price'|'eta'|'rating';vegType?:'veg'|'nonveg'|'egg'};
export function concreteMeal(t:string,hasCart:boolean):MealIntent|undefined{
 const explicit=isExplicitOrder(t);
 if(/\b(?:swap|replace|change|remove|make it|cancel|track|my usual|last order|don't order|do not order|don't want|do not want|don't like|do not like)\b/.test(t))return;
 // A craving for a category (not a specific dish) is a request for ideas unless explicitly ordering.
 const avoid=excludedFoods(t);
 const exact=names.find(n=>!avoid.some(a=>n.includes(a))&&new RegExp(String.raw`(?:^|\s)`+n+String.raw`s?(?=\b|$)`).test(t));
 const query=(exact==='vada'?'medu vada':exact)??['chicken','mutton','fish','prawn','seafood','egg'].find(n=>!avoid.includes(n)&&new RegExp('\\b'+n+'s?\\b').test(t)&&!new RegExp('(?:no|without|avoid|allergic to)\\s+[^,.]*\\b'+n+'s?\\b|\\b'+n+'[- ]free').test(t));
 const cuisine=['Chinese','South Indian','North Indian','Seafood','Street Food','Healthy'].find(c=>t.includes(c.toLowerCase()))??(/\b(?:healthy|wholesome|salad bowl)\b/.test(t)?'Healthy':undefined);
 const kind:MealKind|undefined=/\b(?:breakfast|morning meal)\b/.test(t)?'breakfast':isMealRefinement(t)?'meal':/\b(?:desserts?|sweets?|sweet tooth|something sweet|meeth[ae]|mitthai|mithai|after dinner sweet|sweet dish|sweet treat)\b/.test(t)?'dessert':/\b(?:snacks?|something light|light bite|small bite|quick bite|munch|something crunchy|namkeen|tea time)\b/.test(t)?'snack':/\b(?:lunch|dinner|breakfast|meals?|jain food|vegetarian food|something filling|something substantial|something hearty|proper food|proper meal|full meal|hearty meal|filling meal|substantial meal|savou?ry)\b/.test(t)?'meal':undefined;
 const broadSpicy=/\b(?:something spicy|spicy food|mild food|something mild|something hot|something with spice)\b/.test(t);
 const vegType=wantsVegetarian(t)?'veg':/\bnon[- ]?veg(?:etarian)?\b/.test(t)?'nonveg':asksForDietRefinement(t)&&/\b(?:veg|vegetarian)\b/.test(t)?'veg':undefined;
 const browse=isBrowseRequest(t)||!explicit&&(kind==='breakfast'||isFactRequest(t)||isCraving(t)||!!vegType||isBrowseContinuation(t)||/\?\s*$/.test(t));
 const broadAvailability=isBroadBrowse(t)||browse&&/\b(?:eat|craving|food|meal|something|anything)\b/.test(t);
 if(hasCart&&!browse||!query&&!cuisine&&!kind&&!broadSpicy&&!broadAvailability&&!vegType)return;
 const countWords:Record<string,number>={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10};
 const countMatches=[...t.matchAll(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s*(?:x\s*|portions? of\s+|servings? of\s+)?(?:[a-z]+ )?(?:biryanis?|dosas?|idlis?|vadas?|upmas?|meals?|dishes?|rolls?|parathas?|servings?|thalis?)\b/g)];
 if(query){
  const escaped=query.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  countMatches.push(...t.matchAll(new RegExp(String.raw`\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:x\s*|portions? of\s+|servings? of\s+|plates? of\s+)?`+escaped+String.raw`s?\b`,'g')));
  countMatches.sort((a,b)=>(a.index??0)-(b.index??0));
 }
 const number=countMatches.find(m=>!/(?:under|below|within|less than|up to|budget(?: of| is)?|₹|rs\.?|in)\s*(?:₹\s*)?$/.test(t.slice(0,m.index)))?.[1]??(explicit?t.match(/\b(?:order|get me|add|bring|send)\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/)?.[1]:undefined);
 const people=t.match(/\bfor\s+(one|two|three|four|five|six|seven|eight|nine|ten|\d+)\b/)?.[1];
 const q=number??people,quantity=q?(countWords[q]??Number(q)):1;
 const sort=/\b(?:cheapest|lowest price|least expensive|affordable|budget friendly)\b/.test(t)?'price':/\b(?:fastest|quickest|soonest|in a hurry|arrives quickly|quick delivery)\b/.test(t)?'eta':undefined;
 return {query,cuisine,kind,quantity,quantityExplicit:!!q,recommendOnly:browse,sort,vegType};
}
