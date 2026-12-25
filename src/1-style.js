/* ---------- Map look: day and night ---------- */
const POI_GROUPS = {
  food:{c:'#d9480f',n:'#ff9d66',k:['restaurant','fast_food','food_court','ice_cream','bakery']},
  cafe:{c:'#9a5b1f',n:'#e0a86a',k:['cafe']},
  bar:{c:'#a3286f',n:'#ee86c0',k:['bar','beer','pub','alcohol_shop']},
  shop:{c:'#6d3bbd',n:'#bb98ff',k:['shop','grocery','clothing_store','mall','supermarket','laundry','hairdresser','music','furniture']},
  health:{c:'#cc2338',n:'#ff8593',k:['hospital','pharmacy','doctors','dentist','clinic','veterinary']},
  transit:{c:'#1c5fc0',n:'#83b4ff',k:['railway','bus','harbor','ferry_terminal','aerialway','entrance']},
  stay:{c:'#b3367c',n:'#f59ac8',k:['lodging','campsite']},
  fuel:{c:'#0c6e6e',n:'#62d3cf',k:['fuel','charging_station']},
  parking:{c:'#4b5a86',n:'#a2b1e0',k:['parking','bicycle_parking','bicycle_rental']},
  money:{c:'#2c7a3f',n:'#7ddb95',k:['bank','atm']},
  culture:{c:'#8a4b00',n:'#ffc27a',k:['museum','attraction','art_gallery','theatre','cinema','monument','castle','zoo','library','information']},
  worship:{c:'#7a5c2e',n:'#dcbf8c',k:['place_of_worship']},
  green:{c:'#2f7d32',n:'#86d78a',k:['park','garden','playground','stadium','pitch','golf','swimming','swimming_pool','sports_centre','cemetery']},
  civic:{c:'#58607f',n:'#abb2d6',k:['school','college','university','kindergarten','police','fire_station','town_hall','post','toilets','office','embassy']}
};
const groupOf = k => { for (const g in POI_GROUPS) if (POI_GROUPS[g].k.includes(k)) return g; return /restaurant|food|eatery|bakery/.test(k)?'food':/clinic|medic|dental|health|doctor|surgery/.test(k)?'health':/_store$|_shop$|shopping|boutique|salon|dealer|convenience|greengrocer/.test(k)?'shop':/hotel|hostel|guest_house/.test(k)?'stay':/bank|credit/.test(k)?'money':/^(station|halt|bus_station|bus_stop)$/.test(k)?'transit':/gym|sport|fitness|yoga/.test(k)?'green':/gallery|viewpoint|castle|peak/.test(k)?'culture':'civic'; };
const ic = (n, cls='') => `<svg class="i ${cls}" viewBox="0 -960 960 960" aria-hidden="true"><path d="${G[n]||G.pin}"/></svg>`;

