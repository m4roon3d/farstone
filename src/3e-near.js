/* ---------- What people report: trouble on the road, and listings that are wrong ---------- */
const TROUBLE={ pothole:'Pothole', water:'Waterlogging', closed:'Road closed', police:'Police check', crash:'Crash', jam:'Traffic jam' };
const WRONG={ closed:['It has closed for good','Closed for good'], gone:['It isn’t at this spot','Not at this spot'], dup:['It’s listed twice','Listed twice'], kind:['It’s in the wrong category','In the wrong category'] };
S.reports=store.get('reports',true); S.skip=[];
const isListing=p=>/^[NWRM]/.test(p.osm||'')&&!/^(road|city|town|village|suburb|neighbourhood|quarter|hamlet|locality|state|country|district|island|peak)$/.test(p.kind||'');
const agoText=m=>m<2?'just now':m<60?m+' min ago':m<1440?Math.round(m/60)+' h ago':Math.round(m/1440)+(m<2160?' day ago':' days ago');
const Near=(()=>{ const C=new Map(), FRESH=18e4; let own=store.get('fixes',{}), mark=store.get('mark',null);
  const sq=(la,lo)=>Math.floor(la/.25)+'_'+Math.floor(lo/.25);
  /* the mark is different for every square and kind of report, so the server can't join them up */
  const who=async k=>{ if (!mark) store.set('mark',mark=hex(crypto.getRandomValues(new Uint8Array(16)))); return hex(await crypto.subtle.digest('SHA-256',enc.encode(mark+'|'+k))).slice(0,32); };
  const post=async(p,b)=>{ const r=await fetch(API+'/v1/'+p,{ method:'POST', headers:{ 'content-type':'application/json' }, body:JSON.stringify(b) }); if (!r.ok) throw r.status; return r.json(); };
  const hash=s=>{ let h=2166136261; for (const c of s.toLowerCase()) { h^=c.codePointAt(0); h=Math.imul(h,16777619); } return (h>>>0).toString(16).padStart(8,'0'); };
  const key=p=>`${p.lat.toFixed(4)},${p.lon.toFixed(4)},${hash(p.name)}`;
  function squares(b) { const o=[]; for (let y=Math.floor(b[0]/.25);y<=Math.floor(b[2]/.25);y++) for (let x=Math.floor(b[1]/.25);x<=Math.floor(b[3]/.25);x++) o.push(y+'_'+x); return o; }
  async function load(list, ms=3000) { if (!API) return; const now=Date.now(), want=[...new Set(list)].filter(k=>!(C.get(k)?.at>now-FRESH)).slice(0,24); if (!want.length) return; try { const j=await getJSON(API+'/v1/area?s='+want.join(),{ ms }); for (const k of want) { const a=j[k]||{ road:[], fix:[] }, f=new Map(); for (const [id,r,n] of a.fix) { const [la,lo,h]=id.split(','); (f.get(h)||f.set(h,[]).get(h)).push({ la:+la, lo:+lo, r, n }); } C.set(k,{ at:now, road:a.road.map(([id,t,la,lo,h,n,m])=>({ id, sq:k, t, p:[lo,la], h, n, at:now-m*6e4, road:1 })), fix:f }); } if (C.size>60) C.delete(C.keys().next().value); } catch {} draw(); }
  const roads=()=>[...C.values()].flatMap(c=>c.road).filter(r=>TROUBLE[r.t]);
  function draw() { if (map) setData('reports',FC(S.reports||N?roads().map(r=>PT(r.p,{ t:r.t, id:r.id, sq:r.sq })):[])); }
  /* what is said about a listing: your own word first, then other people's */
  function said(p) { if (!isListing(p)) return null; const m=own[key(p)]; if (m) return { r:m, mine:true, n:1 }; const l=C.get(sq(p.lat,p.lon))?.fix.get(hash(p.name)); if (!l) return null; const by={}; for (const f of l) if (hav([f.lo,f.la],[p.lon,p.lat])<150) by[f.r]=(by[f.r]||0)+f.n; const [r,n]=Object.entries(by).sort((a,b)=>b[1]-a[1])[0]||[]; return r?{ r, n }:null; }
  const hidden=(p,inList)=>{ const s=said(p); return !!s&&s.r!=='ok'&&(s.mine||s.n>=2)&&(inList||s.r!=='kind'); };
  async function fix(p,r) { const k=key(p); if (r) own[k]=r; else delete own[k]; store.set('fixes',own); C.delete(sq(p.lat,p.lon)); if (!API) return true; try { await post('fix',{ k, r:r||'ok', who:await who(sq(p.lat,p.lon)+'|fix') }); return true; } catch { return false; } }
  async function report(t,p,h) { const k=sq(p[1],p[0]), j=await post('road',{ t, lat:+p[1].toFixed(5), lon:+p[0].toFixed(5), h:h==null?null:Math.round(h+360)%360, who:await who(k+'|'+t) }); C.delete(j.sq); await load([j.sq]); return j; }
  async function vote(r,yes) { await post('vote',{ sq:r.sq, id:r.id, yes, who:await who(r.sq+'|'+r.t) }); C.delete(r.sq); await load([r.sq]); }
  /* reports that lie on a route, going the same way */
  async function onRoute(r) { if (!API) return; const o=[]; for (let d=0;d<=r.len;d+=4000) { const p=at(r,d); o.push(sq(p[1],p[0])); } const e=at(r,r.len); o.push(sq(e[1],e[0])); await load(o); const ks=new Set(o), was=new Map((r.rep||[]).map(x=>[x.sq+x.id,x])); r.rep=roads().filter(x=>ks.has(x.sq)).map(x=>{ const s=snap(r,x.p); if (s.off>30||(x.h!=null&&Math.abs(turn(headAt(r,Math.min(s.d,r.len-6)),x.h))>90)) return null; return Object.assign(was.get(x.sq+x.id)||{}, x, { d:s.d }); }).filter(Boolean); joinHaz(r); }
  return { load, squares, sq, roads, draw, said, hidden, fix, report, vote, onRoute }; })();
