/* Nieuwe flessen te beoordelen (Beheer › Nieuwe flessen, #/admin/nieuw).
   Elke fles die na de peildatum (ws_seo_peildatum, 6-12-2026) in Lightspeed is aangemaakt, met de
   volledige beoordelingsset op één kaart: omschrijving, smaakprofiel (vier assen en de woorden uit
   de proefnotities), tekst voor Google en bronnen. Jack keurt alles met "Alles klopt" of stelt per
   blok bij; de blokken zijn dezelfde als op de productpagina (bBlokken in index.html).
   Omschrijving en profiel komen uit de kennisbank (catalogus-lokaal.js, beoordeling.js). Ontbreken
   ze nog, dan staat de fles er wel, met "wacht op kennisbank". De tekst voor Google schrijft het
   beheer vanzelf (vbAutoStil in vindbaarheid.js). Alleen lezen uit ws_ls_producten; er gaat niets
   naar Lightspeed.
   Tweede groep: de whisky's die in de catalogusronde van december op de site zijn gekomen (upd en
   updWat "nieuw" in beoordeling.js). Die stonden al langer in Lightspeed. Ze tellen bewust niet mee
   in nfIsNieuw: daarvoor wordt geen tekst voor Google geschreven of geëist. */
var NF={rijen:null,laden:false,fout:"",filter:"open",groep:"",ids:{},peil:null};
function nfIsNieuw(pid){return !!NF.ids[String(pid)];}
function nfRij(pid){return (NF.rijen||[]).filter(function(r){return String(r.ls_id)===String(pid);})[0]||null;}
/* De fles zoals de site hem kent, of anders de kale gegevens uit Lightspeed. */
function nfProduct(pid){
 var r=nfRij(pid);if(!r)return null;
 return {id:String(pid),name:r.titel,img:r.afbeelding_url||"",sum:""};
}
/* Het item uit de beoordeelrij, of een leeg item als de kennisbank de fles nog niet kent. */
function nfItem(pid){
 pid=String(pid);
 var x=(typeof BEOORDELING!=="undefined")?BEOORDELING.items.filter(function(i){return i.k==="product"&&i.pid===pid;})[0]:null;
 return x||{k:"product",id:"product:"+pid,pid:pid,bronnen:[{n:"Lightspeed"}],_leeg:true};
}
function nfLaad(){
 if(NF.laden||typeof WS==="undefined"||!WS.sb||!WS.gebruiker)return;
 NF.laden=true;NF.fout="";
 WS.sb.rpc("ws_seo_peildatum").then(function(r){
  if(r.error)throw r.error;NF.peil=r.data;
  return WS.sb.from("ws_ls_producten").select("ls_id,titel,merk,ls_aangemaakt,afbeelding_url")
   .gte("ls_aangemaakt",r.data).order("ls_aangemaakt",{ascending:false}).limit(500);
 }).then(function(r){
  if(r.error)throw r.error;
  NF.rijen=r.data||[];NF.ids={};NF.rijen.forEach(function(x){NF.ids[String(x.ls_id)]=1;});
  /* Alleen op de lokale testsite (tools/testsite.js): testflessen een profiel geven. */
  return typeof window.wsTestNieuw==="function"?window.wsTestNieuw(NF.rijen):null;
 }).then(function(){
  NF.laden=false;render();
  if(typeof vbAutoStil==="function")vbAutoStil();
 }).catch(function(e){
  NF.laden=false;NF.rijen=[];
  NF.fout=/ws_seo_peildatum|does not exist|schema cache/i.test((e&&e.message)||"")?"De inrichting ontbreekt: voer supabase/ws_seo_auto.sql uit.":"Laden mislukt. Ververs de pagina.";
  console.warn(e);render();
 });
}
function nfFilter(f){NF.filter=f;render();}
function nfGroep(g){NF.groep=g;NF.filter="open";render();}
/* Een fles uit de decemberronde zonder proefnotities krijgt geen profiel; dan telt alleen de omschrijving. */
function nfZonderProfiel(f){return !!f.ronde&&!(f.x.assen&&f.x.assen.some(function(v){return v!=null;}));}
function nfKlaar(f){return bKlaar(f.x.id,f.x.pid)||(nfZonderProfiel(f)&&!!bBesluit(f.x.id).oms);}
/* De decemberronde: op voorraad eerst, daarbinnen de flessen met een smaakprofiel. */
function nfRonde(){
 if(typeof BEOORDELING==="undefined")return [];
 return BEOORDELING.items.filter(function(x){return x.k==="product"&&x.upd&&(x.updWat||[]).indexOf("nieuw")>=0&&!nfIsNieuw(x.pid);})
  .map(function(x){return {r:{ls_id:x.pid},x:x,p:byId(x.pid),ronde:true};})
  .filter(function(f){return f.p;})
  .sort(function(a,b){return (b.p._voorraad?2:0)+(b.x.assen?1:0)-(a.p._voorraad?2:0)-(a.x.assen?1:0);});
}
function nfDatum(t){if(!t)return "";var d=new Date(t);return d.toLocaleDateString("nl-NL",{day:"numeric",month:"long",year:"numeric"});}
function vAdminNieuw(){
 var kop='<h3 style="font-size:20px;margin-bottom:6px">Nieuwe flessen te beoordelen</h3>';
 if(typeof WS==="undefined")return kop+'<p>De opslag is niet geladen.</p>';
 if(!WS.gebruiker)return kop+wsLoginBlok("de nieuwe flessen te zien");
 if(NF.rijen===null){nfLaad();return kop+wsStatusRegel()+'<p style="color:var(--muted)">Nieuwe flessen ophalen…</p>';}
 if(typeof VB!=="undefined"&&VB.seo===null&&typeof vbLaad==="function")vbLaad();
 var binnen=NF.rijen.map(function(r){var x=nfItem(r.ls_id),p=(typeof byId==="function"&&byId(String(r.ls_id)))||nfProduct(r.ls_id);
  return {r:r,x:x,p:p};}),ronde=nfRonde();
 binnen.concat(ronde).forEach(function(f){f.klaar=nfKlaar(f);});
 var groep=NF.groep||(binnen.some(function(f){return !f.klaar;})||!ronde.length?"binnen":"ronde");
 var alle=groep==="ronde"?ronde:binnen;
 var tel={open:alle.filter(function(f){return !f.klaar;}).length,gedaan:alle.filter(function(f){return f.klaar;}).length,
  kennis:groep==="ronde"?0:alle.filter(function(f){return f.x._leeg||!f.x.assen||!(f.p&&f.p.sum);}).length};
 var lijst=NF.filter==="open"?alle.filter(function(f){return !f.klaar;}):NF.filter==="gedaan"?alle.filter(function(f){return f.klaar;}):alle;
 var open=function(l){return l.filter(function(f){return !f.klaar;}).length;};
 var h=kop+wsStatusRegel()
  +(ronde.length?'<div class="bfilters">'+[["binnen","Net binnen in Lightspeed ("+open(binnen)+" te doen)"],["ronde","Toegevoegd aan de site in december ("+open(ronde)+" te doen)"]].map(function(g){
    return '<button class="bfil'+(groep===g[0]?" aan":"")+'" onclick="nfGroep(\''+g[0]+'\')">'+g[1]+'</button>';}).join("")+'</div>':'')
  +(groep==="ronde"?'<p style="font-size:12.5px;color:var(--muted);margin-bottom:12px;max-width:72ch">Whisky\'s die al in je winkel stonden en in december op deze site zijn gekomen. Klopt alles, klik dan op <b>Alles klopt</b>. Heeft een fles geen smaakprofiel, omdat er geen proefnotities bij staan, dan beoordeel je alleen de omschrijving. Flessen op voorraad staan bovenaan.</p>'
  :'<p style="font-size:12.5px;color:var(--muted);margin-bottom:12px;max-width:72ch">Elke fles die sinds '+nfDatum(NF.peil)+' in Lightspeed is aangemaakt. Per fles alles wat bij de productpagina hoort. Klopt alles, klik dan op <b>Alles klopt</b>. Klopt iets niet, stel dan dat blok bij: een ander smaakprofiel laat de tekst voor Google opnieuw schrijven, en die komt dan weer bij je terug.</p>')
  +(NF.fout?'<p class="wsfout">'+hTxt(NF.fout)+'</p>':'')
  +'<p style="font-size:12.5px;color:var(--muted);margin:0 0 12px"><b>'+tel.open+'</b> nog te doen · <b>'+tel.gedaan+'</b> klaar'
  +(tel.kennis?' · '+tel.kennis+' wachten (deels) op de kennisbank':'')
  +(typeof VBA!=="undefined"&&VBA.bezig?' · <b>'+hTxt(VBA.stap||"teksten voor Google worden geschreven…")+'</b>':'')+'</p>'
  +(typeof VBA!=="undefined"&&VBA.fout?'<p class="wsfout">Tekst voor Google: '+hTxt(VBA.fout)+'</p>':'')
  +'<div class="bfilters">'+[["open","Nog te doen ("+tel.open+")"],["gedaan","Klaar ("+tel.gedaan+")"],["alles","Alles ("+alle.length+")"]].map(function(f){
    return '<button class="bfil'+(NF.filter===f[0]?" aan":"")+'" onclick="nfFilter(\''+f[0]+'\')">'+f[1]+'</button>';}).join("")+'</div>';
 if(!alle.length)return h+'<p style="color:var(--muted);padding:20px 0">Er zijn nog geen flessen van na '+nfDatum(NF.peil)+'. Na de volgende Lightspeed-sync staan nieuwe flessen hier vanzelf.</p>';
 if(!lijst.length)return h+'<p style="color:var(--muted);padding:20px 0">Niets in deze lijst.</p>';
 return h+lijst.slice(0,30).map(function(f){
  var p=f.p||{},opSite=typeof byId==="function"&&byId(String(f.r.ls_id));
  return '<div class="nfkaart'+(f.klaar?" af":"")+'">'
   +'<div class="nfkop">'+(p.img?'<img loading="lazy" src="'+hTxt(p.img)+'" alt="">':'<div class="bgeen"></div>')
   +'<div><div class="btitel">'+hTxt(p.name||f.r.titel||f.r.ls_id)+'</div>'
   +'<div style="font-size:12px;color:var(--muted)">'+(f.ronde?(p._voorraad?'Op voorraad':'Niet op voorraad'):'In Lightspeed aangemaakt op '+nfDatum(f.r.ls_aangemaakt))+' · '
   +(opSite?'<a href="#/product/'+f.r.ls_id+'" onclick="bModus(true)">bekijk op de site, met beoordelen aan</a>':'nog niet in de catalogus van de site')+'</div></div>'
   +'<span class="st '+(f.klaar?"ok":"warn")+'">'+(f.klaar?"Klaar":"Te doen")+'</span></div>'
   +bBlokken(f.x,p,{omsHier:true})
   +'<div class="pkn" style="margin-top:12px">'+(nfZonderProfiel(f)?'<span style="font-size:12px;color:var(--muted)">Geen proefnotities, dus geen smaakprofiel. Een oordeel over de omschrijving is genoeg.</span>':bAllesKnop(f.x,p))+'</div></div>';
 }).join("")+(lijst.length>30?'<p style="color:var(--muted);font-size:12.5px;padding:14px 0">Nog '+(lijst.length-30)+' meer. Beoordeel de bovenste, dan schuiven ze door.</p>':'');
}
(function(){var c=document.createElement("style");c.textContent=
 ".nfkaart{border:1px solid var(--line);border-radius:14px;padding:14px 16px;margin:12px 0;background:var(--card)}"
 +".nfkaart.af{opacity:.8}"
 +".nfkop{display:grid;grid-template-columns:56px 1fr auto;gap:12px;align-items:center;margin-bottom:4px}"
 +".nfkop img,.nfkop .bgeen{width:56px;height:56px;object-fit:contain;background:var(--card2);border-radius:8px}"
 +".nfkaart .pas{grid-template-columns:110px 92px 1fr}";
 document.head.appendChild(c);})();
