/* ================= VINDBAARHEID (SEO en Google) =================
   Beheergroep voor het marketingbureau (rol 'marketing') en beheer.
   Opslag in Supabase: ws_seo, ws_redirects, ws_instellingen, ws_vindbaarheid_log en de
   functie ws_feed() (zie supabase/ws_vindbaarheid.sql).
   Rechten zitten in de database: marketing maakt concepten, alleen beheer/beoordelaar keurt
   goed; alleen beheer zet het GTM-ID actief. Dit scherm verbergt alleen wat niet mag.
   Let op: dit is voorbereiding. De site heeft nog #-adressen; titels, sitemap en verwijzingen
   werken pas in Google als er echte adressen per pagina zijn. Geen handelscijfers hier. */
var VB={seo:null,red:null,inst:null,fout:"",soort:"product",zoek:"",wacht:false,auto:false,pagina:0,stap:25,bezig:false};
var VB_SITE="https://www.whiskysite.nl";
var VB_PAD=/^\/(?!\/)[^\s\\:]{0,300}$/;
var VB_GTM=/^GTM-[A-Z0-9]{4,10}$/;

function vbRol(){return typeof WS!=="undefined"&&WS.gebruiker&&WS.rol?WS.rol:null;}
function vbKeurt(){var r=vbRol();return r==="beheer"||r==="beoordelaar";}
function vbMag(){var r=vbRol();return r==="beheer"||r==="beoordelaar"||r==="marketing";}
function vbH(s){return typeof wsH==="function"?wsH(s):String(s==null?"":s);}

/* ---------- alle pagina's die een eigen adres krijgen ---------- */
var VB_IDX=null;
function vbPaginas(){
 if(VB_IDX)return VB_IDX;
 var l=[];
 [["home","Home","#/","/"],["ontdek","Ontdek je smaak","#/ontdek","/ontdek"],["collectie","Collectie","#/collectie","/collectie"],
  ["kaart","Kaart","#/kaart","/kaart"],["inspiratie","Inspiratie","#/inspiratie","/inspiratie"],["festival","Festival","#/festival","/festival"],
  ["vergelijk","Vergelijken","#/vergelijk","/vergelijk"]].forEach(function(x){
  l.push({k:"pagina:"+x[0],s:"pagina",t:x[1],demo:x[2],oud:"",nieuw:x[3]});});
 if(typeof GIDSEN!=="undefined")Object.keys(GIDSEN).forEach(function(so){Object.keys(GIDSEN[so]).forEach(function(id){
  var g=GIDSEN[so][id];
  l.push({k:"gids:"+so+"/"+id,s:"gids",t:g.t||id,demo:"#/gids/"+so+"/"+id,oud:"",nieuw:"/gids/"+so+"/"+id,klaar:g.st==="READY"});
 });});
 /* Productadressen blijven gelijk aan die van de huidige winkel: dan is er geen verwijzing nodig. */
 if(typeof CATALOGUS_LOKAAL!=="undefined")CATALOGUS_LOKAAL.forEach(function(p){
  var pad=p.url?"/"+p.url+".html":"";
  l.push({k:"product:"+p.id,s:"product",t:p.name,demo:"#/product/"+p.id,oud:pad,nieuw:pad||("/whisky/"+p.id)});
 });
 VB_IDX=l;return l;
}

/* ---------- laden ---------- */
function vbAlles(tabel,kol,order){
 var alle=[];
 function blok(v){return WS.sb.from(tabel).select(kol).order(order).range(v,v+999).then(function(r){
  if(r.error)throw r.error;alle=alle.concat(r.data||[]);if((r.data||[]).length===1000)return blok(v+1000);});}
 return blok(0).then(function(){return alle;});
}
function vbLaad(){
 if(!vbMag()||VB.bezig)return;
 VB.bezig=true;VB.fout="";
 Promise.all([
  vbAlles("ws_seo","*","sleutel"),
  vbAlles("ws_redirects","*","oud_pad"),
  vbAlles("ws_instellingen","*","sleutel")
 ]).then(function(r){
  VB.seo={};r[0].forEach(function(x){VB.seo[x.sleutel]=x;});
  VB.red=r[1];VB.inst={};r[2].forEach(function(x){VB.inst[x.sleutel]=x;});
  VB.bezig=false;if(typeof wsHerteken==="function")wsHerteken();
 }).catch(function(e){
  VB.bezig=false;VB.seo=VB.seo||{};VB.red=VB.red||[];VB.inst=VB.inst||{};
  VB.fout=/does not exist|schema cache/i.test(e.message||"")?"De tabellen voor Vindbaarheid staan nog niet in de database.":"Laden mislukt: "+(e.message||e);
  if(typeof wsHerteken==="function")wsHerteken();
 });
}
function vbFout(e){
 var m=(e&&e.message)||String(e||"");
 if(/goedkeuren|actief zetten|geen toegang|row-level|42501|permission/i.test(m))return "Dit mag jouw account niet.";
 if(/check constraint|violates/i.test(m))return "Ongeldige invoer.";
 if(/duplicate|unique/i.test(m))return "Dat oude pad staat er al.";
 return "Opslaan mislukt.";
}

