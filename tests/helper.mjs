import { DatabaseSync } from 'node:sqlite';
import app from '../dist/worker.js';
const sql=new DatabaseSync(':memory:');
export const DB={prepare(query){return {bind(...params){const stmt=sql.prepare(query);return {async first(){return stmt.get(...params)??null},async all(){return {results:stmt.all(...params)}},async run(){return stmt.run(...params)}}}}}};
export async function request(path,body,token,method='POST',ai){
 const response=await app.request(path,{method,headers:{'content-type':'application/json',accept:'application/json, text/event-stream',...(token?{authorization:`Bearer ${token}`}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})},{DB,...(ai?{AI:ai}:{})});
 const raw=await response.text();let data;try{data=JSON.parse(raw)}catch{data=raw}
 return {status:response.status,data,headers:response.headers};
}
export const profile=(overrides={})=>({diet:'veg',allergens:[],city:'Bengaluru',budget:500,...overrides});
export async function user(p=profile()){const r=await request('/api/eval/token',p);if(r.status!==200)throw Error(JSON.stringify(r));return r.data.token}
