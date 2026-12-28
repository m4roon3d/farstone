/* ---------- Music on drives (Tunes.kt): what any music app is playing, with its buttons; music when a drive starts; quieter music as you arrive.
   With Spotify Premium and the person's own Spotify developer app, also their playlists and one made to last the drive (Spot).
   What's playing stays on the phone, and only Spotify itself hears from Spot ---------- */
S.tunes={ show:true, start:false, stop:false, soft:false, app:'', list:'', ...store.get('tunes',{}) }; S.tp=null;
const PLAYERS={ 'com.spotify.music':'Spotify', 'com.google.android.apps.youtube.music':'YouTube Music' };

/* ---------- Spotify: sign-in with PKCE in a window of its own (SpotifyIn.kt), then Spotify's Web API straight from the phone ---------- */
const Spot=(()=>{ const BACK='https://m4roon3d.github.io/farstone/spotify', AU='https://accounts.spotify.com', WEB='https://api.spotify.com/v1', SCOPES='playlist-read-private playlist-modify-private user-library-read user-read-playback-state user-modify-playback-state';
  let K=store.get('spotify',{}); const save=()=>store.set('spotify',K), on=()=>!!(K.id&&K.ref);
  const b64=a=>btoa(String.fromCharCode(...new Uint8Array(a))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''), rnd=n=>b64(crypto.getRandomValues(new Uint8Array(n)));
  async function token(body) { const r=await fetch(AU+'/api/token',{ method:'POST', headers:{ 'Content-Type':'application/x-www-form-urlencoded' }, body:new URLSearchParams(body) }), j=await r.json().catch(()=>({}));
    if (!r.ok) { if (j.error==='invalid_grant') { K={ id:K.id, mix:K.mix }; save(); } throw new Error(j.error||'token'); }
    K={ ...K, tok:j.access_token, ref:j.refresh_token||K.ref, exp:Date.now()+((j.expires_in||3600)-60)*1000 }; save(); }
  /** Spotify's sign-in page; true once signed in */
  async function connect(id) { if (!App?.spotify) return false; K={ id, mix:K.id===id?K.mix:undefined }; save();
    const v=rnd(48), st=rnd(12), ch=b64(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v)));
    const back=await App.spotify(`${AU}/authorize?`+new URLSearchParams({ client_id:id, response_type:'code', redirect_uri:BACK, code_challenge_method:'S256', code_challenge:ch, state:st, scope:SCOPES }),BACK); if (!back) return false;
    const q=new URL(back).searchParams; if (q.get('state')!==st) throw new Error('state'); if (!q.get('code')) throw new Error(q.get('error')||'refused');
    await token({ grant_type:'authorization_code', code:q.get('code'), redirect_uri:BACK, client_id:id, code_verifier:v }); return true; }
  async function api(path,o={}) { if (!on()) throw new Error('off'); const fresh=()=>token({ grant_type:'refresh_token', refresh_token:K.ref, client_id:K.id }); if (!K.tok||Date.now()>K.exp) await fresh();
    const go=()=>fetch(WEB+path,{ ...o, headers:{ Authorization:'Bearer '+K.tok, ...(o.body?{ 'Content-Type':'application/json' }:{}) } });
    let r=await go(); if (r.status===401) { await fresh(); r=await go(); } const j=r.status===204?{}:await r.json().catch(()=>({}));
    if (!r.ok) { const e=new Error(j.error?.message||'spotify '+r.status); e.status=r.status; throw e; } return j; }
  /** the person's playlists: { uri, id, name, n } */
  async function lists() { const j=await api('/me/playlists?limit=50'); return (j.items||[]).filter(p=>p?.id).map(p=>({ uri:p.uri, id:p.id, name:p.name, n:(p.items||p.tracks)?.total??null })); }
  /* songs to choose from: Liked Songs, or one of their own playlists (Spotify shows the songs of no one else's) */
  async function songs(src) { const out=[]; for (let k=0;k<6;k++) { const j=await api(src==='liked'?`/me/tracks?limit=50&offset=${k*50}`:`/playlists/${encodeURIComponent(src)}/items?limit=50&offset=${k*50}`);
      for (const x of j.items||[]) { const t=x?.item||x?.track; if (t?.uri?.startsWith('spotify:track:')&&!t.is_local&&t.duration_ms>0) out.push({ uri:t.uri, ms:t.duration_ms }); } if (!j.next) break; } return out; }
  /* one playlist of farstone's own, refilled for each drive, so Spotify doesn't fill up with them */
  async function mine() { if (K.mix) try { await api('/playlists/'+encodeURIComponent(K.mix)); return K.mix; } catch (e) { if (e.status!==404) throw e; }
    const j=await api('/me/playlists',{ method:'POST', body:JSON.stringify({ name:'farstone drive', public:false, description:'Made by farstone to last a drive. It changes before each drive.' }) }); K.mix=j.id; save(); return j.id; }
  /** a playlist about as long as the drive, from src; its uri */
  async function fit(src,secs) { const L=await songs(src); for (let i=L.length-1;i>0;i--) { const k=Math.floor(Math.random()*(i+1)); [L[i],L[k]]=[L[k],L[i]]; }
    const want=Math.max(600,secs)*1000, pick=[]; let t=0; for (const s of L) { if (t>=want||pick.length>=100) break; pick.push(s.uri); t+=s.ms; } if (!pick.length) throw new Error('empty');
    const id=await mine(); await api(`/playlists/${encodeURIComponent(id)}/items`,{ method:'PUT', body:JSON.stringify({ uris:pick }) }); return 'spotify:playlist:'+id; }
  /** plays uri in Spotify on this phone; false when Spotify didn't show up to play it */
  async function play(uri) { const dev=async()=>{ const d=((await api('/me/player/devices')).devices||[]).filter(x=>!x.is_restricted&&x.type==='Smartphone'); return d.find(x=>x.is_active)||(d.length===1?d[0]:null); };
    let d=await dev(); if (!d) { let opened=false; if (!App?.F.tuneWake?.('com.spotify.music')) { opened=App?.F.tuneOpen?.(uri)===true; if (!opened) return false; }
      for (let i=0;i<8&&!d;i++) { await pause(1500); d=await dev(); } if (opened) toast('Spotify is open to start your music. Come back to farstone for the map.',7000); if (!d) return false; }
    await api('/me/player/play?device_id='+encodeURIComponent(d.id),{ method:'PUT', body:JSON.stringify({ context_uri:uri }) }); return true; }
  return { on, connect, lists, fit, play, id:()=>K.id||'', back:BACK, off() { K={ id:K.id }; save(); } }; })();