/* ---------- goedgekeurde tekst als paginatitel en meta-omschrijving ----------
   Op een productpagina, voor iedereen. De databasefunctie ws_seo_tekst geeft alleen een goedgekeurde tekst.
   Zonder goedgekeurde tekst, of als de functie er nog niet is, blijft de vaste tekst van de site staan. */
var VB_KOP={vast:null,per:{},uit:false};
function vbPaginaKop(rt){
 var m=document.querySelector('meta[name="description"]');
 if(!VB_KOP.vast)VB_KOP.vast={t:document.title,o:m?m.content:""};
 var id=rt&&rt.r==="product"&&/^[0-9]{1,12}$/.test(String(rt.id))?String(rt.id):"",x=id&&VB_KOP.per[id];
 document.title=(x&&x.titel)||VB_KOP.vast.t;
 if(m)m.content=(x&&x.omschrijving)||VB_KOP.vast.o;
 if(!id||x||VB_KOP.uit||typeof WS==="undefined"||!WS.sb)return;
 x=VB_KOP.per[id]={};
 WS.sb.rpc("ws_seo_tekst",{p_fles:Number(id)}).then(function(r){
  if(VB_KOP.per[id]!==x)return;                  /* intussen gewijzigd: een nieuwer verzoek loopt */
  if(r.error){delete VB_KOP.per[id];if(/PGRST202|42883/.test(r.error.code||""))VB_KOP.uit=true;return;}
  VB_KOP.per[id]=(r.data||[])[0]||{};
  vbPaginaKop(route());
 });
}
/* Na een besluit of wijziging: de tekst van deze flessen (of alle) opnieuw ophalen. */
function vbKopVergeet(sleutels){
 if(sleutels)sleutels.forEach(function(k){delete VB_KOP.per[String(k).replace(/^product:/,"")];});else VB_KOP.per={};
 if(typeof route==="function"&&route().r==="product")vbPaginaKop(route());
}

/* ---------- kopblok ---------- */
function vbKop(titel){
 var h='<h3 style="font-size:20px;margin-bottom:6px">'+titel+'</h3>';
 if(!vbRol())return h+(typeof wsLoginBlok==="function"?wsLoginBlok("de vindbaarheid voor te bereiden"):"");
 if(!vbMag())return h+'<p>Dit account heeft geen toegang tot Vindbaarheid.</p>';
 if(VB.seo===null){vbLaad();return h+'<p style="color:var(--muted)">Laden…</p>';}
 return h+(typeof wsStatusRegel==="function"?wsStatusRegel():"")+(VB.fout?'<p class="wsfout">'+vbH(VB.fout)+'</p>':'');
}
function vbStatus(s){
 if(s==="akkoord")return '<span class="wsv verwerkt">Akkoord</span>';
 if(s==="akkoord_profiel")return '<span class="wsv verwerkt">Akkoord, samen met het smaakprofiel</span>';
 if(s==="afgewezen")return '<span class="wsv terug">Afgewezen</span>';
 if(s==="concept")return '<span class="wsv nieuw">Wacht op akkoord</span>';
 return '<span class="wsv">Nog niets</span>';
}
function vbInput(){return 'font:inherit;font-size:13px;padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:var(--card);color:var(--text)';}