const joinHaz=r=>{ r.haz=[...(r.haz0||[]),...(r.rep||[])].sort((a,b)=>a.d-b.d); };
const troubleGrid=act=>Object.entries(TROUBLE).map(([k,n])=>`<button data-act="${act}" data-k="${k}">${ic(k)}${n}</button>`).join('');
const passed=r=>r?.rep?.find(h=>h.t==='closed');
V.trouble=()=>{ const r=S.trouble; head.innerHTML=`<div class="top"><div><h1 class="s">${TROUBLE[r.t]}</h1><p class="mut">Reported ${agoText(Math.round((Date.now()-r.at)/6e4))}${r.n>1?`, by ${r.n} people`:''}</p></div><button class="sq" data-act="back" aria-label="Close">${ic('close')}</button></div><div style="display:flex;gap:8px;padding:16px 0"><button class="btn wide" data-act="still" data-v="1">Still there</button><button class="btn wide" data-act="still" data-v="0">It’s gone</button></div>`; body.innerHTML=''; };
V.road=()=>{ head.innerHTML=`<div class="top"><button class="sq" data-act="back" aria-label="Back">${ic('back')}</button><div><h1 class="s">What’s wrong here?</h1><p class="mut">Everyone using farstone will see it</p></div></div><div class="trouble">${troubleGrid('troubleHere')}</div>`; body.innerHTML=''; };
V.fix=()=>{ head.innerHTML=`<div class="top"><button class="sq" data-act="back" aria-label="Back">${ic('back')}</button><div><h1 class="s">What’s wrong?</h1><p class="mut">${esc(S.place.name)}</p></div></div><div style="height:10px"></div>`; body.innerHTML=Object.entries(WRONG).map(([k,t])=>`<button class="row" data-act="fixAs" data-k="${k}"><span class="ico">${ic({ closed:'closed', gone:'pin', dup:'copy', kind:'list' }[k])}</span><span><b>${t[0]}</b></span></button>`).join('')+`<p class="mut" style="padding:14px 0"><small>It disappears for you straight away${API?', and for everyone once a second person agrees':''}.</small></p>`; };
const saidLine=p=>{ const s=Near.said(p); if (!isListing(p)) return ''; if (s&&s.r!=='ok') return `<div class="said"><p><b>${WRONG[s.r][1]}</b><br><span class="mut">${s.mine?'You reported this':s.n>1?s.n+' people say so':'One person says so'}</span></p><button class="btn" data-act="fixOk">${s.mine?'Undo':'It’s fine'}</button></div>`; return ''; };
Object.assign(MORE,{
  report:()=>{ if (!N) return; N.rp={ p:[...(N.r?N.p:N.gp)], h:N.v>1||N.r?N.b:null }; const e=$('#report'); if (!e.hidden) return void (e.hidden=true); e.innerHTML=troubleGrid('trouble'); e.hidden=false; clearTimeout(e.t); e.t=setTimeout(()=>e.hidden=true,10000); },
  trouble:async d=>{ const w=N?.rp; $('#report').hidden=true; if (!w) return; try { await Near.report(d.k,w.p,w.h); toast(TROUBLE[d.k]+' reported. Thank you'); if (N?.r) Near.onRoute(N.r).then(()=>{ const m=N?.r?.rep?.find(x=>x.t===d.k&&Math.abs(x.d-N.d)<400); if (m) m.told=m.asked=true; }); } catch (e) { toast(e===429?'That’s a lot of reports from one phone. Try later.':'Couldn’t send that. Check your connection.'); } },
  troubleHere:async d=>{ const p=S.place; try { await Near.report(d.k,[p.lon,p.lat],null); toast(TROUBLE[d.k]+' reported. Thank you'); S.place=null; back(true); } catch (e) { toast(e===429?'That’s a lot of reports from one phone. Try later.':'Couldn’t send that. Check your connection.'); } },
  roadHere:()=>go('road','peek'),
  still:async d=>{ const r=S.trouble; back(true); try { await Near.vote(r,d.v==='1'); toast('Thank you'); } catch { toast('Couldn’t send that. Check your connection.'); } },
  asked:async d=>{ const r=N?.ask; $('#ask').hidden=true; if (!r) return; try { await Near.vote(r,d.v==='1'); toast('Thank you'); } catch {} },
  wrong:()=>go('fix','half'), fixAs:async d=>{ const p=S.place, sent=Near.fix(p,d.k); S.hits=Object.assign(S.hits.filter(x=>x!==p),{ g:S.hits.g, total:Math.max(0,(S.hits.total||1)-1), filt:S.hits.filt }); S.view='x'; go('place','half',false); const ok=await sent; toast(ok?'Thank you. It’s off your map':'It’s off your map. Couldn’t tell others, so check your connection.'); },
  fixOk:async()=>{ const p=S.place, s=Near.said(p); await Near.fix(p,s?.mine?null:'ok'); if (S.view==='place') { V.place(); setSheet(snapAt,false); } toast('Thank you'); },
  around:()=>{ const h=passed(S.routes[S.ri]); if (!h) return; S.skip.push({ lat:h.p[1], lon:h.p[0] }); plan(); }
});
