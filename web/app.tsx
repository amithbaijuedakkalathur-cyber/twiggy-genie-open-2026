import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import hero from './assets/hero.webp';
import cuisinePhotos from './assets/cuisines.webp';
import mealPhotos from './assets/meals.webp';
import breakfastPhotos from './assets/breakfast.webp';
import savoryPhotos from './assets/savory.webp';
import specialsPhotos from './assets/specials.webp';
import classicsPhotos from './assets/classics.webp';
import {dishPhotoKey,type PhotoSheet} from './food-photos';
const photoSheets:Record<PhotoSheet,string>={breakfast:breakfastPhotos,savory:savoryPhotos,specials:specialsPhotos,classics:classicsPhotos,cuisines:cuisinePhotos,meals:mealPhotos};
import './style.css';
import { readEvents } from './events';
import {chatLanguages,languageNames,type ChatLanguage,type Language} from '../src/languages';
import {useVoice,speakReply} from './voice';
import {dishDietLabel, remainingConfirmationSeconds, formatCountdown, orderSteps, orderStatusLabel, orderDate, recommendationCopy} from './ui';
import type { Profile } from '../src/core';
import type { Recommendation } from '../src/agent';

type City = string;
type Restaurant = { id:string; name:string; city:string; cuisine:string; rating:number; is_open:boolean };
type Dish = {id:string;name:string;veg_type:string;jain_friendly:boolean;allergens:string[];spice_level:number;price:number;rating:number;eta_minutes:number;restaurant?:Restaurant;allowed?:boolean};
type CartItem = Dish & {quantity:number;subtotal:number;restaurant:Restaurant};
type Cart = {items:CartItem[];total:number};
type Order = {order_id:string;status:string;total:number;items:CartItem[];created_at?:string|number};
type Me = {email:string|null;profile:Profile};
type Page = 'Discover'|'Genie'|'Cart'|'Orders'|'Profile';
type ToolCall = {name:string;input:unknown};
type Message = {role:'user'|'genie';text:string;trace?:ToolCall[];statusUpdate?:boolean;options?:Recommendation[];language?:Language;translation?:string};
type Preview = Cart & {confirmation_id:string;requires_extra_confirmation:boolean;expires_at:string};
const cities=['Bengaluru','Mumbai','Delhi','Hyderabad','Chennai','Pune'];
const diets={veg:'Vegetarian',nonveg:'Non-vegetarian',jain:'Jain',eggetarian:'Eggetarian'};
const initialProfile:Profile={city:'Bengaluru',diet:'veg',allergens:[],budget:500,address:''};
const emptyCart:Cart={items:[],total:0};
const money=(n:number)=>'₹'+n.toLocaleString('en-IN');
type IconName=Page|'Search'|'Pin'|'Arrow'|'Close'|'Check'|'Clock'|'Star'|'Mic'|'Send'|'Chevron'|'Shield'|'Refresh'|'Logout'|'Back'|'Plus'|'Minus'|'Speaker';
const iconPaths:Record<IconName,React.ReactNode>={
 Discover:<><path d="M3 10 12 3l9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z"/><path d="M9 21v-7h6v7"/></>,
 Genie:<><path d="M12 2v20M2 12h20M5 5l14 14M19 5 5 19"/></>,
 Cart:<><path d="M4 8h16l-1.5 13h-13L4 8Z"/><path d="M8 9V6a4 4 0 0 1 8 0v3"/></>,
 Orders:<><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/></>,
 Profile:<><circle cx="12" cy="8" r="3.5"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></>,
 Search:<><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></>,
 Pin:<><path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>,
 Arrow:<path d="M4 12h15m-6-6 6 6-6 6"/>,
 Close:<path d="m6 6 12 12M18 6 6 18"/>,
 Check:<path d="m5 12 4 4L19 6"/>,
 Clock:<><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></>,
 Star:<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z"/>,
 Mic:<><rect x="9" y="2" width="6" height="14" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8"/></>,
 Send:<path d="m12 4 7 7M12 4 5 11m7-7v16"/>,
 Chevron:<path d="m6 9 6 6 6-6"/>,
 Shield:<><path d="m12 2 8 3v7c0 5-8 10-8 10S4 17 4 12V5Z"/><path d="m8 12 3 3 5-5"/></>,
 Refresh:<><path d="M20 11a8 8 0 1 0-2 6M20 4v7h-7"/></>,
 Logout:<><path d="M10 3H4v18h6M10 12h11m-4-4 4 4-4 4"/></>,
 Back:<path d="M20 12H5m6-6-6 6 6 6"/>,Plus:<path d="M12 5v14M5 12h14"/>,Minus:<path d="M5 12h14"/>,
 Speaker:<><path d="M3 9h4l5-4v14l-5-4H3ZM16 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/></>
};
function Icon({name,size=20}:{name:IconName;size?:number}){return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">{iconPaths[name]}</svg>}
function Modal({label,onClose,busy=false,children}:{label:string;onClose:()=>void;busy?:boolean;children:React.ReactNode}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const el=ref.current;if(el&&!el.open)el.showModal();return()=>{if(el?.open)el.close()}},[]);
 return <dialog ref={ref} className="modal" aria-label={label} onCancel={e=>{e.preventDefault();if(!busy)onClose()}}>{children}</dialog>;
}
const prompts=['What’s available under ₹200?','Something spicy under ₹300','Dinner in 30 minutes'];
const cuisines=['South Indian','North Indian','Chinese','Biryani','Street Food','Desserts','Healthy','Seafood'];
const isActive=(o:Order)=>!['DELIVERED','CANCELLED'].includes(o.status);
const statusCopy:Record<string,string>={PLACED:'Your order is confirmed.',ACCEPTED:'The restaurant has accepted your order.',PREPARING:'The kitchen is preparing your food.',OUT_FOR_DELIVERY:'Your order is out for delivery!',DELIVERED:'Your order has been delivered. Enjoy your meal!',CANCELLED:'Your order was cancelled.'};
const toolLabels:Record<string,string>={search_restaurants:'Finding suitable dishes',get_menu:'Checking the menu',view_cart:'Checking your cart',add_to_cart:'Adding your dish',add_cart_bundle:'Adding your selected dishes together',set_cart_quantity:'Updating quantity',replace_cart_item:'Finding a replacement',preview_order:'Preparing your order preview',place_order:'Confirming your order',track_order:'Checking order status',cancel_order:'Cancelling the order',clear_cart:'Clearing your cart'};

const demoRestaurant:Restaurant={id:'R085',name:'Sweet Corner 85',city:'Bengaluru',cuisine:'South Indian',rating:4.5,is_open:true};
const exampleDishes:Dish[]=[{id:'D2114',name:'Mysore Masala Dosa (Regular)',veg_type:'veg',jain_friendly:false,allergens:[],spice_level:4,price:272,rating:4.7,eta_minutes:24,restaurant:demoRestaurant},{id:'D0061',name:'Vegetable Pulao',veg_type:'veg',jain_friendly:false,allergens:[],spice_level:2,price:189,rating:4.4,eta_minutes:29,restaurant:{...demoRestaurant,id:'sample-2',name:'The Spice Table',cuisine:'North Indian'}},{id:'D0062',name:'Paneer Tikka',veg_type:'veg',jain_friendly:false,allergens:['dairy'],spice_level:3,price:249,rating:4.6,eta_minutes:31,restaurant:{...demoRestaurant,id:'sample-3',name:'Tandoor House',cuisine:'North Indian'}}];