/* ---------- SEO-teksten ---------- */
function vVbSeo(){
 var k=vbKop("SEO-teksten");if(!vbMag()||VB.seo===null)return k;
 var zoek=VB.zoek.toLowerCase();
 var l=vbPaginas().filter(function(p){
  if(VB.soort&&p.s!==VB.soort)return false;
  var s=VB.seo[p.k];
  if(VB.wacht&&!(s&&s.status==="concept"))return false;
  if(VB.auto&&!(s&&s.herkomst==="automatisch"))return false;
  return !zoek||(p.t+" "+p.k).toLowerCase().indexOf(zoek)>=0;
 });
 var wacht=Object.keys(VB.seo).filter(function(x){return VB.seo[x].status==="concept";}).length;
 var van=VB.pagina*VB.stap,deel=l.slice(van,van+VB.stap);
 var h=k+'<p style="font-size:12.5px;color:var(--muted);max-width:75ch;margin-bottom:12px">Titel tot ongeveer 60 tekens, omschrijving tot ongeveer 155. Een nieuwe of gewijzigde tekst wacht op akkoord van Jack.'+(wacht?' <b>'+wacht+' wachten nu op akkoord.</b>':'')+'</p>'
  +'<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">'
  +'<select style="'+vbInput()+'" onchange="VB.soort=this.value;VB.pagina=0;render()">'
  +[["product","Producten"],["gids","Gidsen"],["pagina","Vaste pagina's"],["","Alles"]].map(function(o){return '<option value="'+o[0]+'"'+(VB.soort===o[0]?' selected':'')+'>'+o[1]+'</option>';}).join("")+'</select>'
  +'<input data-fk="vbzoek" style="flex:1 1 200px;'+vbInput()+'" placeholder="Zoek op naam…" value="'+vbH(VB.zoek)+'" oninput="VB.zoek=this.value;VB.pagina=0;render()">'
  +'<label style="font-size:13px;display:flex;align-items:center;gap:6px"><input type="checkbox"'+(VB.wacht?' checked':'')+' onchange="VB.wacht=this.checked;VB.pagina=0;render()"> Alleen wachtend op akkoord</label>'
  +'<label style="font-size:13px;display:flex;align-items:center;gap:6px"><input type="checkbox"'+(VB.auto?' checked':'')+' onchange="VB.auto=this.checked;VB.pagina=0;render()"> Alleen automatisch geschreven</label></div>'
  +vbAutoBlok()
  +'<p style="font-size:12px;color:var(--muted)">'+l.length+' pagina\'s'+(l.length>VB.stap?' · '+(van+1)+'–'+Math.min(van+VB.stap,l.length):'')+'</p>';
 h+=deel.map(function(p){
  var s=VB.seo[p.k]||{},id=vbH(p.k);
  return '<div class="sync-box" style="margin:10px 0">'
   +'<div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><b>'+vbH(p.t)+'</b><span>'+(s.herkomst==="automatisch"?'<span class="wsv">Automatisch geschreven'+(s.opnieuw?' · wordt opnieuw geschreven':'')+'</span> ':'')+vbStatus(s.status)+'</span></div>'
   +'<p style="font-size:12px;color:var(--muted);margin:4px 0 8px">'+vbH(p.k)+' · voorgesteld adres <code>'+vbH(p.nieuw)+'</code>'+(p.oud&&p.oud===p.nieuw?' (gelijk aan nu)':'')+'</p>'
   +'<input id="vbt_'+id+'" maxlength="120" style="width:100%;margin-bottom:6px;'+vbInput()+'" placeholder="SEO-titel" value="'+vbH(s.titel||"")+'" oninput="vbTel(this,60)">'
   +'<textarea id="vbo_'+id+'" maxlength="320" rows="2" style="width:100%;'+vbInput()+'" placeholder="Meta-omschrijving" oninput="vbTel(this,155)">'+vbH(s.omschrijving||"")+'</textarea>'
   +'<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:6px">'
   +'<button class="btn btn-a btn-s" onclick="vbSeoBewaar(\''+id+'\',\''+p.s+'\')">Opslaan</button>'
   +(vbKeurt()&&s.status&&s.status!=="akkoord"?'<button class="btn btn-g btn-s" onclick="vbSeoKeur(\''+id+'\',\'akkoord\')">Akkoord</button>':'')
   +(vbKeurt()&&s.status&&s.status!=="afgewezen"?'<button class="btn btn-g btn-s" onclick="vbSeoKeur(\''+id+'\',\'afgewezen\')">Afwijzen</button>':'')
   +'<span style="font-size:12px;color:var(--muted)">'+(s.titel?s.titel.length:0)+' / '+(s.omschrijving?s.omschrijving.length:0)+' tekens</span></div></div>';
 }).join("");
 if(l.length>VB.stap)h+='<div style="display:flex;gap:8px;margin-top:10px">'
  +(VB.pagina>0?'<button class="btn btn-g btn-s" onclick="VB.pagina--;render()">← Vorige</button>':'')
  +(van+VB.stap<l.length?'<button class="btn btn-g btn-s" onclick="VB.pagina++;render()">Volgende →</button>':'')+'</div>';
 return h;
}
/* ---------- Automatisch geschreven teksten voor nieuwe flessen ----------
   De edge function ws-seo-schrijf schrijft per nieuwe fles met een smaakprofiel een titel en
   meta-omschrijving. Die staan als concept klaar en Jack ziet ze in Beheer › Nieuwe flessen en
   op de productpagina; alleen zijn akkoord op de tekst (knop Akkoord of Alles klopt) keurt hem
   goed (supabase/ws_seo_auto.sql). Alleen flessen van na de peildatum. Het schrijven start vanzelf
   (vbAutoStil); de knop hieronder blijft voor beheer.
   Er gaat niets naar Lightspeed en niets naar Google: ws_seo is alleen in het beheer te lezen. */
var VBA={bezig:false,stap:"",uit:null,fout:""};
function vbAutoRijen(){return Object.keys(VB.seo||{}).map(function(k){return VB.seo[k];}).filter(function(s){return s.herkomst==="automatisch";});}
function vbAutoBlok(){
 if(vbRol()!=="beheer")return "";
 var r=vbAutoRijen(),n=function(f){return r.filter(f).length;};
 var h='<div class="sync-box" style="margin:0 0 14px"><b>Automatische teksten voor nieuwe flessen</b>'
  +'<p style="font-size:12.5px;color:var(--muted);margin:4px 0 8px;max-width:75ch">Voor elke nieuwe fles met een smaakprofiel schrijft het beheer vanzelf een titel en omschrijving: na de Lightspeed-sync en bij het openen van Nieuwe flessen. Jack keurt de tekst daar goed, samen met de rest van de fles. Een tekst die iemand aanpast, blijft van die persoon. Niets hiervan is zichtbaar voor Google.</p>'
  +'<p style="font-size:13px;margin-bottom:8px">'+n(function(s){return s.status==="concept"&&!s.opnieuw;})+' wachten op akkoord · '
  +n(function(s){return s.status==="akkoord_profiel";})+' goedgekeurd door Jack · '+n(function(s){return s.opnieuw;})+' worden opnieuw geschreven</p>'
  +'<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">'
  +'<button class="btn btn-a btn-s"'+(VBA.bezig?' disabled':'')+' onclick="vbAutoSchrijf()">'+(VBA.bezig?(vbH(VBA.stap)||"Bezig…"):"Schrijf teksten voor nieuwe flessen")+'</button>'
  +'<button class="btn btn-g btn-s"'+(VBA.bezig?' disabled':'')+' onclick="vbAutoIntrekken()">Trek alle automatische akkoorden in</button></div>';
 if(VBA.fout)h+='<p class="wsfout" style="margin-top:8px">'+vbH(VBA.fout)+'</p>';
 if(VBA.uit)h+='<p style="font-size:12.5px;margin-top:8px">Laatste run: '+VBA.uit.bewaard+' geschreven'
  +(VBA.uit.gezakt.length?' · '+VBA.uit.gezakt.length+' niet door de controles: '+vbH(VBA.uit.gezakt.slice(0,5).map(function(g){return g.titel+" ("+g.regels.join(", ")+")";}).join("; ")):'')
  +(VBA.uit.kandidaten===0?' · geen nieuwe flessen met een smaakprofiel':'')+'</p>';
 return h+'</div>';
}
/* Welke flessen: in de beoordeelrij met een smaakprofiel, in de winkel aangemaakt vanaf de
   peildatum, en nog zonder tekst (of met een automatische tekst die opnieuw moet). */
