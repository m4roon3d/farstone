/* ---------- The Android app: the same page, with the phone's own GPS, voice, sharing and offline areas behind it ---------- */
const App=window.FS?(()=>{ const F=window.FS, ears=new Map(), waits=new Map(); let n=0, ask=0; const def=(o,k,value)=>{ try { Object.defineProperty(o,k,{ value, configurable:true, writable:true }); } catch {} };
  def(navigator,'geolocation',{ watchPosition(ok,no) { ears.set(++n,{ ok, no }); F.locate(true); return n; }, clearWatch(i) { ears.delete(i); if (!ears.size) F.locate(false); }, getCurrentPosition(ok,no) { const i=this.watchPosition(g=>{ this.clearWatch(i); ok(g); },no); } });
  def(navigator,'permissions',{ query:async()=>({ state:F.placeAllowed()?'granted':'prompt' }) }); def(navigator,'wakeLock',{ request:async()=>{ F.awake(true); return { release:async()=>F.awake(false) }; } }); def(navigator,'share',async o=>F.share(o.title||'',o.url||o.text||'')); def(navigator,'clipboard',{ writeText:async t=>F.copy(t) }); def(navigator,'vibrate',ms=>{ F.buzz(+ms||10); return true; });
  def(window,'SpeechSynthesisUtterance',function(t) { this.text=t; this.lang='en-IN'; }); def(window,'speechSynthesis',{ speaking:false, pending:false, cancel:()=>F.hush(), speak:u=>F.say(u.text,u.lang.slice(0,2)), getVoices:()=>['en','kn','hi'].filter(l=>F.voice(l)===1).map(l=>({ lang:l+'-IN' })) });
  window.farstonePlace=(latitude,longitude,accuracy,speed,heading)=>{ for (const e of [...ears.values()]) e.ok({ coords:{ latitude, longitude, accuracy, speed, heading } }); unseen(); };
  window.farstoneNoPlace=()=>{ for (const e of [...ears.values()]) e.no?.({ code:1 }); }; window.farstoneEnd=()=>{ if (N) stop(); };
  window.farstoneReply=(i,s)=>{ const w=waits.get(i); waits.delete(i); let j=null; try { j=JSON.parse(s); } catch {} w?.(j); };
  const call=(k,...a)=>new Promise(ok=>{ const i=++ask; waits.set(i,ok); F[k](i,...a); });
  /* with the screen off nothing is drawn, so each GPS fix moves the drive along by itself */
  function unseen() { if (!N||N.sim||performance.now()-N.last<1500) return; N.last=performance.now(); N.v=N.gv||0; if (N.r) { N.d=Math.max(0,Math.min(N.r.len,N.gd??N.d)); N.p=at(N.r,N.d); N.b=headAt(N.r,Math.min(N.d,N.r.len-6)); } else { N.p=N.gp; N.b=N.gh??N.b; } dash(); if (N?.trip) Trip.push(N); }
  F.edges().split(',').forEach((v,i)=>+v&&document.documentElement.style.setProperty(i?'--sab':'--sat',v+'px'));
  let was='', at0=0; F.driveEnd(); return { F, version:F.version(), route:(p,b)=>call('route',p,JSON.stringify(b)), packs:()=>JSON.parse(F.packs()), list:()=>call('packList'),
    /* the next turn, for the lock screen */
    turn(t,s) { const k=t+s, now=Date.now(); if (k===was||now-at0<900) return; was=k; at0=now; F.drive(t,s,tr('End')); }, begin() { was=''; at0=0; F.mayNotify(); }, end() { F.driveEnd(); } }; })():null;
