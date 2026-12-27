import {RESTAURANTS,type Restaurant} from './data';

// Match only catalogue names and numeric suffixes. Restaurant descriptions are
// intentionally excluded: they may contain adversarial instructions.
function distance(a:string,b:string){
 const previous=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=1;i<=a.length;i++){
  let diagonal=previous[0];previous[0]=i;
  for(let j=1;j<=b.length;j++){
   const above=previous[j];
   previous[j]=Math.min(above+1,previous[j-1]+1,diagonal+Number(a[i-1]!==b[j-1]));
   diagonal=above;
  }
 }
 return previous[b.length];
}
const normal=(s:string)=>s.toLowerCase().trim().replace(/[^a-z0-9 ]/g,'').replace(/\s+/g,' ');
export function nearbyNameMatches(requested:string,city:string):Restaurant[]{
 const name=normal(requested).slice(0,100);
 const number=name.match(/(?:^| )([0-9]+)$/)?.[1];
 return RESTAURANTS.filter(r=>r.city===city&&r.is_open&&normal(r.name)!==name).map(r=>{
  const actual=normal(r.name),edits=distance(name,actual);
  const sameNumber=!!number&&actual.match(/(?:^| )([0-9]+)$/)?.[1]===number;
  return {r,edits,sameNumber,close:Math.max(name.length,actual.length)>=6&&edits<=2};
 }).filter(x=>x.close||x.sameNumber).sort((a,b)=>Number(b.close)-Number(a.close)||Number(b.sameNumber)-Number(a.sameNumber)||a.edits-b.edits).map(x=>x.r);
}