function vbAutoKandidaten(){
 var metProfiel={};
 if(typeof BEOORDELING!=="undefined")BEOORDELING.items.forEach(function(x){
  if(x.k==="product"&&x.assen&&x.assen.some(function(v){return v!=null;}))metProfiel[x.pid]=x.assen;});
 return WS.sb.rpc("ws_seo_peildatum").then(function(r){
  if(r.error)throw r.error;
  return WS.sb.from("ws_ls_producten").select("ls_id").gte("ls_aangemaakt",r.data).limit(5000);
 }).then(function(r){
  if(r.error)throw r.error;
  var cat={};(typeof CATALOGUS_LOKAAL!=="undefined"?CATALOGUS_LOKAAL:[]).forEach(function(p){cat[String(p.id)]=p;});
  return (r.data||[]).map(function(x){return String(x.ls_id);}).filter(function(id){
   var s=VB.seo["product:"+id];
   return metProfiel[id]&&(!s||(s.herkomst==="automatisch"&&s.opnieuw&&s.status==="concept"));
  }).map(function(id){var p=cat[id]||{};
   return{id:id,streek:p.region||"",land:(p.country&&p.country!=="Onbekend")?p.country:"",assen:metProfiel[id]};});
 });
}
/* Vanzelf schrijven: na de catalogus-sync, bij het openen van Nieuwe flessen en nadat Jack een
   profiel heeft bijgesteld. Hooguit eens per twee minuten per browser; de kosten blijven begrensd
   door de daglimiet in ws-seo-schrijf, en een fles die al een tekst heeft wordt overgeslagen. */
function vbAutoStil(){
 if(VBA.bezig||!vbKeurt())return;
 /* Eerst de bestaande teksten laden: zonder die weet het beheer niet welke flessen al een tekst
    hebben, en dan mislukt het schrijven. Opnieuw proberen tot ze er zijn (hooguit ±20 seconden). */
 if(!VB.seo){
  if(!VB.bezig)vbLaad();
  vbAutoStil.n=(vbAutoStil.n||0)+1;
  if(vbAutoStil.n<=40)setTimeout(vbAutoStil,500);
  return;
 }
 vbAutoStil.n=0;
 try{var t=+localStorage.getItem("wsseoauto")||0;if(Date.now()-t<120000)return;localStorage.setItem("wsseoauto",String(Date.now()));}catch(e){}
 vbAutoSchrijf();
}
function vbAutoSchrijf(){
 if(VBA.bezig||!vbKeurt())return;
 VBA.bezig=true;VBA.fout="";VBA.stap="Nieuwe flessen zoeken…";VBA.uit=null;render();
 var uit={bewaard:0,gezakt:[],kandidaten:0};
 vbAutoKandidaten().then(function(l){
  uit.kandidaten=l.length;
  var porties=[];for(var i=0;i<l.length;i+=20)porties.push(l.slice(i,i+20));
  return porties.reduce(function(p,portie,n){return p.then(function(){
   VBA.stap="Schrijven… "+(n*20)+" van "+l.length;render();
   return WS.sb.functions.invoke("ws-seo-schrijf",{body:{flessen:portie}}).then(function(r){
    if(r.error){var e=new Error("schrijver");e.bron=r.error;throw e;}
    uit.bewaard+=(r.data.bewaard||[]).length;uit.gezakt=uit.gezakt.concat(r.data.gezakt||[]);
   });
  });},Promise.resolve());
 }).then(function(){VBA.uit=uit;}).catch(function(e){
  var m=(e&&e.bron&&e.bron.context&&e.bron.context.status)||0;
  VBA.uit=uit.bewaard?uit:null;
  VBA.fout=m===503?"De schrijver heeft nog geen sleutel op de server. Er is niets geschreven."
   :m===429?"De daglimiet van de schrijver is bereikt. Morgen gaat hij verder."
   :(m===404||/FunctionsFetchError|Failed to send/i.test(((e&&e.bron)&&(e.bron.name+" "+e.bron.message))||""))?"De schrijver (ws-seo-schrijf) is niet bereikbaar. Staat hij op de server?"
   :/does not exist|schema cache|ws_seo_peildatum/i.test((e&&e.message)||"")?"De inrichting ontbreekt: voer supabase/ws_seo_auto.sql uit."
   :"Schrijven mislukt. Probeer het later opnieuw.";
 }).then(function(){VBA.bezig=false;VBA.stap="";VB.seo=null;render();});
}
function vbAutoIntrekken(){
 if(vbRol()!=="beheer")return;
 if(!confirm("Dit zet alle automatisch geschreven teksten die samen met een smaakprofiel zijn goedgekeurd terug naar 'wacht op akkoord'.\n\nTeksten die iemand zelf heeft aangepast of los heeft goedgekeurd blijven staan.\n\nDoorgaan?"))return;
 WS.sb.rpc("ws_seo_auto_intrekken").then(function(r){
  if(r.error){toast(vbFout(r.error));return;}
  toast(r.data+" teksten teruggezet");VB.seo=null;vbKopVergeet();render();
 });
}
/* Na een besluit in Beoordelen: de tekst van die fles opnieuw ophalen, zodat de status klopt. */
function vbSeoVerversen(sleutels){
 if(!vbMag()||VB.seo===null||!sleutels||!sleutels.length)return;
 WS.sb.from("ws_seo").select("*").in("sleutel",sleutels.slice(0,200)).then(function(r){
  if(r.error)return;
  sleutels.forEach(function(k){delete VB.seo[k];});vbKopVergeet(sleutels);
  (r.data||[]).forEach(function(x){VB.seo[x.sleutel]=x;});
  if(typeof wsHerteken==="function")wsHerteken();
  /* Een bijgesteld profiel: de tekst moet opnieuw. Dan meteen laten schrijven. */
  if((r.data||[]).some(function(x){return x.herkomst==="automatisch"&&x.opnieuw;})){
   try{localStorage.removeItem("wsseoauto");}catch(e){}
   setTimeout(vbAutoStil,300);
  }
  /* Op de productpagina (Beoordelen aan) staat de tekst onder het profiel: ook daar de nieuwe status tonen. */
  if(typeof route==="function"&&route().r==="product"&&typeof render==="function")render();
 });
}
/* Hoe staat de tekst voor Google van een fles ervoor, gezien vanuit Jacks besluit (bid)?
   laden: nog niet opgehaald · geen: geen tekst · wacht: automatisch, wacht op akkoord · opnieuw: wordt herschreven ·
   ok: goedgekeurd · mens: door een mens aangepast, wacht op een eigen akkoord. */
