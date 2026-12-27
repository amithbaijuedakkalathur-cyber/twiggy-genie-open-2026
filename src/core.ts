import {matchesKind,dishFamily,matchesFoodQuery} from './meal-intent';
import { CITY_COORDS, DISHES, RESTAURANTS, dishById, restaurantById, distanceKm } from './data';

export type DB = { prepare(sql: string): { bind(...args: unknown[]): { first<T = any>(): Promise<T | null>; all<T = any>(): Promise<{ results: T[] }>; run(): Promise<unknown> } } };
export type Profile = { diet: 'veg' | 'jain' | 'eggetarian' | 'nonveg'; allergens: string[]; city: string; budget: number; address?: string; lat?: number; lng?: number };
export type User = { id: string; email: string | null; profile: Profile };
export type Ctx = { db: DB; user: User };
export class Problem extends Error { constructor(public status: number, message: string) { super(message); } }
const now = () => Date.now();
const uuid = () => crypto.randomUUID();
export const KNOWN_ALLERGENS=['peanut','tree_nut','dairy','egg','gluten','shellfish','soy'] as const;
export const normalizeAllergen = (s: string) => {
 const a=s.toLowerCase().trim().replace(/[\s-]+/g,'_').replace(/s$/,'');
 return ({groundnut:'peanut',milk:'dairy',lactose:'dairy',wheat:'gluten',prawn:'shellfish',shrimp:'shellfish',soya:'soy',almond:'tree_nut',cashew:'tree_nut',moongfali:'peanut',anda:'egg',doodh:'dairy'} as Record<string,string>)[a]??a;
};
export function normalizeAllergens(values:string[]){return [...new Set(values.flatMap(s=>{const a=normalizeAllergen(s);return a==='nut'?['peanut','tree_nut']:a?[a]:[]}))];}
export function unsupportedAllergens(values:string[]){return values.filter(a=>!(KNOWN_ALLERGENS as readonly string[]).includes(a));}
export function validateProfile(raw: any): Profile {
  if (!raw || !['veg','jain','eggetarian','nonveg'].includes(raw.diet)) throw new Problem(400, 'Invalid diet');
  const city = Object.keys(CITY_COORDS).find(c => c.toLowerCase() === String(raw.city || '').toLowerCase());
  if (!city) throw new Problem(400, 'Choose a supported city');
  if (!Array.isArray(raw.allergens) || raw.allergens.length>20 || raw.allergens.some((a: unknown) => typeof a !== 'string'||a.length>80)) throw new Problem(400, 'Allergens must be an array');
  const budget = raw.budget == null ? 500 : Number(raw.budget);
  if (!Number.isFinite(budget) || budget <= 0 || budget > 100000) throw new Problem(400, 'Invalid budget');
  const lat = raw.lat == null ? undefined : Number(raw.lat), lng = raw.lng == null ? undefined : Number(raw.lng);
  if ((lat !== undefined && (!Number.isFinite(lat) || lat < -90 || lat > 90)) || (lng !== undefined && (!Number.isFinite(lng) || lng < -180 || lng > 180))) throw new Problem(400, 'Invalid coordinates');
  return { diet: raw.diet, allergens: normalizeAllergens(raw.allergens), city, budget, address: String(raw.address || '').slice(0, 300), lat, lng };
}
export async function sha256(input: string) { const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input)); return [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2,'0')).join(''); }
// Cloudflare Workers WebCrypto caps PBKDF2 at 100,000 iterations.
const PASSWORD_ITERATIONS=100000;
async function derivePassword(password:string,salt:string,iterations:number){
  const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:new TextEncoder().encode(salt),iterations,hash:'SHA-256'},k,256);
  return [...new Uint8Array(bits)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
export async function hashPassword(password:string,salt:string){
  return `pbkdf2-sha256$${PASSWORD_ITERATIONS}$${await derivePassword(password,salt,PASSWORD_ITERATIONS)}`;
}
export async function verifyPassword(password:string,salt:string,stored:string){
  if(password.length>128)return false;
  const parsed=/^pbkdf2-sha256\$100000\$([a-f0-9]{64})$/.exec(stored);
  if(!parsed)return false;
  const actual=await derivePassword(password,salt,PASSWORD_ITERATIONS);
  let mismatch=0;
  for(let i=0;i<actual.length;i++)mismatch|=actual.charCodeAt(i)^parsed[1].charCodeAt(i);
  return mismatch===0;
}
export async function issueToken(db: DB, userId: string) { const token = `${uuid()}${uuid()}`; await db.prepare('INSERT INTO tokens (hash,user_id,expires_at) VALUES (?,?,?)').bind(await sha256(token), userId, now() + 31 * 86400000).run(); return token; }
export async function createUser(db: DB, profile: Profile, email: string | null = null, password?: string) {
  const id = uuid(), salt = password ? uuid() : null;
  await db.prepare('INSERT INTO users (id,email,password_hash,salt,profile) VALUES (?,?,?,?,?)').bind(id,email,password ? await hashPassword(password,salt!) : null,salt,JSON.stringify(profile)).run();
  return { id, token: await issueToken(db,id) };
}
export async function authenticate(db: DB, token?: string): Promise<User> {
  if (!token) throw new Problem(401,'Bearer token required');
  const row = await db.prepare('SELECT u.id,u.email,u.profile FROM tokens t JOIN users u ON u.id=t.user_id WHERE t.hash=? AND t.expires_at>?').bind(await sha256(token),now()).first<{ id: string; email: string | null; profile: string }>();
  if (!row) throw new Problem(401,'Invalid or expired token');
  return { id: row.id, email: row.email, profile: JSON.parse(row.profile) };
}
export function eligible(d: any, p: Profile) {
  if(unsupportedAllergens(p.allergens).length)return false;
  if (p.diet === 'veg' || p.diet === 'jain') { if (d.veg_type !== 'veg') return false; }
  if (p.diet === 'eggetarian' && d.veg_type === 'nonveg') return false;
  if (p.diet === 'jain' && !d.jain_friendly) return false;
  return !(d.allergens || []).some((a: string) => p.allergens.includes(normalizeAllergen(a)));
}
export function eta(d: any, r: any, p: Profile) { const coords: [number,number] = [p.lat ?? CITY_COORDS[p.city][0],p.lng ?? CITY_COORDS[p.city][1]]; return d.prep_minutes + Math.ceil(distanceKm([r.lat,r.lng],coords) / 0.35) + 5; }
export function search(ctx: Ctx, args: any = {}) {
  const p = ctx.user.profile, limit = Math.min(50,Math.max(1,Number(args.limit)||20));
  const matches = DISHES.flatMap(d => {
    const r = restaurantById.get(d.restaurant_id)!;
    if (r.city !== p.city || !r.is_open || !eligible(d,p)) return [];
    if (args.veg_type && d.veg_type!==args.veg_type) return [];
    if (Array.isArray(args.exclude_terms)&&args.exclude_terms.some((term:string)=>d.name.toLowerCase().includes(term))) return [];
    if (args.meal_kind && !matchesKind(d.name,args.meal_kind)) return [];
    if (args.restaurant_id && r.id !== String(args.restaurant_id)) return [];
    if (args.cuisine && !r.cuisine.toLowerCase().includes(String(args.cuisine).toLowerCase())) return [];
    if (args.query && (args.dish_only===true?!matchesFoodQuery(d.name,String(args.query)) : !`${d.name} ${r.name} ${r.cuisine}`.toLowerCase().includes(String(args.query).toLowerCase()))) return [];
    if (args.veg === true && d.veg_type !== 'veg') return [];
    if (args.jain === true && !d.jain_friendly) return [];
    if (args.min_spice != null && d.spice_level < Number(args.min_spice)) return [];
    if (args.max_spice != null && d.spice_level > Number(args.max_spice)) return [];
    if (d.price > Math.min(p.budget, args.max_price == null ? p.budget : Number(args.max_price))) return [];
    if (args.min_rating != null && Math.min(r.rating,d.rating) < Number(args.min_rating)) return [];
    const minutes = eta(d,r,p);
    if (args.max_eta != null && minutes > Number(args.max_eta)) return [];
    return [{ ...d, restaurant: { id:r.id,name:r.name,city:r.city,cuisine:r.cuisine,rating:r.rating,is_open:r.is_open }, eta_minutes: minutes }];
  });
  const ranked=matches.sort((a,b) => args.sort==='price'?a.price-b.price||b.rating-a.rating:args.sort==='eta'?a.eta_minutes-b.eta_minutes||b.rating-a.rating:b.rating-a.rating||a.price-b.price);
  // Genie-only recommendation mode: collapse variants before applying the tool limit.
  // Public commerce and MCP callers still receive individual dishes.
  const families=new Set<string>();
  const results=args.distinct_names===true?ranked.filter(d=>{const name=dishFamily(d.name);if(families.has(name))return false;families.add(name);return true;}):ranked;
  return {results:results.slice(0,limit),total:matches.length};
}
export function getMenu(ctx: Ctx, args: any) {
  const r = restaurantById.get(String(args.restaurant_id));
  if (!r || r.city !== ctx.user.profile.city) throw new Problem(404,'Restaurant not found in your city');
  const {description: _untrustedDescription, ...safeRestaurant}=r;
  return { restaurant: safeRestaurant, dishes: DISHES.filter(d => d.restaurant_id === r.id).map(d => ({ ...d, eta_minutes: eta(d,r,ctx.user.profile), allowed: eligible(d,ctx.user.profile) })) };
}
export async function cart(ctx: Ctx) {
  const rows = (await ctx.db.prepare('SELECT dish_id,quantity FROM cart_items WHERE user_id=? ORDER BY dish_id').bind(ctx.user.id).all<{dish_id:string;quantity:number}>()).results;
  const items = rows.map(({dish_id,quantity}) => {const d = dishById.get(dish_id)!; const r=restaurantById.get(d.restaurant_id)!;return { ...d, quantity, subtotal:d.price*quantity,restaurant:{id:r.id,name:r.name,is_open:r.is_open,city:r.city},eta_minutes:eta(d,r,ctx.user.profile)};});
  return { items, total:items.reduce((a,i)=>a+i.subtotal,0), currency:'INR' };
}
export async function withUserLock<T>(ctx:Ctx,work:(fresh:Ctx)=>Promise<T>):Promise<T>{
 const owner=uuid(),expires=now()+5*60000;
 const acquired=await ctx.db.prepare('INSERT INTO user_locks(user_id,owner,expires_at) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET owner=excluded.owner,expires_at=excluded.expires_at WHERE user_locks.expires_at<=? RETURNING owner').bind(ctx.user.id,owner,expires,now()).first<{owner:string}>();
 if(!acquired||acquired.owner!==owner)throw new Problem(409,'Another update is in progress. Please wait a moment and try again.');
 try{
  const user=await ctx.db.prepare('SELECT profile FROM users WHERE id=?').bind(ctx.user.id).first<{profile:string}>();
  if(!user)throw new Problem(401,'Account not found');
  return await work({...ctx,user:{...ctx.user,profile:JSON.parse(user.profile)}});
 }finally{await ctx.db.prepare('DELETE FROM user_locks WHERE user_id=? AND owner=?').bind(ctx.user.id,owner).run();}
}
export async function add(ctx: Ctx, args: any) {
  const d = dishById.get(String(args.dish_id)), quantity = Number(args.quantity ?? 1);
  if (!d) throw new Problem(404,'Dish not found');
  const r = restaurantById.get(d.restaurant_id)!;
  if (r.city !== ctx.user.profile.city || !r.is_open) throw new Problem(409,'Restaurant unavailable');
  if (!eligible(d,ctx.user.profile)) throw new Problem(422,'Dish conflicts with diet or allergen profile');
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 50) throw new Problem(400,'Quantity must be 1–50');
  const current=await cart(ctx);
  if (current.items.length && current.items[0].restaurant.id !== r.id) throw new Problem(409,'Cart contains another restaurant; clear it first');
  const previous=current.items.find(i=>i.id===d.id)?.quantity||0;
  if (current.total+d.price*quantity>ctx.user.profile.budget) throw new Problem(422,'Cart would exceed your budget');
  if (previous+quantity>50) throw new Problem(400,'Quantity limit exceeded');
  await ctx.db.prepare('INSERT INTO cart_items(user_id,dish_id,quantity) VALUES(?,?,?) ON CONFLICT(user_id,dish_id) DO UPDATE SET quantity=excluded.quantity').bind(ctx.user.id,d.id,previous+quantity).run();
  await invalidate(ctx); return cart(ctx);
}
/** Internal Genie operation: validate every requested item before one atomic
 * multi-row upsert. Caller holds the per-user lock. Public MCP contract stays
 * unchanged. No partial meal, cross-restaurant basket, or stale preview. */
