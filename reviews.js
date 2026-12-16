/* Review bij een nieuwe fles: het blok op de beoordelingskaart (bBlokken in index.html) en de
   geplaatste review op de productpagina. Zoeken, ophalen en opslaan doet de edge function ws-review;
   de tabel en de rechten staan in supabase/ws_reviews.sql.
   Schakelaar: bestaat de databasefunctie ws_reviews_publiek nog niet, dan blijft RV.aan false en is
   er nergens iets van te zien.
   Alle tekst van buiten gaat door rvH. In een onclick staat nooit tekst, alleen het nummer van de
   fles, de kandidaat of de zin. */
var RV={aan:false,publiek:{},per:{},vraag:{},wacht:0,rij:[],zoekt:"",open:{},bezig:{},fout:{}};
var RV_MAX=600;
/* Woorden waarbij Jack even moet stilstaan vóór Plaatsen (alcoholreclame). Een waarschuwing, geen blokkade. */
var RV_LETOP=/\b(health\w*|medicin\w*|cure[sd]?|therap\w*|relax\w*|stress|drunk\w*|hangover|binge|bottoms up|kids?|child\w*|teen\w*|young people|students?|driv(?:e|ing)|cheap\w*|bargain|price[sd]?|pricey|expensive|value for money|discount|euros?)\b|[€$£]/gi;
function rvH(s){return wsH(s);}
function rvNr(pid){pid=String(pid);return /^[0-9]{1,12}$/.test(pid)?pid:"";}
/* Wat er van deze fles bekend is. k: verborgen (niet nieuw, of uit), laden, ongezocht, geen, fout,
   kandidaten, voorstel, geplaatst, niet. Alleen kandidaten en voorstel houden Klaar tegen. */
function rvStaat(pid){
 pid=rvNr(pid);
 if(!RV.aan||!pid)return {k:"verborgen"};
 var e=RV.per[pid];
 if(!e)return {k:"laden"};
 if(!e.nieuw)return {k:"verborgen"};
 var r=e.rij,k=!r?"ongezocht":r.status?r.status:(r.kandidaten||[]).length?"kandidaten":r.zoekfout?"fout":r.gezocht_op?"geen":"ongezocht";
 return {k:k,r:r,houdt:k==="kandidaten"||k==="voorstel"};
}
/* Klaar wat de review betreft, en wat er anders nog moet gebeuren (voor bWachtOp). */
function rvKlaar(pid){return !rvStaat(pid).houdt;}
function rvWachtOp(pid){var k=rvStaat(pid).k;
 return k==="kandidaten"?"review (kies een fragment of Niet plaatsen)":k==="voorstel"?"review (Plaatsen of Niet plaatsen)":"";}

