import { z } from 'zod';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { bodyLimit } from 'hono/body-limit';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { authenticate, createUser, verifyPassword, issueToken, operations, Problem, sha256, orderHistory, favourites, withUserLock, readOnlyTools, validateProfile, type DB, type User } from './core';
import { respond, chatHistory, type AiBinding } from './genie';
import { toolSpecs,editSpecs,outputSchemas } from './tool-specs';
import {validLanguage} from './languages';
import {transcribe} from './voice';
import { orderEvents } from './order-events';
import { RESTAURANTS, DISHES } from './data';
import html from '../dist/app.html';

type Bindings={ DB:DB; AI?:AiBinding };
type Variables={ user:User };
export const app=new Hono<{Bindings:Bindings;Variables:Variables}>();
const schema=`CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY,email TEXT UNIQUE,password_hash TEXT,salt TEXT,profile TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS tokens (hash TEXT PRIMARY KEY,user_id TEXT NOT NULL,expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS cart_items (user_id TEXT NOT NULL,dish_id TEXT NOT NULL,quantity INTEGER NOT NULL,PRIMARY KEY(user_id,dish_id));
CREATE TABLE IF NOT EXISTS previews (id TEXT PRIMARY KEY,user_id TEXT NOT NULL,fingerprint TEXT NOT NULL,expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS user_locks (user_id TEXT PRIMARY KEY,owner TEXT NOT NULL,expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS voice_limits (user_id TEXT PRIMARY KEY,window_start INTEGER NOT NULL,count INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS auth_limits (key TEXT PRIMARY KEY,window_start INTEGER NOT NULL,count INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS genie_sessions (user_id TEXT PRIMARY KEY,state TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY,user_id TEXT NOT NULL,confirmation_id TEXT NOT NULL UNIQUE,items TEXT NOT NULL,total INTEGER NOT NULL,status TEXT NOT NULL,created_at INTEGER NOT NULL);`;
let initialized=false;
async function ensure(db:DB){if(initialized)return;for(const s of schema.split(';').filter(Boolean))await db.prepare(s).bind().run();initialized=true;}
const json=async(c:any)=>{try{return await c.req.json()}catch{throw new Problem(400,'Invalid JSON')}};
app.onError((e,c)=>c.json({error:e instanceof Problem?e.message:'The request could not be completed. Please try again.'},e instanceof Problem?e.status as any:500));
app.use('*',async(c,next)=>{await next();c.header('X-Content-Type-Options','nosniff');c.header('Referrer-Policy','no-referrer');c.header('X-Frame-Options','SAMEORIGIN');if(c.req.path.startsWith('/api/')||c.req.path==='/mcp')c.header('Cache-Control','no-store');});
const jsonLimit=bodyLimit({maxSize:16384,onError:c=>c.json({error:'Request body too large'},413)});
for(const path of ['/api/eval/token','/api/auth/signup','/api/auth/login','/api/profile','/api/tools/*','/api/chat','/api/chat/stream','/mcp'])app.use(path,jsonLimit);
async function publicRate(c:any,action:string,limit:number){
 // Cloudflare sets this address at its edge. Local tests/CLI calls without
 // that trusted deployment header do not share one artificial IP bucket.
 const ip=c.req.header('CF-Connecting-IP');if(!ip)return;
 const key=await sha256(action+':'+ip),now=Date.now(),cutoff=now-600000;
 const row=await c.env.DB.prepare('INSERT INTO auth_limits(key,window_start,count) VALUES(?,?,1) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN window_start<=? THEN 1 ELSE count+1 END,window_start=CASE WHEN window_start<=? THEN excluded.window_start ELSE window_start END WHERE window_start<=? OR count<? RETURNING count').bind(key,now,cutoff,cutoff,cutoff,limit).first();
 if(!row)throw new Problem(429,'Too many requests. Please try again in a few minutes.');
}
app.use('*',cors({origin:(origin,c)=>origin===new URL(c.req.url).origin?origin:'',allowHeaders:['Authorization','Content-Type','Mcp-Session-Id','MCP-Protocol-Version'],allowMethods:['GET','POST','PUT','OPTIONS'],exposeHeaders:['Mcp-Session-Id']}));
app.use('*',async(c,next)=>{await ensure(c.env.DB);await next()});
app.get('/',c=>c.html(html));
app.get('/health',c=>c.json({ok:true,restaurants:RESTAURANTS.length,dishes:DISHES.length}));
app.post('/api/eval/token',async c=>{await publicRate(c,'eval',240);const p=validateProfile(await json(c));return c.json({token:(await createUser(c.env.DB,p)).token})});
app.post('/api/auth/signup',async c=>{
  await publicRate(c,'signup',30);const body=await json(c),email=String(body.email||'').trim().toLowerCase(),password=String(body.password||'');
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<10||password.length>128)throw new Problem(400,'Valid email and 10+ character password required');
  const p=validateProfile(body.profile);
  try{return c.json(await createUser(c.env.DB,p,email,password),201)}catch(e){if(String(e).includes('UNIQUE'))throw new Problem(409,'Email already registered');throw e}
});
app.post('/api/auth/login',async c=>{
  await publicRate(c,'login',30);const b=await json(c),row=await c.env.DB.prepare('SELECT id,salt,password_hash FROM users WHERE email=?').bind(String(b.email||'').trim().toLowerCase()).first<any>();
  if(!row||!row.salt||!await verifyPassword(String(b.password||''),row.salt,row.password_hash))throw new Problem(401,'Invalid credentials');
  return c.json({token:await issueToken(c.env.DB,row.id)});
});
const protectedRoute=async(c:any,next:any)=>{const token=c.req.header('Authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];c.set('user',await authenticate(c.env.DB,token));await next()};
app.use('/api/me',protectedRoute);app.use('/api/profile',protectedRoute);app.use('/api/orders',protectedRoute);app.use('/api/orders/stream',protectedRoute);app.use('/api/preferences',protectedRoute);app.use('/api/auth/logout',protectedRoute);app.use('/api/tools/*',protectedRoute);app.use('/api/voice/transcribe',protectedRoute);app.use('/api/chat',protectedRoute);app.use('/api/chat/history',protectedRoute);app.use('/api/chat/stream',protectedRoute);
app.get('/api/me',c=>c.json(c.get('user')));
app.post('/api/auth/logout',async c=>{const token=c.req.header('Authorization')!.match(/^Bearer\s+(.+)$/i)![1];await c.env.DB.prepare('DELETE FROM tokens WHERE hash=? AND user_id=?').bind(await sha256(token),c.get('user').id).run();return c.json({ok:true})});
app.get('/api/orders',async c=>c.json({orders:await orderHistory({db:c.env.DB,user:c.get('user')})}));
app.get('/api/orders/stream',c=>new Response(orderEvents({db:c.env.DB,user:c.get('user')}),{headers:{'Content-Type':'text/event-stream','Cache-Control':'no-store','X-Accel-Buffering':'no'}}));
app.get('/api/chat/history',async c=>c.json({history:await chatHistory({db:c.env.DB,user:c.get('user')})}));
app.get('/api/preferences',async c=>c.json({favourites:await favourites({db:c.env.DB,user:c.get('user')})}));
app.put('/api/profile',async c=>{
 const p=validateProfile(await json(c));
 return c.json(await withUserLock({db:c.env.DB,user:c.get('user')},async({db,user})=>{
  await db.prepare('UPDATE users SET profile=? WHERE id=?').bind(JSON.stringify(p),user.id).run();
  await db.prepare('DELETE FROM previews WHERE user_id=?').bind(user.id).run();
  await db.prepare('DELETE FROM genie_sessions WHERE user_id=?').bind(user.id).run();
  return {profile:p};
 }));
});
const apiSpecs={...toolSpecs,...editSpecs};
const apiSchemas=Object.fromEntries(Object.entries(apiSpecs).map(([name,spec])=>[name,z.object(spec.inputSchema).strict()]));
const executeTool=(ctx:Parameters<typeof withUserLock>[0],name:string,args:unknown)=>readOnlyTools.has(name)?operations[name](ctx,args):withUserLock(ctx,fresh=>Promise.resolve(operations[name](fresh,args)));
app.post('/api/tools/:name',async c=>{
 const name=c.req.param('name');if(!Object.hasOwn(apiSchemas,name))throw new Problem(404,'Unknown tool');
 const parsed=apiSchemas[name].safeParse(await json(c));if(!parsed.success)throw new Problem(400,'Invalid tool input');
 return c.json(await executeTool({db:c.env.DB,user:c.get('user')},name,parsed.data));
});
app.post('/api/voice/transcribe',async c=>c.json(await transcribe(c.req.raw,c.env.DB,c.get('user').id,c.env.AI)));
app.post('/api/chat',async c=>{const b=await json(c);if(typeof b.text!=='string'||!b.text.trim()||b.text.length>1000)throw new Problem(400,'Message must be 1–1000 characters');if(b.language!==undefined&&!validLanguage(b.language))throw new Problem(400,'Unsupported chat language');return c.json(await withUserLock({db:c.env.DB,user:c.get('user')},ctx=>respond(ctx,b.text,c.env.AI,undefined,b.language??'auto')))});
app.post('/api/chat/stream',async c=>{
  const b=await json(c);if(typeof b.text!=='string'||!b.text.trim()||b.text.length>1000)throw new Problem(400,'Message must be 1–1000 characters');
  if(b.language!==undefined&&!validLanguage(b.language))throw new Problem(400,'Unsupported chat language');
  const encoder=new TextEncoder(),ctx={db:c.env.DB,user:c.get('user')},ai=c.env.AI;
  let disconnected=false;
  const stream=new ReadableStream({async start(controller){
    const send=(type:string,data:unknown)=>{if(disconnected)return;controller.enqueue(encoder.encode(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`));};
    try{const turn=await withUserLock(ctx,fresh=>respond(fresh,b.text,ai,t=>send('tool',t),b.language??'auto'));
      const parts=Array.from(turn.reply);for(let i=0;i<parts.length&&!disconnected;i+=24){send('reply_delta',{text:parts.slice(i,i+24).join('')});if(i+24<parts.length)await new Promise(r=>setTimeout(r,12));}
      send('reply',{reply:turn.reply,cart:turn.cart,order:turn.order,ask:turn.ask,options:turn.options,agent:turn.agent,language:turn.language,translation:turn.translation});}
    catch(e){send('error',{error:e instanceof Problem?e.message:'Genie could not complete this request'});}
    finally{if(!disconnected)controller.close();}
  },cancel(){disconnected=true;}});
  return new Response(stream,{headers:{'Content-Type':'text/event-stream','Cache-Control':'no-store'}});
});

app.all('/mcp',async c=>{
  if(c.req.method!=='POST')return c.json({error:'POST /mcp required'},405);
  let user:User;
  try{user=await authenticate(c.env.DB,c.req.header('Authorization')?.match(/^Bearer\s+(.+)$/i)?.[1])}catch(e){return c.json({error:(e as Error).message},401)}
  const server=new McpServer({name:'twiggy-genie',version:'1.0.0'});
  for(const [name,spec] of Object.entries(toolSpecs))server.registerTool(name,{description:spec.description,inputSchema:spec.inputSchema,outputSchema:outputSchemas[name as keyof typeof outputSchemas]},async(args:any)=>{
    try{const data=await executeTool({db:c.env.DB,user},name,args);return {content:[{type:'text' as const,text:JSON.stringify(data)}],structuredContent:data};}
    catch(e){return {isError:true,content:[{type:'text' as const,text:(e as Error).message}]}}
  });
  const transport=new WebStandardStreamableHTTPServerTransport({enableJsonResponse:true});
  await server.connect(transport);
  return transport.handleRequest(c.req.raw);
});
export default app;
