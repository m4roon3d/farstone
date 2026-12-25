/* ---------- Flyovers to take or stay below, and lanes too narrow for two cars, from the road's own shape on the map ---------- */
const Ways={
  async onRoute(r,upd,go=0) { if (r.ways) return; r.ways=1; const v=await Local.ways(r.c.map(p=>[+p[0].toFixed(6),+p[1].toFixed(6)])); if (!v) { r.ways=0; if (Local.info&&go<4) { await pause(6000+go*6000); if (S.routes.includes(r)&&(S.view==='dir'||N)) this.onRoute(r,upd,go+1); } return; }
    /* the index measures along its own copy of the line, which can differ by a metre or two over a long route */
    r.over=v.over.map(([d,on,len])=>({ t:on?'over':'under', d:Math.min(d,r.len), len })); r.thin=v.thin; r.narrow=v.thin.reduce((a,t)=>a+t[1]-t[0],0); this.pair(r); joinHaz(r); upd?.(); },
  /* a flyover at a turn is named with that turn: "Keep left, take the flyover" */
  pair(r) { for (const h of r.over||[]) { const m=r.man.find(m=>Math.abs(m.d-h.d)<160&&!Talk.quiet(m)&&!(m.type>=4&&m.type<=6)&&!m.fly); if (m&&Talk.may('way')) { m.fly=h.t; h.by=m; } } r.sent=null; },
  facts:q=>(q.over?.some(o=>o.t==='over')?`<span>${ic('over')}${T$('{0} by flyover',dist(q.over.filter(o=>o.t==='over').reduce((a,o)=>a+o.len,0)))}</span>`:'')+(S.mode==='car'&&q.narrow>=80?`<span>${ic('narrow')}${T$('{0} of narrow lanes',dist(q.narrow))}</span>`:''),
  /* what is said and shown on the way there */
  far:n=>Math.max(170,Math.min(500,n.v*16)), words:{ over:'Take the flyover', under:'Stay below the flyover' },
  tell(n,h) { h.told=true; if (Talk.may('way')&&!(h.by&&S.talk!=='alerts')) say(this.words[h.t]); },
  lane(n) { if (S.mode!=='car'||n.sim&&n.x>4) return; const t=n.r.thin?.find(t=>t[0]>n.d&&t[0]-n.d<Math.max(90,n.v*8)&&t[1]-t[0]>=80&&!t.told); if (t) { t.told=true; if (Talk.may('way')) say('Narrow lane ahead'); toast(t[2]?T$('Narrow lane ahead, about {0} m wide',t[2]):'Narrow lane ahead',4000); } } };