function styleFor(mode, base, opts) {
  const p = PAL[mode], dk = p.dark, sat = base === 'satellite', ter = base === 'terrain';
  const Z = (...s) => ['interpolate', ['exponential', 1.5], ['zoom'], ...s];
  const cls = ['get', 'class'];
  const nm = ['coalesce', ...(LANG==='en'?[]:[['get','name:'+LANG]]), ['get','name:en'], ['get','name:latin'], ['get','name_en'], ['get','name']];
  const R = ['Roboto Regular'], B = ['Roboto Medium'], I = ['Roboto Italic'];
  const by = (mw,tr,pr,se,te,mi,pa) => ['match', cls, 'motorway',mw, 'trunk',tr, 'primary',pr, 'secondary',se, 'tertiary',te, ['minor','busway'],mi, pa];
  const ramp = (a,b) => ['case', ['==',['get','ramp'],1], b, a];
  const W = k => Z(5, by(1*k,.8*k,.4*k,0,0,0,0), 9, by(2.4*k,2*k,1.4*k,.8*k,.5*k,0,0), 12, by(4.5*k,4*k,3.2*k,2.2*k,1.6*k,.8*k,.4*k), 14, by(8*k,7*k,6*k,5*k,4*k,2.4*k,1.2*k), 16, by(15*k,14*k,13*k,11*k,9.5*k,7*k,3.5*k), 18, by(30*k,28*k,26*k,24*k,21*k,17*k,9*k), 20, by(70*k,66*k,60*k,56*k,50*k,44*k,24*k));
  const add = d => Z(5, by(1.6,1.4,.8,0,0,0,0), 9, by(3.6,3.2,2.4,1.6,1.1,0,0), 12, by(6.2,5.7,4.7,3.4,2.6,1.6,.8), 14, by(10,9,8,6.8,5.6,3.8,2.2), 16, by(17.4,16.4,15.2,13,11.4,8.8,4.9), 18, by(33,31,29,27,24,19.6,11), 20, by(74,70,64,60,54,47,27));
  const drive = ['motorway','trunk','primary','secondary','tertiary','minor','service','busway','raceway'];
  const fR = ['all', ['match', cls, drive, true, false], ['!=', ['get','brunnel'], 'tunnel']];
  const key = by(9,8,7,6,5,4,3), sortKey = ['+', key, ['case', ['==',['get','brunnel'],'bridge'], 20, 0]];
  const txt = (c=p.label, w=1.4) => ({ 'text-color': sat ? '#fff' : c, 'text-halo-color': sat ? 'rgba(10,14,34,.75)' : p.halo, 'text-halo-width': w, 'text-halo-blur': .3 });
  const groupExpr = ['match', cls]; for (const g in POI_GROUPS) groupExpr.push(POI_GROUPS[g].k, g); groupExpr.push('civic');
  const poiCol = ['match', cls]; for (const g in POI_GROUPS) poiCol.push(POI_GROUPS[g].k, sat ? '#ffffff' : p.mono ? p.sub : dk ? POI_GROUPS[g].n : POI_GROUPS[g].c); poiCol.push(p.sub);
  const L = [];
  const o = (id, type, sl, rest) => L.push({ id, type, source:'omt', 'source-layer':sl, ...rest });
  L.push({ id:'land', type:'background', paint:{ 'background-color': sat ? '#0b1020' : p.land } });
  if (sat) L.push({ id:'sat', type:'raster', source:'sat', paint:{ 'raster-fade-duration':120, 'raster-brightness-max': mode==='night' ? .75 : 1 } });
  else {
    o('landcover','fill','landcover',{ paint:{ 'fill-antialias':false, 'fill-color':['match',cls,'wood',p.wood,'grass',p.park,'farmland',p.farm,'sand',p.sand,'ice',p.ice,'wetland',p.park,p.land], 'fill-opacity':Z(5,.55,12,.85) } });
    o('landuse','fill','landuse',{ paint:{ 'fill-color':['match',cls,['school','university','college','kindergarten','library'],p.school,'hospital',p.hospital,['cemetery','pitch','playground','stadium','track','zoo'],p.park,p.built], 'fill-opacity':Z(8,.5,14,1) } });
    o('park','fill','park',{ paint:{ 'fill-color':p.park, 'fill-opacity':Z(6,.35,12,.55) } });
    if (ter || p.shadeOn) L.push({ id:'shade', type:'hillshade', source:'dem', paint:{ 'hillshade-exaggeration': ter ? .55 : .25, 'hillshade-shadow-color':p.shade, 'hillshade-highlight-color': dk ? p.horizon : '#ffffff', 'hillshade-accent-color':p.shade } });
    o('waterway','line','waterway',{ minzoom:8, paint:{ 'line-color':p.water, 'line-width':Z(8,.6,14,['match',cls,'river',4,1.5],18,['match',cls,'river',18,6]) } });
    o('water','fill','water',{ filter:['!=',['get','brunnel'],'tunnel'], paint:{ 'fill-color':p.water } });
    o('aeroA','fill','aeroway',{ filter:['==',['geometry-type'],'Polygon'], paint:{ 'fill-color':p.runway, 'fill-opacity':.6 } });
    o('aeroL','line','aeroway',{ filter:['==',['geometry-type'],'LineString'], paint:{ 'line-color':p.runway, 'line-width':Z(10,['match',cls,'runway',2,.5],14,['match',cls,'runway',18,4],18,['match',cls,'runway',160,40]) } });
  }
  o('tunnel','line','transportation',{ minzoom:12, filter:['all',['match',cls,drive,true,false],['==',['get','brunnel'],'tunnel']], layout:{'line-join':'round'}, paint:{ 'line-color':sat?'#fff':p.secC, 'line-opacity':sat?.3:.6, 'line-width':W(.7), 'line-dasharray':[1.5,.8] } });
  o('path','line','transportation',{ minzoom:14, filter:['match',cls,['path','track'],true,false], layout:{'line-join':'round','line-cap':'round'}, paint:{ 'line-color':sat?'rgba(255,255,255,.65)':p.path, 'line-width':Z(14,.8,16,1.6,19,4), 'line-dasharray':[1.6,1.6] } });
  if (!sat) o('bldg','fill','building',{ minzoom:13.5, paint:{ 'fill-color':p.building, 'fill-outline-color':p.bline, 'fill-opacity':['interpolate',['linear'],['zoom'],13.5,0,14.5,1] } });
  o('roadC','line','transportation',{ filter:fR, layout:{'line-cap':'butt','line-join':'round','line-sort-key':sortKey}, paint:{ 'line-color':sat?'rgba(8,12,30,.55)':by(p.mwayC,p.trunkC,p.primC,p.secC,p.secC,p.minorC,p.minorC), 'line-width':add(), 'line-opacity':['interpolate',['linear'],['zoom'],5,.5,9,1] } });
  o('road','line','transportation',{ filter:fR, layout:{'line-cap':'round','line-join':'round','line-sort-key':sortKey}, paint:{ 'line-color':by(p.mway,p.trunk,p.prim,p.sec,p.sec,p.minor,p.minor), 'line-width':W(1), 'line-opacity':sat?.55:1 } });
  o('rail','line','transportation',{ minzoom:10, filter:['match',cls,['rail','transit'],true,false], paint:{ 'line-color':['match',cls,'transit',p.transit,p.rail], 'line-width':Z(10,.6,14,1.4,18,3.5) } });
  o('railT','line','transportation',{ minzoom:14, filter:['==',cls,'rail'], paint:{ 'line-color':p.rail, 'line-width':Z(14,4,18,10), 'line-dasharray':[.25,2.5] } });
  o('bound','line','boundary',{ filter:['all',['<=',['get','admin_level'],4],['!=',['get','maritime'],1]], paint:{ 'line-color':sat?'#fff':p.bound, 'line-opacity':['match',['get','admin_level'],2,.9,.5], 'line-width':Z(2,['match',['get','admin_level'],2,.8,.3],8,['match',['get','admin_level'],2,2.4,1.1]), 'line-dasharray':[4,1.5] } });
  /* app overlays */
  L.push({ id:'reach', type:'fill', source:'reach', paint:{ 'fill-color':p.route, 'fill-opacity':.16 } }, { id:'reachL', type:'line', source:'reach', paint:{ 'line-color':p.route, 'line-width':2 } });
  const rw = k => Z(5,3*k,10,5*k,14,7.5*k,16,11*k,18,20*k), cap = { 'line-cap':'round','line-join':'round' };
  L.push({ id:'altC', type:'line', source:'alts', layout:cap, paint:{ 'line-color':p.altC, 'line-width':rw(1.25) } }, { id:'alt', type:'line', source:'alts', layout:cap, paint:{ 'line-color':p.alt, 'line-width':rw(.85) } });
  L.push({ id:'metroC', type:'line', source:'metro', minzoom:9, filter:['==',['geometry-type'],'LineString'], layout:cap, paint:{ 'line-color':p.land, 'line-width':['interpolate',['linear'],['zoom'],9,2.5,14,7,17,10] } }, { id:'metro', type:'line', source:'metro', minzoom:9, filter:['==',['geometry-type'],'LineString'], layout:cap, paint:{ 'line-color':['get','c'], 'line-width':['interpolate',['linear'],['zoom'],9,1.5,14,4.5,17,6] } });
  L.push({ id:'metroS', type:'circle', source:'metro', minzoom:11, filter:['==',['geometry-type'],'Point'], paint:{ 'circle-radius':['interpolate',['linear'],['zoom'],11,['case',['==',['get','x'],1],4,2.5],15,['case',['==',['get','x'],1],9,7]], 'circle-color':'#fff', 'circle-stroke-color':['case',['==',['get','x'],1],'#1f2152',['get','c']], 'circle-stroke-width':['interpolate',['linear'],['zoom'],11,1.5,15,3.5] } });
  L.push({ id:'routeC', type:'line', source:'route', layout:cap, paint:{ 'line-color':p.routeC, 'line-width':rw(1.5) } }, { id:'route', type:'line', source:'route', layout:cap, paint:{ 'line-color':p.route, 'line-width':rw(1) } });
  L.push({ id:'done', type:'line', source:'done', layout:cap, paint:{ 'line-color':p.done, 'line-width':rw(1.04) } });
  L.push({ id:'pace', type:'line', source:'pace', minzoom:12, layout:cap, paint:{ 'line-color':['match',['get','l'],3,dk?'#e0455a':'#a3142a',2,dk?'#ff6a5c':'#e02a1f',1,dk?'#ffab3d':'#f08200',dk?'#4fbf8b':'#2a9d68'], 'line-width':['interpolate',['linear'],['zoom'],12,1.6,14,2.6,17,5], 'line-opacity':['match',['get','l'],0,.55,.9] } });
  L.push({ id:'feel', type:'line', source:'feel', minzoom:11, layout:{ 'line-cap':'round' }, paint:{ 'line-color':['match',['get','l'],2,dk?'#ff7a6b':'#c4281c',1,dk?'#ffb454':'#d97700',dk?'#5fd39a':'#1c8f5a'], 'line-width':['interpolate',['linear'],['zoom'],11,2,16,6], 'line-opacity':.85 } });
  L.push({ id:'slow', type:'line', source:'slow', layout:cap, paint:{ 'line-color':['match',['get','l'],3,'#7d1220',2,'#e02a1f','#f08200'], 'line-width':rw(1.02) } });
  L.push({ id:'legC', type:'line', source:'legs', filter:['==',['get','w'],0], layout:cap, paint:{ 'line-color':p.routeC, 'line-width':rw(1.35) } }, { id:'leg', type:'line', source:'legs', filter:['==',['get','w'],0], layout:cap, paint:{ 'line-color':['get','c'], 'line-width':rw(.9) } }, { id:'legW', type:'line', source:'legs', filter:['==',['get','w'],1], layout:cap, paint:{ 'line-color':['get','c'], 'line-width':rw(.55), 'line-dasharray':[.1,1.7] } });
  L.push({ id:'chev', type:'symbol', source:'route', minzoom:13, layout:{ 'symbol-placement':'line', 'symbol-spacing':90, 'icon-image':'chev-'+mode, 'icon-size':['interpolate',['linear'],['zoom'],13,.4,18,.8], 'icon-allow-overlap':true, 'icon-ignore-placement':true, 'icon-padding':0 } });
  L.push({ id:'manvC', type:'line', source:'manv', filter:['==',['geometry-type'],'LineString'], layout:cap, paint:{ 'line-color':p.manvC, 'line-width':rw(1.05) } }, { id:'manv', type:'line', source:'manv', filter:['==',['geometry-type'],'LineString'], layout:cap, paint:{ 'line-color':p.manv, 'line-width':rw(.72) } });
  L.push({ id:'manvH', type:'symbol', source:'manv', filter:['==',['geometry-type'],'Point'], layout:{ 'icon-image':'head-'+mode, 'icon-rotate':['get','b'], 'icon-rotation-alignment':'map', 'icon-pitch-alignment':'map', 'icon-size':['interpolate',['linear'],['zoom'],14,.5,18,1.1], 'icon-allow-overlap':true, 'icon-ignore-placement':true } });
  L.push({ id:'rule', type:'line', source:'rule', layout:cap, paint:{ 'line-color':p.route, 'line-width':3, 'line-dasharray':[1,1.6] } }, { id:'ruleP', type:'circle', source:'rule', filter:['==',['geometry-type'],'Point'], paint:{ 'circle-radius':5, 'circle-color':p.halo, 'circle-stroke-color':p.route, 'circle-stroke-width':3 } });
  if (opts.b3d && !sat) o('b3d','fill-extrusion','building',{ minzoom:14.5, filter:['!=',['get','hide_3d'],true], paint:{ 'fill-extrusion-color':p.b3d, 'fill-extrusion-height':['interpolate',['linear'],['zoom'],14.5,0,15.5,['coalesce',['get','render_height'],5]], 'fill-extrusion-base':['interpolate',['linear'],['zoom'],14.5,0,15.5,['coalesce',['get','render_min_height'],0]], 'fill-extrusion-opacity':dk?.78:.72, 'fill-extrusion-vertical-gradient':true } });
  /* labels */
  o('wwL','symbol','waterway',{ minzoom:13, layout:{ 'symbol-placement':'line','text-field':nm,'text-font':I,'text-size':12,'symbol-spacing':350 }, paint:txt(p.wlabel) });
  for (const [id,geo,place] of [['waterL',['Point','MultiPoint'],'point'],['waterLL',['LineString','MultiLineString'],'line-center']]) o(id,'symbol','water_name',{ filter:['match',['geometry-type'],geo,true,false], layout:{ 'symbol-placement':place,'text-field':nm,'text-font':I,'text-size':Z(2,11,8,15),'text-max-width':7,'text-letter-spacing':.04 }, paint:txt(p.wlabel) });
  o('roadL','symbol','transportation_name',{ minzoom:12, filter:['match',cls,['motorway','trunk','primary','secondary','tertiary','minor','service'],true,false], layout:{ 'symbol-placement':'line','text-field':nm,'text-font':B,'text-size':Z(12,10.5,15,12,18,14),'symbol-spacing':320,'text-max-angle':32,'symbol-sort-key':['-',10,key] }, paint:txt(p.road,1.6) });
  o('shield','symbol','transportation_name',{ minzoom:7, filter:['all',['has','ref'],['<=',['get','ref_length'],7],['match',cls,['motorway','trunk','primary'],true,false]], layout:{ 'symbol-placement':['step',['zoom'],'point',10,'line'],'symbol-spacing':420,'text-field':['get','ref'],'text-font':B,'text-size':10,'text-rotation-alignment':'viewport','icon-rotation-alignment':'viewport','icon-image':'shield','icon-text-fit':'both','icon-text-fit-padding':[2,4,2,4],'symbol-sort-key':['-',10,key] }, paint:{ 'text-color':p.shieldInk } });
  o('house','symbol','housenumber',{ minzoom:17.3, layout:{ 'text-field':['get','housenumber'],'text-font':R,'text-size':10 }, paint:txt(p.sub,1) });
  const poi = (id, min, f, z=1) => o(id,'symbol','poi',{ minzoom:min, filter:['all',['any',['has','name'],['match',cls,['fuel','atm','toilets'],true,false]],...f], layout:{ 'icon-image':['concat','poi-',groupExpr,'-'+(sat?'night':mode)],'icon-size':['interpolate',['linear'],['zoom'],14,.36*z,18,.52*z],'text-field':nm,'text-font':R,'text-size':['interpolate',['linear'],['zoom'],14,11.5,18,13],'text-variable-anchor':['left','right','bottom'],'text-radial-offset':.95,'text-justify':'auto','text-max-width':8,'text-optional':true,'symbol-sort-key':['get','rank'],'icon-padding':6,'text-padding':5 }, paint:{ ...txt(p.sub,1.3), 'text-color':poiCol } });
  const bus=['==',cls,'bus'], big=['match',cls,['railway','hospital'],true,false];
  if (opts.poi !== false) {
    poi('bus',16.4,[bus],.72);
    poi('poi3',16.2,[['>',['get','rank'],20],['!',big],['!',bus]]);
    poi('poi2',15.1,[['>',['get','rank'],5],['<=',['get','rank'],20],['!',big],['!',bus]]);
    poi('poi1',13.8,[['any',['<=',['get','rank'],5],big],['!',bus]]);
  }
  o('peak','symbol','mountain_peak',{ minzoom:10, filter:['all',['has','name'],['has','ele']], layout:{ 'text-field':['concat',nm,'\n',['to-string',['get','ele']],' m'],'text-font':R,'text-size':11,'symbol-sort-key':['get','rank'] }, paint:txt(p.sub) });
  o('air','symbol','aerodrome_label',{ minzoom:9, layout:{ 'icon-image':'poi-transit-'+(sat?'night':mode),'icon-size':.5,'text-field':nm,'text-font':B,'text-size':12,'text-anchor':'top','text-offset':[0,1],'text-max-width':9 }, paint:txt(p.sub) });
  o('hood','symbol','place',{ minzoom:11, filter:['match',cls,['suburb','quarter','neighbourhood','borough','hamlet','isolated_dwelling'],true,false], maxzoom:16.5, layout:{ 'text-field':nm,'text-font':B,'text-size':Z(11,11,15,14),'text-max-width':8,'symbol-sort-key':['get','rank'] }, paint:txt(p.sub,1.6) });
  o('town','symbol','place',{ minzoom:7, maxzoom:15, filter:['match',cls,['town','village'],true,false], layout:{ 'text-field':nm,'text-font':R,'text-size':Z(7,['match',cls,'town',11,9],13,['match',cls,'town',18,14]),'text-max-width':8,'symbol-sort-key':['get','rank'] }, paint:txt() });
  o('state','symbol','place',{ minzoom:4, maxzoom:8, filter:['match',cls,['state','province'],true,false], layout:{ 'text-field':nm,'text-font':I,'text-size':Z(4,10,7,14),'text-max-width':8,'symbol-sort-key':['get','rank'] }, paint:{ ...txt(p.sub), 'text-opacity':.85 } });
  o('city','symbol','place',{ minzoom:3, maxzoom:14, filter:['==',cls,'city'], layout:{ 'icon-image':['step',['zoom'],'dot-'+(sat?'night':mode),9,''],'icon-size':.5,'text-field':nm,'text-font':['step',['zoom'],['literal',R],7,['literal',B]],'text-size':Z(4,['interpolate',['linear'],['get','rank'],1,14,10,11],11,['interpolate',['linear'],['get','rank'],1,26,10,19]),'text-anchor':['step',['zoom'],'left',9,'center'],'text-offset':['step',['zoom'],['literal',[.5,0]],9,['literal',[0,0]]],'text-max-width':8,'symbol-sort-key':['get','rank'] }, paint:txt(p.label,1.6) });
  o('country','symbol','place',{ minzoom:1.5, maxzoom:7, filter:['==',cls,'country'], layout:{ 'text-field':nm,'text-font':B,'text-size':Z(2,['interpolate',['linear'],['get','rank'],1,13,6,9],6,['interpolate',['linear'],['get','rank'],1,22,6,13]),'text-max-width':7,'symbol-sort-key':['get','rank'] }, paint:txt(p.label,1.6) });
  L.push({ id:'lights', type:'symbol', source:'lights', minzoom:13.5, layout:{ 'icon-image':'ah-signal','icon-size':['interpolate',['linear'],['zoom'],13.5,.34,16,.48,18,.6],'icon-padding':1 } });
  L.push({ id:'ahead', type:'symbol', source:'ahead', minzoom:13, layout:{ 'icon-image':['concat','ah-',['get','t']],'icon-size':.5,'icon-allow-overlap':true } });
  L.push({ id:'reports', type:'symbol', source:'reports', minzoom:11, layout:{ 'icon-image':['concat','ah-',['get','t']],'icon-size':['interpolate',['linear'],['zoom'],11,.34,15,.6],'icon-allow-overlap':true } });
  L.push({ id:'metroT', type:'symbol', source:'metro', minzoom:12.5, filter:['==',['geometry-type'],'Point'], layout:{ 'text-field':['get','n'],'text-font':B,'text-size':12,'text-variable-anchor':['left','right','top','bottom'],'text-radial-offset':1,'text-justify':'auto','text-max-width':8 }, paint:txt(p.label,1.8) });
  L.push({ id:'sun', type:'line', source:'sun', filter:['==',['geometry-type'],'LineString'], layout:{ 'line-cap':'round' }, paint:{ 'line-color':['get','c'],'line-width':5 } });
  L.push({ id:'sunT', type:'symbol', source:'sun', filter:['==',['geometry-type'],'Point'], layout:{ 'text-field':['get','n'],'text-font':B,'text-size':14,'text-allow-overlap':true }, paint:txt(p.label,2.4) });
  const pinned=['case',['boolean',['feature-state','up'],false],0,1];
  L.push({ id:'hitDot', type:'circle', source:'hits', paint:{ 'circle-radius':['interpolate',['linear'],['zoom'],11,2.5,16,5], 'circle-color':p.cap, 'circle-stroke-color':'#1f2152', 'circle-stroke-width':1.5, 'circle-opacity':pinned, 'circle-stroke-opacity':pinned } });
  L.push({ id:'hits', type:'symbol', source:'hits', layout:{ 'symbol-sort-key':['get','i'], 'icon-image':'drop-dot','icon-size':.65,'icon-anchor':'bottom','icon-padding':0,'text-field':['step',['zoom'],'',14,['get','name']],'text-font':B,'text-size':12,'text-anchor':'top','text-offset':[0,.2],'text-optional':true,'text-max-width':9 }, paint:txt(p.label,1.8) });
  L.push({ id:'saved', type:'symbol', source:'saved', layout:{ 'icon-image':['concat','drop-',['get','g']],'icon-size':.62,'icon-anchor':'bottom','icon-allow-overlap':true } });
  const e = { type:'geojson', data:{ type:'FeatureCollection', features:[] } };
  return { version:8, name:'farstone', projection:{ type:'globe' }, glyphs:'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sky:{ 'sky-color':p.sky, 'horizon-color':p.horizon, 'fog-color':p.horizon, 'fog-ground-blend':.7, 'horizon-fog-blend':.6, 'sky-horizon-blend':.7, 'atmosphere-blend':['interpolate',['linear'],['zoom'],0,.9,5,.8,7,0] },
    light:{ anchor:'viewport', color:'#ffffff', intensity: dk?.25:.38, position:[1.2,210,35] },
    sources:{ omt:{ type:'vector', url:'https://tiles.openfreemap.org/planet' },
      sat:{ type:'raster', tileSize:256, maxzoom:18, tiles:['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], attribution:'Imagery © Esri, Maxar, Earthstar Geographics' },
      dem:{ type:'raster-dem', encoding:'terrarium', tileSize:256, maxzoom:13, tiles:['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], attribution:'Terrain: Mapzen, AWS Open Data' },
      dem3:{ type:'raster-dem', encoding:'terrarium', tileSize:256, maxzoom:12, tiles:['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'] },
      reach:e, alts:e, route:{ ...e, tolerance:.2 }, done:e, pace:e, feel:e, slow:e, legs:e, manv:e, rule:e, ahead:e, metro:e, reports:e, lights:e, sun:e, hits:{ ...e, promoteId:'i' }, saved:e },
    layers:L };
}