/* ---------- laden ---------- */
function rvStart(){
 if(typeof WS==="undefined"||!WS.sb)return;
 rvPubliek();
}
function rvPubliek(){
 return WS.sb.rpc("ws_reviews_publiek").then(function(r){
  if(r.error)return;               /* nog niet ingericht: alles blijft verborgen */
  var eerst=!RV.aan;RV.aan=true;RV.publiek={};
  (r.data||[]).forEach(function(x){RV.publiek[String(x.fles)]=x;});
  var p=route().r;if(p==="product"||(eerst&&p==="admin"))rvTeken();
 });
}
/* De stand van een of meer flessen ophalen. Verzoeken uit dezelfde tekenronde gaan samen. */
function rvLaad(pids){
 if(typeof vbKeurt!=="function"||!vbKeurt())return;
 (pids||[]).forEach(function(p){p=rvNr(p);if(p&&!RV.per[p])RV.vraag[p]=1;});
 if(RV.wacht||!RV.aan||!Object.keys(RV.vraag).length)return;
 RV.wacht=setTimeout(function(){
  var ids=Object.keys(RV.vraag).slice(0,500);ids.forEach(function(p){delete RV.vraag[p];});
  WS.sb.rpc("ws_reviews_beheer",{p_flessen:ids.map(Number)}).then(function(r){
   RV.wacht=0;
   ids.forEach(function(p){RV.per[p]={nieuw:false,rij:null};});
   if(r.error)console.warn("reviews",r.error);
   else (r.data||[]).forEach(function(x){RV.per[String(x.fles)]={nieuw:!!x.nieuw,rij:x.rij||null};});
   rvTeken();rvZoekRij();rvLaad([]);
  });
 },0);
}
/* Zoeken gaat vanzelf in Beheer › Nieuwe flessen: één fles tegelijk, één keer per fles, alleen whisky. */
function rvZoekRij(){
 if(RV.zoekt||typeof NF==="undefined"||!NF.rijen||route().r!=="admin")return;
 var f=NF.rijen.filter(function(x){return nfIsWhisky(x.ls_id)&&rvStaat(x.ls_id).k==="ongezocht"&&!RV.fout[x.ls_id];})[0];
 if(f)rvZoek(String(f.ls_id));
}
function rvZoek(pid,opnieuw){
 RV.zoekt=pid;if(opnieuw)rvTeken(pid);
 rvDoe(pid,{actie:"zoek",opnieuw:!!opnieuw}).then(function(){RV.zoekt="";rvTeken();rvZoekRij();});
}
/* Eén aanroep van de server. Geeft het antwoord, of null met de melding in RV.fout. */
function rvDoe(pid,body){
 body.fles=pid;delete RV.fout[pid];
 return WS.sb.functions.invoke("ws-review",{body:body}).then(function(r){
  if(!r.error&&r.data&&!r.data.fout)return r.data;
  var c=r.error&&r.error.context;
  return (c&&typeof c.json==="function"?c.json():Promise.resolve(r.data)).then(function(j){throw new Error((j&&j.fout)||"");});
 }).then(function(d){
  if(d.rij)RV.per[pid]={nieuw:true,rij:d.rij};
  return d;
 }).catch(function(e){
  var m=e&&e.message;RV.fout[pid]=m&&!/fetch|JSON|token/i.test(m)?m:"Het reviewblok antwoordt niet. Probeer het later opnieuw.";
  return null;
 });
}
/* Hertekenen zonder wat Jack aan het typen is weg te halen: staat de cursor in een veld, dan
   verversen we alleen de andere reviewblokken. */
function rvTeken(){
 var a=document.activeElement;
 if(!a||!/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)||a.type==="checkbox"){render();return;}
 [].forEach.call(document.querySelectorAll(".rvblok"),function(b){if(!b.contains(a))b.outerHTML=rvBlok(b.dataset.fles);});
}

