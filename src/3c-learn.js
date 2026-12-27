/* ---------- Speeds learned from real drives. Kept on this device unless sharing is switched on ---------- */
const API='__API__';
S.learn=store.get('learn',true); S.give=store.get('give',false);
const Learn=(()=>{ const SEG=150, MAX=5000; let M=store.get('speeds',{});
  const slot=t=>{ const d=new Date(t), we=d.getDay()%6===0; return (Math.floor(d.getHours()/3)+(we?8:0)).toString(16); };
  /* the route in 150 m pieces: where, which way, and how long the router expects each to take */
  function pieces(r,mode,t0) { if (r.sg?.mode===mode) return r.sg; const o=[]; let k=0, t=0; for (let d=0;d<r.len;d+=SEG) { const m=d+SEG/2; while (k<r.man.length-1&&r.man[k+1].d<=m) k++; const span=((r.man[k+1]?.d)??r.len)-r.man[k].d, sec=span>1?(r.man[k].own??r.man[k].time)/span*Math.min(SEG,r.len-d):0, p=at(r,Math.min(m,r.len)), h=Math.round(headAt(r,Math.min(m,r.len-1))/45)%8; o.push({ d, sec, key:`${mode[0]}:${Math.floor(p[1]/.002)}:${Math.floor(p[0]/.002)}:${h}:${slot(t0+t*1000)}` }); t+=sec; } o.mode=mode; return r.sg=o; }
  const can=m=>m==='car'||m==='moto';
  async function apply(list,mode) { if (!can(mode)) return; const now=Date.now(); let far={}; list.forEach(r=>pieces(r,mode,now));
    if (API&&S.give) { const keys=[...new Set(list.flatMap(r=>r.sg.map(s=>s.key)))].filter(k=>!M[k]), step=Math.max(1,Math.ceil(keys.length/200)); try { far=await getJSON(API+'/v1/speeds?k='+keys.filter((_,i)=>i%step===0).join(),{ ms:2500 }); } catch {} }
    for (const r of list) { let known=0; const slow=[]; r.sg.forEach(s=>{ const x=M[s.key]||far[s.key]; s.q=x?Math.max(.5,Math.min(4,x[0])):0; if (s.q) known+=SEG; const l=s.q>=2.3?2:s.q>=1.5?1:0, e=slow[slow.length-1]; if (l) { if (e&&e[2]===l&&e[1]>=s.d-1) e[1]=s.d+SEG; else slow.push([s.d,s.d+SEG,l]); } });
      r.known=known/Math.max(SEG,r.len); r.slow=slow; retime(r); } }
  /* a route's times from the router's own, put right by learned speeds and by live traffic where it is slower still */
  function retime(r) { const q=r.known>=.15, L=Lights.extra(r); r.sigw=L.all; r.sign=L.n; if (!q&&!r.live&&!L.n&&!r.lit) return; r.lit=!!L.n; let t=0; r.man.forEach((m,i)=>{ m.own??=m.time; const b=r.man[i+1]?.d??r.len, ss=r.sg.filter(s=>s.d+SEG/2>=m.d&&s.d+SEG/2<b); if (!ss.length&&r.live) { const s=r.sg[Math.min(r.sg.length-1,Math.floor(m.d/SEG))]; if (s) ss.push(s); } m.time=(ss.length?m.own*ss.reduce((a,s)=>a+(s.live||q&&s.q||1),0)/ss.length:m.own)+(L.at[i]||0); m.t0=t; t+=m.time; }); r.time=t; }
  /* while driving: how long each piece really took */
  function track(n,t) { if (!S.learn||n.sim||!n.r||!can(S.mode)||n.gd==null) return; const sg=n.r.sg; if (!sg) return; const i=Math.min(sg.length-1,Math.floor(n.gd/SEG)); if (n.lr!==n.r) { n.lr=n.r; n.li=i; n.lt=t; n.go??=[]; return; } if (i<=n.li) return; const ss=sg.slice(n.li,i), want=ss.reduce((a,s)=>a+s.sec,0), q=(t-n.lt)/1000/Math.max(1,want); if (ss.length<=5&&q>=.3&&q<=8) ss.forEach((s,j)=>{ if (n.li+j>=2&&n.li+j<sg.length-2) n.go.push([s.key,+(q).toFixed(2)]); }); n.li=i; n.lt=t; }
  function keep(n) { const g=n.go||[]; if (!g.length) return; M=store.get('speeds',M); /* the car's screen runs a second page, which may have learned since */ for (const [k,q] of g) { const o=M[k], c=o?Math.min(o[1],9):0; delete M[k]; M[k]=[+(((o?o[0]*c:0)+q)/(c+1)).toFixed(2),(o?.[1]||0)+1]; } const ks=Object.keys(M); if (ks.length>MAX) ks.slice(0,ks.length-MAX).forEach(k=>delete M[k]); store.set('speeds',M); if (API&&S.give) fetch(API+'/v1/speeds',{ method:'POST', headers:{ 'content-type':'application/json' }, body:JSON.stringify([...g].sort(()=>Math.random()-.5).slice(0,200)), keepalive:true }).catch(()=>{}); }
  /* the same route at another hour */
  const guess=(r,mode,t0)=>{ if (!can(mode)||!r.sg?.length) return { s:r.time, known:0 }; let s=0, k=0; for (const x of r.sg) { const q=M[x.key.slice(0,x.key.lastIndexOf(':')+1)+slot(t0+s*1000)]; if (q) k++; s+=x.sec*(q?Math.max(.5,Math.min(4,q[0])):1); } return { s, known:k/r.sg.length }; };
  /* how a stretch went on your own drives around that hour, or 0 */
  const seen=(key,t)=>{ const q=M[key.slice(0,key.lastIndexOf(':')+1)+slot(t)]; return q?Math.max(.5,Math.min(4,q[0])):0; };
  return { apply, retime, guess, at:seen, track, keep, size:()=>Object.keys(M).length, clear(){ M={}; store.set('speeds',M); }, pieces }; })();
