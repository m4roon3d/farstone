/* ---------- Speed limits: only where the road's own limit is on the map, never a guess ---------- */
S.limit=store.get('limit',true);
const Limit={
  /* limits on roads faster than a town street are written for cars, so on two wheels they stay out of sight */
  fits:v=>v&&(S.mode!=='moto'||v<=60)?v:0,
  async onRoute(r,go=0) { if (r.lim) return; r.lim=[]; const gap=Math.max(20,r.len/2500), pts=[]; for (let d=gap/2;d<r.len;d+=gap) { const p=at(r,d); pts.push([+p[0].toFixed(6),+p[1].toFixed(6),Math.round(headAt(r,d)),d]); } const v=await Local.limits(pts); if (!v) { r.lim=null; if (Local.info&&go<4) { await pause(6000+go*6000); if (S.routes.includes(r)&&(S.view==='dir'||N)) this.onRoute(r,go+1); } return; } const L=[]; v.forEach((x,i)=>{ const a=pts[i][3]-gap/2, b=a+gap, o=L[L.length-1]; if (!x) return; if (o&&o[2]===x&&a-o[1]<=90) o[1]=b; else L.push([a,b,x]); }); r.lim=L.filter(l=>l[1]-l[0]>=60); },
  now(n) { if (n.r) return this.fits(n.r.lim?.find(l=>n.d>=l[0]&&n.d<l[1])?.[2]); if (!(n.lt>Date.now()-2500)&&n.gp&&n.v>2) { n.lt=Date.now(); Local.limits([[n.gp[0],n.gp[1],n.gh??n.b]]).then(v=>{ const x=v?.[0]||0; n.lz=x&&x===n.lx?x:n.lz===x?x:0; n.lx=x; }); } return this.fits(n.lz); },
  /* called with every update of the drive panel */
  show(n) { const v=S.limit&&S.mode!=='walk'&&S.mode!=='bike'?this.now(n):0, e=$('#limit'), k=Math.round(n.v*3.6), over=v>0&&k>v+Math.max(3,v*.05); if (e.was!==v) { e.was=v; e.hidden=!v; e.textContent=v||''; e.setAttribute('aria-label',v?T$('Speed limit {0}',v):''); }
    $('#speed').classList.toggle('over',over); if (!over||n.sim) { n.ov=0; return; } const t=Date.now(); n.ov||=t; if (t-n.ov<3000||n.ovv===v&&t-n.ovt<12e4) return; n.ovt=t; n.ovv=v; navigator.vibrate?.(60); if (Talk.may('limit')) say(`The limit here is ${v}`,T$('The limit here is {0}',v)); },
  block() { return `<h2>Speed limits</h2><button class="sw" role="switch" aria-checked="${S.limit}" data-act="limitT"><span>Show and warn<small>Appears only where OpenStreetMap has the road’s limit: most expressways, but few smaller roads. Always follow the signs.</small></span><i></i></button>`; } };
MORE.limitT=()=>{ S.limit=!S.limit; store.set('limit',S.limit); const y=body.scrollTop; V.you(); body.scrollTop=y; };