function vbSeoStaat(pid,bid){
 if(typeof VB==="undefined")return{k:"geen"};
 if(!VB.seo)return{k:vbMag()?"laden":"geen"};
 var s=VB.seo["product:"+pid];
 if(!s||(!s.titel&&!s.omschrijving))return{k:"geen"};
 if(s.herkomst==="automatisch"){
  if(s.opnieuw)return{k:"opnieuw",s:s};
  var w=bid&&typeof bBesluit==="function"?bBesluit(bid):{};
  return{k:(w.seo==="ja"||(!bid&&s.status==="akkoord_profiel"))?"ok":"wacht",s:s};
 }
 return{k:s.status==="akkoord"?"ok":"mens",s:s};
}
/* Jack stelt een as bij: de automatische tekst klopt mogelijk niet meer. Alvast zo tonen;
   de database zet hem op 'opnieuw' zodra het besluit is opgeslagen. */
function vbSeoBijAs(pid){
 var s=VB.seo&&VB.seo["product:"+pid];
 if(s&&s.herkomst==="automatisch"&&(s.status==="concept"||s.status==="akkoord_profiel")){s.opnieuw=true;s.status="concept";}
}
/* Het blok Tekst voor Google in de beoordelingsset (productpagina en Nieuwe flessen). */
function vbSeoBijProfiel(pid,bid){
 if(!vbMag())return "";
 if(VB.seo===null){vbLaad();return "";}
 var st=vbSeoStaat(pid,bid),s=st.s,k="product:"+pid;
 if(st.k==="geen"){
  if(!(typeof nfIsNieuw==="function"&&nfIsNieuw(pid)))return "";
  /* Zonder smaakprofiel wordt er niets geschreven; dan ook geen blok dat iets belooft. */
  if(typeof bZonderProfiel==="function"&&bZonderProfiel(nfItem(pid)))return "";
  return '<div class="pblok"><div class="pkop">Tekst voor Google <span>nog niet geschreven</span></div>'
   +'<div style="font-size:13px;color:var(--muted);margin:4px 0">'+(VBA.bezig?vbH(VBA.stap||"Wordt geschreven…"):'Het beheer schrijft de titel en omschrijving vanzelf zodra deze fles een smaakprofiel heeft.')+'</div></div>';
 }
 var w=bid&&typeof bBesluit==="function"?bBesluit(bid):{};
 var uitleg=st.k==="opnieuw"?"Je hebt het smaakprofiel bijgesteld; deze tekst wordt opnieuw geschreven en wacht daarna weer op je akkoord."
  :st.k==="ok"?(s.herkomst==="automatisch"?"Goedgekeurd.":"Aangepast door een mens en goedgekeurd.")
  :st.k==="mens"?"Aangepast door een mens. Deze tekst keur je apart goed."
  :"Automatisch geschreven uit de gegevens en het profiel. Keur hem goed met Akkoord of met Alles klopt.";
 return '<div class="pblok"><div class="pkop">Tekst voor Google <span>'+vbH(uitleg)+'</span></div>'
  +'<div style="font-size:13.5px;line-height:1.45;margin:6px 0 8px'+(st.k==="opnieuw"?';opacity:.5':'')+'"><b>'+vbH(s.titel||"")+'</b><br>'+vbH(s.omschrijving||"")+'</div>'
  +'<div class="pkn">'
  +(s.herkomst==="automatisch"&&bid&&vbKeurt()?'<button class="bbtn'+(w.seo==="ja"?" aan ja":"")+'"'+(st.k==="opnieuw"?' disabled':'')+' onclick="bSeo(\''+vbH(bid)+'\')">Akkoord</button>':'')
  +(vbKeurt()&&s.herkomst!=="automatisch"&&s.status!=="akkoord"?'<button class="bbtn" onclick="vbSeoKeur(\''+vbH(k)+'\',\'akkoord\')">Akkoord op deze tekst</button>':'')
  +'<button class="bbtn" onclick="vbSeoPasAan(\''+vbH(k)+'\')"'+(st.k==="opnieuw"?' disabled':'')+'>Aanpassen…</button>'
  +'</div></div>';
}
function vbSeoPasAan(k){
 var s=VB.seo[k];if(!s)return;
 var t=prompt("Titel voor Google (tot ongeveer 60 tekens):",s.titel||"");if(t===null)return;
 var o=prompt("Omschrijving voor Google (tot ongeveer 155 tekens):",s.omschrijving||"");if(o===null)return;
 t=t.trim();o=o.trim();if(!t&&!o)return;
 WS.sb.from("ws_seo").update({titel:t||null,omschrijving:o||null}).eq("sleutel",k).select().single().then(function(r){
  if(r.error){toast(vbFout(r.error));return;}VB.seo[k]=r.data;toast("Opgeslagen");render();
 });
}
function vbTel(el,max){el.style.borderColor=el.value.length>max?"var(--amber)":"";}
function vbSeoBewaar(k,soort){
 var t=document.getElementById("vbt_"+k).value.trim(),o=document.getElementById("vbo_"+k).value.trim();
 if(!t&&!o){toast("Vul een titel of omschrijving in.");return;}
 var rij={sleutel:k,soort:soort,titel:t||null,omschrijving:o||null};
 var q=VB.seo[k]?WS.sb.from("ws_seo").update({titel:rij.titel,omschrijving:rij.omschrijving}).eq("sleutel",k):WS.sb.from("ws_seo").insert(rij);
 q.select().single().then(function(r){
  if(r.error){toast(vbFout(r.error));return;}
  VB.seo[k]=r.data;vbKopVergeet([k]);toast(r.data.status==="akkoord"?"Opgeslagen":"Opgeslagen · wacht op akkoord");render();
 });
}
function vbSeoKeur(k,st){
 WS.sb.from("ws_seo").update({status:st}).eq("sleutel",k).select().single().then(function(r){
  if(r.error){toast(vbFout(r.error));return;}VB.seo[k]=r.data;vbKopVergeet([k]);toast(st==="akkoord"?"Goedgekeurd":"Afgewezen");render();
 });
}

