/* ---------- Turns on a watch: a second notification that the phone passes to a paired Wear OS watch. It buzzes before each turn ---------- */
S.watch=store.get('watch',false);
const Wrist={ block() { if (!App?.F.watch) return ''; return `<h2>Watch</h2><button class="sw" role="switch" aria-checked="${S.watch}" data-act="watchT"><span>Turns on a watch<small>The next turn and when you’ll arrive show on a Wear OS watch paired with this phone, and it buzzes before each turn. It also shows as a second notification here.</small></span><i></i></button>`; } };
if (App?.F.watch) { App.F.watch(S.watch); MORE.watchT=()=>{ S.watch=!S.watch; store.set('watch',S.watch); App.F.watch(S.watch); const y=body.scrollTop; V.you(); body.scrollTop=y; }; }