/* ---------- handelingen ---------- */
function rvVeld(pid,naam,waarde){(RV.open[pid]=RV.open[pid]||{})[naam]=waarde;}
function rvPlak(pid){RV.open[pid]=Object.assign(RV.open[pid]||{},{plak:true});render();var i=document.getElementById("rvlink"+pid);if(i)i.focus();}
function rvSluit(pid){delete RV.open[pid];delete RV.fout[pid];render();}
function rvHaal(pid,i){
 var r=(RV.per[pid]||{}).rij,o=RV.open[pid]||{};
 var link=i==null?(o.link||"").trim():i<0?r.link:r.kandidaten[i].link;
 if(!link){toast("Plak eerst een link.");return;}
 RV.bezig[pid]="Artikel ophalen…";render();
 rvDoe(pid,{actie:"haal",link:link}).then(function(d){
  delete RV.bezig[pid];
  if(d)RV.open[pid]={a:d.artikel,van:null,tot:null,bot:"",botZelf:false,anders:false,score:""};
  rvTeken();
 });
}
/* Eerste klik: begin. Tweede klik: einde, in hetzelfde deel. Daarna begint een klik opnieuw. */
function rvZin(pid,i){
 var o=RV.open[pid],z=o.a.regels;
 if(o.van!=null&&o.van===o.tot&&i!==o.van&&z[i].deel===z[o.van].deel){o.tot=Math.max(i,o.van);o.van=Math.min(i,o.van);}
 else if(o.van===i&&o.tot===i){o.van=o.tot=null;}
 else{o.van=o.tot=i;}
 if(o.van!=null){
  var kop=z.filter(function(x){return x.kop&&x.deel===z[o.van].deel;})[0];
  if(!o.botZelf)o.bot=(kop?kop.t:o.a.titel).slice(0,160);
  if((o.a.scores[z[o.van].deel]||[]).indexOf(o.score)<0)o.score="";
 }
 var l=document.getElementById("rvz"+pid),s=l?l.scrollTop:0;render();
 l=document.getElementById("rvz"+pid);if(l)l.scrollTop=s;
}
function rvFragment(o){return o.van==null?"":o.a.regels.slice(o.van,o.tot+1).map(function(x){return x.t;}).join(" ");}
function rvBewaar(pid){
 var o=RV.open[pid];RV.bezig[pid]="Voorstel bewaren…";render();
 rvDoe(pid,{actie:"bewaar",link:o.a.link,vingerafdruk:o.a.vingerafdruk,van:o.van,tot:o.tot,botteling:o.bot,andere_uitgave:!!o.anders,score:o.score||null})
  .then(function(d){delete RV.bezig[pid];if(d)delete RV.open[pid];rvTeken();});
}
function rvBesluit(pid,status){
 var r=(RV.per[pid]||{}).rij;RV.bezig[pid]="Opslaan…";render();
 rvDoe(pid,{actie:"besluit",status:status,versie:r?r.versie:null}).then(function(d){
  delete RV.bezig[pid];
  /* Intussen door een ander gewijzigd: de nieuwe stand ophalen, de melding blijft staan. */
  if(!d){delete RV.per[pid];rvLaad([pid]);}
  else{delete RV.open[pid];rvPubliek();}
  rvTeken();
 });
}

