// Illustrative photos, not supplied by restaurants. Match the catalogue's dish family
// exactly rather than showing generic or meat-containing imagery for unrelated dishes.
export type PhotoSheet='breakfast'|'savory'|'specials'|'classics'|'cuisines'|'meals';
type PhotoKey={sheet:PhotoSheet;tile:number;columns:number;rows:number};
const families:Record<PhotoSheet,readonly (string|null)[]>={
 breakfast:['Idli Sambar','Medu Vada','Rava Upma','Aloo Paratha','Pav Bhaji','Vada Pav','Pani Puri','Chicken Kathi Roll','Chole Bhature','Millet Khichdi','Veg Dum Biryani','Kung Pao Chicken'],
 savory:['Fish Fry','Prawn Curry','Crab Masala','Grilled Chicken Bowl','Veg Thali (Coastal)','Veg Manchurian','Chilli Paneer','Dal Makhani','Lemon Rice','Jeera Rice','Rogan Josh','Paneer Biryani'],
 specials:['Mutton Biryani','Egg Biryani','Kadai Paneer','Chettinad Chicken','Schezwan Fried Rice','Sprouts Chaat','Bhel Puri','Dabeli','Rasmalai','Fruit Custard','Chocolate Brownie','Peanut Chikki'],
 classics:['Paneer Tikka Salad','Veg Thali','Mysore Masala Dosa','Gulab Jamun','Butter Chicken','Masala Dosa'],
 cuisines:[null,'Paneer Butter Masala','Veg Hakka Noodles',null,'Quinoa Salad',null],
 meals:['Hyderabadi Chicken Biryani',null,'Egg Fried Rice',null,null,null]
};
const lookup=new Map<string,PhotoKey>();
for(const [sheet,names] of Object.entries(families) as [PhotoSheet,readonly (string|null)[]][]){
 const columns=names.length===12?4:3,rows=names.length/columns;
 names.forEach((n,tile)=>{if(n)lookup.set(n.toLowerCase(),{sheet,tile,columns,rows});});
}
export function dishPhotoKey(name:string):PhotoKey|undefined{
 return lookup.get(name.trim().replace(/\s*\((?:regular|large|special|combo)\)\s*$/i,'').toLowerCase());
}
