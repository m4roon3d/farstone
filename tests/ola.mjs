// Asks Ola Maps for real routes and prints what comes back. The key is never printed.
const K=process.env.OLA_KEY; if (!K) { console.log('No OLA_KEY secret'); process.exit(1); }
const short=(o,d=0)=>Array.isArray(o)?o.length?[short(o[0],d+1),`…${o.length}`]:[]:o&&typeof o==='object'?Object.fromEntries(Object.entries(o).map(([k,v])=>[k,short(v,d+1)])):typeof o==='string'&&o.length>60?o.slice(0,60)+`…${o.length}`:o;
async function go(name,q) { const t=Date.now(), r=await fetch(`https://api.olamaps.io/routing/v1/directions?${new URLSearchParams({ ...q, api_key:K })}`,{ method:'POST', headers:{ 'X-Request-Id':crypto.randomUUID() } }), s=await r.text(); console.log(`\n== ${name}: ${r.status} in ${Date.now()-t} ms, ${s.length} bytes`); let j; try { j=JSON.parse(s); } catch { console.log(s.slice(0,300)); return; }
  if (!r.ok) { console.log(JSON.stringify(j).slice(0,400)); return; } if (q.full) console.log(JSON.stringify(short(j),null,1).slice(0,5000)); for (const x of j.routes||[]) console.log('route',JSON.stringify(x.legs.map(l=>[l.distance,l.duration,l.readable_duration])),'summary',x.summary,'advisory',String(x.travel_advisory).slice(0,260)); return j; }
const A='12.9767,77.5713', B='12.9698,77.6413', O={ overview:'full', traffic_metadata:'true', steps:'false', mode:'driving' };
await go('one way',{ origin:A, destination:B, ...O, full:1 });
await go('alternatives',{ origin:A, destination:B, ...O, alternatives:'true' });
await go('through points',{ origin:A, destination:B, ...O, waypoints:'12.9763,77.5929|12.9750,77.6070' });
await go('two wheeler',{ origin:A, destination:B, ...O, mode:'bike' });
