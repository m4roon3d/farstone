// Real searches against a built index: node tests/search.mjs INDEX_DIR
import {readFileSync} from 'node:fs';
globalThis.fetch=async u=>{try{const b=readFileSync(process.argv[2]+'/'+u.replace('data/','').split('?')[0],'utf8');return{ok:true,json:async()=>JSON.parse(b)}}catch{return{ok:false}}};
const src=readFileSync(new URL('../src/search.js',import.meta.url),'utf8');const DO=new Function(src+';return DO')();
const at={lat:12.9763,lon:77.5929};let t=performance.now();await DO.search({q:'x',...at});console.log('first load ms',Math.round(performance.now()-t));
const want={'koramangla':/koramangala/i,'cubbon park':/cubbon park/i,'MG Road':/mahatma gandhi|m\.? ?g\.? road/i,'lalbagh':/lal ?bagh/i,'indiranagar':/indira ?nagar/i,'brigde road':/brigade road/i,'bangalore palace':/palace/i,'mysore':/mysuru|mysore/i,'vidhana soudha':/vidhana soudha/i,'nandi hills':/nandi/i,'chennai':/chennai/i,'kempegowda international airport':/kempegowda/i,'hyderabad':/hyderabad/i};
let bad=0;for(const q in want){t=performance.now();const r=await DO.search({q,...at})||[],ok=r.slice(0,3).some(x=>want[q].test(x.name));if(!ok)bad++;console.log(ok?'ok  ':'MISS',q.padEnd(32),String(Math.round(performance.now()-t)).padStart(4)+'ms ',r.slice(0,3).map(x=>`${x.name} [${x.kind}, ${x.sub}]`).join(' | '))}
console.log('nandi:',(await DO.search({q:'nandi',lat:13.37,lon:77.683})).map(x=>x.name+' ['+x.kind+']').join(' | '));
console.log('petrol',(await DO.nearby({kinds:['fuel'],box:[12.95,77.57,12.99,77.62]})).length,'hazards',(await DO.hazards({box:[12.93,77.55,12.99,77.62]})).reduce((a,h)=>(a[h[0]]=(a[h[0]]||0)+1,a),{}),'rev',(await DO.reverse({lat:12.9719,lon:77.6012})).name);

if(bad>2){console.error(bad+' searches missed');process.exit(1)}
