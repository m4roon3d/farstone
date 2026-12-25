/* a shared link reloads the page. Now and then the reload loses it, so it is also kept here for that moment */
try { const h=sessionStorage.getItem('farstone.link'); sessionStorage.removeItem('farstone.link'); if (h&&!/^#[tlpqg]=/.test(location.hash)) /* a map that was still moving may have put its own position there */ history.replaceState(history.state,'',h); } catch {}
/* ---------- Small helpers ---------- */
const $ = (s, r=document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#'+c.charCodeAt(0)+';');
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('farstone.'+k) ?? localStorage.getItem('kos.'+k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('farstone.'+k, JSON.stringify(v)); } catch {} } };
const rad = Math.PI/180;
function hav(a, b) { const x = Math.sin((b[1]-a[1])*rad/2), y = Math.sin((b[0]-a[0])*rad/2); return 12742000*Math.asin(Math.sqrt(x*x + Math.cos(a[1]*rad)*Math.cos(b[1]*rad)*y*y)); }
function brg(a, b) { const y = Math.sin((b[0]-a[0])*rad)*Math.cos(b[1]*rad), x = Math.cos(a[1]*rad)*Math.sin(b[1]*rad) - Math.sin(a[1]*rad)*Math.cos(b[1]*rad)*Math.cos((b[0]-a[0])*rad); return (Math.atan2(y,x)/rad+360)%360; }
const turn = (a, b) => ((b-a+540)%360)-180;
const FC = f => ({ type:'FeatureCollection', features:f }), LS = (c, p={}) => ({ type:'Feature', properties:p, geometry:{ type:'LineString', coordinates:c } }), PT = (c, p={}) => ({ type:'Feature', properties:p, geometry:{ type:'Point', coordinates:c } });
const UNIT={ en:{ km:'km', m:'m', min:'min', s:'min', h:'h', d:'d' }, kn:{ km:'ಕಿ.ಮೀ', m:'ಮೀ', min:'ನಿಮಿಷ', s:'ನಿ', h:'ಗಂ', d:'ದಿನ' }, hi:{ km:'किमी', m:'मी', min:'मिनट', s:'मि', h:'घं', d:'दिन' } }[store.get('lang',null)||({ kn:1, hi:1 }[(navigator.language||'').slice(0,2)]?navigator.language.slice(0,2):'en')];
function dist(m) { return m < 950 ? (m < 50 ? Math.max(0,Math.round(m/5)*5) : Math.round(m/10)*10)+' '+UNIT.m : (m < 9950 ? (m/1000).toFixed(1) : Math.round(m/1000).toLocaleString('en-IN'))+' '+UNIT.km; }
function dur(s) { const m = Math.max(1, Math.round(s/60)); if (m < 60) return m+' '+UNIT.min; const h = Math.floor(m/60); if (h >= 24) return Math.floor(h/24)+' '+UNIT.d+' '+(h%24)+' '+UNIT.h; return h+' '+UNIT.h+(m%60 ? ' '+(m%60)+' '+UNIT.s : ''); }
const clock = t => new Date(t).toLocaleTimeString(typeof LANG==='string'&&LANG!=='en'?'en-IN':[], { hour:'numeric', minute:'2-digit' });
/* a timer that also runs on GPS fixes: phones slow ordinary timers right down when the screen is off */
const LATER=new Set(), tick=()=>{ const n=Date.now(); for (const l of [...LATER]) if (n>=l.at) l.go(); };
function later(ms, f) { const l={ at:Date.now()+ms, go() { off(); f(); } }, t=setTimeout(l.go,ms), off=()=>{ clearTimeout(t); LATER.delete(l); }; LATER.add(l); return off; }
const pause = ms => new Promise(ok => later(ms, ok));
async function getJSON(url, { ms=9000, signal, ...o }={}) {
  const c = new AbortController(), t = later(ms, () => c.abort()); signal?.addEventListener('abort', () => c.abort());
  try { const r = await fetch(url, { ...o, signal:c.signal }); const j = await r.json().catch(() => null); if (!r.ok || !j) throw Object.assign(new Error('http '+r.status), { status:r.status, body:j }); return j; } finally { t(); }
}
/* ---------- Route geometry ---------- */
function decode(s, prec=1e6) { const c=[]; let i=0, la=0, lo=0; while (i<s.length) { for (const k of [0,1]) { let b, sh=0, r=0; do { b=s.charCodeAt(i++)-63; r|=(b&31)<<sh; sh+=5; } while (b>=32); const d=r&1?~(r>>1):r>>1; k?lo+=d:la+=d; } c.push([lo/prec, la/prec]); } return c; }
function measure(c) { const a = new Float64Array(c.length); for (let i=1;i<c.length;i++) a[i]=a[i-1]+hav(c[i-1],c[i]); return a; }
function idxAt(r, d) { let a=0, b=r.cum.length-1; while (a<b-1) { const m=(a+b)>>1; r.cum[m]<=d ? a=m : b=m; } return a; }
function at(r, d) { d=Math.max(0,Math.min(r.len,d)); const i=idxAt(r,d), A=r.c[i], B=r.c[i+1]||A, s=(r.cum[i+1]??r.cum[i])-r.cum[i], f=s?(d-r.cum[i])/s:0; return [A[0]+(B[0]-A[0])*f, A[1]+(B[1]-A[1])*f]; }
function slice(r, a, b) { a=Math.max(0,a); b=Math.min(r.len,b); const o=[at(r,a)]; for (let i=idxAt(r,a)+1;i<r.c.length&&r.cum[i]<b;i++) if (r.cum[i]>a) o.push(r.c[i]); o.push(at(r,b)); return o; }
const headAt = (r, d) => brg(at(r, Math.max(0,d-4)), at(r, Math.min(r.len,d+14)));
/* h: which way the phone is going, so the far side of a divided road isn't taken for this side */
function snap(r, p, from=0, to=Infinity, h=null) { let best={ off:Infinity, d:0, e:Infinity }; const k=Math.cos(p[1]*rad); for (let i=idxAt(r,Math.max(0,from)); i<r.c.length-1 && r.cum[i]<=to; i++) { const A=r.c[i],B=r.c[i+1],vx=(B[0]-A[0])*k,vy=B[1]-A[1],wx=(p[0]-A[0])*k,wy=p[1]-A[1],l=vx*vx+vy*vy,t=l?Math.max(0,Math.min(1,(vx*wx+vy*wy)/l)):0,ex=wx-t*vx,ey=wy-t*vy,off=Math.sqrt(ex*ex+ey*ey)*111195; if (off<best.e) { const e=h!=null&&Math.abs(turn(h,brg(A,B)))>100?off+30:off; if (e<best.e) best={ off, e, d:r.cum[i]+t*(r.cum[i+1]-r.cum[i]) }; } } return best; }
function finish(r) { r.cum=measure(r.c); r.len=r.cum[r.cum.length-1]; let t=0; for (const m of r.man) { m.d=r.cum[Math.min(m.i,r.c.length-1)]; m.t0=t; t+=m.time; } r.time=t; const L=[...r.man].filter(m=>m.street).sort((a,b)=>b.len-a.len); r.via=[...new Set(L.map(m=>m.street))].slice(0,2).join(' and '); return r; }
function leftTime(r, d) { let k=0; for (let j=0;j<r.man.length;j++) if (r.man[j].d<=d) k=j; const m=r.man[k], n=r.man[k+1], span=(n?n.d:r.len)-m.d, f=span>0?Math.min(1,(d-m.d)/span):1; return Math.max(0, r.time-m.t0-f*m.time); }

/* ---------- Services, each with a fallback ---------- */
const VAL='https://valhalla1.openstreetmap.de/', MODES={ car:{ n:'Car', v:'auto', o:'car' }, moto:{ n:'Two-wheeler', v:'motorcycle', o:'car' }, bike:{ n:'Cycle', v:'bicycle', o:'bike' }, walk:{ n:'Walk', v:'pedestrian', o:'foot' } };
/* the Android app answers from a downloaded area when it can; the online service has the rest */
const vq = async (path, body, ms) => { if (App&&/^(route|sources_to_targets)$/.test(path)) { const r=await App.route(path,body); if (r?.trip||r?.sources_to_targets) return r; if (r&&!navigator.onLine) throw Object.assign(new Error('route'),{ body:r }); } return vqNet(path,body,ms); };
const vqNet = (path, body, ms) => getJSON(VAL+path+'?json='+encodeURIComponent(JSON.stringify(body)), { ms });
function costing(mode, avoid) { const v=MODES[mode].v, o={}; if (mode==='car'||mode==='moto') { if (avoid.tolls) o.use_tolls=0; if (avoid.highways) o.use_highways=0; if (avoid.narrow&&mode==='car') Object.assign(o,{ alley_factor:6, service_factor:2, service_penalty:60, use_living_streets:0 }); } if (avoid.ferries) o.use_ferry=0; return { costing:v, costing_options:{ [v]:o } }; }
function fromValhalla(t) { const c=[], man=[], legs=[]; t.legs.forEach((l,li) => { const g=decode(l.shape), off=c.length?c.length-1:0; c.push(...(c.length?g.slice(1):g)); l.maneuvers.forEach((m,k) => { if (li && k===0 && m.type<4) return void man.push({ i:off, type:8, text:m.instruction, say:m.verbal_pre_transition_instruction, street:m.street_names?.[0], len:m.length*1000, time:m.time }); man.push({ i:off+m.begin_shape_index, type:m.type, text:m.instruction, say:m.verbal_pre_transition_instruction||m.instruction, alert:m.verbal_transition_alert_instruction, street:m.street_names?.[0], sign:m.sign?.exit_toward_elements?.map(e=>e.text).slice(0,2).join(', '), exit:m.roundabout_exit_count, len:m.length*1000, time:m.time, lanes:m.lanes, stop:m.type>=4&&m.type<=6&&li<t.legs.length-1 }); }); legs.push(c.length-1); });
  return finish({ c, man, legs, toll:t.summary.has_toll, ferry:t.summary.has_ferry }); }
function fromOSRM(r) { const c=[], man=[], legs=[], MT={ left:15,right:10,'slight left':16,'slight right':9,'sharp left':14,'sharp right':11,straight:8,uturn:12 }, D={ left:'left',right:'right','slight left':'slightly left','slight right':'slightly right','sharp left':'sharp left','sharp right':'sharp right' };
  r.legs.forEach((l,li) => { l.steps.forEach(s => { const g=decode(s.geometry), i=c.length?c.length-1:0; c.push(...(c.length?g.slice(1):g)); const m=s.maneuver, on=s.name||s.ref, rb=/roundabout|rotary/.test(m.type); if (li&&m.type==='depart') return;
      const type=m.type==='arrive'?4:m.type==='depart'?1:rb?(/exit/.test(m.type)?27:26):MT[m.modifier]||8;
      const text=m.type==='arrive'?(li<r.legs.length-1?'You have reached your stop':'You have arrived'):m.type==='depart'?'Head out'+(on?' on '+on:''):type===26?`At the roundabout take exit ${m.exit||1}`+(on?` onto ${on}`:''):type===27?'Leave the roundabout'+(on?' onto '+on:''):type===12?'Make a U-turn':type===8?'Continue'+(on?' on '+on:''):`${m.type==='fork'||m.type==='off ramp'?'Keep':'Turn'} ${D[m.modifier]||''}`+(on?` onto ${on}`:'');
      man.push({ i, type, text, say:text, street:on, exit:m.exit, len:s.distance, time:s.duration, stop:type===4&&li<r.legs.length-1 }); }); legs.push(c.length-1); });
  return finish({ c, man, legs }); }
/* quick: for a drive that has left its route. One answer, asked of both services if the first is slow. A stop with h only leaves that way */
async function routes(stops, mode, avoid, quick) {
  const p={ car:'driving', bike:'cycling', foot:'walking' }[MODES[mode].o], alts=stops.length===2;
  const first=async (ms, head=true) => { const locations=stops.map(s=>({ lat:+s.lat.toFixed(6), lon:+s.lon.toFixed(6), type:s.thru?'through':'break', ...(head&&s.h!=null?{ heading:Math.round(s.h+360)%360, heading_tolerance:60 }:{}) }));
    try { const j=await vq('route', { locations, ...costing(mode,avoid), ...(S.skip.length?{ exclude_locations:S.skip }:{}), alternates:alts&&!quick?2:0, turn_lanes:true, units:'kilometers', language:'en-US' }, ms); return [j.trip, ...(j.alternates||[]).map(a=>a.trip)].map(fromValhalla); }
    catch (e) { const none=e.body?.error_code===442||e.body?.error_code===171; if (none&&head&&stops.some(s=>s.h!=null)) return first(ms,false); throw none?Object.assign(new Error('No road connects these places for this way of travelling.'),{ none }):e; } };
  const second=async ms => { if (stops.some(s=>s.thru)) throw new Error('none'); const j=await getJSON(`https://routing.openstreetmap.de/routed-${MODES[mode].o}/route/v1/${p}/${stops.map(s=>s.lon.toFixed(6)+','+s.lat.toFixed(6)).join(';')}?steps=true&overview=false&geometries=polyline6&alternatives=${alts&&!quick}`+(stops.some(s=>s.h!=null)?`&bearings=${stops.map(s=>s.h!=null?`${Math.round(s.h+360)%360},60`:'').join(';')}`:''), { ms });
      const o=j.routes.map(fromOSRM); if (Object.values(avoid).some(Boolean)||S.skip.length) o.forEach(r=>r.noAvoid=true); return o; };
  try {
    if (!quick) return await first(14000).catch(e=>{ if (e.none) throw e; return second(16000); });
    const a=first(8000); return await Promise.any([a, Promise.race([a.then(()=>true,()=>false),pause(2200)]).then(ok=>{ if (ok===true) throw 0; return second(8000); })]);
  } catch (e) { if (e.none) throw e; throw new Error(navigator.onLine ? 'The route service didn’t answer. Try again in a moment.' : 'You’re offline. Connect and try again.'); }
}
const cache = new Map();
function photonPlace(f) { const p=f.properties, [lon,lat]=f.geometry.coordinates, st=[p.housenumber,p.street].filter(Boolean).join(' '), name=p.name||st||p.city||p.county||'Unnamed place'; return { name, lat, lon, sub:[...new Set([st!==name&&st,p.district,p.city!==name&&p.city,p.state!==name&&p.state,p.country!==name&&p.country].filter(Boolean))].slice(0,4).join(', '), kind:p.osm_value, osm:p.osm_type?p.osm_type+p.osm_id:null, ext:p.extent }; }
function nomPlace(f) { const parts=f.display_name.split(', '); return { name:f.name||parts[0], lat:+f.lat, lon:+f.lon, sub:parts.slice(1).filter(x=>x!==f.name).slice(0,4).join(', '), kind:f.type, osm:f.osm_type?f.osm_type[0].toUpperCase()+f.osm_id:null, ext:f.boundingbox&&[+f.boundingbox[2],+f.boundingbox[1],+f.boundingbox[3],+f.boundingbox[0]] }; }
let photonDown = 0;
async function suggest(q, signal) {
  const c=map.getCenter(), z=Math.round(map.getZoom()), key=q.toLowerCase()+'|'+c.lat.toFixed(1)+','+c.lng.toFixed(1); if (cache.has(key)) return cache.get(key);
  let out; if (Date.now()>photonDown) try { const j=await getJSON(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${c.lat.toFixed(3)}&lon=${c.lng.toFixed(3)}&zoom=${Math.max(3,Math.min(16,z))}&location_bias_scale=.3&limit=9&lang=en`, { signal, ms:5000 }); out=j.features.map(photonPlace); } catch (e) { if (signal?.aborted) throw e; photonDown=Date.now()+60000; }
  if (!out) { await new Promise(r=>setTimeout(r,500)); if (signal?.aborted) throw new Error('stale'); const b=map.getBounds(); out=(await getJSON(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=jsonv2&limit=8&accept-language=en&viewbox=${b.getWest()},${b.getNorth()},${b.getEast()},${b.getSouth()}`, { signal })).map(nomPlace); }
  const seen=new Set(); out=out.filter(p=>{ const k=p.name+p.sub; return seen.has(k)?false:seen.add(k); }); cache.set(key,out); if (cache.size>120) cache.delete(cache.keys().next().value); return out;
}
async function whatsAt(lon, lat) { const own=await Local.reverse(lat,lon); if (own) return own; try { const j=await getJSON(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}&lang=en&limit=1`, { ms:5000 }); if (j.features[0]) return photonPlace(j.features[0]); } catch {} return nomPlace(await getJSON(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=jsonv2&accept-language=en`)); }
const OVP=['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter','https://overpass.private.coffee/api/interpreter','https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
let ovp=0; async function overpass(q, ms=9000) { let err; for (let k=0;k<OVP.length;k++) { const i=(ovp+k)%OVP.length; try { const j=await getJSON(OVP[i]+'?data='+encodeURIComponent('[out:json][timeout:15];'+q), { ms }); if (j.remark&&!j.elements?.length) throw new Error(j.remark); ovp=i; return j.elements; } catch (e) { err=e; } } throw err; }
const SKY = c => c===0||c===1?['sun','Clear sky']:c<=3?['cloud','Cloudy']:c<=48?['cloud','Fog']:c>=95?['rain','Thunderstorm']:c>=71&&c<=77?['cloud','Snow']:['rain','Rain'];
async function weather(pts) { /* pts: [{lat,lon,t}] → [{temp,icon,word,wet}] at that hour */
  try { const j=await getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${pts.map(p=>p.lat.toFixed(2))}&longitude=${pts.map(p=>p.lon.toFixed(2))}&hourly=temperature_2m,precipitation_probability,weather_code&forecast_days=3&timeformat=unixtime`, { ms:6000 }), a=Array.isArray(j)?j:[j];
    return a.map((w,i)=>{ let k=w.hourly.time.findIndex(t=>t*1000>pts[i].t)-1; k=Math.max(0,k<-1?w.hourly.time.length-1:k); const [icon,word]=SKY(w.hourly.weather_code[k]); return { temp:Math.round(w.hourly.temperature_2m[k]), icon, word, wet:w.hourly.precipitation_probability[k]>=50||icon==='rain' }; });
  } catch { return Promise.all(pts.map(async p=>{ const j=await getJSON(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${p.lat.toFixed(2)}&lon=${p.lon.toFixed(2)}`), s=j.properties.timeseries; let e=s[0]; for (const x of s) if (Date.parse(x.time)<=p.t) e=x; const code=(e.data.next_1_hours||e.data.next_6_hours||{summary:{symbol_code:'cloudy'}}).summary.symbol_code, wet=/rain|sleet|thunder/.test(code); return { temp:Math.round(e.data.instant.details.air_temperature), icon:wet?'rain':/clear|fair/.test(code)?'sun':'cloud', word:wet?(/thunder/.test(code)?'Thunderstorm':'Rain'):/snow/.test(code)?'Snow':/fog/.test(code)?'Fog':/clear|fair/.test(code)?'Clear sky':'Cloudy', wet }; })); }
}
/* "Mo-Fr 09:00-18:00; Sa 10:00-14:00" → open now? null when the pattern is beyond this */
function openNow(h, now=new Date()) { if (!h) return null; if (/^24\/7$/.test(h.trim())) return { open:true, text:'Open 24 hours' }; const D=['Su','Mo','Tu','We','Th','Fr','Sa'], dow=now.getDay(), m=now.getHours()*60+now.getMinutes(); let today=null;
  for (const rule of h.split(';').map(s=>s.trim()).filter(Boolean)) { if (/^PH/.test(rule)) continue; const x=rule.match(/^((?:(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?,?\s*)*)\s*(off|closed|(?:\d\d?:\d\d\s*-\s*\d\d?:\d\d\+?,?\s*)+)$/); if (!x) return null; const days=x[1].trim(); let hit=!days; for (const d of days.split(/[,\s]+/).filter(Boolean)) { const [a,b]=d.split('-').map(k=>D.indexOf(k)); if (b===undefined?a===dow:a<=b?dow>=a&&dow<=b:dow>=a||dow<=b) hit=true; } if (hit) today=/off|closed/.test(x[2])?[]:[...x[2].matchAll(/(\d+):(\d+)\s*-\s*(\d+):(\d+)/g)].map(t=>[+t[1]*60+ +t[2],+t[3]*60+ +t[4]]); }
  if (today===null) return { open:false, text:'Closed today' }; const f=t=>{ const d=new Date(now); d.setHours(0,t%1440,0,0); return clock(d); }; for (const [a,b] of today) { const e=b<=a?b+1440:b; if (m>=a&&m<e) return { open:true, text:'Open until '+f(b) }; } const nx=today.find(([a])=>a>m); return { open:false, text:nx?'Closed, opens '+f(nx[0]):'Closed now' }; }
