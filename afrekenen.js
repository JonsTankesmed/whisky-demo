/* Afrekenen op de eigen site (route 2, "headless").
   De klant blijft op de site: gegevens, bezorging, betaalmethode en overzicht in de eigen huisstijl.
   In dit voorbeeld wordt NIETS besteld en NIETS verstuurd: ingevulde gegevens blijven alleen in het
   geheugen van deze pagina (niet in localStorage, niet naar een server). In de echte uitvoering maakt
   een Supabase-functie met de checkout-API van Lightspeed de bestelling aan en gaat de klant alleen
   voor het betalen zelf even naar het scherm van de bank of betaalprovider.
   Verzendtarieven: openbare verzendpagina van whiskysite.nl (2026), per land en aantal flessen.
   TESTWINKEL (8 december 2026): op de testsite (tools/testsite.js, WM_SHOP wijst naar de testwinkel)
   is afrekenen echt gekoppeld: de functie ws-afrekenen maakt de bestelling aan in de testwinkel en
   bezorg- en betaalopties komen live uit Lightspeed. Op de echte site blijft dit een voorbeeld.
   ALLEEN TESTERS (29 december 2026): bestellen in de testwinkel kan alleen na inloggen. De server
   controleert dat bij elke stap (ws-afrekenen, ws_testers.sql); het inlogscherm hier is er alleen
   voor het gemak en houdt zelf niets tegen.
   SCHAKELAAR (29 december 2026): AF_SCHAKELAAR bepaalt of de demo zelf in de testwinkel afrekent.
   Los van WM_SHOP, dus links naar productpagina's blijven naar de echte winkel wijzen.
     "uit"    afrekenen is een voorbeeld, zoals altijd
     "proef"  alleen in een browser die de site een keer opende met ?testwinkel=1 (weer uit: ?testwinkel=0)
     "aan"    voor iedereen; bestellen vraagt nog steeds een testaccount
   Omzetten alleen na akkoord van John. Alles hieronder dat bestelt, gaat naar AF_TW en nergens anders. */
var AF_SCHAKELAAR="proef";
var AF_TW={url:"https://xcudokrmlhumgwfrqrqe.supabase.co",
 sleutel:"sb_publishable_MLttG-sXlh4KhwjluLtozA_n4MqT2pC", /* publieke sleutel, geen geheim */
 shop:"https://test-whiskysite.webshopapp.com/nl/"};
function afProef(){
 try{var m=location.search.match(/[?&]testwinkel=([01])(&|$)/);
  if(m&&m[1]==="1")localStorage.setItem("ws_testwinkel","1");
  if(m&&m[1]==="0")localStorage.removeItem("ws_testwinkel");
  return localStorage.getItem("ws_testwinkel")==="1";
 }catch(x){return false;}
}
var AF={stap:1,g:{land:"NL"},bez:"",bet:"",akkoord:false,leeftijd:false,fout:"",live:null,bezig:false,order:null};
/* AF_LOKAAL: de hele site hangt aan de testwinkel (tools/testsite.js). AF_DEMO: alleen het afrekenen. */
var AF_LOKAAL=typeof WM_SHOP==="string"&&WM_SHOP.indexOf("test-whiskysite")>=0;
var AF_DEMO=!AF_LOKAAL&&(AF_SCHAKELAAR==="aan"||(AF_SCHAKELAAR==="proef"&&afProef()));
var AF_LIVE=AF_LOKAAL||AF_DEMO;
var AF_FUNCTIE=AF_TW.url+"/functions/v1/ws-afrekenen";
/* Login van de testwinkel. Op de demo een eigen verbinding met een eigen opslagsleutel, zodat het los
   staat van de login van het beheer. Op de lokale testsite is dat dezelfde omgeving. */
var AF_SB=null;
function afSb(){
 if(AF_LOKAAL)return typeof WS!=="undefined"&&WS.sb||null;
 if(!AF_SB&&AF_DEMO&&typeof supabase!=="undefined")
  AF_SB=supabase.createClient(AF_TW.url,AF_TW.sleutel,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,storageKey:"ws-testwinkel"}});
 return AF_SB;
}
/* De flessen uit het mandje opzoeken in de testwinkel: {id:{variant,prijs,te_koop}} of {onbekend:true}.
   Los van WM.live, want dat is op de demo de echte winkel met andere variantnummers. */
AF.mand={};AF.zoekt=null;AF.zoekFout=false;
function afZoek(){
 var ids=WM.items.map(function(i){return i.id;}).filter(function(id){return !AF.mand[id];});
 if(!ids.length)return Promise.resolve();
 if(AF.zoekt)return AF.zoekt.then(afZoek);
 AF.zoekt=afZoekIds(ids).then(function(){AF.zoekFout=false;}).catch(function(){AF.zoekFout=true;})
  .then(function(){AF.zoekt=null;});
 return AF.zoekt;
}
/* Hooguit 40 nummers per verzoek; meer neemt ws-mand niet aan. */
function afZoekIds(ids){
 return fetch(AF_TW.url+"/functions/v1/ws-mand",{method:"POST",headers:{"Content-Type":"application/json","apikey":AF_TW.sleutel},body:JSON.stringify({ids:ids})})
  .then(function(r){if(!r.ok)throw new Error("ws-mand "+r.status);return r.json();})
  .then(function(d){var pr=(d&&d.producten)||{};ids.forEach(function(id){AF.mand[id]=pr[id]||{onbekend:true};});});
}
/* Zoekt eenmalig op en tekent dan opnieuw; na een storing niet eindeloos herhalen. */
function afZoekEnTeken(route){
 if(AF.zoekFout||AF.zoekt||!WM.items.some(function(i){return !AF.mand[i.id];}))return;
 afZoek().then(function(){if(location.hash===route)render();});
}
/* "" = te bestellen of nog niet bekend; anders de reden. */
function afReden(i){var l=AF.mand[i.id];return !l?"":!l.variant?"niet in de testwinkel":l.te_koop===false?"uitverkocht in de testwinkel":"";}
function afPrijs(i){var l=AF_LIVE&&AF.mand[i.id];return l&&l.prijs!=null?+l.prijs:wmPrijs(i);}
function afHaalWeg(){
 WM.items=WM.items.filter(function(i){return !afReden(i);});
 if(typeof wmBewaar==="function")wmBewaar();AF.fout="";AF.stap=1;AF.live=null;render();
}
/* Pagina "Te bestellen in de test" (#/testflessen, alleen als er in de testwinkel wordt afgerekend).
   De nummers komen uit testflessen.js; prijs en of een fles te koop is, komen live uit de testwinkel. */
