/* ---------- Saving battery on a drive: a flat, plain map drawn less often. "auto" follows the phone's battery ---------- */
S.eco=store.get('eco','auto');
const Eco={ on:false, at:0, full:Math.min(devicePixelRatio||1,2.5), driving:false,
  low() { if (App) return !!App.power().low; const b=this.b; return !!b&&!b.charging&&b.level<=.2; },
  check(now) { if (!now&&Date.now()-this.at<20000) return; this.at=Date.now(); const on=S.eco==='on'||S.eco==='auto'&&this.low(); if (on===this.on) return; this.on=on; if (this.driving) { this.fit(); if (on&&S.eco==='auto') toast('Battery is low, so the map is simpler now.'); } },
  drive(on) { this.driving=on; this.fit(); if (!map) return; delete map.triggerRepaint; this.want=false; if (!on) return map.triggerRepaint();
    /* the map engine asks for extra drawings of its own, for fading labels and new tiles. While it follows the drive they wait for the drive's next one */
    const real=map.triggerRepaint; this.draw=()=>{ this.want=false; real.call(map); }; map.triggerRepaint=()=>{ if (N&&!N.follow||document.hidden) real.call(map); else this.want=true; }; },
  tick() { if (this.want) this.draw?.(); },
  /* fewer dots to fill while the map moves; back to full sharpness afterwards */
  fit() { const d=this.driving, r=Math.min(this.full,d?this.on?1.5:2:9); if (map&&map.getPixelRatio()!==r) map.setPixelRatio(r); this.plain(); },
  plain() { if (map?.getLayer('b3d')) map.setLayoutProperty('b3d','visibility',this.driving&&this.on?'none':'visible'); },
  block() { return `<h2>Battery on drives</h2><div class="wrap" role="group" aria-label="Battery on drives">${[['auto','Save when low'],['on','Always save'],['off','Never save']].map(([k,t])=>`<button class="chip ${S.eco===k?'on':''}" aria-pressed="${S.eco===k}" data-act="eco" data-k="${k}">${t}</button>`).join('')}</div><p class="mut" style="padding-top:10px">Saving uses a flat map without 3D buildings and moves it less often. The screen uses the most, so for the longest drives lock the phone and follow the voice.</p>`; } };
if (!App) navigator.getBattery?.().then(b=>Eco.b=b).catch(()=>{});
MORE.eco=d=>{ S.eco=d.k; store.set('eco',d.k); Eco.check(true); const y=body.scrollTop; V.you(); body.scrollTop=y; };
