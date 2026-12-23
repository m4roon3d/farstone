// Real searches against a built index: node tests/search.mjs INDEX_DIR
import {readFileSync} from 'node:fs';
globalThis.fetch=async u=>{try{const b=readFileSync(process.argv[2]+'/'+u.replace('data/','').split('?')[0],'utf8');return{ok:true,json:async()=>JSON.parse(b)}}catch{return{ok:false}}};
const src=readFileSync(new URL('../src/search.js',import.meta.url),'utf8');const DO=new Function(src+';return DO')();
const at={lat:12.9763,lon:77.5929};let t=performance.now();await DO.search({q:'x',...at});console.log('first load ms',Math.round(performance.now()-t));
const want={'koramangla':/koramangala/i,'cubbon park':/cubbon park/i,'MG Road':/mahatma gandhi|m\.? ?g\.? road/i,'lalbagh':/lal ?bagh/i,'indiranagar':/indira ?nagar/i,'brigde road':/brigade road/i,'bangalore palace':/palace/i,'mysore':/mysuru|mysore/i,'vidhana soudha':/vidhana soudha/i,'nandi hills':/nandi/i,'chennai':/chennai/i,'kempegowda international airport':/kempegowda/i,'hyderabad':/hyderabad/i};
let bad=0;for(const q in want){t=performance.now();const r=await DO.search({q,...at})||[],ok=r.slice(0,3).some(x=>want[q].test(x.name));if(!ok)bad++;console.log(ok?'ok  ':'MISS',q.padEnd(32),String(Math.round(performance.now()-t)).padStart(4)+'ms ',r.slice(0,3).map(x=>`${x.name} [${x.kind}, ${x.sub}]`).join(' | '))}
const R=[[12.9784,77.6408,'Indiranagar'],[12.9352,77.6245,'Koramangala'],[12.9250,77.5938,'Jayanagar'],[13.0035,77.5647,'Malleshwaram'],[12.8452,77.6602,'Electronic City'],[12.2958,76.6394,'Mysuru']];
for(const [la,lo,n] of R){const c=async k=>{const r=await DO.nearby({kinds:k,box:[la-.027,lo-.027,la+.027,lo+.027]});return r.total};t=performance.now();console.log('around',n.padEnd(16),'food',await c(['restaurant','fast_food','food_court','ice_cream','bakery']),'| cafes',await c(['cafe']),'| banks, ATMs',await c(['atm','bank']),'| pharmacies',await c(['pharmacy']),Math.round(performance.now()-t)+'ms')}
for(const q of ['truffles','empire restaurant','sbi atm','apollo pharmacy','corner house']){const r=await DO.search({q,lat:12.9352,lon:77.6245});console.log('find',q.padEnd(20),r.slice(0,3).map(x=>`${x.name} [${x.kind}, ${x.sub}]`).join(' | '))}
console.log('nandi:',(await DO.search({q:'nandi',lat:13.37,lon:77.683})).map(x=>x.name+' ['+x.kind+']').join(' | '));
console.log('petrol',(await DO.nearby({kinds:['fuel'],box:[12.95,77.57,12.99,77.62]})).total,'hazards',(await DO.hazards({box:[12.93,77.55,12.99,77.62]})).reduce((a,h)=>(a[h[0]]=(a[h[0]]||0)+1,a),{}),'rev',(await DO.reverse({lat:12.9719,lon:77.6012})).name);

const food=['restaurant','fast_food','food_court','ice_cream','bakery'],blr=[12.945,77.565,12.999,77.62],V=await DO.nearby({kinds:food,box:blr,veg:true}),H=await DO.nearby({kinds:food,box:blr,hours:true});
console.log('pure veg',V.total,V.rows.slice(0,6).map(x=>x.name).join(' | '),'· with hours',H.total);if(!H.total||!V.total){console.error('listing details are missing');process.exit(1)}if(V.rows.some(x=>/non[ -]*veg/i.test(x.name))||H.rows.some(x=>!x.tags.opening_hours)){console.error('filters let the wrong places through');process.exit(1)}
const line=Array.from({length:200},(_,i)=>[77.5929+i*.0005,12.9763-i*.0006]);t=performance.now();const W=await DO.along({kinds:['fuel'],line});console.log('petrol along 17 km:',W.length,W.slice(0,4).map(x=>`${x.name} ${(x.along/1000).toFixed(1)} km, ${x.off} m off`).join(' | '),Math.round(performance.now()-t)+'ms');if(W.some((x,i)=>x.off>300||i&&x.along<W[i-1].along)){console.error('along is wrong');process.exit(1)}

if(bad>2){console.error(bad+' searches missed');process.exit(1)}