AF.tf={stand:"",zoek:""};
var AF_TFLINK='<a href="#/testflessen" style="color:var(--amber)">Te bestellen in de test</a>';
function afTfHaal(){
 var ids=TESTFLESSEN.filter(function(id){return !AF.mand[id];}),blokken=[];
 while(ids.length)blokken.push(afZoekIds(ids.splice(0,40)));
 AF.tf.stand="bezig";
 Promise.all(blokken).then(function(){AF.tf.stand="klaar";},function(){AF.tf.stand="fout";})
  .then(function(){if(location.hash==="#/testflessen")render();});
}
function afTfOpnieuw(){AF.tf.stand="";render();}
function afTfFlessen(){
 return TESTFLESSEN.map(function(id){return {id:id,p:wmProd(id),l:AF.mand[id]||{}};})
  .filter(function(f){return f.p&&!f.p.rare&&f.l.variant&&f.l.te_koop!==false;})
  .sort(function(a,b){return a.p.name.localeCompare(b.p.name,"nl");});
}
function afTfLijst(){
 var e=function(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];});};
 var w=AF.tf.zoek.toLowerCase().split(/\s+/).filter(Boolean),alle=afTfFlessen();
 var l=alle.filter(function(f){var n=f.p.name.toLowerCase();return w.every(function(x){return n.indexOf(x)>=0;});});
 return '<p style="font-size:12.5px;color:var(--muted);margin:0 0 12px">'+(w.length?l.length+' van '+alle.length:alle.length)+' flessen en samples te bestellen</p><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:10px">'
  +l.map(function(f){return '<div style="display:grid;grid-template-columns:52px 1fr auto;gap:12px;align-items:center;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:10px 12px"><img loading="lazy" src="'+e(f.p.img)+'" alt="" style="width:52px;height:52px;object-fit:contain;background:#fff;border-radius:8px">'
   +'<div style="min-width:0"><a href="#/product/'+e(f.id)+'" style="font-weight:600;font-size:13.5px;color:var(--text)">'+e(f.p.name)+'</a><div style="font-size:12.5px;color:var(--muted)">'+(f.l.prijs!=null?eur(+f.l.prijs):'')+'</div></div>'
   +'<button class="bfil" onclick="wmToe(\''+e(f.id)+'\')" aria-label="'+e(f.p.name)+' in je mandje">In mandje</button></div>';}).join("")+'</div>';
}
function afTfZoek(v){AF.tf.zoek=v;var d=document.getElementById("aftf");if(d)d.innerHTML=afTfLijst();}
function vTestflessen(){
 var kop='<section><div class="wrap" style="max-width:980px"><div class="kicker">Testwinkel</div><h1 style="font-family:var(--serif);font-size:clamp(28px,4vw,40px);margin:6px 0 14px">Te bestellen in de test</h1>'+AF_BAND
  +'<p style="font-size:14px;line-height:1.6;max-width:62ch">In de testwinkel staat een deel van de collectie. Met deze flessen kun je een hele bestelling uitproberen. Klaar met kiezen? Ga naar <a href="#/winkelwagen" style="color:var(--amber)">je mandje</a>.</p>',eind='</div></section>';
 if(typeof TESTFLESSEN==="undefined")return kop+'<div class="sync-box"><b>De lijst is niet geladen</b><p>Ververs de pagina.</p></div>'+eind;
 if(!AF.tf.stand)afTfHaal();
 if(AF.tf.stand==="bezig")return kop+'<p style="color:var(--muted)">De testwinkel wordt opgevraagd…</p>'+eind;
 if(AF.tf.stand==="fout")return kop+'<div class="sync-box"><b>De testwinkel antwoordt niet</b><p>Probeer het over een minuut opnieuw.</p><button class="btn btn-a" onclick="afTfOpnieuw()">Opnieuw proberen</button></div>'+eind;
 return kop+'<input type="search" placeholder="Zoek op naam" aria-label="Zoek op naam" value="'+AF.tf.zoek.replace(/&/g,"&amp;").replace(/"/g,"&quot;")+'" oninput="afTfZoek(this.value)" style="width:100%;max-width:420px;box-sizing:border-box;padding:11px 12px;border:1px solid var(--line);border-radius:10px;font:inherit;margin:4px 0 14px"><div id="aftf">'+afTfLijst()+'</div>'+eind;
}
/* Testpersoon met het adres van de winkel: testers vullen geen eigen gegevens in (besluit John, 27-12-2026). */
function afTestpersoon(){
 AF.g={voornaam:"Test",achternaam:"Persoon",mail:"testpersoon@example.com",tel:"071-5236054",straat:"Rosmolen",huisnummer:"32",toevoeging:"",postcode:"2317 SK",plaats:"Leiden",land:"NL"};
 AF.fout="";render();
}
/* Wie is ingelogd: undefined = nog niet bekend, null = niemand, anders {id,mail}. */
AF.wie=undefined;AF.geenTester=false;AF.logFout="";AF.logBezig=false;AF.volgt=false;AF.logMail="";AF.vorige="";
function afLeeg(){AF.stap=1;AF.g={land:"NL"};AF.bez="";AF.bet="";AF.akkoord=false;AF.leeftijd=false;AF.fout="";AF.live=null;AF.order=null;AF.geenTester=false;}
function afSessie(s){
 var u=s&&s.user?{id:s.user.id,mail:s.user.email||""}:null,was=AF.wie;
 if(was!==undefined&&(was&&was.id)===(u&&u.id))return;
 /* Ander account of uitgelogd: ingevulde gegevens en een begonnen bestelling horen niet bij de volgende. */
 if(was||(u&&AF.vorige&&AF.vorige!==u.id))afLeeg();
 if(u){AF.vorige=u.id;AF.fout="";}
 AF.wie=u;AF.logFout="";
 if(location.hash==="#/afrekenen")render();
}
function afVolg(){
 var sb=afSb();
 if(AF.volgt||!sb)return;
 AF.volgt=true;
 sb.auth.onAuthStateChange(function(ev,s){setTimeout(function(){afSessie(s);},0);});
 sb.auth.getSession().then(function(r){afSessie(r.data&&r.data.session);}).catch(function(){afSessie(null);});
}
function afLogin(){
 var m=(document.getElementById("afmail")||{}).value||"",w=(document.getElementById("afww")||{}).value||"";
 m=m.trim();AF.logMail=m;if(AF.logBezig)return;
 if(!m||!w){AF.logFout="Vul je e-mailadres en wachtwoord in.";render();return;}
 AF.logBezig=true;AF.logFout="";render();
 afSb().auth.signInWithPassword({email:m,password:w}).then(function(r){
  AF.logBezig=false;
  if(r.error){AF.logFout="Inloggen mislukt. Controleer je e-mailadres en wachtwoord.";render();return;}
  if(AF_LOKAAL&&typeof wsNaLogin==="function")wsNaLogin(r.data.session);
  afSessie(r.data.session);render();
 }).catch(function(){AF.logBezig=false;AF.logFout="Inloggen lukte niet. Probeer het opnieuw.";render();});
}
/* Alleen deze browser uitloggen: een gedeeld testaccount blijft elders ingelogd. */
function afUit(){afSb().auth.signOut({scope:"local"}).then(function(){afSessie(null);});}
function afApi(actie,data){
 data.actie=actie;
 return afSb().auth.getSession().then(function(r){
  var s=r.data&&r.data.session;
  if(!s){afSessie(null);throw new Error("Log in om te bestellen.");}
  return fetch(AF_FUNCTIE,{method:"POST",headers:{"Content-Type":"application/json","apikey":AF_TW.sleutel,"Authorization":"Bearer "+s.access_token},body:JSON.stringify(data)});
 }).then(function(r){return r.json().catch(function(){return {};}).then(function(d){
  if(d.code==="geen_tester")AF.geenTester=true;
  if(d.code==="login"){AF.wie=null;AF.logFout="Je login is verlopen. Log opnieuw in.";}
  if(!r.ok||d.fout)throw new Error(d.fout||"Er ging iets mis ("+r.status+").");return d;});});
}
/* Inlogscherm voor testers; "" als er gewoon afgerekend kan worden. */
function afPoort(e){
 var vak=function(t,p){return '<div class="sync-box" style="max-width:520px"><b>'+t+'</b>'+p+'</div>';};
 if(!afSb())return vak("Bestellen kan nu niet","<p>De verbinding met de testomgeving kon niet worden geladen. Ververs de pagina.</p>");
 if(AF.wie===undefined)return vak("Even geduld","<p>We kijken of je bent ingelogd.</p>");
 if(!AF.wie){
  /* Komt er tijdens het typen nog iets binnen, dan tekent de pagina opnieuw. Het getypte wachtwoord
     gaat dan rechtstreeks over naar het nieuwe veld; het wordt nergens bewaard. */
  var oud=document.getElementById("afww");
  if(oud&&oud.value)setTimeout(function(){var n=document.getElementById("afww");if(n&&!n.value)n.value=oud.value;},0);
  var st='style="width:100%;box-sizing:border-box;padding:11px 12px;border:1px solid var(--line);border-radius:10px;font:inherit"';
  return vak("Log in om te bestellen",'<p>Bestellen in de testwinkel kan alleen met een testaccount. Je mandje blijft bewaard.</p>'
   +(AF.logFout?'<p role="alert" style="color:#8a1c26">'+e(AF.logFout)+'</p>':'')
   +'<form onsubmit="afLogin();return false" style="display:grid;gap:10px;margin-top:10px">'
   +'<input id="afmail" data-fk="afmail" type="email" autocomplete="username" placeholder="E-mailadres" aria-label="E-mailadres" value="'+e(AF.logMail)+'" oninput="AF.logMail=this.value" '+st+'>'
   +'<input id="afww" data-fk="afww" type="password" autocomplete="current-password" placeholder="Wachtwoord" aria-label="Wachtwoord" '+st+'>'
   +'<button class="btn btn-a" type="submit" '+(AF.logBezig?'disabled':'')+'>'+(AF.logBezig?'Bezig…':'Inloggen')+'</button></form>'
   +'<p style="font-size:12px;color:var(--muted);margin-top:10px">Nog geen testaccount? Vraag het aan John.</p>');
 }
 if(AF.geenTester)return vak("Dit account kan niet bestellen",'<p>Je bent ingelogd als '+e(AF.wie.mail)+', maar dit account staat niet op de lijst met testers. Vraag John om je toe te voegen.</p><p><a href="javascript:afUit()" style="color:var(--amber)">Uitloggen</a></p>');
 return "";
}
function afLiveStap(s){
 var L=AF.live||{};
 if(s===2&&AF.stap===1)return afApi("start",{leeftijd:true,
   klant:{voornaam:AF.g.voornaam,achternaam:AF.g.achternaam,mail:AF.g.mail,tel:AF.g.tel},
   adres:{straat:AF.g.straat,huisnummer:AF.g.huisnummer,toevoeging:AF.g.toevoeging,postcode:AF.g.postcode,plaats:AF.g.plaats,land:AF.g.land},
   regels:WM.items.map(function(i){var l=AF.mand[i.id];return {variant:l&&l.variant,aantal:i.n};})})
  .then(function(d){AF.live={checkout:d.checkout,token:d.token,verzend:d.verzend||[],betaal:[],bedragen:d.bedragen||{}};AF.bez="";AF.bet="";});
 if(s===3&&AF.stap===2)return afApi("verzend",{checkout:L.checkout,token:L.token,verzend_id:AF.bez})
  .then(function(d){L.betaal=d.betaal||[];L.bedragen=d.bedragen||L.bedragen;AF.bet="";});
 if(s===4&&AF.stap===3)return afApi("betaal",{checkout:L.checkout,token:L.token,betaal_id:AF.bet})
  .then(function(d){L.bedragen=d.bedragen||L.bedragen;});
 return Promise.resolve();
}
var AF_STAFFEL=[1,3,6,10,20,30];
var AF_LANDEN={
 NL:["Nederland","PostNL",[6.95,6.95,6.95,6.95,6.95,6.95]],
 DE:["Duitsland","PostNL",[9.95,9.95,9.95,9.95,19.90,29.85]],
 AT:["Oostenrijk","PostNL",[9.95,11.95,14.95,17.95,35.90,53.85]],
 BG:["Bulgarije","PostNL",[37.95,39.95,42.95,47.95,96.90,143.85]],
 CZ:["Tsjechië","PostNL",[13.95,17.95,19.95,24.95,49.90,74.85]],
 DK:["Denemarken","PostNL",[15.95,19.95,21.95,24.95,49.90,74.85]],
 EE:["Estland","PostNL",[14.95,17.95,24.95,32.95,65.90,98.85]],
 ES:["Spanje","PostNL",[9.95,11.95,17.95,24.95,49.90,74.85]],
 FR:["Frankrijk","PostNL",[9.95,13.95,15.95,17.95,35.90,53.85]],
 GB:["Groot-Brittannië","PostNL",[19.95,24.95,29.95,34.95,null,null]],
 GR:["Griekenland","DHL Parcel",[19.95,19.95,29.95,39.95,null,null]],
 HR:["Kroatië","PostNL",[19.95,24.95,32.95,49.95,99.90,149.85]],
 HU:["Hongarije","PostNL",[13.95,15.95,19.95,27.95,55.90,83.85]],
 IT:["Italië","PostNL",[11.95,13.95,17.95,19.95,39.90,59.85]],
 LT:["Litouwen","PostNL",[14.95,19.95,24.95,29.95,59.90,89.85]],
 LU:["Luxemburg","PostNL",[11.95,13.95,15.95,17.95,35.90,53.85]],
 LV:["Letland","PostNL",[14.95,19.95,24.95,32.95,65.90,98.85]],
 NO:["Noorwegen","PostNL",[27.95,34.95,46.95,72.95,null,null]],
 PL:["Polen","PostNL",[11.95,14.95,17.95,24.95,49.90,74.85]],
 PT:["Portugal","PostNL",[9.95,13.95,17.95,27.95,55.90,83.85]],
 RO:["Roemenië","PostNL",[24.95,29.95,34.95,44.95,99.90,134.85]],
 SI:["Slovenië","PostNL",[19.95,29.95,34.95,39.95,79.90,119.85]],
 SK:["Slowakije","PostNL",[15.95,17.95,22.95,27.95,55.90,83.85]],
 CH:["Zwitserland","PostNL",[27.95,34.95,46.95,72.95,null,null]]
};
var AF_BETAAL=[["ideal","iDEAL","Direct via je eigen bank"],["kaart","Creditcard","Visa, Mastercard"],["paypal","PayPal",""],["winkel","Betalen in de winkel","Alleen bij afhalen in Leiden"]];
function afFlessen(){return WM.items.reduce(function(s,i){return s+i.n;},0);}
function afSub(){return WM.items.reduce(function(s,i){return s+afPrijs(i)*i.n;},0);}
function afTarief(land,n){var l=AF_LANDEN[land];if(!l)return null;for(var k=0;k<AF_STAFFEL.length;k++)if(n<=AF_STAFFEL[k])return l[2][k];return null;}
function afOpties(){
 var n=afFlessen(),l=AF_LANDEN[AF.g.land],o=[];
 o.push({id:"afhalen",t:"Afhalen in de winkel (Leiden)",s:"Rosmolen 32, Leiden · betalen kan ook in de winkel",p:0});
 if(!l)return o;
 var p=afTarief(AF.g.land,n);
 if(p==null)return o.concat([{id:"",t:"Bezorgen naar "+l[0]+" kan niet bij "+n+" flessen",s:"Neem contact op met de winkel",p:null,uit:true}]);
 if(AF.g.land==="NL"){o.push({id:"thuis",t:"Bezorgd thuis of op het werk",s:"PostNL · zo snel mogelijk bezorgd",p:p});o.push({id:"punt",t:"Ophalen bij een PostNL-punt",s:"PostNL · ophalen vanaf de volgende werkdag",p:p});}
 else o.push({id:"thuis",t:"Bezorgen met "+l[1]+" naar "+l[0],s:n+" fles"+(n===1?"":"sen")+" · tarief volgens de staffel",p:p});
 return o;
}
function afKeuze(){
 if(AF_LIVE){var v=((AF.live||{}).verzend||[]).find(function(o){return o.id===AF.bez;});return v?{id:v.id,t:v.titel,s:v.omschrijving,p:v.prijs}:null;}
 return afOpties().find(function(o){return o.id===AF.bez;})||null;}
function afKiesBez(k){var o=((AF.live||{}).verzend||[])[k];if(o){AF.bez=o.id;render();}}
function afKiesBet(k){var b=((AF.live||{}).betaal||[])[k];if(b){AF.bet=b.id;render();}}
function afBetaalLijst(){
 if(AF_LIVE)return ((AF.live||{}).betaal||[]).map(function(b){return [b.id,b.titel,/^pickup\|/.test(b.id)?"Je betaalt bij het afhalen":/^banktransfer/.test(b.id)?"Je maakt het bedrag vooraf over":b.omschrijving,b.prijs];});
 return AF_BETAAL;}
function afZet(veld,w){AF.g[veld]=w;}
function afLand(w){AF.g.land=w;AF.bez="";}
function afNaar(s){
 if(AF.bezig)return;
 AF.fout="";
 if(s>1&&AF.stap===1){var g=AF.g;if(!g.voornaam||!g.achternaam||!g.mail||!/@/.test(g.mail)||!g.straat||!g.huisnummer||!g.postcode||!g.plaats){AF.fout="Vul je naam, e-mail en adres in.";render();return;}
  /* Lightspeed weigert een bestelling zonder telefoonnummer pas bij de laatste stap, zonder reden (gemeten 31-12-2026). */
  if(AF_LIVE&&String(g.tel||"").replace(/\D/g,"").length<8){AF.fout="Vul een telefoonnummer in. Zonder nummer neemt de winkel de bestelling niet aan.";render();return;}
  if(!AF.leeftijd){AF.fout="Je moet 18 jaar of ouder zijn om alcohol te bestellen.";render();return;}}
 if(s>2&&AF.stap===2&&!afKeuze()){AF.fout="Kies hoe je je flessen wilt ontvangen.";render();return;}
 if(s>3&&AF.stap===3){if(!AF.bet){AF.fout="Kies een betaalmethode.";render();return;}if(!AF_LIVE&&AF.bet==="winkel"&&AF.bez!=="afhalen"){AF.fout="Betalen in de winkel kan alleen bij afhalen.";render();return;}}
 if(AF_LIVE&&s>AF.stap){
  AF.bezig=true;render();
  (s===2?afZoek():Promise.resolve()).then(function(){
   if(s===2&&(AF.zoekFout||WM.items.some(function(i){return !AF.mand[i.id];})))throw new Error("De testwinkel antwoordt niet. Probeer het over een minuut opnieuw.");
   if(s===2&&WM.items.some(afReden))throw new Error("Niet alle flessen zijn te bestellen in de testwinkel. Haal ze eerst uit je mandje.");
   return afLiveStap(s);}).then(function(){AF.bezig=false;AF.stap=s;render();window.scrollTo(0,0);})
   .catch(function(e){AF.bezig=false;AF.fout=e.message;render();});
  return;
 }
 if(AF_LIVE&&s===1)AF.live=null;
 AF.stap=s;render();window.scrollTo(0,0);
}
/* Terugkomen na betalen. Lightspeed kent geen terugkeeradres: na de betaalstap eindigt de klant op
   /checkouts/?status=... van de winkel. Daarom gaat de klant via een brug op het winkeldomein
   (?ws_terug=...&ws_betaal=/nl/payment/start/{order}/). Het script onder Web Extras > Custom JavaScript
   van de winkel (tools/testwinkel/terug-naar-site.js) onthoudt het terugkeeradres en stuurt de klant
   na het betalen terug naar #/bedankt op deze site. Alleen adressen uit een vaste lijst. */
function afBrug(url){
 try{var u=new URL(url),w=new URL(AF_TW.shop);
  if(u.origin!==w.origin||!/^\/[a-z]{2}\/payment\/start\/\d+\/$/.test(u.pathname))return "";
  /* Het script in de testwinkel kent alleen het adres zonder index.html. */
  return AF_TW.shop+"?ws_terug="+encodeURIComponent(location.origin+location.pathname.replace(/index\.html$/,""))+"&ws_betaal="+encodeURIComponent(u.pathname);
 }catch(x){return "";}
}
var AF_BAND='<div class="bouwband"><b>Testwinkel.</b> Afrekenen is hier echt gekoppeld: je bestelling komt in de testwinkel van Lightspeed. Er wordt niets echt betaald of verzonden.</div>';
function vBedankt(){
 var e=function(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];});};
 var q={};((location.hash.split("?")[1])||"").split("&").forEach(function(kv){var d=kv.split("=");if(d[0])q[d[0]]=decodeURIComponent(d[1]||"");});
 var o=null;try{o=JSON.parse(localStorage.getItem("af_order")||"null");}catch(x){}
 var nr=q.order||(o&&o.id)||"",st=(q.status||"").toLowerCase();
 var mis=/cancel|fail|error|expired|annul/.test(st);
 return '<section><div class="wrap" style="max-width:760px"><div class="kicker">Afrekenen</div><h1 style="font-family:var(--serif);font-size:clamp(28px,4vw,40px);margin:6px 0 14px">'+(mis?'Betalen is niet gelukt':'Dank je wel!')+'</h1>'
  +(AF_LIVE?AF_BAND:'')
  +'<div class="sync-box" style="border-color:var(--gold)">'
  +(mis?'<p style="font-size:14px;line-height:1.6">Je bestelling'+(nr?' '+e(nr):'')+' staat klaar, maar de betaling is niet afgerond. Probeer het opnieuw of neem contact op met de winkel: 071-5236054.</p>'
     :'<p style="font-size:14px;line-height:1.6">Je bestelling'+(nr?' <b>'+e(nr)+'</b>':'')+' is ontvangen. '+(AF_LIVE?'Hij staat in de testwinkel van Lightspeed. Er gaat geen bevestiging per e-mail uit en er wordt niets verzonden.':'Je krijgt een bevestiging per e-mail. Bestelling, factuur en verzending lopen via de winkel.')+'</p>')
  +'<p style="font-size:12px;color:var(--muted)">Teruggekomen van het betaalscherm'+(st?' (status: '+e(st)+')':'')+'.</p>'
  +'<p><a class="btn btn-a" href="#/collectie">Verder kijken in de collectie</a></p></div></div></section>';
}
function afBestel(){
 if(AF.bezig)return;
 if(!AF.akkoord){AF.fout="Ga akkoord met de algemene voorwaarden.";render();return;}
 AF.fout="";
 if(!AF_LIVE){AF.stap=5;render();window.scrollTo(0,0);return;}
 var L=AF.live||{};AF.bezig=true;render();
 afApi("bestel",{checkout:L.checkout,token:L.token,akkoord:true}).then(function(d){
  /* Betalen in de winkel (pinnen, contant): er is niets online te betalen. Het betaalscherm van Lightspeed
     zou de klant op een lege winkelwagen zetten, dus blijft hij op de bedankmelding van deze site. */
  if(/^pickup\|/.test(AF.bet)){d.in_winkel=true;d.payment_url="";}
  AF.order=d;AF.bezig=false;AF.stap=5;AF.live=null;
  WM.items=[];if(typeof wmBewaar==="function")wmBewaar();
  try{localStorage.setItem("af_order",JSON.stringify({id:d.order_id,tijd:Date.now()}));}catch(x){}
  var brug=afBrug(d.payment_url);
  render();window.scrollTo(0,0);
  if(brug)setTimeout(function(){location.href=brug;},900);
 }).catch(function(e){AF.bezig=false;AF.fout=e.message;render();});
}
/* Beheer › Testbestelling: uitleg voor Jack en collega's. De knop zet de proefstand aan in deze browser. */
function vAdminTestbestelling(){
 var aan=AF_LIVE,knop=function(q,t,k){return '<a class="btn '+k+'" href="'+q+'" style="text-decoration:none">'+t+'</a>';};
 var stap=function(n,t,x){return '<tr><td style="color:var(--amber);font-weight:700">'+n+'</td><td><b>'+t+'</b><br><span style="color:var(--muted)">'+x+'</span></td></tr>';};
 return '<h3 style="font-size:20px;margin-bottom:6px">Testbestelling doen</h3>'
  +'<p style="font-size:13.5px;color:var(--muted);max-width:70ch;margin-bottom:14px">Probeer zelf hoe een klant straks bestelt. Je bestelling komt in de testwinkel van Lightspeed, niet in je echte winkel. Er wordt niets echt betaald of verzonden.</p>'
  +(AF_SCHAKELAAR==="uit"&&!aan?'<div class="sync-box"><b>Bestellen in de test staat nu uit</b><p>John zet het weer aan zodra het kan.</p></div>'
   :'<div class="sync-box"><b>'+(aan?'De test staat aan in deze browser':'De test staat nog uit in deze browser')+'</b><p>'+(aan?'Boven je mandje en het afrekenen staat een balk met Testwinkel.':'Met de knop zet je hem aan. Alleen jij merkt dat, op dit apparaat.')+'</p><p style="display:flex;flex-wrap:wrap;gap:10px;margin-top:10px">'
    +(aan?knop("#/testflessen","Kies je flessen →","btn-a")+(AF_DEMO&&AF_SCHAKELAAR==="proef"?knop("?testwinkel=0#/admin/testbestelling","Test uitzetten",""):""):knop("?testwinkel=1#/testflessen","Testbestelling doen →","btn-a"))+'</p></div>')
  +'<table class="atable"><tr><th>#</th><th>Zo gaat het</th></tr>'
  +stap(1,"Kies een of meer flessen","Je ziet een lijst met flessen die in de testwinkel staan. Klik op In mandje.")
  +stap(2,"Ga naar je mandje en daarna naar afrekenen","Log in met je testaccount. Dat is een ander account dan voor dit beheer. Je krijgt het van John.")
  +stap(3,"Klik op Vul een testpersoon in","Gebruik geen eigen gegevens. Vink wel aan dat je 18 jaar of ouder bent.")
  +stap(4,"Kies bezorgen of afhalen en een betaalmethode","Met afhalen en pinnen rond je de bestelling meteen af.")
  +stap(5,"Klik op Bestellen en betalen","Je ziet een bedankmelding met het nummer van je bestelling. Klaar.")+'</table>'
  +'<p style="font-size:12.5px;color:var(--muted);margin-top:12px">Loopt er iets vast of is iets onduidelijk? Geef John door bij welke stap het was en wat er op het scherm stond.</p>';
}
function vAfrekenen(){
 if(AF_LIVE)afVolg();
 if(AF_LIVE&&AF.wie)afZoekEnTeken("#/afrekenen");
 var e=function(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];});};
 var kop='<section><div class="wrap" style="max-width:980px"><div class="kicker">Afrekenen</div><h1 style="font-family:var(--serif);font-size:clamp(28px,4vw,40px);margin:6px 0 14px">Bijna van jou</h1>'
  +(AF_LIVE?AF_BAND
   :'<div class="bouwband"><b>Voorbeeld.</b> Zo ziet afrekenen op de eigen site eruit. Er wordt niets besteld en niets verstuurd; wat je invult blijft alleen in dit venster.</div>');
 if(AF.stap===5&&AF.order){var o=AF.order;
  return kop+'<div class="sync-box" style="border-color:var(--gold)"><b>Dank je wel, je bestelling is geplaatst</b>'
   +'<p style="font-size:13.5px;line-height:1.6">Bestelling '+e(o.order_id||"")+' staat in de testwinkel van Lightspeed. Bestelling, voorraad, factuur en verzending lopen daar verder.</p>'
   +(afBrug(o.payment_url)?'<p><a class="btn btn-a" href="'+e(afBrug(o.payment_url))+'">Je gaat nu naar betalen…</a></p><p style="font-size:12px;color:var(--muted)">Betalen gaat via het betaalscherm van Lightspeed en de bank. Daarna kom je terug op deze site.</p>':o.in_winkel?'<p style="font-size:13.5px;line-height:1.6"><strong>Je betaalt bij het afhalen</strong> in de winkel: Rosmolen 32, Leiden. Je hoeft nu niets te betalen.</p>':'')
   +'<p><a href="#/collectie" style="color:var(--amber)">Verder kijken in de collectie</a></p></div></div></section>';}
 if(!WM.items.length)return kop+'<div class="sync-box"><b>Je mandje is leeg</b><p>'+(AF_LIVE?AF_TFLINK:'<a href="#/collectie" style="color:var(--amber)">Naar de collectie</a>')+'</p></div></div></section>';
 if(AF_LIVE){var poort=afPoort(e);if(poort)return kop+poort+'</div></section>';
  kop+='<p style="font-size:12.5px;color:var(--muted);margin:0 0 14px">Ingelogd als '+e(AF.wie.mail)+' · <a href="javascript:afUit()" style="color:var(--amber)">uitloggen</a></p>';
  var niet=WM.items.filter(afReden);
  if(niet.length&&AF.stap<5)return kop+'<div class="sync-box" style="max-width:640px"><b>Niet alles is te bestellen in de testwinkel</b><p>In de testwinkel staat een deel van de collectie. Kies uit '+AF_TFLINK+' om zeker te zijn. Deze flessen kunnen niet mee:</p><ul style="margin:8px 0 14px;padding-left:20px;font-size:13.5px;line-height:1.7">'
   +niet.map(function(i){return '<li>'+e(i.naam)+' <span style="color:var(--muted)">('+afReden(i)+')</span></li>';}).join("")+'</ul>'
   +'<button class="btn btn-a" onclick="afHaalWeg()">'+(niet.length===WM.items.length?'Maak mijn mandje leeg':'Haal ze eruit en ga verder')+'</button></div></div></section>';}
 var stappen=["Gegevens","Bezorging","Betalen","Overzicht"];
 var balk='<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:4px 0 22px">'+stappen.map(function(s,i){var nr=i+1,klaar=AF.stap>nr,nu=AF.stap===nr;
  return '<div style="border-top:3px solid '+(nu||klaar?'var(--amber)':'var(--line)')+';padding-top:7px;font-size:12.5px;'+(nu?'font-weight:700;color:var(--text)':'color:var(--muted)')+'">'+(klaar?'<a href="javascript:afNaar('+nr+')" style="color:inherit">':'')+nr+'. '+s+(klaar?'</a>':'')+'</div>';}).join("")+'</div>';
 var fout=AF.fout?'<div style="background:#fbeaea;border:1px solid #e3b3b3;color:#8a1c26;border-radius:10px;padding:10px 14px;margin-bottom:14px;font-size:13.5px">'+e(AF.fout)+'</div>':'';
 var veld=function(id,lab,type,brd){return '<label style="display:block;'+(brd?'grid-column:span '+brd+';':'')+'"><span style="display:block;font-size:12.5px;color:var(--muted);margin-bottom:4px">'+lab+'</span><input type="'+(type||"text")+'" value="'+e(AF.g[id]||"")+'" oninput="afZet(\''+id+'\',this.value)" autocomplete="'+({voornaam:"given-name",achternaam:"family-name",mail:"email",straat:"address-line1",huisnummer:"address-line2",postcode:"postal-code",plaats:"address-level2",tel:"tel"}[id]||"on")+'" style="width:100%;padding:11px 12px;border:1px solid var(--line);border-radius:10px;font:inherit;background:#fff"></label>';};
 var keuze=function(naam,id,huidig,titel,sub,rechts,klik,uit){var aan=huidig===id;return '<label style="display:flex;gap:12px;align-items:center;padding:14px 16px;border:1px solid '+(aan?'var(--amber)':'var(--line)')+';background:'+(aan?'var(--card2)':'#fff')+';border-radius:12px;cursor:'+(uit?'default':'pointer')+';opacity:'+(uit?'.6':'1')+'"><input type="radio" name="'+naam+'" '+(aan?'checked':'')+(uit?' disabled':'')+' onchange="'+klik+'" style="accent-color:var(--amber)"><span style="flex:1"><b style="font-weight:600">'+e(titel)+'</b>'+(sub?'<span style="display:block;font-size:12.5px;color:var(--muted)">'+e(sub)+'</span>':'')+'</span><b>'+rechts+'</b></label>';};
 var lijn=function(a,b,st){return '<div style="display:flex;justify-content:space-between;gap:10px;'+(st||'')+'"><span>'+a+'</span><span>'+b+'</span></div>';};
 var kies=afKeuze(),vk=kies&&kies.p!=null?kies.p:null,sub=afSub();
 var bd=AF_LIVE&&AF.live?AF.live.bedragen||{}:{};
 if(bd.producten!=null)sub=bd.producten;
 var bk=bd.betaalkosten||0,tot=bd.totaal!=null&&AF.stap>=3?bd.totaal:sub+(vk||0)+bk;
 var samen='<aside style="background:var(--bg2);border:1px solid var(--line);border-radius:14px;padding:16px;align-self:start;position:sticky;top:90px"><b style="font-family:var(--serif);font-size:18px">Je bestelling</b><div style="display:grid;gap:10px;margin:12px 0">'
  +WM.items.map(function(i){return '<div style="display:grid;grid-template-columns:44px 1fr auto;gap:10px;align-items:center;font-size:13px"><img src="'+e(i.img)+'" alt="" style="width:44px;height:44px;object-fit:contain;background:#fff;border-radius:8px"><span>'+i.n+'× '+e(i.naam)+'</span><span>'+eur(afPrijs(i)*i.n)+'</span></div>';}).join("")
  +'</div><div style="border-top:1px solid var(--line);padding-top:10px;display:grid;gap:6px;font-size:13.5px">'+lijn("Subtotaal",eur(sub))+lijn("Bezorging",kies?(vk===0?"Gratis":eur(vk)):"nog kiezen")
  +(bk?lijn("Betaalkosten",eur(bk)):"")+lijn("<b>Totaal</b>","<b>"+eur(tot)+"</b>","font-size:16px;margin-top:4px")+'<span style="font-size:11.5px;color:var(--muted)">Inclusief btw'+(AF_DEMO&&WM.items.some(function(i){return Math.abs(afPrijs(i)-wmPrijs(i))>0.005;})?'. De testwinkel rekent soms met een andere prijs dan de demo.':'')+'</span></div></aside>';
 var hoofd="";
 if(AF.stap===1){
  hoofd='<h2 style="font-size:20px;margin:0 0 12px">Je gegevens</h2>'+(AF_LIVE?'<p style="font-size:13px;color:var(--muted);margin:0 0 12px">Vul geen eigen gegevens in: dit is een test. <a href="javascript:afTestpersoon()" style="color:var(--amber)">Vul een testpersoon in</a></p>':'')+'<div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px;align-items:end">'
   +veld("voornaam","Voornaam")+veld("achternaam","Achternaam")+veld("mail","E-mailadres","email")+veld("tel","Telefoon (voor de bezorger)","tel")
   +'<label style="display:block;grid-column:span 2"><span style="display:block;font-size:12.5px;color:var(--muted);margin-bottom:4px">Land</span><select onchange="afLand(this.value)" style="width:100%;padding:11px 12px;border:1px solid var(--line);border-radius:10px;font:inherit;background:#fff">'
   +Object.keys(AF_LANDEN).map(function(k){return '<option value="'+k+'"'+(AF.g.land===k?' selected':'')+'>'+AF_LANDEN[k][0]+'</option>';}).join("")+'</select></label>'
   +veld("straat","Straat","text",2)+veld("huisnummer","Huisnummer")+veld("toevoeging","Toevoeging")+veld("postcode","Postcode")+veld("plaats","Plaats")+'</div>'
   +'<label style="display:flex;gap:10px;align-items:flex-start;margin:16px 0 4px;font-size:13.5px"><input type="checkbox" '+(AF.leeftijd?'checked':'')+' onchange="AF.leeftijd=this.checked" style="margin-top:3px;accent-color:var(--amber)"><span>Ik ben 18 jaar of ouder. <span style="color:var(--muted)">Bij bezorging of afhalen vragen we om een identiteitsbewijs (NIX18).</span></span></label>'
   +'<p style="font-size:12px;color:var(--muted)">We verzenden niet naar België, Zweden, Ierland, Finland en buiten de EU, behalve Groot-Brittannië, Noorwegen en Zwitserland.</p>'
   +'<div style="display:flex;justify-content:space-between;margin-top:18px"><a href="#/winkelwagen" style="color:var(--muted);align-self:center">← Terug naar je mandje</a><button class="btn btn-a" onclick="afNaar(2)" '+(AF.bezig?'disabled':'')+'>'+(AF.bezig?'Bezig…':'Verder naar bezorging →')+'</button></div>';
 }else if(AF.stap===2){
  hoofd='<h2 style="font-size:20px;margin:0 0 12px">Hoe wil je je flessen ontvangen?</h2><div style="display:grid;gap:10px">'
   +(AF_LIVE?((AF.live||{}).verzend||[]).map(function(o,k){return keuze("bez",o.id,AF.bez,o.titel,o.omschrijving,o.prijs==null?"":o.prijs===0?"Gratis":eur(o.prijs),"afKiesBez("+k+")");}).join("")||'<p>Er zijn geen bezorgopties voor dit adres.</p>'
     :afOpties().map(function(o){return keuze("bez",o.id,AF.bez,o.t,o.s,o.p==null?"":o.p===0?"Gratis":eur(o.p),"AF.bez='"+o.id+"';render()",o.uit);}).join(""))+'</div>'
   +'<p style="font-size:12px;color:var(--muted);margin-top:10px">'+(AF_LIVE?'Bezorgopties en tarieven komen rechtstreeks uit de testwinkel van Lightspeed.':'Tarief voor '+e((AF_LANDEN[AF.g.land]||["?"])[0])+' bij '+afFlessen()+' fles'+(afFlessen()===1?'':'sen')+', volgens de verzendtabel van Whiskysite.nl.')+'</p>'
   +'<div style="display:flex;justify-content:space-between;margin-top:18px"><a href="javascript:afNaar(1)" style="color:var(--muted);align-self:center">← Gegevens</a><button class="btn btn-a" onclick="afNaar(3)" '+(AF.bezig?'disabled':'')+'>'+(AF.bezig?'Bezig…':'Verder naar betalen →')+'</button></div>';
 }else if(AF.stap===3){
  hoofd='<h2 style="font-size:20px;margin:0 0 12px">Hoe wil je betalen?</h2><div style="display:grid;gap:10px">'
   +(AF_LIVE?afBetaalLijst().map(function(b,k){return keuze("bet",b[0],AF.bet,b[1],b[2],b[3]?eur(b[3]):"","afKiesBet("+k+")");}).join("")||'<p>Er zijn geen betaalmethodes voor deze bestelling.</p>'
     :AF_BETAAL.map(function(b){var uit=b[0]==="winkel"&&AF.bez!=="afhalen";return keuze("bet",b[0],AF.bet,b[1],b[2],"","AF.bet='"+b[0]+"';render()",uit);}).join(""))+'</div>'
   +'<p style="font-size:12px;color:var(--muted);margin-top:10px">'+(AF_LIVE?'Betaalmethodes komen rechtstreeks uit de testwinkel van Lightspeed.':'Welke betaalmethodes er echt zijn, komt straks uit Lightspeed. Deze lijst is een voorbeeld.')+'</p>'
   +'<div style="display:flex;justify-content:space-between;margin-top:18px"><a href="javascript:afNaar(2)" style="color:var(--muted);align-self:center">← Bezorging</a><button class="btn btn-a" onclick="afNaar(4)" '+(AF.bezig?'disabled':'')+'>'+(AF.bezig?'Bezig…':'Naar het overzicht →')+'</button></div>';
 }else if(AF.stap===4){
  var haal=AF_LIVE?((AF.live||{}).verzend||[]).some(function(o){return o.id===AF.bez&&o.afhalen;}):AF.bez==="afhalen";
  var g=AF.g,bt=afBetaalLijst().find(function(b){return b[0]===AF.bet;})||["","?"];
  hoofd='<h2 style="font-size:20px;margin:0 0 12px">Klopt alles?</h2><div class="af-twee" style="display:grid;grid-template-columns:1fr 1fr;gap:12px">'
   +'<div class="sync-box" style="margin:0"><b>'+(haal?'Op naam van':'Bezorgen bij')+'</b><p style="margin:6px 0 0;font-size:13.5px">'+e(g.voornaam)+' '+e(g.achternaam)+'<br>'+e(g.straat)+' '+e(g.huisnummer)+(g.toevoeging?' '+e(g.toevoeging):'')+'<br>'+e(g.postcode)+' '+e(g.plaats)+'<br>'+e((AF_LANDEN[g.land]||[""])[0])+'<br>'+e(g.mail)+'</p><a href="javascript:afNaar(1)" style="font-size:12.5px;color:var(--amber)">wijzigen</a></div>'
   +'<div class="sync-box" style="margin:0"><b>'+(haal?'Afhalen':'Bezorging')+' en betalen</b><p style="margin:6px 0 0;font-size:13.5px">'+e(kies?kies.t:"")+'<br>'+e(bt[1])+'</p><a href="javascript:afNaar(2)" style="font-size:12.5px;color:var(--amber)">wijzigen</a></div></div>'
   +'<label style="display:flex;gap:10px;align-items:flex-start;margin:16px 0;font-size:13.5px"><input type="checkbox" '+(AF.akkoord?'checked':'')+' onchange="AF.akkoord=this.checked" style="margin-top:3px;accent-color:var(--amber)"><span>Ik ga akkoord met de algemene voorwaarden en het privacybeleid van Whiskysite.nl.</span></label>'
   +'<div style="display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;align-items:center"><a href="javascript:afNaar(3)" style="color:var(--muted)">← Betalen</a><button class="btn btn-a" onclick="afBestel()" '+(AF.bezig?'disabled':'')+'>'+(AF.bezig?'Bezig…':'Bestellen en betalen · '+eur(tot))+'</button></div>';
 }else{
  hoofd='<div class="sync-box" style="border-color:var(--gold)"><b>Hier zou je nu betalen</b><p style="font-size:13.5px;line-height:1.6">In de echte uitvoering maakt de site op dit moment de bestelling aan in Lightspeed, met de checkout-API. Daarna ga je voor het betalen zelf even naar het scherm van '+e((AF_BETAAL.find(function(b){return b[0]===AF.bet;})||["","je bank"])[1])+', en kom je terug op een bedankpagina op deze site. Bestelling, voorraad, factuur en verzending lopen gewoon via Lightspeed.</p>'
   +'<p style="font-size:13.5px"><b>In dit voorbeeld is niets besteld en niets verstuurd.</b></p><button class="btn" onclick="AF.stap=4;render()">← Terug naar het overzicht</button></div>';
 }
 return kop+balk+fout+'<div style="display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:24px" class="af-grid"><div>'+hoofd+'</div>'+samen+'</div>'
  +'<style>@media(max-width:760px){.af-grid{grid-template-columns:minmax(0,1fr)!important}.af-grid aside{position:static!important}}@media(max-width:480px){.af-twee{grid-template-columns:minmax(0,1fr)!important}}</style></div></section>';
}