/* ---------- the strip on a drive, the start and the end ---------- */
const Music=(()=>{ const F=App?.F, has=!!F?.tuneGo; let now=null, list=null;
  const save=()=>{ store.set('tunes',S.tunes); F?.tunes?.(JSON.stringify(S.tunes)); }; if (has) F.tunes(JSON.stringify(S.tunes));
  const allowed=()=>F?.tuneAllowed?.()===true, phone=!!F?.tunePress;
  function draw() { const e=$('#tune'); if (!e) return; const on=!!(N&&!N.sim&&S.tunes.show&&now&&phone); e.hidden=!on; document.body.classList.toggle('tuned',on); if (!on) return;
    e.innerHTML=`${now.art?`<img src="${esc(now.art)}" alt="">`:`<i>${ic('music')}</i>`}<span><b>${bdi(now.title)}</b><small>${bdi(now.artist||now.app||'')}</small></span><button class="sq" data-act="tunePrev" aria-label="Previous song">${ic('prev')}</button><button class="sq" data-act="tunePlay" aria-label="${now.on?'Pause':'Play'}">${ic(now.on?'pause':'play')}</button><button class="sq" data-act="tuneNext" aria-label="Next song">${ic('next')}</button>`; }
  window.farstoneTune=j=>{ now=j; draw(); };
  /* what this drive plays: the choice on the route, or else the settings */
  const choice=()=>S.tp||store.get('tunePick',null);
  async function begin() { if (!has) return; if (S.tunes.show&&phone&&allowed()) { F.tuneWatch(true); try { now=JSON.parse(F.tuneNow()); } catch { now=null; } draw(); }
    if (!S.tunes.start) return; const c=choice(), n=N; if (c?.none) return;
    if (c?.sp&&Spot.on()) { try { const uri=c.fit?await Spot.fit(c.src,n?.r?.time||1800):c.uri; if (N!==n) return; if (await Spot.play(uri)) return; } catch {} }
    if (N!==n) return; const how=F.tuneGo(S.tunes.app,S.tunes.list||''); if (how==='opened') toast(T$('{0} is open to start your playlist. Come back to farstone for the map.',PLAYERS[S.tunes.app]||'Music'),7000); }
  function end(arrived,sim) { if (sim||!has) return; F.tuneEnd(!!arrived); F.tuneWatch?.(false); now=null; draw(); }

  /* ---------- Settings ---------- */
  function block() { if (!has||!phone) return ''; const t=S.tunes, sw=(k,txt,why)=>`<button class="sw" role="switch" aria-checked="${!!t[k]}" data-act="tuneT" data-k="${k}"><span>${txt}<small>${why}</small></span><i></i></button>`, ok=allowed(), a=(()=>{ try { return JSON.parse(F.tuneApps()); } catch { return {}; } })();
    return `<h2>Music on drives</h2>`+(ok?'':`<p>To show what’s playing and work its buttons, farstone needs notification access. It uses it only to see the music app that is playing, and never reads your notifications.</p><button class="btn pri" style="width:100%" data-act="tuneAllow">Allow notification access</button><p class="mut" style="padding:10px 0"><small>Is the switch greyed out? farstone didn’t come from the Play Store, so first open farstone’s phone settings, tap the ⋮ menu and choose Allow restricted settings.</small></p><button class="btn" data-act="phoneSet">Open farstone’s phone settings</button>`)
      +sw('show','Show what’s playing','The song and its buttons on the drive screen, for Spotify, YouTube Music, Apple Music or any other music app.')+sw('start','Play music when a drive starts','Starts your drive playlist, or carries on with what you played last.')+sw('stop','Pause music when you arrive','Pauses when you reach the end of the route.')+sw('soft','Quieter music as you arrive','Lowers the music for the last few hundred metres, so you can find the way in.')
      +`<h2>Drive playlist</h2><div class="wrap" role="group" aria-label="Music app"><button class="chip ${t.app?'':'on'}" aria-pressed="${!t.app}" data-act="tuneApp" data-k="">What played last</button>${Object.entries(PLAYERS).filter(([p])=>a[p]!==false).map(([p,n])=>`<button class="chip ${t.app===p?'on':''}" aria-pressed="${t.app===p}" data-act="tuneApp" data-k="${p}"><bdi>${n}</bdi></button>`).join('')}</div>`
      +(t.app?`<div class="join"><input id="tuneList" autocomplete="off" spellcheck="false" aria-label="Playlist name" placeholder="Playlist name, such as Drive" value="${esc(t.list)}"><button class="btn" data-act="tuneListSave">Save</button></div><p class="mut"><small>${T$('farstone asks {0} to play this playlist, as Google Assistant would. If {0} isn’t running yet, it opens for a moment.',PLAYERS[t.app])}</small></p>`:'')
      +(App?.spotify?spotBlock():''); }
  function spotBlock() { if (Spot.on()) return `<h2>Spotify</h2><p>Connected. On a route, choose one of your playlists, or one made to last the drive.</p><button class="btn" data-act="spfyOff">Disconnect Spotify</button>`;
    return `<h2>Spotify</h2><p class="mut">With Spotify Premium, farstone can play your playlists and make one that lasts the drive. It needs your own free Spotify developer app: create one at developer.spotify.com, add this redirect address to it, and paste its Client ID here.</p><div class="code" style="grid-template-columns:1fr"><b style="font-size:14px;letter-spacing:0">${bdi(Spot.back)}</b></div><button class="btn" data-act="spfyCopy">${ic('copy')}Copy redirect address</button><div class="join"><input id="spfyId" autocomplete="off" autocapitalize="none" spellcheck="false" aria-label="Client ID" placeholder="Client ID" value="${esc(Spot.id())}"><button class="btn pri" data-act="spfyIn">Connect</button></div>`; }
  /* draws Settings again, keeping what is half typed */
  const again=()=>{ if (S.view!=='you') return; const y=body.scrollTop, k=['tuneList','spfyId'].map(i=>[i,$('#'+i)?.value]); V.you(); for (const [i,v] of k) { const e=$('#'+i); if (e&&v!=null) e.value=v; } body.scrollTop=y; };
  /* coming back from the phone's settings */
  document.addEventListener('visibilitychange',()=>{ if (!document.hidden) again(); });

  /* ---------- On a route: what to play on this drive ---------- */
  const setting=()=>S.tunes.app?T$('{0} on {1}',S.tunes.list?bdi(S.tunes.list):tr('What played last'),PLAYERS[S.tunes.app]):tr('What played last');
  const said=c=>!c?setting():c.none?tr('No music'):c.fit?T$('{0}, made to last the drive',bdi(c.name)):bdi(c.name);
  const line=r=>has&&phone&&S.tunes.start&&!N&&(S.mode==='car'||S.mode==='moto')&&r?`<button class="row" data-act="tunePick"><span class="ico">${ic('music')}</span><span>Music on this drive<small>${said(choice())}</small></span></button>`:'';
  V.tunes=()=>{ const c=choice(), r=S.routes[S.ri], row=(k,t,sub,on)=>`<button class="row" data-act="tuneUse" data-k="${k}"><span class="ico">${ic(on?'play':'music')}</span><span>${t}${sub?`<small>${sub}</small>`:''}</span></button>`;
    head.innerHTML=`<div class="top"><div><h1 class="s">Music on this drive</h1><p class="mut">${r?T$('The drive takes about {0}',dur(r.time)):''}</p></div><button class="sq" data-act="back" aria-label="Close">${ic('close')}</button></div>`
      +(Spot.on()?`<div class="hs chips" style="padding-top:12px"><button class="chip ${S.fit?'':'on'}" data-act="tuneFit" data-k="0">Whole playlist</button><button class="chip ${S.fit?'on':''}" data-act="tuneFit" data-k="1">Just long enough</button></div>`:'<div style="height:12px"></div>');
    body.innerHTML=row('set',setting(),'From Settings',!c)+row('none','No music','',c?.none)
      +(Spot.on()?`<h2>Spotify</h2>`+(list===null?'<div class="sk"></div><div class="sk"></div>':list.err?`<p class="mut" style="padding:8px 0">${esc(list.err)}</p>`:row('liked','Liked Songs','Shuffled, as long as the drive',c?.sp&&c.src==='liked')+list.map((p,i)=>row('p'+i,bdi(p.name),S.fit?'Shuffled, as long as the drive':p.n!=null?T$('{0} songs',p.n):'',c?.sp&&c.src===p.id)).join('')):'')
      +`<p class="mut" style="padding:12px 0"><small>${Spot.on()?'Only your own playlists can be made to last the drive. Spotify starts playing on this phone.':'Connect Spotify in Settings to choose from your playlists here.'}</small></p>`;
    if (Spot.on()&&list===null) Spot.lists().then(l=>{ list=l; },e=>{ list={ err:e.status===403?'Spotify said no. Spotify Premium is needed, and your account must be on your developer app’s list of users.':'Your playlists didn’t load. Check your connection and try again.' }; }).then(()=>{ if (S.view==='tunes') { const y=body.scrollTop; V.tunes(); body.scrollTop=y; } }); };

  Object.assign(MORE,{
    tunePlay:()=>F?.tunePress?.(now?.on?'pause':'play'), tuneNext:()=>F?.tunePress?.('next'), tunePrev:()=>F?.tunePress?.('prev'),
    tuneT:d=>{ S.tunes[d.k]=!S.tunes[d.k]; save(); again(); if (d.k==='start'&&S.tunes.start&&!S.tunes.app&&!allowed()) toast('farstone presses play for the music app you used last.',5000); },
    tuneAllow:()=>F?.tuneAllow?.(),
    tuneApp:d=>{ S.tunes.app=PLAYERS[d.k]?d.k:''; save(); again(); },
    tuneListSave:()=>{ S.tunes.list=($('#tuneList')?.value||'').trim().slice(0,80); save(); toast(S.tunes.list?'Drive playlist saved':'Drive playlist cleared'); },
    tunePick:()=>{ if (list?.err) list=null; go('tunes','half'); },
    tuneFit:d=>{ S.fit=d.k==='1'; V.tunes(); },
    tuneUse:d=>{ let c=null; if (d.k==='none') c={ none:1 }; else if (d.k==='liked') c={ sp:1, src:'liked', name:tr('Liked Songs'), fit:1 };
      else if (d.k[0]==='p'&&list?.[+d.k.slice(1)]) { const p=list[+d.k.slice(1)]; c={ sp:1, src:p.id, uri:p.uri, name:p.name, fit:S.fit?1:0 }; }
      S.tp=c; store.set('tunePick',c); back(); },
    spfyCopy:()=>navigator.clipboard?.writeText(Spot.back).then(()=>toast('Redirect address copied'),()=>toast('Copying is blocked here')),
    spfyIn:async()=>{ const id=($('#spfyId')?.value||'').trim(); if (!/^[0-9a-f]{32}$/i.test(id)) return toast('That doesn’t look like a Client ID. It is 32 letters and numbers.',5000);
      try { if (await Spot.connect(id)) { toast('Spotify connected'); list=null; } } catch (e) { toast(e.message==='access_denied'?'Spotify wasn’t connected.':'Spotify didn’t connect. Check the Client ID and the redirect address in your developer app.',7000); } again(); },
    spfyOff:()=>{ Spot.off(); list=null; S.tp=null; const c=store.get('tunePick',null); if (c?.sp) store.set('tunePick',null); toast('Spotify disconnected'); again(); } });
  return { begin, end, block, line, draw }; })();