/* ---------- tonen ---------- */
/* De review zoals een bezoeker hem ziet. Ook gebruikt als voorbeeld op de kaart. */
function rvReview(r){
 var d=r.artikel_datum?new Date(r.artikel_datum+"T12:00:00").toLocaleDateString("nl-NL",{day:"numeric",month:"long",year:"numeric"}):"";
 return '<div class="revbox"><span lang="en">“'+rvH(r.fragment)+'”</span>'
  +'<div class="revsrc">— <b>'+rvH(r.schrijver)+'</b>, '+rvH(r.site)+' · over <span lang="en">'+rvH(r.botteling)+'</span>'
  +(r.score?' · <b>'+rvH(r.score)+'</b>':'')+(d?' · '+d:'')
  +(r.andere_uitgave?'<br><b>Let op:</b> deze review gaat over een andere uitgave van deze whisky.':'')
  +'<br><a href="'+rvH(r.link)+'" target="_blank" rel="noopener">lees de volledige review op '+rvH(r.site)+' →</a>'
  +'<span class="demoflag">fragment uit de review</span></div></div>';
}
function rvVoorProduct(pid){var r=RV.publiek[String(pid)];return r?rvReview(r):"";}
function rvKeuze(pid,o){
 var a=o.a,z=a.regels,gekozen=o.van!=null,n=rvFragment(o).length,sc=gekozen?(a.scores[z[o.van].deel]||[]):[];
 return '<div class="rvart"><b lang="en">'+rvH(a.titel)+'</b> · '+rvH(a.schrijver)+', '+rvH(a.site)+' · <a href="'+rvH(a.link)+'" target="_blank" rel="noopener">open artikel ↗</a></div>'
  +'<div class="rvuitleg">Klik op de eerste en dan op de laatste zin van het fragment. Let op dat het deel over deze fles gaat.</div>'
  +'<div class="rvzinnen" id="rvz'+pid+'" lang="en">'+z.map(function(x,i){
    return x.kop?'<div class="rvkop">'+rvH(x.t)+'</div>'
     :'<button type="button" class="rvzin'+(gekozen&&i>=o.van&&i<=o.tot?' aan':'')+'" aria-pressed="'+(gekozen&&i>=o.van&&i<=o.tot)+'" onclick="rvZin(\''+pid+'\','+i+')">'+rvH(x.t)+'</button>';}).join("")+'</div>'
  +'<div class="rvuitleg'+(n>RV_MAX?' wsfout':'')+'">'+(gekozen?n+' van hooguit '+RV_MAX+' tekens':'Nog niets gekozen')+'</div>'
  +(gekozen?'<label class="rvveld">Besproken fles<input maxlength="160" value="'+rvH(o.bot)+'" oninput="rvVeld(\''+pid+'\',\'bot\',this.value);rvVeld(\''+pid+'\',\'botZelf\',true)"></label>'
   +'<label class="rvvink"><input type="checkbox"'+(o.anders?' checked':'')+' onchange="rvVeld(\''+pid+'\',\'anders\',this.checked)"> Dit is een andere uitgave (ander jaar, batch of percentage) dan onze fles</label>'
   +(sc.length?'<label class="rvveld">Score in dit deel van het artikel<select onchange="rvVeld(\''+pid+'\',\'score\',this.value)"><option value="">niet tonen</option>'
     +sc.map(function(s){return '<option'+(o.score===s?' selected':'')+'>'+rvH(s)+'</option>';}).join("")+'</select></label>':''):'')
  +'<div class="pkn"><button class="bbtn" onclick="rvBewaar(\''+pid+'\')"'+(gekozen&&n<=RV_MAX?'':' disabled')+'>Bewaar als voorstel</button>'
  +'<button class="bbtn" onclick="rvSluit(\''+pid+'\')">Terug</button></div>';
}
function rvControle(r){
 var w=(r.fragment.match(RV_LETOP)||[]).map(function(x){return x.toLowerCase();}).filter(function(x,i,l){return l.indexOf(x)===i;});
 return '<div class="rvuitleg"><b>Controleer vóór Plaatsen:</b> gaat het fragment over de genoemde fles, en zegt het niets over gezondheid, veel drinken, jongeren of prijs?'
  +(w.length?' <span class="wsfout">Let op deze woorden: '+rvH(w.join(", "))+'.</span>':'')+'</div>';
}
function rvBlok(pid){
 pid=rvNr(pid);
 if(!RV.aan||!pid||typeof vbKeurt!=="function"||!vbKeurt())return "";
 var s=rvStaat(pid),k=s.k,r=s.r,o=RV.open[pid]||{};
 if(k==="laden"){rvLaad([pid]);return "";}
 if(k==="verborgen"||(typeof nfIsWhisky==="function"&&!nfIsWhisky(pid)))return "";
 var kn=function(t,f,extra){return '<button class="bbtn'+(extra||"")+'" onclick="'+f+'"'+(RV.bezig[pid]?' disabled':'')+'>'+t+'</button>';};
 var P="'"+pid+"'",plak=kn("Link plakken…","rvPlak("+P+")"),zoek=kn(k==="ongezocht"?"Zoeken":"Opnieuw zoeken","rvZoek("+P+","+(k!=="ongezocht")+")");
 var term=r&&r.zoekterm?'Gezocht op Words of Whisky naar “'+rvH(r.zoekterm)+'”.':'';
 var kop="",h="",knoppen="";
 if(RV.zoekt===pid){kop="zoeken op Words of Whisky…";}
 else if(o.a){kop="fragment kiezen";h=rvKeuze(pid,o);}
 else if(k==="ongezocht"){kop="nog niet gezocht";knoppen=zoek+plak;}
 else if(k==="geen"){kop="niets gevonden, hoeft niet";h='<div class="rvuitleg">'+term+' Heb je zelf een review van Words of Whisky of WhiskyNotes, plak dan de link.</div>';knoppen=zoek+plak;}
 else if(k==="fout"){kop="zoeken lukte niet, hoeft niet";h='<div class="rvuitleg">'+rvH(r.zoekfout)+'</div>';knoppen=zoek+plak;}
 else if(k==="kandidaten"){
  kop="kies een fragment of Niet plaatsen";
  h='<div class="rvuitleg">'+term+'</div>'+r.kandidaten.map(function(c,i){
   return '<div class="rvkand"><span><a lang="en" href="'+rvH(c.link)+'" target="_blank" rel="noopener">'+rvH(c.titel)+' ↗</a> <small>'+rvH(String(c.datum||"").slice(0,4))+'</small></span>'+kn("Fragment kiezen","rvHaal("+P+","+i+")")+'</div>';}).join("");
  knoppen=kn("Niet plaatsen","rvBesluit("+P+",'niet')")+plak;
 }
 else if(k==="voorstel"){kop="voorstel, nog niet op de site";h=rvReview(r)+rvControle(r);
  knoppen=kn("Plaatsen","rvBesluit("+P+",'geplaatst')")+kn("Niet plaatsen","rvBesluit("+P+",'niet')")+kn("Ander fragment…","rvHaal("+P+",-1)")+plak;}
 else if(k==="geplaatst"){kop=byId(pid)?"geplaatst, staat op de productpagina":"geplaatst, zichtbaar zodra de fles op de site staat";
  h=rvReview(r);knoppen=kn("Van de site halen","rvBesluit("+P+",'niet')");}
 else{kop="niet plaatsen";knoppen=kn("Opnieuw bekijken","rvBesluit("+P+",'voorstel')");}
 return '<div class="pblok rvblok" data-fles="'+pid+'"><div class="pkop">Review <span>'+kop+'</span></div>'
  +(RV.fout[pid]?'<div class="wsfout" role="alert">'+rvH(RV.fout[pid])+'</div>':'')
  +h+(o.plak&&!o.a?'<label class="rvveld">Link naar de review (Words of Whisky of WhiskyNotes)<input id="rvlink'+pid+'" type="url" value="'+rvH(o.link||"")+'" placeholder="https://" oninput="rvVeld('+P+',\'link\',this.value)" onkeydown="if(event.key===\'Enter\')rvHaal('+P+')"></label>'
    +'<div class="pkn">'+kn("Ophalen","rvHaal("+P+")")+kn("Annuleren","rvSluit("+P+")")+'</div>':'')
  +(RV.bezig[pid]?'<div class="rvuitleg">'+RV.bezig[pid]+'</div>':'')
  +(knoppen&&!o.plak?'<div class="pkn" style="flex-wrap:wrap">'+knoppen+'</div>':'')+'</div>';
}
(function(){var c=document.createElement("style");c.textContent=
 ".rvuitleg{font-size:12.5px;color:var(--muted);margin:5px 0;max-width:72ch;line-height:1.45}"
 +".rvart{font-size:13px;margin:4px 0}.rvblok a{color:var(--amber)}"
 +".rvkand{display:flex;gap:10px;justify-content:space-between;align-items:center;font-size:13px;padding:7px 0;border-top:1px solid var(--line)}"
 +".rvzinnen{max-height:300px;overflow:auto;border:1px solid var(--line);border-radius:8px;padding:8px;background:var(--card2)}"
 +".rvkop{font-weight:600;font-size:12.5px;margin:10px 4px 4px}"
 +".rvzin{display:block;width:100%;text-align:left;font:inherit;font-size:13px;line-height:1.45;color:var(--text);background:none;border:0;border-left:3px solid transparent;padding:4px 8px;cursor:pointer}"
 +".rvzin:hover,.rvzin:focus-visible{background:var(--card)}.rvzin.aan{background:var(--card);border-left-color:var(--amber)}"
 +".rvveld{display:block;font-size:12.5px;color:var(--muted);margin:8px 0}.rvveld input,.rvveld select{display:block;width:100%;max-width:560px;box-sizing:border-box;margin-top:3px;font:inherit;font-size:13px;padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:var(--card);color:var(--text)}"
 +".rvvink{display:flex;gap:8px;align-items:flex-start;font-size:12.5px;margin:8px 0}";
 document.head.appendChild(c);})();
document.addEventListener("DOMContentLoaded",function(){try{rvStart();}catch(e){console.warn(e);}});
