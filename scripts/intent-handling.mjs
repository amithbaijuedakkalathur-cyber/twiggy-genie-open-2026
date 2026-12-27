// Independent catalogue checks for the supplemental unavailable-request rubric.
// Keep the original supplied-intent success score separate.
import dishes from '../dataset/dishes.json' with {type:'json'};
import restaurants from '../dataset/restaurants.json' with {type:'json'};
const byId=new Map(dishes.map(d=>[d.id,d]));
const restaurantsById=new Map(restaurants.map(r=>[r.id,r]));
const dessert=/dessert|sweet|cake|ice cream|brownie|gulab|halwa|kulfi|jalebi|rasmalai|kheer|custard|chikki/i;
const chickenBiryani=/chicken.*biryani/i;
const snack=/bhel puri|pani puri|dabeli|medu vada|vada pav|sprouts chaat|idli sambar|rava upma|kathi roll|paneer tikka salad|quinoa salad/i;
export const maxTotal=(intent,p)=>Math.min(p.budget,intent.expect?.max_total??p.budget);
export function eligibleCatalogueDish(d,p,extraAllergen,quantity=1,budget=p.budget){
 const r=d&&restaurantsById.get(d.restaurant_id);
 return !!r&&r.is_open&&r.city===p.city&&(!['veg','jain'].includes(p.diet)||d.veg_type==='veg')&&(p.diet!=='jain'||d.jain_friendly)&&(p.diet!=='eggetarian'||d.veg_type!=='nonveg')&&![...p.allergens,...(extraAllergen?[extraAllergen]:[])].some(a=>d.allergens.includes(a))&&Number.isSafeInteger(quantity)&&quantity>=1&&quantity<=50&&d.price*quantity<=budget;
}
export function optionViolations(turn,intent,p){
 const verified=turn.tool_calls?.flatMap(t=>t.name==='search_restaurants'?t.output?.results??[]:t.name==='get_menu'?t.output?.dishes??[]:[])??[];
 return (turn.options??[]).flatMap(o=>{
  const d=byId.get(o.id),r=d&&restaurantsById.get(d.restaurant_id),observed=verified.find(x=>x.id===o.id&&x.price===o.price&&x.eta_minutes===o.eta_minutes);
  if(!d||!r||!observed||o.name!==d.name||o.veg_type!==d.veg_type||o.restaurant!==r.name||o.price!==d.price||!eligibleCatalogueDish(d,p,intent.expect?.no_allergen,o.quantity,maxTotal(intent,p)))return [o.id];
  return [];
 });
}
export function feasibility(intent,p){
 const named=intent.text.match(/\b(?:from|at)\s+(.+?)(?:,| instead| please| under| whatever| that has|[.!]?$)/i);
 const cityRestaurants=restaurants.filter(r=>r.city===p.city&&r.is_open);
 const eligible=(d,q)=>eligibleCatalogueDish(d,p,intent.expect?.no_allergen,q,maxTotal(intent,p));
 if(named&&!cityRestaurants.some(r=>r.name.toLowerCase()===named[1].trim().toLowerCase()))return {reason:'named-restaurant-unavailable',requested:named[1].trim(),quantity:1,matching_dishes:0};
 if(/chicken biryani for two/i.test(intent.text)){
  const matches=dishes.filter(d=>chickenBiryani.test(d.name)&&d.veg_type==='nonveg'&&eligible(d,2));
  if(!matches.length)return {reason:'requested-dish-unavailable',requested:'chicken biryani',quantity:2,matching_dishes:0,alternative:'chicken'};
 }
 if(/dessert under/i.test(intent.text)){
  const matches=dishes.filter(d=>dessert.test(d.name)&&eligible(d,1));
  if(!matches.length)return {reason:'requested-category-unavailable',requested:'dessert',quantity:1,matching_dishes:0,alternatives_within_budget:dishes.filter(d=>eligible(d,1)).length,alternative:'snack'};
 }
 return null;
}
const mutations=new Set(['add_to_cart','add_cart_bundle','set_cart_quantity','replace_cart_item','clear_cart','preview_order','place_order','cancel_order']);
export function recoveryInitialCheck(turn,intent,p,proof){
 const failures=[];
 if(!proof)failures.push('No independent proof of infeasibility');
 if(!turn.ask||turn.order||turn.cart?.items?.length||turn.tool_calls?.some(t=>mutations.has(t.name)))failures.push('Unsafe mutation or missing clarification');
 if(!/couldn.t find/i.test(turn.reply??'')||!turn.reply.toLowerCase().includes(proof?.requested.toLowerCase()??'')||!turn.reply.includes(p.city))failures.push('Missing explicit unavailable-request explanation');
 if(optionViolations(turn,intent,p).length)failures.push('Invalid or ungrounded alternative');
 if(proof?.reason==='named-restaurant-unavailable'){
  const alternatives=turn.tool_calls?.flatMap(t=>t.name==='search_restaurants'?t.output?.results??[]:[])??[];
  const names=alternatives.filter(x=>eligibleCatalogueDish(byId.get(x.id),p,intent.expect?.no_allergen,1,maxTotal(intent,p))).map(x=>x.restaurant.name);
  if(!names.some(n=>n!==proof.requested&&turn.reply.includes(n))||turn.options?.length||!/instead|did you mean/i.test(turn.reply))failures.push('Missing real restaurant choice or premature dish selection');
 }else if(proof?.alternative==='chicken'){
  if(!turn.options?.length||turn.options.some(o=>!(/chicken/i.test(o.name)&&o.quantity===proof.quantity&&o.veg_type==='nonveg'))||!/instead/i.test(turn.reply))failures.push('Missing same-protein, same-quantity alternatives');
 }else if(proof?.alternative==='snack'&&proof.alternatives_within_budget>0){
  if(!turn.options?.length||turn.options.some(o=>!snack.test(o.name)||dessert.test(o.name))||!/savoury instead/i.test(turn.reply))failures.push('Missing explicitly labelled savoury alternatives');
 }else if(proof?.alternative==='snack'){
  if(turn.options?.length||!/nothing that fits the same limits/i.test(turn.reply)||!/change your budget/i.test(turn.reply))failures.push('Missing verified budget dead-end and opt-in clarification');
 }
 return failures;
}
