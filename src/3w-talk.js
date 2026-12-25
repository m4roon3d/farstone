/* ---------- What is said on a drive, how much of it, and in which voice ---------- */
S.talk=store.get('talk',store.get('voice',true)?'short':'off'); S.calls={ bump:true, camera:true, limit:true, way:true, ...store.get('calls',{}) }; S.tune={ rate:1, vol:1, v:{}, ...store.get('tune',{}) };
const Talk=(()=>{
  const EN={ go:'Start driving', on:'Continue straight', 9:'Bear right', 10:'Turn right', 11:'Turn sharp right', 12:'Make a U-turn', 13:'Make a U-turn', 14:'Turn sharp left', 15:'Turn left', 16:'Bear left', 23:'Keep right', 24:'Keep left', ramp:'Take the ramp', exR:'Take the exit on the right', exL:'Take the exit on the left', merge:'Merge', rb:n=>`At the roundabout, take the ${['','first','second','third','fourth','fifth','sixth','seventh','eighth'][n]||n+'th'} exit`, out:'Leave the roundabout', ferry:'Take the ferry', land:'Leave the ferry', to:(s,t)=>`${t}, ${s}`, along:(s,t)=>`${t}, ${s}`, dist:(d,t)=>`In ${d}, ${low(t)}`, km:'kilometres', m:'metres' };
  const low=t=>t.replace(/^[A-Z](?=[a-z ])/,c=>c.toLowerCase());
  const JOIN={ en:(a,b)=>`${a}. Then ${low(b)}`, kn:(a,b)=>`${a}. ನಂತರ ${b}`, hi:(a,b)=>`${a}। फिर ${b}` };
  /* turns nobody needs to hear about: the road carries on, changes its name, or leaves a roundabout already spoken for */
  const quiet=m=>m.type<=3||[7,8,17,22,27].includes(m.type), end=m=>m.type>=4&&m.type<=6, hard=m=>[12,13,18,19,20,21,23,24,26].includes(m.type);
  /* one name, and only one that helps: "Hosur Road", not "Hosur Road, NH 44, Hosur Main Road" */
  const road=m=>{ const s=(m.sign||m.street||'').split(/\s*[\/,;]\s*/)[0]; return s.length<=34&&!/^unnamed/i.test(s)?s:''; };
  /* the words for a turn in the drive's language; l is English when the phone has no voice for it */
  function words(m,l,street=true) { const L=l==='en'?EN:TURN, t=m.type, x=t===26?L.rb(m.exit||1):t===28?L.ferry:t===29?L.land:[25,37,38].includes(t)?L.merge:t>=17&&t<=19?L.ramp:t===20?L.exR:t===21?L.exL:L[t]||L.on; if (m.fly) return JOIN[l]===JOIN.en?`${x}, ${low(Ways.words[m.fly])}`:`${x}. ${tr(Ways.words[m.fly])}`; const s=street&&t!==12&&t!==13&&road(m); return s?(t===23||t===24?L.along:L.to)(s,x):x; }
  const far=(d,l)=>{ const L=l==='en'?EN:TURN; return d>=950?(d/1000).toFixed(1).replace(/\.0$/,'')+' '+L.km:Math.max(50,d>=450?Math.round(d/100)*100:Math.round(d/50)*50)+' '+L.m; };
  const both=f=>[f('en'),LANG==='en'?null:f(LANG)];
  /* How early the one call comes: about eight seconds before the turn, so there is time to change lanes and brake */
  const lead=v=>Math.max(S.mode==='walk'?25:55,Math.min(260,v*8));
  const next=(r,k)=>{ while (k<r.man.length&&quiet(r.man[k])) k++; return r.man[k]?k:-1; };
  /* called on every step of the drive */
  function turn(n) { if (S.talk==='off'||S.talk==='alerts'||App&&!n.sim) return; /* in the app Drive.kt does this */ const r=n.r, k=next(r,n.k); if (k<0) return; const m=r.man[k], to=Math.max(0,m.d-n.d), full=S.talk==='full', s=n.said[k]||0, v=n.v; if (s>1) return;
    if (end(m)) { if (m.stop?to<45:full&&to<Math.max(60,v*7)) { n.said[k]=2; m.stop?say('Stop reached',TURN?.stop,'turn'):say(m.say||m.text,TURN?.soon,'turn'); } return; }
    if (to<(full?Math.max(30,v*5):lead(v))) { n.said[k]=2; const j=next(r,k+1), o=j>0&&!end(r.man[j])&&r.man[j].d-m.d<Math.max(60,Math.min(160,v*7))?r.man[j]:null; if (o) n.said[j]=2; return void say(...both(l=>o?JOIN[l](words(m,l,false),words(o,l)):words(m,l)),'turn'); }
    /* a call from further back, only where a lane has to be chosen early. "Full" gives one for every turn */
    const early=full?v>18?900:350:v>17||hard(m)&&v>11?Math.min(900,v*32):0; if (to<early&&to>lead(v)*2&&!s) { n.said[k]=1; say(...both(l=>(l==='en'?EN:TURN).dist(far(to,l),words(m,l))),'turn'); } }
  /* setting off, and after a new way was found: what comes first */
  function start(r,fresh) { if (S.talk==='off'||App&&N&&!N.sim) return; if (S.talk==='alerts') return fresh?say('New way'):null; const k=next(r,1), m=r.man[k]; if (!m||end(m)) return fresh?say('New way',null,'turn'):null; const near=m.d<140; if (near&&N) N.said[k]=2; say(...both(l=>(fresh?(l==='en'?'New way':tr('New way'))+'. ':'')+(near?words(m,l):(l==='en'?EN:TURN).dist(far(m.d,l),words(m,l)))),'turn'); }
  /* "bump", "camera", "limit" and "way" can each be switched off */
  const may=k=>S.talk!=='off'&&S.calls[k]!==false;

  /* ----- voices ----- */
  const own=()=>window.speechSynthesis?.getVoices?.()||[], base=v=>v.lang.replace('_','-');
  function list(l) { let L; if (App) { try { L=JSON.parse(App.F.voiceList()).voices; } catch { L=[]; } } else L=own().filter(v=>v.localService!==false).map(v=>({ n:v.name, l:base(v), q:300 })); L=L.filter(v=>v.l.slice(0,2)===l); const real=L.filter(v=>!/-language$/i.test(v.n)); if (real.length) L=real; const at={ IN:0, GB:1, US:2, AU:3 }, reg=v=>v.l.split('-').find((x,i)=>i&&/^[A-Z]{2}$/.test(x))||''; return L.map(v=>({ ...v, r:reg(v) })).sort((a,b)=>(at[a.r]??9)-(at[b.r]??9)||a.r.localeCompare(b.r)||b.q-a.q||a.n.localeCompare(b.n)); }
  const land=c=>{ try { return new Intl.DisplayNames([LANG],{ type:'region' }).of(c); } catch { return c; } }, tongue=()=>LANG!=='en'&&voiceFor()?LANG:'en';
  function keep() { store.set('tune',S.tune); if (App) App.F.tune(JSON.stringify(S.tune)); }
  function sample() { const l=tongue(), m={ type:15, street:'MG Road' }; hush(); speak(words(m,l),l,true,true); }
  const hush=()=>{ if (App) App.F.hush(); else window.speechSynthesis?.cancel(); };
  let last=null;
  /* a turn takes the place of anything still being said, so an old sentence is never heard late. Other calls wait for one sentence at most */
  function speak(t,l,turn,force) { if (window.SAID) SAID.push(l+'-IN: '+t); if (App) return App.F.say(t,l,!!turn); const y=window.speechSynthesis; if (!y) return; if (turn) y.cancel(); else if (y.pending) return; const u=new SpeechSynthesisUtterance(t), v=own().find(v=>v.name===S.tune.v[l]); u.lang=v?base(v):l+'-IN'; if (v) u.voice=v; u.rate=S.tune.rate; u.volume=S.tune.vol; last=u; y.speak(u); }
  const LV=[['full','Full'],['short','Short'],['alerts','Alerts only'],['off','Off']], WHY={ full:'Every turn twice, with road names', short:'One short call for each turn', alerts:'Speed breakers, cameras and warnings, but no turns', off:'Nothing is spoken' };
  const pickers=()=>LV.map(([k,t])=>`<button class="chip ${S.talk===k?'on':''}" aria-pressed="${S.talk===k}" data-act="talk" data-k="${k}">${t}</button>`).join('');
  /* every word the app's own follower needs, so that it speaks as the page would */
  function pack() { const l=tongue(), L=l==='en'?EN:TURN, o={}, x=(type,exit)=>words({ type, exit },l,false); for (let t=0;t<39;t++) o[t]=x(t); for (let n=1;n<13;n++) o['26:'+n]=x(26,n); return { ...o, lang:l, low:l==='en'?'1':'0', mode:S.talk, to:L.to('{0}',l==='en'?'{1}':'{1}'), along:L.along('{0}','{1}'), join:JOIN[l]('{0}','{1}'), in:l==='en'?'In {0}, {1}':L.dist('{0}','{1}'), km:L.km, m:L.m, new:l==='en'?'New way':tr('New way'), stop:l==='en'?'Stop reached':TURN.stop, soon:l==='en'?'Your destination is just ahead':TURN.soon, end:tr('End'), min:LANG==='en'?'min':dur(60).replace(/[\d\s]/g,''), kmS:dist(5000).split(' ')[1], mS:dist(100).split(' ')[1], h:LANG==='en'?'h':dur(7200).replace(/[\d\s]/g,''), dest:nameIn(S.stops[S.stops.length-1]||{})||'', lit:S.lit?'1':'0' }; }
  const tellApp=()=>{ if (App&&N&&!N.sim&&N.r) App.F.wayWords(JSON.stringify(pack())); };
  function set(k) { S.talk=k; store.set('talk',k); store.set('voice',k!=='off'); if (k==='off') hush(); tellApp(); }
  const block=()=>`<h2>Voice</h2><button class="row" data-act="voices"><span class="ico">${ic(S.talk==='off'?'mute':'voice')}</span><span>${LV.find(x=>x[0]===S.talk)[1]}<small>${WHY[S.talk]}</small></span></button>`;
  V.voice=()=>{ const sw=(k,t)=>`<button class="sw" role="switch" aria-checked="${S.calls[k]!==false}" data-act="callT" data-k="${k}"><span>${t}</span><i></i></button>`, l=tongue(), L=list(l), n={}, chips=(act,cur,o)=>`<div class="wrap">${o.map(([k,t])=>`<button class="chip ${cur===k?'on':''}" aria-pressed="${cur===k}" data-act="${act}" data-k="${k}">${t}</button>`).join('')}</div>`; let E=[], eng=''; if (App) try { const j=JSON.parse(App.F.voiceList()); E=j.engines; eng=j.engine; } catch {}
    head.innerHTML=`<div class="top"><button class="sq" data-act="back" aria-label="Back">${ic('back')}</button><div><h1 class="s">Voice</h1></div></div><div style="height:14px"></div>`;
    body.innerHTML=`<div class="wrap" role="group" aria-label="Voice">${pickers()}</div><p class="mut" style="padding-top:10px">${WHY[S.talk]}</p><h2>Also say</h2>`+sw('bump','Speed breakers')+(sw('camera','Speed cameras')+sw('limit','Speed limits')+sw('way','Flyovers and narrow lanes'))
      +`<h2>Speaker</h2>`+(L.length?`<p class="mut" style="padding-bottom:10px">Tap one to hear it.</p><div class="wrap">${L.map(v=>{ n[v.r]=(n[v.r]||0)+1; const on=S.tune.v[l]===v.n; return `<button class="chip ${on?'on':''}" aria-pressed="${on}" data-act="speaker" data-k="${esc(v.n)}"><bdi>${esc(land(v.r)||v.n)} ${n[v.r]}</bdi></button>`; }).join('')}</div>`:'<p class="mut">This phone’s speech service doesn’t list its voices here.</p>')
      +(E.length>1?`<h2>Speech service</h2>`+`<div class="wrap">${E.map(e=>`<button class="chip ${eng===e[0]?'on':''}" aria-pressed="${eng===e[0]}" data-act="engine" data-k="${esc(e[0])}"><bdi>${esc(e[1])}</bdi></button>`).join('')}</div>`:'')
      +`<h2>Speed</h2>`+chips('vRate',S.tune.rate,[[.85,'Slow'],[1,'Normal'],[1.15,'Quick'],[1.3,'Fast']])+`<h2>Volume</h2>`+chips('vVol',S.tune.vol,[[.4,'Quiet'],[.7,'Medium'],[1,'Loud']])+(App?`<button class="btn" style="width:100%;margin-top:18px" data-act="ttsSet">More voices in the phone’s settings</button>`:''); };
  const again=()=>{ if (S.view!=='voice') return; const y=body.scrollTop; V.voice(); body.scrollTop=y; };
  MORE.voices=()=>go('voice','half'); MORE.callT=d=>{ S.calls[d.k]=S.calls[d.k]===false; store.set('calls',S.calls); again(); }; MORE.speaker=d=>{ S.tune.v={ ...S.tune.v, [tongue()]:d.k }; keep(); again(); sample(); };
  MORE.vRate=d=>{ S.tune.rate=+d.k; keep(); again(); sample(); }; MORE.vVol=d=>{ S.tune.vol=+d.k; keep(); again(); sample(); }; MORE.ttsSet=()=>App.F.voices();
  MORE.engine=async d=>{ S.tune.v={}; S.tune.engine=d.k; keep(); toast('Changing the voice'); for (let i=0;i<20;i++) { await pause(400); if (list(tongue()).length&&App.F.voice(tongue())===1) break; } $('#toast').textContent=''; again(); sample(); };
  MORE.talk=d=>{ set(d.k); if (N) { voiceBtn(); $('#ask').hidden=true; toast(WHY[d.k],2200); } else again(); if (d.k==='short'&&!N) sample(); };
  /* the button on the drive screen */
  const panel=()=>{ const e=$('#ask'); if (!e.hidden&&e.dataset.k==='talk') { e.hidden=true; return; } ask(`<div class="wrap talk" role="group" aria-label="Voice">${pickers()}</div>`,9000); e.dataset.k='talk'; };
  window.speechSynthesis?.addEventListener?.('voiceschanged',again); if (App) App.F.tune(JSON.stringify(S.tune));
  return { turn, start, pack, road, may, speak, block, panel, words, tongue, list, quiet, lead, next }; })();
/* speaks the chosen language when the phone has a voice for it, and English otherwise. kind: "turn" for directions, anything else is a warning */
let noVoice=false; function voiceFor() { const v=window.speechSynthesis?.getVoices()||[]; return !v.length||v.some(x=>x.lang.toLowerCase().startsWith(LANG)); }
function say(t, own, kind) { if (S.talk==='off'||!t||!window.speechSynthesis) return; const mine=LANG!=='en'&&voiceFor(); if (LANG!=='en'&&!mine&&!noVoice) { noVoice=true; toast('This phone has no voice for your language, so directions are spoken in English. You can add one in its text-to-speech settings.',7000); } Talk.speak(mine?own||tr(t):t,mine?LANG:'en',kind==='turn'); }
