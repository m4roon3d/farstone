/* ---------- Where I parked: saved on this phone when a drive ends, and never sent anywhere ---------- */
S.park=store.get('park',true);
const Car={ at:store.get('car',null), m:null, was:null,
  set(p,mode,own) { this.at={ lat:+p[1].toFixed(6), lon:+p[0].toFixed(6), t:Date.now(), mode, own }; store.set('car',this.at); this.draw(); },
  clear() { if (!this.at) return; this.at=null; store.set('car',null); this.draw(); },
  /* counts how far and how fast a drive went, so a walk is never taken for one */
  moved(n,p,acc) { if (n.sim) return; const k=hav(n.gp,p); if (acc<60&&k<400) n.odo=(n.odo||0)+k; n.top=Math.max(n.top||0,n.gv||0); if (this.at&&n.odo>300&&n.top>5&&this.rides(n)) this.clear(); },
  rides:n=>!n.r||S.mode==='car'||S.mode==='moto',
  ended(n,arrived) { if (!S.park||n.sim||!n.gp||!(n.odo>300)||!(n.top>5)||!this.rides(n)||(!arrived&&n.gv>3)) return; this.set(n.gp,S.mode==='moto'?'moto':'car'); this.roll=Date.now(); setTimeout(()=>{ if (!N&&this.at) toast('Saved where you parked'); },1600); },
  /* still rolling towards a space just after arriving */
  fix(m) { if (this.roll&&this.at&&Date.now()-this.roll<24e4&&m.v>2.5&&m.acc<40&&hav([this.at.lon,this.at.lat],[m.lon,m.lat])<600) this.set([m.lon,m.lat],this.at.mode); },
  draw() { if (!map||!window.maplibregl) return; this.m?.remove(); this.m=null; const c=this.at; if (!c) return; this.m=mk(ic(c.mode),'parked',[c.lon,c.lat]); const e=this.m.getElement(); e.setAttribute('role','button'); e.setAttribute('aria-label',tr('Where you parked')); e.addEventListener('click',x=>{ x.stopPropagation(); if (!N) MORE.car(); }); },
  card() { const c=this.at; if (!c||Date.now()-c.t>7*864e5) return ''; const d=S.me?hav([S.me.lon,S.me.lat],[c.lon,c.lat]):null, day=new Date(c.t).toDateString()===new Date().toDateString(), t=day?clock(c.t):new Date(c.t).toLocaleDateString(LANG==='en'?[]:LANG+'-IN-u-nu-latn',{ weekday:'short', day:'numeric', month:'short' }); return `<div class="wide2"><button class="card" data-act="car">${ic(c.mode)}<span><b>Where you parked</b><small>${d==null?T$('Since {0}',t):T$('{0} away, since {1}',dist(d),t)}</small></span></button><button class="sq" data-act="carGone" aria-label="Forget where you parked">${ic('close')}</button></div>`; },
  block() { return `<h2>Parking</h2><button class="sw" role="switch" aria-checked="${S.park}" data-act="parkT"><span>Remember where I park<small>Saved when a drive ends. Stays on this phone.</small></span><i></i></button>`; } };
Object.assign(MORE,{ parkT:()=>{ S.park=!S.park; store.set('park',S.park); if (!S.park) Car.clear(); const y=body.scrollTop; V.you(); body.scrollTop=y; }, carGone:()=>{ Car.clear(); const y=body.scrollTop; V.home(); body.scrollTop=y; },
  parkHere:()=>{ const p=S.place; Car.set([p.lon,p.lat],S.mode==='moto'?'moto':'car',true); toast('Saved where you parked'); S.place=null; back(true); },
  car:()=>{ const c=Car.at; if (!c) return toast('No parking spot saved yet.'); needMe(()=>{ Car.was??=S.mode; S.mode=hav(origin(),[c.lon,c.lat])<4000?'walk':'car'; goTo({ name:tr('Where you parked'), lat:c.lat, lon:c.lon, sub:'' }); }); } });
/* straight to directions from here */
function goTo(p) { S.skip=[]; S.pick=null; S.place=p; S.stops=[mePlace(),p]; plan(); if (!S.me) needMe(()=>{ if (S.view==='dir'&&!S.stops[0]) { S.stops[0]=mePlace(); plan(); } }); }