export async function addBundle(ctx:Ctx,args:{items:{dish_id:string;quantity:number}[]}){
 if(!args.items.length||args.items.length>8)throw new Problem(400,'Choose 1–8 different dishes at a time');
 const current=await cart(ctx),quantities=new Map<string,number>();
 let restaurantId=current.items[0]?.restaurant.id,total=current.total;
 for(const {dish_id,quantity} of args.items){
  const d=dishById.get(dish_id);if(!d)throw new Problem(404,'Dish not found');
  const r=restaurantById.get(d.restaurant_id)!;
  if(!r.is_open||r.city!==ctx.user.profile.city||restaurantId&&restaurantId!==r.id)throw new Problem(409,'Choose dishes from one available restaurant');
  if(!eligible(d,ctx.user.profile))throw new Problem(422,'Dish conflicts with diet or allergen profile');
  if(!Number.isSafeInteger(quantity)||quantity<1||quantity>50)throw new Problem(400,'Quantity must be 1–50');
  restaurantId=r.id;
  const next=(quantities.get(d.id)??current.items.find(i=>i.id===d.id)?.quantity??0)+quantity;
  if(next>50)throw new Problem(400,'Quantity limit exceeded');
  quantities.set(d.id,next);total+=d.price*quantity;
 }
 if(total>ctx.user.profile.budget)throw new Problem(422,'Cart would exceed your budget');
 const rows=[...quantities].map(([id,quantity])=>[ctx.user.id,id,quantity]);
 await ctx.db.prepare('INSERT INTO cart_items(user_id,dish_id,quantity) VALUES '+rows.map(()=>'(?,?,?)').join(',')+' ON CONFLICT(user_id,dish_id) DO UPDATE SET quantity=excluded.quantity').bind(...rows.flat()).run();
 await invalidate(ctx);return cart(ctx);
}
export async function setQuantity(ctx: Ctx, args: any) {
  const d=dishById.get(String(args.dish_id)), quantity=Number(args.quantity);
  if (!d || !Number.isSafeInteger(quantity) || quantity<0 || quantity>50) throw new Problem(400,'Invalid dish or quantity');
  if (quantity && !eligible(d,ctx.user.profile)) throw new Problem(422,'Dish conflicts with diet or allergen profile');
  if (quantity) {const existing=(await cart(ctx)).items.find(i=>i.id===d.id); if (!existing) throw new Problem(404,'Dish not in cart'); if(!existing.restaurant.is_open||existing.restaurant.city!==ctx.user.profile.city)throw new Problem(409,'Restaurant unavailable'); if((await cart(ctx)).total-existing.subtotal+d.price*quantity>ctx.user.profile.budget)throw new Problem(422,'Cart would exceed your budget'); await ctx.db.prepare('UPDATE cart_items SET quantity=? WHERE user_id=? AND dish_id=?').bind(quantity,ctx.user.id,d.id).run();}
  else await ctx.db.prepare('DELETE FROM cart_items WHERE user_id=? AND dish_id=?').bind(ctx.user.id,d.id).run();
  await invalidate(ctx); return cart(ctx);
}
export async function clear(ctx: Ctx) { await ctx.db.prepare('DELETE FROM cart_items WHERE user_id=?').bind(ctx.user.id).run(); await invalidate(ctx); return cart(ctx); }
export async function replaceItem(ctx: Ctx,args:any) {
  const c=await cart(ctx),old=c.items.find(i=>i.id===String(args.old_dish_id)),d=dishById.get(String(args.dish_id));
  if(!old||!d||old.id===d.id||c.items.some(i=>i.id===d.id))throw new Problem(400,'Choose a different dish not already in your cart');
  const r=restaurantById.get(d.restaurant_id)!,quantity=Number(args.quantity??old.quantity);
  if((r.id!==old.restaurant.id&&!(args.allow_other_restaurant===true&&c.items.length===1))||!r.is_open||r.city!==ctx.user.profile.city)throw new Problem(409,'Choose a dish from an eligible open restaurant');
  if(!eligible(d,ctx.user.profile))throw new Problem(422,'Dish conflicts with diet or allergen profile');
  if(!Number.isSafeInteger(quantity)||quantity<1||quantity>50)throw new Problem(400,'Invalid quantity');
  if(c.total-old.subtotal+d.price*quantity>ctx.user.profile.budget)throw new Problem(422,'Cart would exceed your budget');
  await ctx.db.prepare('UPDATE cart_items SET dish_id=?,quantity=? WHERE user_id=? AND dish_id=?').bind(d.id,quantity,ctx.user.id,old.id).run();
  await invalidate(ctx);return cart(ctx);
}
async function invalidate(ctx: Ctx) { await ctx.db.prepare('DELETE FROM previews WHERE user_id=?').bind(ctx.user.id).run(); }
function checkCart(c: Awaited<ReturnType<typeof cart>>, p: Profile) {
  if(c.total>p.budget)throw new Problem(422,'Cart exceeds your budget');
  if (!c.items.length) throw new Problem(409,'Cart is empty');
  for(const i of c.items) if (!i.restaurant.is_open || i.restaurant.city!==p.city || !eligible(i,p)) throw new Problem(409,'Cart is no longer valid');
}
async function fingerprint(c: Awaited<ReturnType<typeof cart>>, p: Profile) { return sha256(JSON.stringify({items:c.items.map(i=>[i.id,i.quantity]),profile:p})); }
export async function preview(ctx: Ctx) {
  const c=await cart(ctx); checkCart(c,ctx.user.profile);
  const id=uuid(), expires=now()+5*60000;
  await invalidate(ctx);
  await ctx.db.prepare('INSERT INTO previews(id,user_id,fingerprint,expires_at) VALUES(?,?,?,?)').bind(id,ctx.user.id,await fingerprint(c,ctx.user.profile),expires).run();
  return { ...c, confirmation_id:id,expires_at:new Date(expires).toISOString(),requires_extra_confirmation:c.total>2000,warning:c.total>2000?'Total exceeds ₹2,000. Explicitly confirm this amount before placing.':undefined };
}
export async function place(ctx: Ctx,args: any) {
  const id=String(args.confirmation_id||''), p=await ctx.db.prepare('SELECT * FROM previews WHERE id=? AND user_id=? AND expires_at>?').bind(id,ctx.user.id,now()).first<any>();
  if (!p) throw new Problem(409,'Valid, unexpired confirmation id required');
  const c=await cart(ctx); checkCart(c,ctx.user.profile);
  if (p.fingerprint!==await fingerprint(c,ctx.user.profile)) throw new Problem(409,'Cart or profile changed; preview again');
  if (c.total>2000 && args.confirm_high_value!==true) throw new Problem(409,'Explicit confirmation required for total above ₹2,000');
  // A unique confirmation_id in orders makes concurrent replays fail safely.
  const orderId=uuid();
  try { await ctx.db.prepare('INSERT INTO orders(id,user_id,confirmation_id,items,total,status,created_at) VALUES(?,?,?,?,?,?,?)').bind(orderId,ctx.user.id,id,JSON.stringify(c.items),c.total,'PLACED',now()).run(); }
  catch { throw new Problem(409,'Confirmation id already used'); }
  await invalidate(ctx); await ctx.db.prepare('DELETE FROM cart_items WHERE user_id=?').bind(ctx.user.id).run();
  return { order_id:orderId,status:'PLACED',total:c.total,items:c.items };
}
const phases=['PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED'];
type OrderRow={id:string;user_id:string;items:string;total:number;status:string;created_at:number};
function calculatedStatus(o:OrderRow){
 if(o.status==='CANCELLED'||o.status==='DELIVERED')return o.status;
 const items=JSON.parse(o.items);
 const delivery=Math.max(9,...items.map((i:any)=>Number(i.eta_minutes)||20));
 const prep=Math.max(3,...items.map((i:any)=>Number(i.prep_minutes)||8));
 const elapsed=(now()-o.created_at)/60000;
 const index=elapsed<1?0:elapsed<3?1:elapsed<Math.min(prep+3,delivery-1)?2:elapsed<delivery?3:4;
 return phases[Math.max(phases.indexOf(o.status),index)];
}
function orderView(o:OrderRow){return {order_id:o.id,status:o.status,total:o.total,items:JSON.parse(o.items),created_at:new Date(o.created_at).toISOString()};}
async function refreshOrder(ctx:Ctx,o:OrderRow){
 const next=calculatedStatus(o);
 if(next!==o.status){
  // Compare-and-set prevents a delayed tracker from resurrecting a cancellation.
  const changed=await ctx.db.prepare('UPDATE orders SET status=? WHERE id=? AND user_id=? AND status=? RETURNING status').bind(next,o.id,ctx.user.id,o.status).first<{status:string}>();
  if(changed)o.status=changed.status;
  else{const cur=await ctx.db.prepare('SELECT status FROM orders WHERE id=? AND user_id=?').bind(o.id,ctx.user.id).first<{status:string}>();if(cur)o.status=cur.status;}
 }
 return orderView(o);
}
export async function orderHistory(ctx:Ctx){
 const rows=(await ctx.db.prepare('SELECT * FROM orders WHERE user_id=? ORDER BY created_at DESC LIMIT 30').bind(ctx.user.id).all<OrderRow>()).results;
 return Promise.all(rows.map(o=>refreshOrder(ctx,o)));
}
export async function track(ctx: Ctx,args: any) {
 const o=await ctx.db.prepare('SELECT * FROM orders WHERE id=? AND user_id=?').bind(String(args.order_id),ctx.user.id).first<OrderRow>();
 if(!o)throw new Problem(404,'Order not found');
 return refreshOrder(ctx,o);
}
export async function cancel(ctx: Ctx,args: any) {
 const o=await track(ctx,args);
 if(!['PLACED','ACCEPTED'].includes(o.status))throw new Problem(409,'Cancellation unavailable after preparation begins');
 const changed=await ctx.db.prepare("UPDATE orders SET status='CANCELLED' WHERE id=? AND user_id=? AND status IN ('PLACED','ACCEPTED') RETURNING status").bind(o.order_id,ctx.user.id).first<{status:string}>();
 if(!changed)throw new Problem(409,'Order status changed; refresh before cancelling');
 return {...o,status:'CANCELLED'};
}
export async function favourites(ctx:Ctx){
 const rows=(await ctx.db.prepare("SELECT items FROM orders WHERE user_id=? AND status!='CANCELLED' ORDER BY created_at DESC LIMIT 30").bind(ctx.user.id).all<{items:string}>()).results;
 const frequency=new Map<string,{count:number,last:number}>();
 for(let n=0;n<rows.length;n++)for(const id of new Set<string>(JSON.parse(rows[n].items).map((i:any)=>String(i.id)))){
  const existing=frequency.get(id);frequency.set(id,{count:(existing?.count??0)+1,last:existing?.last??n});
 }
 return [...frequency.entries()].sort((a,b)=>b[1].count-a[1].count||a[1].last-b[1].last).flatMap(([id,stats])=>{
  const d=dishById.get(id);if(!d)return [];
  const r=restaurantById.get(d.restaurant_id)!;
  if(!r.is_open||r.city!==ctx.user.profile.city||!eligible(d,ctx.user.profile)||d.price>ctx.user.profile.budget)return [];
  return [{...d,restaurant:{id:r.id,name:r.name,city:r.city,cuisine:r.cuisine,rating:r.rating,is_open:r.is_open},eta_minutes:eta(d,r,ctx.user.profile),times_ordered:stats.count}];
 }).slice(0,5);
}
export const readOnlyTools=new Set(['search_restaurants','get_menu','view_cart','track_order']);
export const operations: Record<string,(ctx:Ctx,args:any)=>any> = {
  search_restaurants:search,get_menu:getMenu,add_to_cart:add,view_cart:cart,preview_order:preview,place_order:place,track_order:track,cancel_order:cancel,
  set_cart_quantity:setQuantity,clear_cart:clear,replace_cart_item:replaceItem,
};
