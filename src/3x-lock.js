/* ---------- A drive on the lock screen: the live map shows without unlocking, and nothing else of the app does ---------- */
S.over=store.get('over',true); S.lit=store.get('lit',false);
const Lock={ on:false, may:k=>['end','endYes','endNo','voice','talk','locate','better','asked'].includes(k),
  set(on) { this.on=on; document.body.classList.toggle('locked',on); if (on) { $('#report').hidden=$('#ask').hidden=true; document.body.classList.remove('hud'); document.activeElement?.blur?.(); } else if (!N) $('#ask').hidden=true; },
  /* lights the screen up shortly before a turn, a little ahead of the voice */
  light(n) { if (!App||!S.lit||n.sim) return; const k=Talk.next(n.r,n.k); if (k<0||n.lit===k||n.r.man[k].d-n.d>Talk.lead(n.v)*1.25) return; n.lit=k; App.F.light(); },
  block() { if (!App) return ''; const sw=(k,t,on,why)=>`<button class="sw" role="switch" aria-checked="${on}" data-act="${k}"><span>${t}<small>${why}</small></span><i></i></button>`; return `<h2>Lock screen on drives</h2>`+sw('overT','Map on the lock screen',S.over,'Press the power button on a drive to see the map without unlocking. Only the drive shows.')+sw('litT','Light up before turns',S.lit,'The locked screen comes on for a few seconds before each turn, unless the phone is in a pocket. Uses more battery.')+`<p class="mut" style="padding:12px 0">Nothing on the lock screen? Allow farstone’s notifications, and lock screen display if your phone has that setting.</p><button class="btn" data-act="phoneSet">Open farstone’s phone settings</button>`; } };
if (App) { window.farstoneLocked=on=>Lock.set(on); App.F.overLock(S.over); Lock.on=App.F.locked()===true; document.body.classList.toggle('locked',Lock.on); const again=()=>{ const y=body.scrollTop; V.you(); body.scrollTop=y; };
  Object.assign(MORE,{ overT:()=>{ S.over=!S.over; store.set('over',S.over); App.F.overLock(S.over); again(); }, litT:()=>{ S.lit=!S.lit; store.set('lit',S.lit); again(); }, phoneSet:()=>App.F.appSettings() }); }
/* in a pocket the End button is easily touched, so a locked phone asks first */
Object.assign(MORE,{ endYes:()=>stop(), endNo:()=>$('#ask').hidden=true });
