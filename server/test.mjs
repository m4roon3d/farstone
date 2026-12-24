import { readFileSync } from 'node:fs';
import { Miniflare } from 'miniflare';
import http from 'node:http';
/* stands in for Ola Maps */
let asked='';const fake=http.createServer((q,r)=>{asked=q.url;r.setHeader('content-type','application/json');r.end('{"routes":[{"overview_polyline":"abc","travel_advisory":"0,3,10","legs":[{"distance":100,"duration":20,"start_address":"x"}],"extra":1}]}');}).listen(8799);
const conf={modules:true,script:readFileSync(new URL('worker.js',import.meta.url),'utf8'),compatibilityDate:'2026-08-01',durableObjects:{BOX:{className:'Box',useSQLite:true},SPEEDS:{className:'Speeds',useSQLite:true},AREA:{className:'Area',useSQLite:true}}};
const mf=new Miniflare({...conf,bindings:{OLA_KEY:'k y',OLA_URL:'http://127.0.0.1:8799'}}),bare=new Miniflare(conf);
const O={origin:'https://m4roon3d.github.io'},f=async(p,o={})=>{const r=await mf.dispatchFetch('http://x'+p,{...o,headers:{...O,...o.headers}});return [r.status,await r.json().catch(()=>null)]};
const id='a'.repeat(32),ow='b'.repeat(64),put=(base,data,owner=ow,k='sync')=>f(`/v1/box/${id}?kind=${k}`,{method:'PUT',headers:{'x-owner':owner},body:JSON.stringify({base,data})});
const T=[],is=(n,a,b)=>T.push([n,JSON.stringify(a)===JSON.stringify(b)||[a,b]]);
is('missing',(await f('/v1/box/'+id))[0],404);is('first',(await put(0,'QUJD'))[1].v,1);is('second',(await put(1,'REVG'))[1].v,2);
const c=await put(1,'WFla');is('conflict',[c[0],c[1].data],[409,'REVG']);is('other owner',(await put(2,'WFla','c'.repeat(64)))[0],403);is('read',(await f('/v1/box/'+id))[1].data,'REVG');
is('bad data',(await put(2,'<x>'))[0],400);is('too big',(await put(2,'A'.repeat(500000)))[0],413);is('trip too big',(await put(2,'A'.repeat(9000),ow,'trip'))[0],413);
is('wrong delete',(await f('/v1/box/'+id,{method:'DELETE',headers:{'x-owner':'c'.repeat(64)}}))[1].ok,false);is('delete',(await f('/v1/box/'+id,{method:'DELETE',headers:{'x-owner':ow}}))[1].ok,true);is('gone',(await f('/v1/box/'+id))[0],404);
const k='c:6487:38793:2:1a',S=r=>f('/v1/speeds',{method:'POST',body:JSON.stringify([[k,r],['junk',1],[k.replace('c:','c:9'),99]])});
await S(2);await S(2);await S(3);is('hidden until 4',(await f('/v1/speeds?k='+k))[1],{});is('accepted',(await S(3))[1].ok,1);is('average',(await f('/v1/speeds?k='+k+',bad'))[1][k],[2.5,4]);
is('stranger',(await f('/v1/speeds',{headers:{origin:'https://evil.test'}}))[0],403);const p=await mf.dispatchFetch('http://x/v1/speeds',{method:'OPTIONS',headers:O});is('cors',[p.status,p.headers.get('access-control-allow-origin')],[204,O.origin]);
const ask=(m,b)=>m.dispatchFetch('http://x/v1/traffic',{method:'POST',headers:O,body:JSON.stringify(b)}),pp=[[12.97,77.57],[12.98,77.59],[12.99,77.64]];
{const r=await ask(mf,{p:pp});is('traffic',[r.status,await r.json(),/origin=12\.97%2C77\.57&destination=12\.99%2C77\.64/.test(asked),/waypoints=12\.98%2C77\.59/.test(asked),/traffic_metadata=true/.test(asked)],[200,[{c:'abc',a:'0,3,10',l:[[100,20]]}],true,true,true]);}
is('traffic only in India',(await ask(mf,{p:[[43.7,7.4],[12.9,77.5]]})).status,400);is('traffic wants two places',(await ask(mf,{p:[[12.9,77.5]]})).status,400);is('no more than twelve',(await ask(mf,{p:Array(13).fill([12.9,77.5])})).status,400);is('no key, no traffic',(await ask(bare,{p:pp})).status,404);
{const n=await mf.getDurableObjectNamespace('SPEEDS'),c=n.get(n.idFromName('t'));is('monthly stop',[await c.spend(2,9),await c.spend(2,9),await c.spend(2,9)],[true,true,false]);}
const w=c=>c.repeat(32),P=(p,b)=>f('/v1/'+p,{method:'POST',body:JSON.stringify(b)}),sq='51_310',near=async()=>(await f('/v1/area?s='+sq+',junk'))[1][sq],R=(who,o={})=>P('road',{t:'pothole',lat:12.9716,lon:77.5946,h:90,who:w(who),...o});
const r1=(await R('a'))[1];is('road report',[r1.sq,(await near()).road.length,(await near()).road[0][5]],[sq,1,1]);is('same pothole confirms',[(await R('b',{lat:12.97165}))[1].id===r1.id,(await near()).road[0][5]],[true,2]);
is('same person counts once',[(await R('b'))[1].id===r1.id,(await near()).road[0][5]],[true,2]);is('other side is separate',(await R('a',{h:270}))[1].id!==r1.id,true);const r3=(await R('c',{t:'water',lat:12.98}))[1];is('three',(await near()).road.length,3);
await P('vote',{sq,id:r3.id,yes:false,who:w('c')});is('own report withdrawn',(await near()).road.length,2);await P('vote',{sq,id:r1.id,yes:false,who:w('d')});is('one no keeps it',(await near()).road.length,2);await P('vote',{sq,id:r1.id,yes:false,who:w('e')});is('two of each clears it',(await near()).road.length,1);
is('bad road',[(await R('a',{t:'constructor'}))[0],(await R('a',{lat:'12'}))[0],(await R('a',{h:900}))[0],(await R('zz'))[0]],[400,400,400,400]);
for(let i=0;i<45;i++)await R('f',{lat:12.8+i*.004,lon:77.6});is('one person has a limit',(await near()).road.filter(r=>r[3]===77.6).length<=40,true);
const pk='12.9716,77.5946,0123abcd',X=(who,r,k=pk)=>P('fix',{k,r,who:w(who)});await X('a','closed');is('fix',(await near()).fix,[[pk,'closed',1]]);await X('a','closed');await X('b','closed');is('two people',(await near()).fix[0][2],2);await X('c','ok');is('someone disagrees',(await near()).fix[0][2],1);await X('b','ok');is('changed mind',(await near()).fix,[]);is('bad fix',[(await X('a','rude'))[0],(await X('a','closed','x'))[0]],[400,400]);
for(const[n,r]of T)console.log(r===true?'ok  ':'FAIL',n,r===true?'':JSON.stringify(r));await mf.dispose();process.exit(T.some(x=>x[1]!==true)?1:0);