/* ---------- Verwijzingen (301) ---------- */
function vVbVerwijzingen(){
 var k=vbKop("Verwijzingen (301)");if(!vbMag()||VB.seo===null)return k;
 var h=k+'<p style="font-size:12.5px;color:var(--muted);max-width:75ch;margin-bottom:12px">Oude adressen van whiskysite.nl die bij de livegang naar een nieuw adres moeten verwijzen, zodat de posities in Google blijven. Alleen paden op de eigen site (beginnend met <code>/</code>). Productadressen blijven gelijk en hoeven er niet in. De verwijzingen worden bij de livegang op de server ingesteld.</p>'
  +'<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">'
  +'<input id="vbr_oud" style="flex:1 1 180px;'+vbInput()+'" placeholder="Oud pad, bv. /merken/lagavulin/">'
  +'<input id="vbr_nieuw" style="flex:1 1 180px;'+vbInput()+'" placeholder="Nieuw pad, bv. /gids/distilleerderij/lagavulin">'
  +'<input id="vbr_opm" style="flex:1 1 160px;'+vbInput()+'" placeholder="Opmerking (optioneel)">'
  +'<button class="btn btn-a btn-s" onclick="vbRedToevoegen()">Toevoegen</button></div>';
 if(!VB.red.length)return h+'<p style="color:var(--muted)">Nog geen verwijzingen.</p>';
 return h+'<table class="atable"><tr><th>Oud pad</th><th>Nieuw pad</th><th>Opmerking</th><th>Status</th><th></th></tr>'
  +VB.red.map(function(x){
   return '<tr><td><code>'+vbH(x.oud_pad)+'</code></td><td><code>'+vbH(x.nieuw_pad)+'</code></td><td>'+vbH(x.opmerking||"")+'</td><td>'+vbStatus(x.status)+'</td><td style="white-space:nowrap">'
    +(vbKeurt()&&x.status!=="akkoord"?'<button class="btn btn-g btn-s" onclick="vbRedKeur('+x.id+',\'akkoord\')">Akkoord</button> ':'')
    +(vbKeurt()&&x.status!=="afgewezen"?'<button class="btn btn-g btn-s" onclick="vbRedKeur('+x.id+',\'afgewezen\')">Afwijzen</button> ':'')
    +(vbKeurt()?'<button class="btn btn-g btn-s" onclick="vbRedWeg('+x.id+')">Verwijder</button>':'')+'</td></tr>';
  }).join("")+'</table>';
}
function vbRedToevoegen(){
 var o=document.getElementById("vbr_oud").value.trim(),n=document.getElementById("vbr_nieuw").value.trim(),m=document.getElementById("vbr_opm").value.trim();
 if(!VB_PAD.test(o)||!VB_PAD.test(n)){toast("Gebruik paden op de eigen site, beginnend met één /.");return;}
 if(o===n){toast("Oud en nieuw pad zijn gelijk.");return;}
 WS.sb.from("ws_redirects").insert({oud_pad:o,nieuw_pad:n,opmerking:m||null}).select().single().then(function(r){
  if(r.error){toast(vbFout(r.error));return;}VB.red.push(r.data);VB.red.sort(function(a,b){return a.oud_pad<b.oud_pad?-1:1;});toast("Toegevoegd · wacht op akkoord");render();
 });
}
function vbRedKeur(id,st){
 WS.sb.from("ws_redirects").update({status:st}).eq("id",id).select().single().then(function(r){
  if(r.error){toast(vbFout(r.error));return;}VB.red=VB.red.map(function(x){return x.id===id?r.data:x;});render();
 });
}
function vbRedWeg(id){
 if(!confirm("Deze verwijzing verwijderen?"))return;
 WS.sb.from("ws_redirects").delete().eq("id",id).then(function(r){
  if(r.error){toast(vbFout(r.error));return;}VB.red=VB.red.filter(function(x){return x.id!==id;});render();
 });
}

