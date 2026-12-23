// Real searches against a built index: node tests/search.mjs INDEX_DIR
import {readFileSync} from 'node:fs';
globalThis.fetch=async u=>{try{const b=readFileSync(process.argv[2]+'/'+u.replace('data/','').split('?')[0],'utf8');return{ok:true,json:async()=>JSON.parse(b)}}catch{return{ok:false}}};
const src=readFileSync(new URL('../src/search.js',import.meta.url),'utf8');const DO=new Function(src+';return DO')();
const at={lat:12.9763,lon:77.5929};let t=performance.now();await DO.search({q:'x',...at});console.log('first load ms',Math.round(performance.now()-t));
const want={'koramangla':/koramangala/i,'cubbon park':/cubbon park/i,'MG Road':/mahatma gandhi|m\.? ?g\.? road/i,'lalbagh':/lal ?bagh/i,'indiranagar':/indira ?nagar/i,'brigde road':/brigade road/i,'bangalore palace':/palace/i,'mysore':/mysuru|mysore/i,'vidhana soudha':/vidhana soudha/i,'nandi hills':/nandi/i,'chennai':/chennai/i,'kempegowda international airport':/kempegowda/i,'hyderabad':/hyderabad/i};
let bad=0;for(const q in want){t=performance.now();const r=await DO.search({q,...at})||[],ok=r.slice(0,3).some(x=>want[q].test(x.name));if(!ok)bad++;console.log(ok?'ok  ':'MISS',q.padEnd(32),String(Math.round(performance.now()-t)).padStart(4)+'ms ',r.slice(0,3).map(x=>`${x.name} [${x.kind}, ${x.sub}]`).join(' | '))}
const R=[[12.9784,77.6408,'Indiranagar'],[12.9352,77.6245,'Koramangala'],[12.9250,77.5938,'Jayanagar'],[13.0035,77.5647,'Malleshwaram'],[12.8452,77.6602,'Electronic City'],[12.2958,76.6394,'Mysuru']];
for(const [la,lo,n] of R){const c=async k=>{const r=await DO.nearby({kinds:k,box:[la-.027,lo-.027,la+.027,lo+.027]});return r.length+' ('+r.filter(p=>/^[NWR]/.test(p.osm)).length+' from OSM)'};t=performance.now();console.log('around',n.padEnd(16),'food',await c(['restaurant','fast_food','food_court','ice_cream','bakery']),'| cafes',await c(['cafe']),'| banks, ATMs',await c(['atm','bank']),'| pharmacies',await c(['pharmacy']),Math.round(performance.now()-t)+'ms')}
for(const q of ['truffles','empire restaurant','sbi atm','apollo pharmacy','corner house']){const r=await DO.search({q,lat:12.9352,lon:77.6245});console.log('find',q.padEnd(20),r.slice(0,3).map(x=>`${x.name} [${x.kind}, ${x.sub}]`).join(' | '))}
console.log('nandi:',(await DO.search({q:'nandi',lat:13.37,lon:77.683})).map(x=>x.name+' ['+x.kind+']').join(' | '));
console.log('petrol',(await DO.nearby({kinds:['fuel'],box:[12.95,77.57,12.99,77.62]})).length,'hazards',(await DO.hazards({box:[12.93,77.55,12.99,77.62]})).reduce((a,h)=>(a[h[0]]=(a[h[0]]||0)+1,a),{}),'rev',(await DO.reverse({lat:12.9719,lon:77.6012})).name);

if(bad>2){console.error(bad+' searches missed');process.exit(1)}
