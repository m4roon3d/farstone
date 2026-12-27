/* ---------- The commute widget on the phone's home screen. The page works out home to work and back for every half hour of a weekday and of a weekend day,
   from learned speeds and the city's usual rush, and hands the table to the widget. The widget needs no network, no location and no page to read it ---------- */
S.by=store.get('commute',{ work:'', home:'' });
const Glance=(()=>{ const can=()=>App&&App.F.glance;
  const day=we=>{ const d=new Date(); d.setHours(0,0,0,0); for (let i=0;i<7;i++) { if ((d.getDay()%6===0)===we) return d; d.setDate(d.getDate()+1); } return d; };
  async function way(a,b,mode) { const r=(await routes([a,b],mode,S.avoid))[0]; await Learn.apply([r],mode); await City.onRoute(r); const t=d=>Array.from({ length:48 },(_,i)=>Math.round(City.when(r,mode,d.getTime()+i*18e5).s)); return { wk:t(day(false)), we:t(day(true)), base:Math.round(r.time), len:Math.round(r.len) }; }
  /* again when home, work, the mode or the times change, and once a day */
  async function push(force) { if (!can()||!(S.mode==='car'||S.mode==='moto')) return; const h=S.saved.find(p=>p.list==='home'), w=S.saved.find(p=>p.list==='work'), mode=S.mode;
    const key=[h&&h.lat.toFixed(4)+h.lon.toFixed(4),w&&w.lat.toFixed(4)+w.lon.toFixed(4),mode,JSON.stringify(S.avoid),Learn.size()>>6].join('|'), was=store.get('glanceAt',{});
    if (!force&&was.k===key&&Date.now()-was.t<20*3600e3) return send(was.rows||[],mode);
    let rows=[]; if (h&&w&&hav([h.lon,h.lat],[w.lon,w.lat])>300) { try { rows=[{ k:'work', ...await way(h,w,mode) },{ k:'home', ...await way(w,h,mode) }]; } catch { return; } }
    store.set('glanceAt',{ k:key, t:Date.now(), rows }); send(rows,mode); }
  const send=(rows,mode)=>App.F.glance(JSON.stringify({ at:Date.now(), mode, by:S.by, rows, w:{ work:tr('To work'), home:tr('To home'), min:UNIT.min, h:UNIT.h, by:T$('Leave by {0}','{0}'), tomorrow:T$('Leave by {0} tomorrow','{0}'), now:tr('Leave now'), none:tr('Add home and work in farstone to see your commute here.'), usual:tr('Usual traffic, not live') } }));
  const block=()=>can()?`<h2>Commute</h2><div class="leave"><label for="byWork">Be at work by</label><input class="when" type="time" id="byWork" value="${S.by.work||''}"></div><div class="leave"><label for="byHome">Be home by</label><input class="when" type="time" id="byHome" value="${S.by.home||''}"></div><p class="mut" style="padding:4px 0 12px"><small>Add the farstone widget to your home screen to see the drive between home and work, and when to leave. It goes by your past drives and the usual traffic at that hour, not live traffic.</small></p>`:'';
  if (App) { setTimeout(()=>push(),9000); document.addEventListener('visibilitychange',()=>{ if (!document.hidden) setTimeout(()=>push(),4000); });
    document.addEventListener('change',e=>{ const k={ byWork:'work', byHome:'home' }[e.target.id]; if (k) { S.by={ ...S.by, [k]:e.target.value||'' }; store.set('commute',S.by); push(); } }); }
  return { push, block }; })();

/* ---------- Turns on a watch: a second notification that the phone passes to a paired Wear OS watch. It buzzes before each turn ---------- */
S.watch=store.get('watch',false);
const Watch={ block() { if (!App?.F.watch) return ''; return `<h2>Watch</h2><button class="sw" role="switch" aria-checked="${S.watch}" data-act="watchT"><span>Turns on a watch<small>The next turn and when you’ll arrive show on a Wear OS watch paired with this phone, and it buzzes before each turn. It also shows as a second notification here.</small></span><i></i></button>`; } };
if (App?.F.watch) { App.F.watch(S.watch); MORE.watchT=()=>{ S.watch=!S.watch; store.set('watch',S.watch); App.F.watch(S.watch); const y=body.scrollTop; V.you(); body.scrollTop=y; }; }