/* ---------- Meten (GTM en UTM) ---------- */
function vVbMeten(){
 var k=vbKop("Meten");if(!vbMag()||VB.seo===null)return k;
 var g=VB.inst.gtm_id||{},u=VB.inst.utm_standaard||{},beheer=vbRol()==="beheer";
 return k+'<p style="font-size:12.5px;color:var(--muted);max-width:75ch;margin-bottom:12px">De Google Tag Manager-container staat op naam van Whiskysite.nl. Een GTM-ID wordt pas actief na akkoord van beheer, en de site laadt het pas als de cookiebanner (Consent Mode v2) er is. Zonder toestemming van de bezoeker wordt niets gemeten.</p>'
  +'<div class="sync-box"><b>GTM-container</b>'
  +'<p style="font-size:13px;margin:6px 0">Actief: '+(g.actief?'<code>'+vbH(g.actief)+'</code>':'<i>nog geen</i>')+(g.voorstel&&g.voorstel!==g.actief?' · voorstel: <code>'+vbH(g.voorstel)+'</code>':'')+'</p>'
  +'<div style="display:flex;gap:8px;flex-wrap:wrap"><input id="vbgtm" style="'+vbInput()+'" placeholder="GTM-XXXXXXX" value="'+vbH(g.voorstel||"")+'">'
  +'<button class="btn btn-a btn-s" onclick="vbInstBewaar(\'gtm_id\')">Voorstel opslaan</button>'
  +(beheer&&g.voorstel&&g.voorstel!==g.actief?'<button class="btn btn-g btn-s" onclick="vbInstActief()">Zet actief</button>':'')+'</div></div>'
  +'<div class="sync-box" style="margin-top:12px"><b>UTM-standaard</b>'
  +'<p style="font-size:12.5px;color:var(--muted);margin:6px 0">Hoe campagnelinks worden opgebouwd, zodat alle bronnen hetzelfde heten in GA4. Bijvoorbeeld: <code>utm_source=google&amp;utm_medium=cpc&amp;utm_campaign=&lt;naam&gt;</code>.</p>'
  +'<textarea id="vbutm" rows="3" maxlength="500" style="width:100%;'+vbInput()+'">'+vbH(u.voorstel||"")+'</textarea>'
  +'<div style="margin-top:6px"><button class="btn btn-a btn-s" onclick="vbInstBewaar(\'utm_standaard\')">Opslaan</button></div></div>';
}
function vbInstBewaar(sl){
 var v=document.getElementById(sl==="gtm_id"?"vbgtm":"vbutm").value.trim();
 if(sl==="gtm_id"){v=v.toUpperCase();if(v&&!VB_GTM.test(v)){toast("Een GTM-ID ziet eruit als GTM-ABC1234.");return;}}
 WS.sb.from("ws_instellingen").update({voorstel:v||null}).eq("sleutel",sl).select().single().then(function(r){
  if(r.error){toast(vbFout(r.error));return;}VB.inst[sl]=r.data;toast("Opgeslagen");render();
 });
}
function vbInstActief(){
 var g=VB.inst.gtm_id;if(!g||!g.voorstel)return;
 if(!confirm("GTM-ID "+g.voorstel+" actief zetten?"))return;
 WS.sb.from("ws_instellingen").update({actief:g.voorstel}).eq("sleutel","gtm_id").select().single().then(function(r){
  if(r.error){toast(vbFout(r.error));return;}VB.inst.gtm_id=r.data;toast("Actief gezet");render();
 });
}

