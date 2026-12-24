/* ---------- Staying dry: when to leave, and somewhere to wait it out ---------- */
const Dry=(()=>{ const STEP=9e5, WET=.1, kept=new Map(); let told=0;
  const fits=()=>S.mode==='moto'||S.mode==='bike'||S.mode==='walk';
  /* rain in mm for each quarter of an hour at a few places, as [[time it ends, mm], …] */
  async function sky(pts) { const k=pts.map(p=>p[1].toFixed(2)+','+p[0].toFixed(2)).join('|')+Math.floor(Date.now()/6e5); if (kept.has(k)) return kept.get(k); let o;
    try { const j=await getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${pts.map(p=>p[1].toFixed(2))}&longitude=${pts.map(p=>p[0].toFixed(2))}&minutely_15=precipitation&forecast_minutely_15=20&timeformat=unixtime`,{ ms:7000 }); o=(Array.isArray(j)?j:[j]).map(w=>w.minutely_15.time.map((t,i)=>[t*1000,w.minutely_15.precipitation[i]||0])); }
    /* the backup only knows whole hours */
    catch { o=await Promise.all(pts.map(async p=>{ const s=(await getJSON(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${p[1].toFixed(2)}&lon=${p[0].toFixed(2)}`)).properties.timeseries.slice(0,7), l=[]; for (const x of s) { const t=Date.parse(x.time), mm=x.data.next_1_hours?.details?.precipitation_amount||0; for (let i=1;i<5;i++) l.push([t+i*STEP,mm/4]); } return l; })); }
    if (kept.size>20) kept.clear(); kept.set(k,o); return o; }
  const mm=(l,t)=>l.find(x=>x[0]>=t)?.[1]??0;
  async function onRoute(r,upd) { if (!fits()||r.dry||r.time>3*3600) return; const n=r.len<6000?2:r.len<20000?4:6, at0=Array.from({ length:n },(_,i)=>r.len*(i+.5)/n), pts=at0.map(d=>at(r,d)); let L; try { L=await sky(pts); } catch { return; }
    /* minutes in the rain for each time of leaving, every quarter of an hour for two hours */
    const now=Date.now(), wet=o=>{ let w=0; const m=Math.max(4,Math.ceil(r.time/180)); for (let i=0;i<m;i++) { const q=(i+.5)/m; if (mm(L[Math.min(n-1,Math.floor(q*n))],now+o*6e4+q*r.time*1000)>=WET) w+=r.time/m/60; } return Math.round(w); }, W=Array.from({ length:9 },(_,i)=>wet(i*15)); const best=W.indexOf(Math.min(...W)); r.dry={ at:now, wet:W[0], best, least:W[best], from:W.findIndex(x=>x>0) }; upd?.(); }
  function card(r) { const d=r.dry; if (!d||!fits()) return ''; const T=i=>clock(Math.ceil((d.at+i*STEP)/3e5)*3e5), cover=`<button class="btn" data-act="cat" data-i="14">${ic('rain')}Nearest cover</button>`; let h='', s='';
    if (!d.wet) { if (d.from<1) return ''; h=T$('Leave before {0} to stay dry',clock(Math.floor((d.at+(d.from-1)*STEP)/3e5)*3e5)); if (d.from===1) h='Leave now to stay dry'; s='Rain is forecast on the way soon after.'; }
    else if (d.best&&d.least<d.wet*.4) { h=T$(d.least?'Leave at {0} to miss most of the rain':'Leave at {0} to stay dry',T(d.best)); s=T$('Leaving now means about {0} in the rain.',dur(d.wet*60)); }
    else { h=T$('About {0} of rain on the way',dur(d.wet*60)); s='No drier time in the next two hours.'; }
    return `<div class="note"><b class="big">${h}</b><p class="mut"><small><span>${s}</span> <span>This is a forecast, and short showers can surprise it.</span></small></p>${d.wet?cover:''}</div>`; }
  /* on a ride: a word when rain is likely within twenty minutes, further along */
  async function watch(n) { if (n.sim||!fits()&&n.r||S.mode==='car'||Date.now()-(n.wx||0)<6e5) return; n.wx=Date.now(); if (Date.now()-told<24e5) return; const go=[0,10,20], pts=n.r?go.map(m=>at(n.r,Math.min(n.r.len,n.d+Math.max(4,n.v)*m*60))):[n.p]; try { const L=await sky(pts); if (N!==n) return; const now=Date.now(); if (mm(L[0],now)>=WET) return; for (const m of [5,10,15,20]) { const i=n.r?Math.min(2,Math.round(m/10)):0; if (n.r&&m*60>leftTime(n.r,n.d)) break; if (mm(L[i],now+m*6e4)>=WET) { told=now; say(`Rain is likely in about ${m} minutes`,T$('Rain is likely in about {0} minutes',m)); toast(T$('Rain is likely in about {0} minutes',m),6000); return; } } } catch {} }
  return { onRoute, card, watch, sky }; })();
