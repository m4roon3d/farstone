/* ---------- Android Auto: this same page runs again on the car's screen, map only. The car's own buttons and lists (Car.kt) choose where to go,
   and the drive runs exactly as on the phone. When the phone page started the drive, this page only shows it: the route and where the car is ---------- */
const Auto=(()=>{ const on=!!App?.F.car?.(); let area={ l:0, t:0, r:0, b:0 }, seen='', mirror=null;
  if (on) document.documentElement.classList.add('auto');
  /* where to go from the car: home, work, recent places and starred ones */
  function list() { const L=[], add=(p,k)=>{ if (p&&!L.some(x=>Math.abs(x.lat-p.lat)<1e-4&&Math.abs(x.lon-p.lon)<1e-4)) L.push({ k, name:k==='home'||k==='work'?tr(human(k)):nameIn(p)||p.name||tr('Unnamed place'), sub:p.sub||p.addr||'', lat:+p.lat, lon:+p.lon }); };
    add(S.saved.find(p=>p.list==='home'),'home'); add(S.saved.find(p=>p.list==='work'),'work'); S.recent.slice(0,6).forEach(p=>add(p,'last')); S.saved.filter(p=>p.list==='star').slice(0,8).forEach(p=>add(p,'star')); return L.slice(0,12); }
  function tell() { const j=JSON.stringify(list()); if (j!==seen) { seen=j; App.F.places(j); } }
  function go(lat,lon,name) { if (N) stop(); if (S.mode!=='car'&&S.mode!=='moto') S.mode='car'; const p={ name, lat, lon, sub:'' };
    needMe(async()=>{ S.skip=[]; S.pick=null; S.place=p; S.stops=[mePlace(),p]; await plan(); const r=S.routes[S.ri]; if (r) drive(r,false); else App.F.note(tr(S.err?'Couldn’t find a route. Check your connection.':'Couldn’t find a route.')); }); }
  /* the visible part of the car's screen, in the page's pixels, so the car sits inside it */
  const pad=h=>({ top:area.t+(h-area.t-area.b)*.36, bottom:area.b+(h-area.t-area.b)*.06, left:area.l, right:area.r });
  /* a drive the phone started: draw its route and keep the car in view */
  function show(j) { mirror=j; if (N) return; if (!j) { setData('route',FC([])); map.easeTo({ pitch:0, bearing:0, duration:600 }); return; } const c=[]; for (let i=0;i<j.c.length;i+=2) c.push([j.c[i],j.c[i+1]]); setData('route',FC([LS(c)])); }
  function fix(lat,lon,acc,v,h) { if (!mirror||N||!map) return; map.easeTo({ center:[lon,lat], zoom:16.4, pitch:48, bearing:h??map.getBearing(), padding:pad(innerHeight), duration:900 }); }
  if (on) { const f0=window.farstonePlace; window.farstonePlace=(...a)=>{ f0(...a); fix(...a); };
    Object.assign(window,{ farstoneGo:go, farstoneMirror:show, farstoneCarEnd:()=>{ if (N) stop(); },
      farstoneArea:(l,t,r,b)=>{ area={ l, t, r, b }; if (!N&&map) map.setPadding({ top:t, bottom:b, left:l, right:r }); },
      farstonePan:(x,y)=>{ if (!map) return; if (N) { N.follow=false; } map.panBy([x,y],{ duration:0 }); },
      farstoneZoom:(k,x,y)=>{ if (!map) return; if (N) N.follow=false; const z=map.getZoom()+Math.log2(k); x==null?map.zoomTo(z,{ duration:250 }):map.zoomTo(z,{ duration:0, around:map.unproject([x,y]) }); },
      farstoneCentre:()=>{ if (N) { N.follow=true; locBtn(); } else if (S.me) toMe(); } });
    setTimeout(()=>watch(false),1500); setTimeout(function again() { tell(); setTimeout(again,20000); },2500); }
  return { on, pad }; })();