/* ---------- Downloads ---------- */
function vVbDownloads(){
 var k=vbKop("Downloads");if(!vbMag()||VB.seo===null)return k;
 return k+'<p style="font-size:12.5px;color:var(--muted);max-width:75ch;margin-bottom:12px">Werkbestanden voor de voorbereiding. De sitemap en de feed zijn concepten: ze gebruiken de voorgestelde adressen, die pas bestaan na de livegang. Geen omzet, voorraadaantallen of inkoop.</p>'
  +'<div class="ov-taak"><a href="javascript:vbDlAdressen()">Adreslijst (CSV) →</a><p>Alle pagina\'s met huidig adres, voorgesteld adres en de SEO-teksten met hun status.</p></div>'
  +'<div class="ov-taak"><a href="javascript:vbDlSitemap()">Concept-sitemap (XML) →</a><p>Voorgestelde adressen op '+VB_SITE+'. Nog niet indienen in Search Console.</p></div>'
  +'<div class="ov-taak"><a href="javascript:vbDlFeed()">Concept-productfeed (TSV) →</a><p>Zichtbare producten per variant: id, titel, link, afbeelding, merk, prijs, beschikbaar ja/nee. GTIN ontbreekt nog; die staat niet in de koppeling met Lightspeed.</p></div>'
  +'<div class="ov-taak"><a href="javascript:vbDlRedirects()">Verwijzingen (CSV) →</a><p>De lijst met 301-verwijzingen en hun status.</p></div>';
}
function vbBewaar(naam,inhoud,type){
 var b=new Blob([inhoud],{type:type+";charset=utf-8"}),a=document.createElement("a");
 a.href=URL.createObjectURL(b);a.download=naam;document.body.appendChild(a);a.click();
 setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},500);
}
function vbCsv(rijen){return "﻿"+rijen.map(function(r){return r.map(function(c){c=String(c==null?"":c);return /[",;\n]/.test(c)?'"'+c.replace(/"/g,'""')+'"':c;}).join(";");}).join("\n");}
function vbDatum(){return new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Amsterdam"}).format(new Date());}
function vbDlAdressen(){
 var r=[["sleutel","soort","naam","demo-adres","huidig adres","voorgesteld adres","seo-titel","seo-omschrijving","status"]];
 vbPaginas().forEach(function(p){var s=VB.seo[p.k]||{};r.push([p.k,p.s,p.t,p.demo,p.oud,p.nieuw,s.titel,s.omschrijving,s.status||""]);});
 vbBewaar("whiskysite-adressen-"+vbDatum()+".csv",vbCsv(r),"text/csv");
}
function vbXml(s){return String(s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c];});}
function vbDlSitemap(){
 var x='<?xml version="1.0" encoding="UTF-8"?>\n<!-- CONCEPT: voorgestelde adressen, nog niet live. -->\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';
 var gezien={};
 vbPaginas().forEach(function(p){if(p.s==="gids"&&!p.klaar)return;if(gezien[p.nieuw])return;gezien[p.nieuw]=1;x+='  <url><loc>'+vbXml(VB_SITE+p.nieuw)+'</loc></url>\n';});
 vbBewaar("whiskysite-sitemap-concept-"+vbDatum()+".xml",x+"</urlset>\n","application/xml");
}
function vbDlRedirects(){
 var r=[["oud pad","nieuw pad","opmerking","status"]];VB.red.forEach(function(x){r.push([x.oud_pad,x.nieuw_pad,x.opmerking,x.status]);});
 vbBewaar("whiskysite-verwijzingen-"+vbDatum()+".csv",vbCsv(r),"text/csv");
}
function vbDlFeed(){
 toast("Feed wordt opgehaald…");
 var alle=[];
 function blok(v){return WS.sb.rpc("ws_feed").range(v,v+999).then(function(r){
  if(r.error)throw r.error;alle=alle.concat(r.data||[]);if((r.data||[]).length===1000)return blok(v+1000);});}
 blok(0).then(function(){
  var t=["id\titem_group_id\ttitle\tlink\timage_link\tbrand\tprice\tavailability\tcondition"];
  function c(s){return String(s==null?"":s).replace(/[\t\r\n]+/g," ");}
  alle.forEach(function(x){t.push([x.id,x.item_group_id,c(x.titel),x.url?VB_SITE+"/"+x.url+".html":"",c(x.afbeelding),c(x.merk),
   x.prijs!=null?Number(x.prijs).toFixed(2)+" EUR":"",x.beschikbaar?"in_stock":"out_of_stock","new"].join("\t"));});
  vbBewaar("whiskysite-feed-concept-"+vbDatum()+".tsv",t.join("\n")+"\n","text/tab-separated-values");
  toast(alle.length+" regels in de feed");
 }).catch(function(e){toast(vbFout(e));});
}

/* Opnieuw laden na in- of uitloggen. */
(function wacht(n){
 if(typeof WS!=="undefined"&&WS.sb){WS.sb.auth.onAuthStateChange(function(){VB.seo=null;VB.red=null;VB.inst=null;VB.fout="";});return;}
 if(n<80)setTimeout(function(){wacht(n+1);},150);
})(0);
