/* ---------- The site's own index: search, nearby, hazards and addresses without outside servers ---------- */
const Local=(()=>{ let w=null, n=0; const P=new Map();
  const call=(act,arg,ms=7000)=>!w?Promise.resolve(null):new Promise(ok=>{ const id=++n, t=setTimeout(()=>{ P.delete(id); ok(null); },ms); P.set(id,r=>{ clearTimeout(t); ok(r); }); w.postMessage({ id, act, arg }); });
  if (/^https?:$/.test(location.protocol)) try { w=new Worker('search.js'); w.onmessage=e=>{ P.get(e.data.id)?.(e.data.r); P.delete(e.data.id); }; w.onerror=()=>{ w=null; P.forEach(f=>f(null)); P.clear(); }; } catch { w=null; }
  return { info:null, search:(q,lat,lon)=>call('search',{ q, lat, lon }), nearby:(kinds,b)=>call('nearby',{ kinds, box:[b.getSouth(),b.getWest(),b.getNorth(),b.getEast()] }), hazards:box=>call('hazards',{ box }), reverse:(lat,lon)=>call('reverse',{ lat, lon },4000), start(){ call('ready',null,20000).then(i=>this.info=i); } }; })();
Local.start();
const KINDS=[['restaurant','fast_food','food_court'],['cafe'],['fuel'],['atm'],['pharmacy'],['supermarket','convenience','greengrocer','grocery'],['hotel','guest_house','hostel'],['parking'],['charging_station'],['hospital','clinic'],['attraction','museum','viewpoint','gallery','zoo'],['park','garden','playground'],['toilets'],['station','halt','bus_station']];
