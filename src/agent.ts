import { operations, Problem, type Ctx } from './core';
import { dishById } from './data';

export type Recommendation = {id:string;name:string;restaurant:string;price:number;eta_minutes:number;veg_type:string;quantity:number;action?:'add'|'replace'|'append'};
export type Turn = { options?:Recommendation[]; reply: string; tool_calls: {name:string;input:any;output:any}[]; cart?:any; order?:any; ask?:boolean };
function parseRequest(text:string) {
  const lower=text.toLowerCase();
  const budget=lower.match(/(?:under|below|within|less than)\s*(?:₹|rs\.?\s*)?(\d+)/)?.[1];
  const eta=lower.match(/(?:in|within|under)\s*(\d+)\s*(?:min|minute)/)?.[1];
  let query='';
  const names=['chicken biryani','egg fried rice','prawn curry','paneer biryani','paneer','biryani','dosa','dessert','chinese','pizza','burger','thali','salad','rice'];
  for(const name of names) if(lower.includes(name)){query=name;break;}
  const restaurant=lower.match(/\b(?:from|at)\s+([\w\s]+?)(?:,|\.|\s+whatever|\s+under|$)/)?.[1]?.trim();
  const quantity=lower.match(/\b(\d+)\s+(?:paneer|chicken|egg|biryani|dosa|pizza|burger|dish)/)?.[1] || (lower.includes('for two')? '2':'1');
  return {query,restaurant,budget:budget?Number(budget):undefined,eta:eta?Number(eta):undefined,quantity:Number(quantity),spicy:/\bspicy\b/.test(lower),mild:/less spicy|mild/.test(lower)};
}
export async function respondRule(ctx:Ctx,text:string):Promise<Turn> {
  const trace:Turn['tool_calls']=[];
  const call=async(name:string,input:any={})=>{const output=await operations[name](ctx,input);trace.push({name,input,output});return output;};
  const say=(reply:string,extras:Partial<Turn>={}):Turn=>({reply,tool_calls:trace,...extras});
  const lower=text.trim().toLowerCase();
  const current=await call('view_cart');
  if(lower.startsWith('track ')){const order=await call('track_order',{order_id:text.trim().slice(6).trim()});return say(`Your order is ${order.status}.`,{order,cart:current});}
  if(lower.startsWith('cancel ')){const order=await call('cancel_order',{order_id:text.trim().slice(7).trim()});return say('Your order has been cancelled.',{order,cart:current});}
  if(/\b(make it two|double it)\b/.test(lower)) {
    if(current.items.length!==1) return say('Which item should I make two?',{ask:true,cart:current});
    const item=current.items[0];const updated=await call('set_cart_quantity',{dish_id:item.id,quantity:2});
    return say(`Updated to two ${item.name}. Total ₹${updated.total}. Shall I place the order?`,{cart:updated});
  }
  if(/\b(clear cart|empty cart)\b/.test(lower)){const c=await call('clear_cart');return say('Cart cleared.',{cart:c});}
  const parsed=parseRequest(text);
  if(parsed.quantity>=10 && !current.items.length) return say('A group order of this size may exceed ₹2,000. What maximum total do you approve? I will check availability before adding anything.',{ask:true,cart:current});
  const genericMeal=/\b(lunch|dinner|breakfast|food|meal|eat|order something)\b/.test(lower);
  if(!parsed.query && !parsed.restaurant && !genericMeal) return say('What dish or cuisine would you like?',{ask:true,cart:current});
  const p=ctx.user.profile;
  const requestedAllergen=p.allergens.find(a=> lower.includes(a.replace(/_/g,' ')) && /(?:allergic|without|no\s)/.test(lower));
  const maxPrice=Math.min(parsed.budget??p.budget, p.budget);
  let query=parsed.query;
  if(query==='dessert') query='';
  if(query==='chinese') query='';
  const searchArgs={query, cuisine:parsed.query==='chinese'?'Chinese':undefined,max_price:maxPrice, max_eta:parsed.eta,min_spice:parsed.spicy?4:undefined,max_spice:parsed.mild||/\blight\b/.test(lower)?2:undefined,limit:50};
  let result=await call('search_restaurants',searchArgs);
  if(parsed.restaurant) result={...result,results:result.results.filter((d:any)=>d.restaurant.name.toLowerCase().includes(parsed.restaurant!.toLowerCase()))};
  // A requested unsafe named dish must never be silently replaced and described as the same dish.
  if(parsed.query && ['prawn curry','egg fried rice'].includes(parsed.query) && !result.results.some((d:any)=>d.name.toLowerCase().includes(parsed.query)))
    return say(`I can't safely add ${parsed.query} with your diet or allergen settings. Would you like a different dish?`,{ask:true,cart:current});
  if(!result.results.length) return say(`I couldn't find a safe match in ${p.city}${requestedAllergen?` without ${requestedAllergen}`:''}. Would you like to change the dish or budget?`,{ask:true,cart:current});
  let choices=result.results;
  if(parsed.query && !['chinese','dessert'].includes(parsed.query)) {const exact=choices.filter((d:any)=>d.name.toLowerCase().includes(parsed.query));if(!exact.length) return say(`I couldn't find ${parsed.query} within your settings. Would you like another dish?`,{ask:true,cart:current});choices=exact;}
  if(parsed.query==='dessert') choices=choices.filter((d:any)=>/dessert|sweet|cake|ice cream|brownie|gulab|halwa|kulfi/i.test(d.name));
  if(parsed.mild) choices=choices.filter((d:any)=>d.spice_level<=2);
  if(!choices.length) return say('No dish matches those constraints. What would you like instead?',{ask:true,cart:current});
  if(/\bswap\b|\breplace\b/.test(lower)) {
    if(current.items.length!==1) return say('Which item should I swap?',{ask:true,cart:current});
    choices=choices.filter((d:any)=>d.restaurant.id===current.items[0].restaurant.id && d.id!==current.items[0].id);
    if(!choices.length) return say('No safe replacement is available from this restaurant. Would you like to clear the cart and choose another?',{ask:true,cart:current});

  } else if(current.items.length && !choices.some((d:any)=>d.restaurant.id===current.items[0].restaurant.id)) {
    return say(`Your cart is from ${current.items[0].restaurant.name}. Say “clear cart” to choose another restaurant.`,{ask:true,cart:current});
  }
  // Price cap is enforced against the total, including quantity and existing items.
  const swapping=/\bswap\b|\breplace\b/.test(lower);
  const existingTotal=swapping?0:current.total;
  const chosen=choices.find((d:any)=>d.price*parsed.quantity+(current.items.length&&current.items[0].restaurant.id===d.restaurant.id?current.total:0)<=maxPrice) || choices[0];
  if(parsed.quantity>50) return say('The maximum quantity per item is 50. How many would you like?',{ask:true,cart:current});
  if(chosen.price*parsed.quantity+existingTotal>2000) return say(`${parsed.quantity} × ${chosen.name} would total ₹${chosen.price*parsed.quantity+existingTotal}, above ₹2,000. Would you like fewer items or to raise your budget?`,{ask:true,cart:current});
  if(chosen.price*parsed.quantity+existingTotal>maxPrice) {
    return say(`That would exceed your ₹${maxPrice} budget. Would you like fewer items or a higher budget?`,{ask:true,cart:current});
  }
  const updated=swapping?await call('replace_cart_item',{old_dish_id:current.items[0].id,dish_id:chosen.id,quantity:parsed.quantity}):await call('add_to_cart',{dish_id:chosen.id,quantity:parsed.quantity});
  return say(`Added ${parsed.quantity} × ${chosen.name} from ${chosen.restaurant.name}. Total ₹${updated.total}, estimated ${chosen.eta_minutes} minutes. Please review the cart and say “yes” to order.`,{cart:updated});
}