function tileFor(name:string,vegType?:string,cuisine?:string):[string,number]{
 const n=name.toLowerCase();const c=(cuisine??name).toLowerCase();
 if(/dosa|idli|uttapam|upma/.test(n))return [cuisinePhotos,0];
 if(vegType==='egg'||/\begg\b/.test(n))return [mealPhotos,2];
 if(/biryani/.test(n))return vegType==='veg'?[cuisinePhotos,4]:[mealPhotos,0];
 if(/fish|prawn|shrimp|seafood/.test(n)&&vegType!=='veg')return [mealPhotos,3];
 if(vegType==='nonveg'||/chicken|mutton|rogan josh/.test(n))return [mealPhotos,1];
 if(/paneer tikka|tandoori paneer/.test(n))return [mealPhotos,5];
 if(/jamun|brownie|custard|rasmalai|chikki|dessert|sweet/.test(n))return [cuisinePhotos,3];
 if(/samosa|pakora|kachori|snack/.test(n))return [mealPhotos,4];
 if(/noodle|manchurian|chinese|fried rice/.test(n))return [cuisinePhotos,2];
 if(/salad|healthy|pulao|khichdi|grain/.test(n))return [cuisinePhotos,4];
 if(/chaat|street food/.test(n))return [cuisinePhotos,5];
 if(/south indian/.test(c))return [cuisinePhotos,0];
 if(/chinese/.test(c))return [cuisinePhotos,2];
 if(/biryani/.test(c))return vegType==='veg'?[cuisinePhotos,4]:[mealPhotos,0];
 if(/street food/.test(c))return [cuisinePhotos,5];
 if(/dessert/.test(c))return [cuisinePhotos,3];
 if(/healthy/.test(c))return [cuisinePhotos,4];
 if(/seafood/.test(c)&&vegType!=='veg')return [mealPhotos,3];
 return [cuisinePhotos,1];
}
function FoodPhoto({name,vegType,cuisine,className=''}:{name:string;vegType?:string;cuisine?:string;className?:string}){
 const exact=dishPhotoKey(name);
 const [sheet,tile]=exact?[photoSheets[exact.sheet],exact.tile]:tileFor(name,vegType,cuisine);
 const cols=exact?.columns??3,rows=exact?.rows??2;
 return <div aria-hidden="true" title="Illustrative food photography; check menu details for ingredients" className={'food-photo '+className}><div style={{backgroundImage:`url(${sheet})`,backgroundSize:`${cols*100}% ${rows*100}%`,backgroundPosition:`${(tile%cols)*100/(cols-1)}% ${Math.floor(tile/cols)*100/(rows-1)}%`}}/></div>;
}
function DishCard({dish,onAdd,disabled,showRating=true,quantity=0}:{dish:Dish;onAdd:()=>void;disabled:boolean;showRating?:boolean;quantity?:number}){
 return <article className="dish-card"><div className="dish-visual"><FoodPhoto name={dish.name} vegType={dish.veg_type} cuisine={dish.restaurant?.cuisine}/>{showRating&&<span className="rating-pill"><Icon name="Star" size={13}/>{dish.rating.toFixed(1)}</span>}</div><div className="dish-body"><DishTags dish={dish}/><h3>{dish.name}</h3><p className="dish-restaurant">{dish.restaurant?.name}</p><div className="dish-meta"><span><Icon name="Clock" size={15}/> {dish.eta_minutes} min</span><small>{dish.allergens.length?'Contains '+dish.allergens.join(', '):'No listed allergens'}</small></div><div className="dish-bottom"><strong>{money(dish.price)}</strong><button className="add" disabled={disabled} onClick={onAdd} aria-label={dish.allowed===false?dish.name+' does not match your preferences':'Add '+dish.name+' to cart'}>{dish.allowed===false?'Not eligible':quantity>0?<>{quantity} in cart <Icon name="Plus" size={15}/></>:<>Add <Icon name="Plus" size={16}/></>}</button></div></div></article>;
}
function RecommendationCards({options,select,disabled}:{options:Recommendation[];select?:(index:number)=>void;disabled:boolean}){
 return <div className="recommendation-list">{options.map((d,i)=><article className="recommendation-card" key={d.id}><FoodPhoto name={d.name} vegType={d.veg_type}/><div className="recommendation-body"><div className="recommendation-kicker"><span className={'diet-label '+d.veg_type}>{dishDietLabel(d.veg_type)}</span>{d.quantity>1&&<small>Qty {d.quantity}</small>}</div><strong>{d.name}</strong><small>{d.restaurant}</small><div className="recommendation-meta"><b>{money(d.price*d.quantity)}</b><span><Icon name="Clock" size={14}/> {d.eta_minutes} min</span></div></div>{select&&<button disabled={disabled} className="add" onClick={()=>select(i)} aria-label={`Choose ${d.name}`}>{d.action==='replace'?'Replace':'Choose'} <Icon name="Arrow" size={14}/></button>}</article>)}</div>;
}
function ActivityPanel({trace,busy}:{trace:ToolCall[];busy:boolean}){
 return <section className="activity-panel"><div className="activity-heading"><div className="activity-icon"><Icon name="Genie"/></div><div><h3>Genie activity</h3><p aria-live="polite">{busy?(trace.length?toolLabels[trace.at(-1)!.name]??trace.at(-1)!.name:'Working on your request'):trace.length?'Latest request completed':'Actions will appear here'}</p></div><span className={busy?'activity-dot running':'activity-dot'}/></div>{trace.length>0&&<details><summary>{busy?'Live tool calls':`${trace.length} ${trace.length===1?'action':'actions'} completed`}<span>View details</span></summary><ol className="activity-list">{trace.map((t,i)=><li key={i}><span className="activity-check">{busy&&i===trace.length-1?'…':<Icon name="Check" size={13}/>}</span><div><strong>{toolLabels[t.name]??t.name}</strong><code>{t.name}</code></div></li>)}</ol></details>}</section>;
}
function Splash({visible}:{visible:boolean}){return visible?<div className="splash" aria-hidden="true"><div className="splash-orbit"/><div className="splash-brand"><span className="splash-mark">t.</span><span>twiggy<span className="brand-accent">.</span></span></div><div className="splash-line"/><small>Food, your way.</small></div>:null;}
function ProfileFields({profile,onChange}:{profile:Profile;onChange:(p:Profile)=>void}) {
 const set=(key:keyof Profile,value:unknown)=>onChange({...profile,[key]:value});
 return <div className="fields"><label>City<select value={profile.city} onChange={e=>set('city',e.target.value)}>{cities.map(c=><option key={c}>{c}</option>)}</select></label><label>Diet<select value={profile.diet} onChange={e=>set('diet',e.target.value)}>{Object.entries(diets).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></label><label className="wide">Delivery address<input value={profile.address||''} autoComplete="street-address" placeholder="Street, building, landmark" onChange={e=>set('address',e.target.value)}/></label><label>Default budget (₹)<input type="number" min="1" required value={profile.budget||''} onChange={e=>set('budget',Number(e.target.value))}/></label><label>Allergens<input value={profile.allergens.join(',')} placeholder="e.g. peanut, dairy" onChange={e=>set('allergens',e.target.value.split(','))}/><small>Separate allergens with commas.</small></label></div>;
}
function DishTags({dish}:{dish:Dish}){return <div className="tags"><span className={'diet-label '+dish.veg_type}>{dishDietLabel(dish.veg_type)}</span>{dish.jain_friendly&&<span>Jain</span>}<span>{dish.spice_level>=4?'Spicy':dish.spice_level<=2?'Mild':'Medium'}</span></div>}
function CartPanel({cart,onEdit,onReview,onBrowse,disabled,budget}:{cart:Cart;onEdit:(i:CartItem,q:number)=>void;onReview:()=>void;onBrowse:()=>void;disabled:boolean;budget?:number}){
 const count=cart.items.reduce((n,i)=>n+i.quantity,0);
 return <section className="cartpanel"><div className="section-head"><div><h2>Your cart</h2><p>{count} {count===1?'item':'items'}{cart.items.length?' · '+cart.items[0].restaurant.name:''}</p></div><span className="cart-icon"><Icon name="Cart" size={24}/></span></div>{cart.items.length?<><div className="cart-items">{cart.items.map(i=><div className="cart-item" key={i.id}><FoodPhoto name={i.name} vegType={i.veg_type} className="cart-thumb"/><div className="cart-item-copy"><strong>{i.name}</strong><small>{money(i.price)} each</small><span>{money(i.subtotal)}</span></div><div className="stepper"><button aria-label={`Remove one ${i.name}`} disabled={disabled} onClick={()=>onEdit(i,i.quantity-1)}><Icon name="Minus" size={15}/></button><b aria-label="Quantity">{i.quantity}</b><button aria-label={`Add one ${i.name}`} disabled={disabled||i.quantity>=50} onClick={()=>onEdit(i,i.quantity+1)}><Icon name="Plus" size={15}/></button></div></div>)}</div>{budget!=null&&<div className="budget-line"><span>{cart.total>budget?'Over your saved budget':'Saved budget'}</span><b>{money(budget)}</b></div>}<div className="cart-total"><span>Total</span><b>{money(cart.total)}</b></div><button className="primary full" onClick={onReview} disabled={disabled}>Review order <Icon name="Arrow"/></button><p className="fine"><Icon name="Shield" size={15}/> Nothing is placed without your confirmation.</p></>:<div className="empty"><div className="empty-food"><FoodPhoto name="South Indian"/></div><strong>Your cart is empty</strong><p>Choose a meal or let Genie find one for you.</p><button className="secondary" onClick={onBrowse}>Browse food <Icon name="Arrow" size={16}/></button></div>}</section>
}
function OrderTimeline({status}:{status:string}){
 if(status==='CANCELLED')return <div className="cancelled-notice">This order was cancelled.</div>;
 const current=orderSteps.findIndex(s=>s.key===status);
 return <ol className="timeline" aria-label="Order progress">{orderSteps.map((step,i)=><li key={step.key} className={i<current?'complete':i===current?'current':''} aria-current={i===current?'step':undefined}><span className="timeline-point">{i<current?<Icon name="Check" size={15}/>:i+1}</span><small>{step.label}</small></li>)}</ol>;
}
function ConfirmOrder({preview,highConfirm,setHighConfirm,onClose,onPlace,onRefresh,busy,error,address}:{preview:Preview;highConfirm:boolean;setHighConfirm:(value:boolean)=>void;onClose:()=>void;onPlace:()=>void;onRefresh:()=>void;busy:boolean;error:string;address:string}){
 const [now,setNow]=useState(Date.now);
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer)},[]);
 const remaining=remainingConfirmationSeconds(preview.expires_at,now);
 const expired=remaining===0;
 return <Modal label="Confirm order" onClose={onClose} busy={busy}><div className="section-head"><div><h2>Confirm your order</h2><p>Check the items and total before placing it.</p></div><button className="close" aria-label="Close" disabled={busy} onClick={onClose}><Icon name="Close"/></button></div><div className="confirmation-address"><Icon name="Pin"/><div><strong>Delivering to</strong><p>{address}</p></div></div><div className="confirmation-items">{preview.items.map(i=><div className="cart-item" key={i.id}><span>{i.quantity} × {i.name}</span><strong>{money(i.subtotal)}</strong></div>)}</div><div className="cart-total"><b>Total</b><b>{money(preview.total)}</b></div>{preview.requires_extra_confirmation&&<label className="check"><input type="checkbox" checked={highConfirm} onChange={e=>setHighConfirm(e.target.checked)}/>I explicitly confirm the total of {money(preview.total)}.</label>}<div className="confirmation-note"><Icon name="Clock" size={17}/>{expired?'Preview expired. Review your order again.':remaining===null?'Design preview only':`Confirm within ${formatCountdown(remaining)}.`}</div><p className="fine">Simulated order. No real payment.</p>{error&&<p role="alert" className="notice">{error}</p>}{expired?<button className="primary full" disabled={busy} onClick={onRefresh}>Refresh order preview</button>:<button className="primary full" disabled={busy||preview.requires_extra_confirmation&&!highConfirm} onClick={onPlace}>{busy?'Placing order…':'Place order · '+money(preview.total)}</button>}</Modal>;
}
function App(){
 const [token,setToken]=useState<string|null>(()=>__DESIGN_PREVIEW__?'preview':sessionStorage.getItem('twiggy_token'));
 const [me,setMe]=useState<Me|null>(__DESIGN_PREVIEW__?{email:'demo@example.com',profile:initialProfile}:null);
 const [page,setPage]=useState<Page>('Discover');
 const [splash,setSplash]=useState(()=>!__DESIGN_PREVIEW__&&!sessionStorage.getItem('twiggy_welcomed'));
 const nextPage=useRef<Page>('Discover');
 useEffect(()=>{if(!splash)return;const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;const timer=setTimeout(()=>{setSplash(false);sessionStorage.setItem('twiggy_welcomed','1')},reduced?50:850);return()=>clearTimeout(timer)},[splash]);
 const [profile,setProfile]=useState<Profile>(initialProfile);
 const [authMode,setAuthMode]=useState<'demo'|'signup'|'login'|null>(null);
 const [email,setEmail]=useState(''),[password,setPassword]=useState('');
 const [busy,setBusy]=useState(false),[chatBusy,setChatBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [initializing,setInitializing]=useState(()=>!!token&&!__DESIGN_PREVIEW__);
 const [sort,setSort]=useState<'rating'|'price'|'eta'>('rating'),[dishLimit,setDishLimit]=useState(12),[totalMatches,setTotalMatches]=useState(0);
 const [cancelTarget,setCancelTarget]=useState<Order|null>(null);
 const [showPassword,setShowPassword]=useState(false);
 useEffect(()=>{if(!notice)return;const timer=setTimeout(()=>setNotice(''),3500);return()=>clearTimeout(timer)},[notice]);
 const [cart,setCart]=useState<Cart>(emptyCart),[preview,setPreview]=useState<Preview|null>(null),[highConfirm,setHighConfirm]=useState(false);
 const [dishes,setDishes]=useState<Dish[]>(__DESIGN_PREVIEW__?exampleDishes:[]),[query,setQuery]=useState(''),[cuisine,setCuisine]=useState('');
 const [menu,setMenu]=useState<{restaurant:Restaurant;dishes:Dish[]}|null>(null);
 const [orders,setOrders]=useState<Order[]>([]),[messages,setMessages]=useState<Message[]>([]),[prompt,setPrompt]=useState(''),[trace,setTrace]=useState<ToolCall[]>([]);
 const [language,setLanguage]=useState<ChatLanguage>('auto'),[streamedReply,setStreamedReply]=useState(''),[speaking,setSpeaking]=useState<number|null>(null),[voiceNote,setVoiceNote]=useState('');
 const [voiceAlternatives,setVoiceAlternatives]=useState<string[]>([]);
 const voicePrefix=useRef('');
 const recentLanguage=messages.slice().reverse().find(m=>m.language)?.language??'en';
 const browserLanguage=language==='auto'?recentLanguage:language;
 const voice=useVoice({token,language,browserLanguage,enabled:page==='Genie'&&!__DESIGN_PREVIEW__,onTranscript:result=>{voicePrefix.current=prompt.trim();setPrompt((voicePrefix.current?voicePrefix.current+' '+result.text:result.text).slice(0,1000));setVoiceAlternatives(result.alternatives??[]);const name=({ml:'Malayalam',hi:'Hindi',en:'English',ta:'Tamil',te:'Telugu',kn:'Kannada',bn:'Bengali',mr:'Marathi',gu:'Gujarati',ur:'Urdu'} as Record<string,string>)[result.language??'']??result.language;setVoiceNote((name?(result.language_auto_detected?'Detected ':'Recognized using ')+name+'. ':'Voice message transcribed. ')+(result.language_confidence!=null&&result.language_confidence<.55?'Language detection is uncertain. Select the spoken language if needed. ':'')+(result.recognition_attempts&&result.recognition_attempts>1?'Recognition retried. ':'')+'Review or edit before sending.');},onError:message=>setVoiceNote(message)});
 useEffect(()=>{if(page!=='Genie'){if('speechSynthesis' in window)window.speechSynthesis.cancel();setSpeaking(null);setVoiceNote('');setVoiceAlternatives([]);}},[page]);
 useEffect(()=>()=>{if('speechSynthesis' in window)window.speechSynthesis.cancel();},[]);
 function listen(message:Message,index:number){if(speaking===index){window.speechSynthesis.cancel();setSpeaking(null);return;}setSpeaking(index);speakReply(message.text,message.language??(language==='auto'?'en':language),message=>setVoiceNote(message),()=>setSpeaking(null));}
 const chatEnd=useRef<HTMLDivElement>(null);
 const statuses=useRef(new Map<string,string>());
 const [favourites,setFavourites]=useState<Dish[]>([]);const usual=favourites.length>0;
 const [trackingError,setTrackingError]=useState(false);
 const active=orders.some(isActive);
 const mockCart=useRef<Cart>(emptyCart);
 const mockOrders=useRef<Order[]>([]);
 async function api<T>(path:string,body?:unknown,method='POST',override?:string|null):Promise<T>{
  if(__DESIGN_PREVIEW__){
   let result:unknown={};
   if(path==='/api/me')result={email:'demo@example.com',profile};
   else if(path==='/api/tools/view_cart')result=mockCart.current;
   else if(path==='/api/tools/search_restaurants')result={results:exampleDishes.filter(d=>d.name.toLowerCase().includes(String((body as any)?.query||'').toLowerCase()))};
   else if(path==='/api/tools/get_menu'){const r=exampleDishes.find(d=>d.restaurant?.id===(body as any).restaurant_id)?.restaurant||demoRestaurant;result={restaurant:r,dishes:exampleDishes.filter(d=>d.restaurant?.id===r.id).map(d=>({...d,allowed:true}))};}
   else if(path==='/api/tools/add_to_cart'||path==='/api/tools/set_cart_quantity'){const b=body as {dish_id:string;quantity:number};const existing=mockCart.current.items.find(i=>i.id===b.dish_id),dish=exampleDishes.find(d=>d.id===b.dish_id);if(!dish)throw Error('Dish unavailable in design preview');const qty=path.endsWith('add_to_cart')?(existing?.quantity||0)+b.quantity:b.quantity;const rows=mockCart.current.items.filter(i=>i.id!==b.dish_id);if(qty)rows.push({...dish,restaurant:dish.restaurant!,quantity:qty,subtotal:dish.price*qty});mockCart.current={items:rows,total:rows.reduce((n,i)=>n+i.subtotal,0)};result=mockCart.current;}
   else if(path==='/api/tools/preview_order')result={...mockCart.current,confirmation_id:'preview-only',requires_extra_confirmation:mockCart.current.total>2000,expires_at:'Design preview'};
   else if(path==='/api/tools/place_order'){const o:Order={order_id:'DESIGN-DEMO',status:'PLACED',items:mockCart.current.items,total:mockCart.current.total};mockOrders.current=[o,...mockOrders.current];mockCart.current=emptyCart;result=o;}
   else if(path==='/api/orders')result={orders:mockOrders.current};
   else if(path==='/api/preferences')result={favourites:[]};
   else if(path==='/api/chat/history')result={history:[]};
   else if(path==='/api/profile')result={profile:body};
   else if(path==='/api/chat')result={reply:'This is an interactive design preview. Live ordering and assistant responses are not active in this preview.',cart:mockCart.current,tool_calls:[]};
   else if(path.includes('/auth/')||path==='/api/eval/token')result={token:'preview'};
   return result as T;
  }
  const t=override===undefined?token:override;
  const res=await fetch(path,{method,headers:{'Content-Type':'application/json',...(t?{Authorization:`Bearer ${t}`}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const data=await res.json();if(!res.ok)throw Object.assign(Error(data.error||'Request failed'),{status:res.status});return data as T;
 }
 const busyRef=useRef(false);
 async function run(action:()=>Promise<void>){if(busyRef.current)return;busyRef.current=true;setError('');setBusy(true);try{await action()}catch(e){setError(String((e as Error).message||e))}finally{busyRef.current=false;setBusy(false)}}
 async function loadCart(t?:string){setCart(await api<Cart>('/api/tools/view_cart',{},'POST',t))}
 async function loadDishes(q=query,c=cuisine,t?:string,order=sort){const r=await api<{results:Dish[];total?:number}>('/api/tools/search_restaurants',{query:q.trim(),cuisine:c||undefined,sort:order,limit:50},'POST',t);setDishes(r.results);setTotalMatches(r.total??r.results.length);setDishLimit(12);setMenu(null)}
 function applyOrders(next:Order[],announce=page==='Genie'){
  const updates:Message[]=[];
  for(const o of next){const old=statuses.current.get(o.order_id);if(old&&old!==o.status)updates.push({role:'genie',text:(statusCopy[o.status]??o.status.replaceAll('_',' '))+' · '+(o.items[0]?.restaurant.name??'Twiggy'),statusUpdate:true});statuses.current.set(o.order_id,o.status);}
  setOrders(next);if(updates.length){if(announce)setMessages(prev=>[...prev,...updates]);else setNotice(updates.at(-1)!.text);}
 }
 async function loadOrders(){const r=await api<{orders:Order[]}>('/api/orders',undefined,'GET');applyOrders(r.orders);}
 async function loadPreferences(){const r=await api<{favourites:Dish[]}>('/api/preferences',undefined,'GET');setFavourites(r.favourites);}
 async function loadHistory(){const r=await api<{history:{role:'user'|'assistant';content:string;options?:Recommendation[];language?:Language;translation?:string}[]}>('/api/chat/history',undefined,'GET');setMessages(r.history.map(h=>({role:h.role==='user'?'user':'genie',text:h.content,options:h.options,language:h.language,translation:h.translation})))}
 useEffect(()=>{if(!token||__DESIGN_PREVIEW__)return;let stale=false;void (async()=>{try{
  setInitializing(true);const u=await api<Me>('/api/me',undefined,'GET');if(stale)return;
  setMe(u);setProfile(u.profile);
  await Promise.all([loadCart(),loadDishes(),loadOrders(),loadPreferences(),loadHistory()]);
 }catch(e){if(!stale){if((e as {status?:number}).status===401){sessionStorage.removeItem('twiggy_token');setToken(null);setMe(null);}else setError('Could not load all account data. '+((e as Error).message||'Please refresh and try again.'));}}finally{if(!stale)setInitializing(false)}})();return()=>{stale=true};},[token]);
 useEffect(()=>{if((page==='Orders'||page==='Genie')&&me)void loadOrders().catch(e=>setError(String(e.message)));},[page,me]);
 useEffect(()=>{
  if(__DESIGN_PREVIEW__||!token||!active)return;
  const abort=new AbortController();
  void (async()=>{
   while(!abort.signal.aborted){
    let hasActive=true;
    try{
     const response=await fetch('/api/orders/stream',{headers:{Authorization:`Bearer ${token}`,Accept:'text/event-stream'},signal:abort.signal});
     if(response.status===401)return;
     await readEvents(response,(type,data)=>{if(type==='orders'&&!abort.signal.aborted){hasActive=(data.orders as Order[]).some(isActive);applyOrders(data.orders);setTrackingError(false);}},abort.signal);
     if(!hasActive)return;
    }catch(e){if(abort.signal.aborted)return;setTrackingError(true);}
    if(!abort.signal.aborted)await new Promise(r=>setTimeout(r,1200));
   }
  })();
  return()=>abort.abort();
 },[token,page,active]);
 useEffect(()=>{const scroller=chatEnd.current?.parentElement;if(scroller)scroller.scrollTop=scroller.scrollHeight;},[messages,trace,streamedReply,page,initializing]);
 function navigate(p:Page){if(initializing||busy)return;if(!me&&p!=='Discover'){nextPage.current=p;setAuthMode('signup');return}setPage(p);setMenu(null);setError('');window.scrollTo({top:0,behavior:'instant'})}
 function openAuth(mode:'demo'|'signup'|'login',destination:Page='Discover'){nextPage.current=destination;setAuthMode(mode);setPassword('');setShowPassword(false);setError('')}
 async function authenticate(e:React.FormEvent){e.preventDefault();await run(async()=>{const body={...profile,allergens:profile.allergens.map(x=>x.trim()).filter(Boolean)};const r=await api<{token:string}>(authMode==='demo'?'/api/eval/token':`/api/auth/${authMode}`,authMode==='demo'?body:authMode==='signup'?{profile:body,email,password}:{email,password},'POST',null);if(!__DESIGN_PREVIEW__)sessionStorage.setItem('twiggy_token',r.token);setInitializing(!__DESIGN_PREVIEW__);setToken(r.token);setPassword('');setAuthMode(null);setPage(nextPage.current);if(__DESIGN_PREVIEW__){setMe({email,profile:body});setDishes(exampleDishes);setCart(mockCart.current)}})}
 async function logout(){if(token&&!__DESIGN_PREVIEW__){await api('/api/auth/logout',{});sessionStorage.removeItem('twiggy_token');}else if(__DESIGN_PREVIEW__){mockCart.current=emptyCart;mockOrders.current=[];}setToken(null);setMe(null);setCart(emptyCart);setDishes([]);setMessages([]);setOrders([]);statuses.current.clear();setFavourites([]);setPreview(null);setProfile(initialProfile);setEmail('');setPassword('');setQuery('');setCuisine('');setSort('rating');setTotalMatches(0);setTrace([]);setNotice('');setPage('Discover');}
 async function add(dish:Dish){if(!me){openAuth('signup');return}await run(async()=>{setCart(await api<Cart>('/api/tools/add_to_cart',{dish_id:dish.id,quantity:1}));setPreview(null);setNotice(dish.name+' added to your cart')})}
 async function edit(i:CartItem,quantity:number){await run(async()=>{setCart(await api<Cart>('/api/tools/set_cart_quantity',{dish_id:i.id,quantity}));setPreview(null)})}
 async function review(){await run(async()=>{setPreview(await api<Preview>('/api/tools/preview_order',{}));setHighConfirm(false)})}
 async function place(){if(!preview)return;await run(async()=>{await api<Order>('/api/tools/place_order',{confirmation_id:preview.confirmation_id,confirm_high_value:highConfirm});setPreview(null);await loadCart();setNotice('Order placed successfully');setPage('Orders');window.scrollTo({top:0,behavior:'instant'});await Promise.all([loadOrders(),loadPreferences()])})}
 async function send(text=prompt){if(!text.trim()||busy||busyRef.current||initializing||voice.status!=='idle')return;if(!me){openAuth('signup');return}setPage('Genie');setChatBusy(true);setPrompt('');setVoiceNote('');setVoiceAlternatives([]);setStreamedReply('');setMessages(prev=>[...prev,{role:'user',text}]);setTrace([]);await run(async()=>{
  if(__DESIGN_PREVIEW__){const r=await api<{reply:string;cart:Cart}>('/api/chat',{text});setMessages(prev=>[...prev,{role:'genie',text:r.reply}]);return}
  const r=await fetch('/api/chat/stream',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({text,language})});if(!r.ok)throw Error((await r.json()).error||'Request failed');if(!r.body)throw Error('Empty response');
  const calls:ToolCall[]=[];let completed=false;
  try{await readEvents(r,(type,data)=>{
   if(type==='tool'){calls.push({name:data.name,input:data.input});setTrace([...calls]);}
   if(type==='reply_delta'){setStreamedReply(previous=>previous+data.text);}
   if(type==='reply'){
    completed=true;setStreamedReply('');setMessages(prev=>[...prev,{role:'genie',text:data.reply,trace:[...calls],options:data.options,language:data.language,translation:data.translation}]);if(data.cart)setCart(data.cart);setPreview(null);
    if(data.order){const o=data.order as Order;statuses.current.set(o.order_id,o.status);setOrders(prev=>[o,...prev.filter(x=>x.order_id!==o.order_id)]);void loadPreferences().catch(()=>{});}
   }
  });
  if(!completed)throw Error('The chat connection ended before the final reply.');
  }catch(e){await Promise.allSettled([loadCart(),loadOrders(),loadHistory()]);throw Error((e as Error).message+' Check your cart or orders before sending again.');}
  setTrace([]);
 }).finally(()=>{setStreamedReply('');setChatBusy(false)})}
 const restaurants=Array.from(new Map(dishes.filter(x=>x.restaurant).map(d=>[d.restaurant!.id,d.restaurant!])).values());
 const latestTrace=chatBusy?trace:messages.slice().reverse().find(m=>m.trace?.length)?.trace??[];
 const lastMessage=messages.length-1;
 const count=cart.items.reduce((n,i)=>n+i.quantity,0);
 const cartPanel=<CartPanel cart={cart} onEdit={(i,q)=>void edit(i,q)} onReview={()=>void review()} onBrowse={()=>navigate('Discover')} disabled={busy||initializing} budget={me?.profile.budget}/>;
 const showCards=(items:Dish[])=>items.map(d=><DishCard key={d.id} dish={d} disabled={busy||initializing||d.allowed===false||d.restaurant?.is_open===false} onAdd={()=>void add(d)} quantity={cart.items.find(i=>i.id===d.id)?.quantity}/>);
 return <div className={'app-shell page-'+page.toLowerCase()+(count>0?' has-cart':'')}><Splash visible={splash}/>{__DESIGN_PREVIEW__&&<div className="preview-banner">Design preview · sample data · no real ordering</div>}
  <header><div className="header-inner"><button className="brand" onClick={()=>navigate('Discover')} aria-label="Twiggy home"><span className="brand-mark">t.</span><span>twiggy<span className="brand-accent">.</span></span></button><button className="location" onClick={()=>me?navigate('Profile'):openAuth('signup')}><Icon name="Pin" size={22}/><span><small>Delivering to</small><strong>{me?.profile.city||'Choose city'} <Icon name="Chevron" size={14}/></strong></span></button><nav aria-label="Main navigation">{(['Discover','Genie','Orders'] as Page[]).map(p=><button className={page===p?'active':''} aria-current={page===p?'page':undefined} key={p} onClick={()=>navigate(p)}><Icon name={p} size={19}/> {p}</button>)}</nav><div className="header-actions"><button className="cart-button" onClick={()=>navigate('Cart')} aria-label={`Cart, ${count} items`}><Icon name="Cart" size={20}/> <span>Cart</span><b>{count}</b></button>{me?<button className="avatar" aria-label="Your profile" title="Your profile" onClick={()=>navigate('Profile')}>{me.email?.charAt(0).toUpperCase()||'G'}</button>:<button className="secondary" disabled={initializing} onClick={()=>openAuth('login')}>Sign in</button>}</div></div></header>
  <main id="main-content" aria-busy={initializing}>
    {error&&!authMode&&!preview&&!cancelTarget&&<div role="alert" className="notice">{error}<button aria-label="Dismiss" onClick={()=>setError('')}><Icon name="Close"/></button></div>}
    {initializing?<div className="loading-screen" role="status"><span className="loader"/><h2>Getting things ready</h2><p>Loading your account and food preferences…</p></div>:<>
    {page!=='Genie'&&page!=='Orders'&&active&&<div className="active-order-banner" role="status"><span className="feature-icon"><Icon name="Clock" size={20}/></span><div><strong>{statusCopy[orders.find(isActive)!.status]}</strong><small>{orders.find(isActive)!.items[0]?.restaurant.name}{trackingError?' · Reconnecting…':''}</small></div><button className="textbutton" disabled={busy} onClick={()=>navigate('Orders')}>Track order <Icon name="Arrow" size={16}/></button></div>}
    {page==='Discover'&&<>
      <section className="hero" style={{backgroundImage:`linear-gradient(90deg,rgba(22,20,15,.93) 0%,rgba(22,20,15,.73) 32%,rgba(22,20,15,.12) 78%),url(${hero})`}}><div className="hero-copy"><span className="hero-eyebrow"><Icon name="Genie" size={17}/> Meet your food Genie</span><h1>Good food.<br/><em>Your way.</em></h1><p>Tell Genie what you're craving. We'll find a meal that fits your taste, budget and food preferences.</p><button className="primary" onClick={()=>navigate('Genie')}>Find my next meal <Icon name="Arrow"/></button></div></section>
      <div className="discovery-search"><form className="search-form" onSubmit={e=>{e.preventDefault();if(!me){openAuth('signup');return}void run(()=>loadDishes())}}><Icon name="Search" size={23}/><input aria-label="Search dishes or restaurants" placeholder="Search dishes, restaurants or cuisines" value={query} maxLength={150} onChange={e=>setQuery(e.target.value)}/>{query&&<button type="button" className="icon-button" aria-label="Clear search" disabled={busy} onClick={()=>{setQuery('');if(me)void run(()=>loadDishes('',cuisine))}}><Icon name="Close" size={18}/></button>}<button className="primary" disabled={busy}>Search</button></form><button className="secondary genie-search" onClick={()=>navigate('Genie')}><Icon name="Genie" size={21}/> Ask Genie</button></div>
      {me&&<div className="preference-strip"><div className="preference-summary"><Icon name="Shield" size={20}/><span><strong>Your preferences</strong><small>{diets[me.profile.diet]} · {money(me.profile.budget)} budget{me.profile.allergens.length?' · Avoiding '+me.profile.allergens.join(', '):''}</small></span></div><button className="textbutton" onClick={()=>navigate('Profile')}>Edit <Icon name="Arrow" size={16}/></button></div>}
      {me&&favourites.length>0&&!query&&!cuisine&&<section className="favourites-section"><div className="section-head"><div><h2>Back to your favourites</h2><p>Previously ordered dishes that still match your saved preferences.</p></div><button className="textbutton" disabled={busy} onClick={()=>void send('Repeat my last order')}>Repeat last order <Icon name="Arrow" size={16}/></button></div><div className="dish-grid">{showCards(favourites.slice(0,4))}</div></section>}
      <section className="cuisine-section"><div className="section-head"><div><h2>Explore by cuisine</h2><p>Find something delicious in {me?.profile.city||'your city'}.</p></div>{cuisine&&<button className="textbutton" disabled={busy} onClick={()=>{setCuisine('');if(me)void run(()=>loadDishes(query,''))}}>Clear filter</button>}</div><div className="cuisine-grid">{cuisines.map(c=><button key={c} className={'cuisine-tile '+(cuisine===c?'selected':'')} disabled={busy} aria-pressed={cuisine===c} onClick={()=>{const next=cuisine===c?'':c;setCuisine(next);if(me)void run(()=>loadDishes(query,next));else openAuth('signup')}}><FoodPhoto name={c}/><span>{c}</span></button>)}</div></section>
      {menu?<section className="results-section"><button className="textbutton" onClick={()=>setMenu(null)}><Icon name="Back" size={17}/> Back to results</button><div className="menu-title"><div><h2>{menu.restaurant.name}</h2><p>{menu.restaurant.cuisine} · ★ {menu.restaurant.rating.toFixed(1)} · {menu.restaurant.is_open?'Open':'Closed'}</p></div><span className="safe-badge">{menu.dishes.filter(d=>d.allowed).length} matching preferences</span></div><div className="dish-grid">{showCards(menu.dishes.map(d=>({...d,restaurant:menu.restaurant})))}</div></section>:<section className="results-section">
        {!me?<div className="guest-card"><div className="guest-photo"><FoodPhoto name="North Indian"/></div><div><h2>Make every meal yours.</h2><p>Set your location, diet, allergies and budget to discover meals that fit you.</p><div className="guest-actions"><button className="primary" onClick={()=>openAuth('signup')}>Create an account <Icon name="Arrow" size={18}/></button><button className="textbutton" onClick={()=>openAuth('login')}>Already a member? Sign in</button></div></div></div>:<>
         <div className="section-head"><div><h2>{query||cuisine?'Matching restaurants':'Nearby restaurants'}</h2><p>Open restaurants with dishes matching your preferences.</p></div></div>
         {busy&&!dishes.length?<div className="loading-grid" role="status">{[1,2,3].map(n=><div key={n}/>)}</div>:restaurants.length?<div className="restaurant-grid">{restaurants.slice(0,12).map(r=><article className="restaurant-card" key={r.id}><div className="restaurant-image"><FoodPhoto name={r.cuisine} vegType={me.profile.diet==='veg'||me.profile.diet==='jain'?'veg':undefined}/><span className="rating-pill"><Icon name="Star" size={14}/> {r.rating.toFixed(1)}</span></div><div className="restaurant-body"><h3>{r.name}</h3><p>{r.cuisine} <span className="open-label">· {r.is_open?'Open':'Closed'}</span></p><button className="textbutton" disabled={busy} onClick={()=>void run(async()=>{setMenu(await api('/api/tools/get_menu',{restaurant_id:r.id}));requestAnimationFrame(()=>document.querySelector('.results-section')?.scrollIntoView({block:'start'}))})}>View menu <Icon name="Arrow" size={17}/></button></div></article>)}</div>:<div className="large-empty empty"><Icon name="Search" size={35}/><h3>No matching dishes</h3><p>Try a different search or cuisine. Your dietary and allergy preferences remain in place.</p><button className="secondary" disabled={busy} onClick={()=>{setQuery('');setCuisine('');void run(()=>loadDishes('',''))}}>Clear search and filters</button><button className="textbutton" onClick={()=>navigate('Genie')}>Ask Genie instead <Icon name="Arrow" size={16}/></button></div>}
         {dishes.length>0&&<><div className="section-head dishes-heading"><div><h2>{query||cuisine?'Matching dishes':'Recommended dishes'}</h2><p>{Math.min(dishLimit,dishes.length)} of {totalMatches||dishes.length} matching dishes</p></div><label className="sort-control">Sort by <select value={sort} disabled={busy} onChange={e=>{const next=e.target.value as 'rating'|'price'|'eta';setSort(next);void run(()=>loadDishes(query,cuisine,undefined,next))}}><option value="rating">Top rated</option><option value="price">Lowest price</option><option value="eta">Fastest delivery</option></select></label></div><div className="dish-grid">{showCards(dishes.slice(0,dishLimit))}</div>{dishLimit<dishes.length&&<button className="secondary more-button" onClick={()=>setDishLimit(n=>n+12)}>Show more dishes <Icon name="Chevron" size={17}/></button>}{dishLimit>=dishes.length&&totalMatches>dishes.length&&<p className="fine">Refine your search to explore more matching dishes.</p>}</>}
        </>}
      </section>}
    </>}
    {page==='Genie'&&<div className="workspace"><section className="chat-panel"><div className="chat-head"><span className="genie-logo"><Icon name="Genie" size={25}/></span><div><h2>Genie</h2><p>Personal food assistant</p></div><div className="chat-controls"><select className="language-select" aria-label="Chat and voice language" title="Chat and voice language" disabled={busy||voice.status!=='idle'} value={language} onChange={e=>setLanguage(e.target.value as ChatLanguage)}>{chatLanguages.map(l=><option key={l} value={l}>{languageNames[l]}</option>)}</select><span className={'safe-badge '+(me?.profile.diet==='nonveg'?'nonveg':'')}>{diets[me?.profile.diet||'veg']}</span></div><button className="chat-cart-shortcut" onClick={()=>navigate('Cart')} aria-label={`View cart, ${count} items`}><Icon name="Cart"/><b>{count}</b></button></div><div className="chat-messages" role="log" aria-label="Conversation with Genie">{orders.filter(isActive).map(o=><div className="tracking-card" key={o.order_id} aria-live="polite"><div><small>{o.items[0]?.restaurant.name||'Your order'}</small><strong>{statusCopy[o.status]??o.status.replaceAll('_',' ')}</strong>{trackingError&&<small>Reconnecting to live updates…</small>}</div><button className="textbutton" onClick={()=>navigate('Orders')}>Track →</button></div>)}{!messages.length&&<div className="chat-welcome"><span className="genie-logo large"><Icon name="Genie" size={38}/></span><h1>What's on your mind?</h1><p>Tell me what you're in the mood for, from your usual favourites to something new.</p><div className="prompt-grid">{(usual?['Order my usual',...prompts.slice(0,2)]:prompts).map(t=><button onClick={()=>void send(t)} key={t}>{t} <span>↗</span></button>)}</div></div>}{messages.map((m,i)=><div className={`msg ${m.role}`} key={i}>{m.role==='genie'&&<span className="message-avatar"><Icon name="Genie" size={17}/></span>}<div className="message-content">{m.options?.length?<>{recommendationCopy(m.text).intro&&<div className="message-text">{recommendationCopy(m.text).intro}</div>}<RecommendationCards options={m.options} disabled={busy||voice.status!=='idle'||initializing} select={i===lastMessage&&!m.translation&&(!cart.items.length||m.options.some(o=>o.action==='replace'||o.action==='append'))?index=>void send(`option ${index+1}`):undefined}/>{recommendationCopy(m.text).end&&<p className="recommendation-end">{recommendationCopy(m.text).end}</p>}</>:<div className={'message-text '+(m.statusUpdate?'status-message':'')}>{m.text}</div>}{m.role==='genie'&&!m.statusUpdate&&<div className="message-actions"><button type="button" className="listen-button" aria-label={speaking===i?'Stop reading reply':'Read reply aloud'} onClick={()=>listen(m,i)}>{speaking===i?'■ Stop':<><Icon name="Speaker" size={15}/> Listen</>}</button>{i===lastMessage&&m.translation&&<button type="button" disabled={busy} onClick={()=>{setPrompt(m.translation!);setVoiceNote('Review the translation and make any corrections before sending.');}}>Review translation</button>}</div>}{i===lastMessage&&!m.translation&&m.options?.length&&!busy&&<div className="quick-actions">{[{label:'More options',text:'What else?'},{label:'Cheaper',text:'Something cheaper'},{label:'Less spicy',text:'Something less spicy'},{label:'Better rated',text:'Something better rated'}].map(a=><button type="button" key={a.text} disabled={voice.status!=='idle'} onClick={()=>void send(a.text)}>{a.label}</button>)}</div>}</div></div>)}{chatBusy&&<div className="msg genie"><span className="message-avatar"><Icon name="Genie" size={17}/></span><div className="message-content">{streamedReply?<div className="message-text streamed-reply" aria-live="polite">{streamedReply}<span className="stream-cursor"/></div>:<div className="working"><span/><span/><span/><small>{trace.length?toolLabels[trace.at(-1)!.name]??'Checking your request' :'Finding the right food'}</small></div>}</div></div>}<div ref={chatEnd}/></div>{voice.status!=='idle'&&<div className="voice-status" role="status"><span className={voice.status==='recording'?'record-pulse':''}/>{voice.status==='requesting'?'Allow microphone access':voice.status==='recording'?`Listening… ${voice.seconds}s / 20s`:'Transcribing your recording…'}<button type="button" onClick={voice.cancel}>Cancel</button></div>}{voiceNote&&<p className="voice-note" role="status">{voiceNote}</p>}{voiceAlternatives.length>0&&<div className="voice-alternatives"><small>Other possible transcripts</small>{voiceAlternatives.map(t=><button type="button" key={t} disabled={busy} onClick={()=>{setPrompt((voicePrefix.current?voicePrefix.current+' '+t:t).slice(0,1000));setVoiceAlternatives([]);setVoiceNote('Review your edited transcript before sending.')}}>{t}</button>)}</div>}<form className="composer" onSubmit={e=>{e.preventDefault();void send()}}><textarea rows={1} placeholder={voice.status==='recording'?'Listening…':"Tell Genie what you'd like to eat…"} aria-label="Message Genie" value={prompt} maxLength={1000} disabled={initializing} onChange={e=>{setPrompt(e.target.value);setVoiceAlternatives([])}} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();void send()}}}/><button type="button" className={'microphone-button '+(voice.status==='recording'?'recording':'')} aria-label={voice.status==='recording'?'Stop recording':'Record a voice message'} title={voice.status==='recording'?'Stop recording and transcribe':'Record a short voice message'} disabled={busy||voice.status==='requesting'||voice.status==='transcribing'||__DESIGN_PREVIEW__} onClick={()=>voice.status==='recording'?voice.stop():voice.preferBrowser?voice.startBrowser():void voice.start()}>{voice.status==='recording'?<span aria-hidden="true">■</span>:<Icon name="Mic" size={22}/>}</button><button className="primary" disabled={busy||voice.status!=='idle'||!prompt.trim()} aria-label="Send message"><Icon name="Send" size={24}/></button></form><p className="fine voice-disclosure">{voice.preferBrowser?<>Microphone uses browser speech recognition (your browser provider may process audio). Review before sending. <button type="button" className="textbutton" disabled={busy||voice.status!=='idle'} onClick={()=>void voice.start()}>Use server recognition</button></>:<>Voice clips go to server speech recognition. Review before sending. {voice.browserSupported&&<button type="button" className="textbutton" disabled={busy||voice.status!=='idle'} onClick={voice.startBrowser}>Try browser ({languageNames[browserLanguage]})</button>}</>}</p></section><aside className="genie-sidebar">{cartPanel}<ActivityPanel trace={latestTrace} busy={chatBusy}/></aside></div>}

    {page==='Discover'&&count>0&&<button className="mobile-cart-summary" disabled={busy} onClick={()=>navigate('Cart')}><span>{count} {count===1?'item':'items'} · {money(cart.total)}</span><strong>View cart <Icon name="Arrow" size={18}/></strong></button>}
    {page==='Cart'&&<div className="workspace cart-page"><section><div className="page-heading"><h1>Review your meal</h1><p>Make changes before confirming your order.</p></div><div className="preferences delivery-card"><span className="feature-icon"><Icon name="Pin" size={25}/></span><div><h3>Delivery details</h3><strong>{me?.profile.address||'No street address provided'}</strong><p>{me?.profile.city} · {diets[me?.profile.diet||'veg']}</p><button className="textbutton" onClick={()=>navigate('Profile')}>Edit delivery details <Icon name="Arrow" size={16}/></button></div></div><div className="preferences delivery-card"><span className="feature-icon green"><Icon name="Shield" size={25}/></span><div><h3>Your food preferences</h3><p>{me?.profile.allergens.length?'Avoiding '+me.profile.allergens.join(', '):'No allergens specified in your profile.'}</p><p>Saved budget: {money(me?.profile.budget??0)}</p><button className="textbutton" onClick={()=>navigate('Profile')}>Manage preferences <Icon name="Arrow" size={16}/></button></div></div></section>{cartPanel}</div>}
    {page==='Orders'&&<section className="orders-page"><div className="section-head page-heading"><div><h1>Your orders</h1><p>Track current meals and see your order history.</p></div><button className="secondary" disabled={busy} onClick={()=>void run(loadOrders)}><Icon name="Refresh" size={17}/> Refresh</button></div>{trackingError&&active&&<p className="notice">Reconnecting to live updates…</p>}{orders.length?orders.map(o=><article className="order-card" key={o.order_id}><div className="order-header"><div className="order-photo"><FoodPhoto name={o.items[0]?.name??'North Indian'} vegType={o.items[0]?.veg_type}/></div><div><h3>{o.items[0]?.restaurant.name||'Twiggy order'}</h3><p>Order #{o.order_id.slice(0,8)}{orderDate(o.created_at)?' · '+orderDate(o.created_at):''}</p><strong>{money(o.total)}</strong></div><span className={'status-pill '+o.status.toLowerCase()}>{orderStatusLabel(o.status)}</span></div><div className="order-status-copy">{statusCopy[o.status]??orderStatusLabel(o.status)}</div><OrderTimeline status={o.status}/><div className="order-items">{o.items.map(i=><div key={i.id}><span>{i.quantity} × {i.name}</span><strong>{money(i.subtotal)}</strong></div>)}</div><div className="order-actions"><button className="secondary" disabled={busy} onClick={()=>void run(async()=>{await api('/api/tools/track_order',{order_id:o.order_id});await loadOrders();setNotice('Order status updated')})}><Icon name="Refresh" size={16}/> {isActive(o)?'Track order':'View latest status'}</button>{['PLACED','ACCEPTED'].includes(o.status)&&<button className="textbutton danger-text" disabled={busy} onClick={()=>{setError('');setCancelTarget(o)}}>Cancel order</button>}</div></article>):<div className="empty large-empty"><span className="feature-icon"><Icon name="Orders" size={32}/></span><h3>No orders yet</h3><p>Your confirmed orders and live delivery status will appear here.</p><button className="primary" onClick={()=>navigate('Discover')}>Find a meal <Icon name="Arrow"/></button></div>}</section>}
    {page==='Profile'&&<section className="profile-page"><div className="page-heading"><h1>Your profile</h1><p>Manage your account and food preferences.</p></div><div className="preferences account-card"><div className="account-avatar">{me?.email?.charAt(0).toUpperCase()||'G'}</div><div><h2>Your account</h2><p>{me?.email||'Guest account'}</p></div><button className="secondary" disabled={busy} onClick={()=>void run(logout)}><Icon name="Logout" size={18}/> Sign out</button></div><form className="preferences profile-form" onSubmit={e=>{e.preventDefault();void run(async()=>{const p={...profile,allergens:profile.allergens.map(x=>x.trim()).filter(Boolean)};const result=await api<{profile:Profile}>('/api/profile',p,'PUT');setMe(u=>u?{...u,profile:result.profile}:u);setProfile(result.profile);setPreview(null);setMessages([]);await Promise.all([loadCart(),loadDishes(),loadPreferences()]);setNotice('Your preferences have been saved');setPage('Discover')})}}><h2>Delivery & food preferences</h2><p>Genie uses your saved preferences to find suitable food.</p><ProfileFields profile={profile} onChange={setProfile}/><button className="primary" disabled={busy}>{busy?'Saving…':'Save preferences'} <Icon name="Check" size={18}/></button></form></section>}
    </>}
  </main><footer><button className="footer-brand" onClick={()=>navigate('Discover')}>twiggy<span className="brand-accent">.</span></button><small>Simulated delivery · Illustrative food photography · No real payments</small></footer>
  <nav className="mobile-nav" aria-label="Mobile navigation">{(['Discover','Genie','Cart','Orders','Profile'] as Page[]).map(p=><button key={p} className={page===p?'active':''} aria-current={page===p?'page':undefined} onClick={()=>navigate(p)}><span className="mobile-icon"><Icon name={p} size={23}/>{p==='Cart'&&count>0&&<b>{count}</b>}</span>{p}</button>)}</nav>
  {notice&&<div className="toast" role="status"><span className="toast-check"><Icon name="Check" size={20}/></span><span>{notice}</span>{notice.endsWith('added to your cart')&&<button onClick={()=>{setNotice('');navigate('Cart')}}>View cart <Icon name="Arrow" size={16}/></button>}<button className="icon-button" aria-label="Dismiss notification" onClick={()=>setNotice('')}><Icon name="Close" size={18}/></button></div>}
  {authMode&&<Modal label="Account access" busy={busy} onClose={()=>{setAuthMode(null);setError('')}}><div className="section-head"><div><div className="auth-mark brand-mark">t.</div><h2>{authMode==='login'?'Welcome back':authMode==='signup'?'Make Twiggy yours':'Continue as guest'}</h2><p>{authMode==='demo'?'Set your food preferences for this guest session.':authMode==='signup'?'Create your account and set your preferences.':'Sign in to your private cart and orders.'}</p></div><button className="close" aria-label="Close" disabled={busy} onClick={()=>{setAuthMode(null);setError('')}}><Icon name="Close"/></button></div><div className="tabs" aria-label="Account mode">{(['signup','login','demo'] as const).map(m=><button type="button" disabled={busy} onClick={()=>{setAuthMode(m);setError('');setPassword('');setShowPassword(false)}} key={m} aria-pressed={authMode===m} className={authMode===m?'selected':''}>{m==='demo'?'Guest':m==='signup'?'Sign up':'Sign in'}</button>)}</div><form onSubmit={authenticate}>{authMode!=='demo'&&<div className="fields auth-fields"><label className="wide">Email address<input type="email" required autoComplete="email" placeholder="you@example.com" value={email} onChange={e=>setEmail(e.target.value)}/></label><label className="wide">Password<div className="password-field"><input type={showPassword?'text':'password'} required autoComplete={authMode==='signup'?'new-password':'current-password'} minLength={authMode==='signup'?10:1} placeholder={authMode==='signup'?'At least 10 characters':'Enter your password'} value={password} onChange={e=>setPassword(e.target.value)}/><button type="button" aria-pressed={showPassword} onClick={()=>setShowPassword(v=>!v)}>{showPassword?'Hide':'Show'}</button></div></label></div>}{authMode!=='login'&&<><h3 className="form-heading">Food & delivery preferences</h3><ProfileFields profile={profile} onChange={setProfile}/></>}{error&&<p role="alert" className="notice">{error}</p>}<button className="primary full" disabled={busy}>{busy?'Please wait…':authMode==='demo'?'Continue as guest':authMode==='signup'?'Create account':'Sign in'} <Icon name="Arrow" size={19}/></button></form></Modal>}
  {preview&&<ConfirmOrder key={preview.confirmation_id} preview={preview} highConfirm={highConfirm} setHighConfirm={setHighConfirm} onClose={()=>{setPreview(null);setError('')}} onPlace={()=>void place()} onRefresh={()=>void review()} busy={busy} error={error} address={[me?.profile.address,me?.profile.city].filter(Boolean).join(', ')}/>}
  {cancelTarget&&<Modal label="Cancel order" busy={busy} onClose={()=>{setCancelTarget(null);setError('')}}><div className="section-head"><div><h2>Cancel this order?</h2><p>{cancelTarget.items[0]?.restaurant.name} · {money(cancelTarget.total)}</p></div><button className="close" aria-label="Close" disabled={busy} onClick={()=>{setCancelTarget(null);setError('')}}><Icon name="Close"/></button></div><p>You can cancel only before the kitchen starts preparing your meal.</p>{error&&<p role="alert" className="notice">{error}</p>}<div className="modal-actions"><button className="secondary" disabled={busy} onClick={()=>{setCancelTarget(null);setError('')}}>Keep order</button><button className="primary" disabled={busy} onClick={()=>void run(async()=>{await api('/api/tools/cancel_order',{order_id:cancelTarget.order_id});setCancelTarget(null);await loadOrders();setNotice('Order cancelled')})}>{busy?'Cancelling…':'Cancel order'}</button></div></Modal>}
 </div>
}
createRoot(document.getElementById('root')!).render(<App/>);
