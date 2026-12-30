/* AI-sommelier: chatvenster (zwevende knop) en het blad 'Sommelier' in het beheer.
   De sommelier zelf draait in de Edge Function ws-sommelier (supabase/functions/ws-sommelier):
   Claude zoekt daar in de catalogus en de kennisbank. Dit bestand stuurt het gesprek, toont de
   stroom (status, tekst, flessen, bronnen) en bouwt de kaartjes uit wat de server teruggeeft.
   Prijs en voorraad komen van de server (Lightspeed-sync), nooit uit de tekst van het model.
   Staat de sommelier uit, is het plafond bereikt of is er een storing, dan valt het venster terug
   op de eenvoudige sommelier in de browser (somLokaal in index.html).
   Geen persoonsgegevens: de sessiecode is willekeurig en staat alleen in deze browsersessie. Eén code
   hoort bij één gesprek: Opnieuw maakt een nieuwe. Het gesprek zelf staat ook in sessionStorage, zodat
   het na verversen blijft staan; het verdwijnt met het tabblad. */
var SOM_FUNCTIE="https://fbtsezpjutzhvjodexpa.supabase.co/functions/v1/ws-sommelier";
var SOM_SLEUTEL="sb_publishable_RFNsxnzhA7Pi4f1uo7LigQ_xf1z8sri"; /* publieke sleutel, geen geheim */
var SOM_TURNSTILE=""; /* site key van Cloudflare Turnstile; leeg = geen botcheck in de browser */
var SOM={gesprek:[],beeld:[],bezig:false,pas:null,sessie:null,teller:0};
function somCode(){return window.crypto&&crypto.randomUUID?crypto.randomUUID():"s"+Date.now()+String(Math.random()).slice(2,12);}
(function(){
 try{SOM.sessie=sessionStorage.getItem("wssom");SOM.pas=sessionStorage.getItem("wssompas");}catch(e){}
 if(!SOM.sessie){SOM.sessie=somCode();try{sessionStorage.setItem("wssom",SOM.sessie);}catch(e){}}
 try{var g=JSON.parse(sessionStorage.getItem("wssomgesprek")||"null");
  if(g&&g.sessie===SOM.sessie&&Array.isArray(g.gesprek)&&Array.isArray(g.beeld)){SOM.gesprek=g.gesprek;SOM.beeld=g.beeld;}}catch(e){}
})();
/* Bewaart het gesprek in dit tabblad. Alleen afgeronde antwoorden; de server slaat hier niets extra's voor op. */
function somBewaar(){
 SOM.gesprek=SOM.gesprek.slice(-24);SOM.beeld=SOM.beeld.slice(-24);
 try{sessionStorage.setItem("wssomgesprek",JSON.stringify({sessie:SOM.sessie,gesprek:SOM.gesprek,beeld:SOM.beeld}));}catch(e){}
}
/* Tekent het bewaarde gesprek opnieuw na verversen, met dezelfde code als een vers antwoord. */
function somHerstel(){
 var b=document.getElementById("somB");if(!b||!SOM.beeld.length||b.querySelector(".msg.me"))return;
 SOM.beeld.forEach(function(x){
  b.insertAdjacentHTML("beforeend",'<div class="msg me">'+somH(x.vraag)+'</div>');
  var div=document.createElement("div");div.className="msg ai";b.appendChild(div);
  if(x.plat!=null){div.textContent=x.plat;return;}
  var a=new SomAntwoord(div);a.delen=x.delen||[];a.kaarten=x.kaarten||{};a.bronnen=x.bronnen||[];
  a.log=x.duim?null:x.log;a.bijgewerkt=x.bijgewerkt;a.klaar=true;a.teken();
 });
 somScroll();
}
document.addEventListener("DOMContentLoaded",somHerstel);

function somH(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
function somEur(v){return typeof eur==="function"?eur(v):"€ "+Number(v).toFixed(2).replace(".",",");}
/* Opmaak: het model schrijft soms markdown (**vet**, '- ' lijsten, # koppen). De klant ziet echte opmaak,
   nooit de tekens zelf; halve tekens tijdens het schrijven worden weggelaten. Invoer is al veilige html. */
function somRegel(s){
 return s.replace(/`+/g,"").replace(/\[([^\[\]\n]+)\]\(https?:[^)\s]*\)/g,"$1")
  .replace(/\*\*\*?([^\n]+?)\*\*\*?/g,"<strong>$1</strong>").replace(/(^|[^\w])__([^\n]+?)__(?!\w)/g,"$1<strong>$2</strong>")
  .replace(/(^|[^\w*])\*([^\s*][^*\n]*?)\*(?![\w*])/g,"$1<em>$2</em>").replace(/(^|[^\w])_([^\s_][^_\n]*?)_(?!\w)/g,"$1<em>$2</em>")
  .replace(/\*+/g,"").replace(/(^|\s)_{2,}/g,"$1");
}
function somOpmaak(html){
 var uit=[],al=[],lijst=null;
 function p(){if(al.length){uit.push("<p>"+al.join("<br>")+"</p>");al=[];}}
 function l(){if(lijst){uit.push("<"+lijst.s+">"+lijst.r.join("")+"</"+lijst.s+">");lijst=null;}}
 function item(s,r){p();if(lijst&&lijst.s!==s)l();if(!lijst)lijst={s:s,r:[]};lijst.r.push(r);}
 String(html||"").split("\n").forEach(function(z){
  var m;z=z.replace(/^\s*(&gt;\s?)+/,"");
  if(!z.trim()){p();return;}
  if(/^\s*([-*_]\s*){3,}$/.test(z)||/^[\s|:-]*\|[\s|:-]*$/.test(z)||/^\s*([-*•–]|#{1,6})\s*$/.test(z))return;
  if((m=z.match(/^\s*[-*•–]\s+(.*)$/)))return item("ul","<li>"+somRegel(m[1])+"</li>");
  if((m=z.match(/^\s*(\d{1,2})[.)]\s+(.*)$/)))return item("ol",'<li value="'+m[1]+'">'+somRegel(m[2])+"</li>");
  l();
  if((m=z.match(/^\s*#{1,6}\s+(.*)$/))){p();uit.push("<p><strong>"+somRegel(m[1]).replace(/<\/?strong>/g,"")+"</strong></p>");return;}
  if(/^\s*\|.*\|\s*$/.test(z))z=z.trim().replace(/^\||\|$/g,"").split("|").map(function(c){return c.trim();}).join(" · ");
  al.push(somRegel(z));
 });
 p();l();return uit.join("");
}
function somCat(id){id=String(id);return (typeof CAT!=="undefined"&&CAT.find(function(p){return String(p.id)===id;}))||null;}
/* Computer: naar het einde. Telefoon: de laatste vraag bovenaan, zodat het antwoord vanaf het begin te lezen is;
   scrolt de klant zelf, dan blijft het beeld staan tot de volgende vraag. */
function somScroll(){
 var b=document.getElementById("somB");if(!b)return;
 if(!somMob()){b.scrollTop=b.scrollHeight;return;}
 var v=b.querySelectorAll(".msg.me");v=v[v.length-1];
 if(v&&!SOM.zelf)b.scrollTop+=v.getBoundingClientRect().top-b.getBoundingClientRect().top-10;
}

/* Telefoon: het venster is schermvullend (opmaak in index.html, zelfde schermregel). Openen is een stap in de
   geschiedenis, zodat de terugknop van de telefoon het venster sluit en niet de site verlaat. Wie vanuit het
   gesprek naar een fles gaat en teruggaat, komt weer in het gesprek uit. */
var SOM_MOB=window.matchMedia("(max-width:700px),(max-height:500px) and (pointer:coarse)");
function somMob(){return SOM_MOB.matches;}
function somStap(){return !!(history.state&&history.state.wssom);}
function somVol(){document.documentElement.classList.toggle("somvol",somMob()&&document.getElementById("som").classList.contains("show"));}
function somOpen(){
 var s=document.getElementById("som");if(s.classList.contains("show"))return;
 s.classList.add("show");somVol();
 if(!somMob())return;
 if(!somStap())history.pushState({wssom:1},"",location.href);
 somScroll();document.getElementById("somTerug").focus({preventScroll:true});
}
function somDicht(){document.getElementById("som").classList.remove("show");somVol();}
/* Terug naar de winkel: vanuit het venster naar de plek waar de klant was, vanaf #/sommelier naar de vorige
   pagina of de homepage. Testers zonder winkel (WSGAST) kunnen hier een andere code invullen. */
function somWeg(){
 if(window.WSGAST){passWissel();return;}
 if(document.body.classList.contains("sompag")){go(SOM.vorig||"#/");return;}
 if(somStap())history.back();else somDicht();
}
window.addEventListener("popstate",function(){
 if(document.body.classList.contains("sompag")||location.hash==="#/sommelier")return;
 if(somStap()&&somMob())somOpen();else if(somMob())somDicht();
});
document.addEventListener("DOMContentLoaded",function(){
 if(somStap()&&somMob()&&!document.body.classList.contains("sompag"))somOpen();
 var b=document.getElementById("somB");
 if(b)["touchmove","wheel"].forEach(function(t){b.addEventListener(t,function(){SOM.zelf=true;},{passive:true});});
});
(function(){
 var v=window.visualViewport,d=document.documentElement;
 function meet(){
  somVol();
  if(v&&v.scale>1.01)return; /* ingezoomd: niets verschuiven */
  var h=v?v.height:window.innerHeight;
  if(v){d.style.setProperty("--vvh",Math.round(h)+"px");d.style.setProperty("--vvt",Math.round(v.offsetTop)+"px");}
  d.classList.toggle("somlaag",h<430);d.classList.toggle("somtoets",window.innerHeight-h>120);
 }
 if(v){v.addEventListener("resize",meet);v.addEventListener("scroll",meet);}
 window.addEventListener("resize",meet);meet();
})();
function somOpnieuw(){var sv=document.getElementById("som");if(sv&&sv.classList.contains("priv"))somPrivacy();SOM.gesprek=[];SOM.beeld=[];SOM.teller=0;SOM.bezig=false;
 SOM.sessie=somCode();SOM.pas=null;
 try{sessionStorage.setItem("wssom",SOM.sessie);sessionStorage.removeItem("wssompas");sessionStorage.removeItem("wssomgesprek");}catch(e){}
 var b=document.getElementById("somB");if(b)b.innerHTML='<div class="msg ai">Waar kan ik je mee helpen? Vraag naar een smaak, een budget, een fles die je goed vindt, of iets over whisky zelf.</div>';}

/* Breedte van het venster: de klant sleept de linkerrand, gebruikt de pijltjestoetsen op die rand of
   de knop Breder. De keuze blijft in deze browser bewaard (localStorage, alleen een getal). Op een
   telefoon vult het venster de breedte al en is er niets te verstellen. */
var SOM_BR={min:320,std:410,breed:720,max:1000,nu:410};
function somBrMax(){return Math.max(SOM_BR.min,Math.min(SOM_BR.max,document.documentElement.clientWidth-44));}
function somBreedte(px,bewaar){
 var s=document.getElementById("som");if(!s)return;
 if(!SOM_BR.wens)SOM_BR.wens=px;
 var n=Math.round(Math.max(SOM_BR.min,Math.min(somBrMax(),px)));SOM_BR.nu=n;
 s.style.setProperty("--somb",n+"px");
 var g=document.getElementById("somSleep"),k=document.getElementById("somBr");
 if(g){g.setAttribute("aria-valuemin",SOM_BR.min);g.setAttribute("aria-valuemax",somBrMax());g.setAttribute("aria-valuenow",n);}
 if(k)k.textContent=n>SOM_BR.std+60?"Smaller":"Breder";
 if(bewaar){SOM_BR.wens=n;try{localStorage.setItem("wssombreed",String(n));}catch(e){}}
}
function somBreder(){somBreedte(SOM_BR.nu>SOM_BR.std+60?SOM_BR.std:SOM_BR.breed,true);}
(function(){
 var g=document.getElementById("somSleep");if(!g)return;
 var v=0;try{v=+localStorage.getItem("wssombreed");}catch(e){}
 somBreedte(v>0?v:SOM_BR.std,false);
 var sx=0,sb=0,bezig=false;
 g.addEventListener("pointerdown",function(e){if(e.button)return;bezig=true;sx=e.clientX;sb=SOM_BR.nu;
  try{g.setPointerCapture(e.pointerId);}catch(x){}document.getElementById("som").classList.add("sleept");e.preventDefault();g.focus({preventScroll:true});});
 window.addEventListener("pointermove",function(e){if(bezig)somBreedte(sb+sx-e.clientX,false);});
 function los(){if(!bezig)return;bezig=false;document.getElementById("som").classList.remove("sleept");somBreedte(SOM_BR.nu,true);}
 window.addEventListener("pointerup",los);window.addEventListener("pointercancel",los);
 g.addEventListener("dblclick",function(){somBreedte(SOM_BR.std,true);});
 g.addEventListener("keydown",function(e){var d=e.key==="ArrowLeft"?30:e.key==="ArrowRight"?-30:0;
  if(d)somBreedte(SOM_BR.nu+d,true);else if(e.key==="Home")somBreedte(SOM_BR.min,true);else if(e.key==="End")somBreedte(somBrMax(),true);else return;e.preventDefault();});
 window.addEventListener("resize",function(){somBreedte(SOM_BR.wens||SOM_BR.std,false);});
})();

/* Eigen pagina #/sommelier: een link om te delen met testers. Zelfde gesprek en zelfde venster, maar
   schermvullend en zonder menu. De uitleg klapt dicht zodra de eerste vraag gesteld is. */
function somPagina(aan){
 document.body.classList.toggle("sompag",aan);
 if(!aan)SOM.vorig=location.hash||"#/";
 document.querySelectorAll(".somterugT,.somterug").forEach(function(k){k.textContent=window.WSGAST?"Andere code invullen":"← Terug naar de winkel";});
 if(aan){SOM.viaPagina=true;somDicht();
  var t=document.getElementById("fabT");if(t)t.textContent="Terug naar de sommelier";}
}
function vSommelierPagina(){
 return '<details class="somuit" id="somUit"'+(SOM.gesprek.length?'':' open')+'><summary>Test de whiskysommelier<abbr class="aimerk" title="Dit is een AI-assistent">AI</abbr></summary><ul>'
  +'<li><b>Vraag wat je in een whiskywinkel zou vragen:</b> een smaak, een budget, een cadeau of iets als je favoriete fles. Vraag gerust door, of vraag iets over whisky zelf.</li>'
  +'<li><b>Geef een duim</b> onder elk antwoord. Klopt er iets niet, typ dan in het gesprek wat er fout is.</li>'
  +'<li><b>We lezen de gesprekken terug</b> om de sommelier te verbeteren. Ze blijven 90 dagen bewaard, zonder naam of IP-adres. Typ dus geen persoonlijke gegevens.</li>'
  +'<li><b>Dit is een demo.</b> Is het testbudget van de dag op, dan krijg je een eenvoudiger antwoord. Probeer het dan een dag later nog eens.</li>'
  +(window.WSGAST?'<li>Heb je een code voor de hele demo? <button type="button" class="som-pk" onclick="passWissel()">Andere code invullen</button></li>':'')
  +'</ul></details>';
}

/* Testers met de sommeliercode (WSGAST) zien alleen de sommelier: flessen en bronnen blijven leesbaar,
   maar linken niet door naar de winkel. De sampleprijs blijft staan als tekst. */
function somGast(el){
 if(!window.WSGAST)return;
 el.querySelectorAll('button[onclick^="wmToe"]').forEach(function(b){
  if(/^Sample/.test(b.textContent)){var s=document.createElement("span");s.className="somlab";s.textContent=b.textContent;b.replaceWith(s);}else b.remove();});
 el.querySelectorAll("a").forEach(function(a){a.removeAttribute("href");a.removeAttribute("onclick");});
 el.querySelectorAll("[onclick]").forEach(function(x){if(!/^somDuim/.test(x.getAttribute("onclick"))){x.removeAttribute("onclick");x.style.cursor="default";}});
}

/* Eén antwoord: onderdelen verzamelen en steeds opnieuw tekenen. */
function SomAntwoord(el){this.el=el;this.delen=[];this.status="";this.kaarten={};this.bronnen=[];this.klaar=false;this.log=null;this.sessie=SOM.sessie;}
SomAntwoord.prototype.teken=function(){
 var self=this,bronNr={};
 this.bronnen.forEach(function(b,i){bronNr[b.id]=i+1;});
 var t=this.delen.map(function(d){
  if(d.t==="tekst")return somH(d.d);
  if(d.t==="fles"){var k=self.kaarten[d.id],p=somCat(d.id);var naam=k?k.naam:(p?p.name:"deze fles");
   return '<a class="somfles" href="#/product/'+somH(d.id)+'" onclick="somDicht()">'+somH(naam)+'</a>';}
  if(d.t==="bron"){var n=bronNr[d.id];return n?'<sup class="sombron">'+n+'</sup>':'';}
  return "";}).join("");
 t=somOpmaak(t);
 var h=(this.status&&!this.klaar?'<div class="somstat">'+somH(this.status)+'</div>':'')+'<div class="somtxt">'+t+'</div>';
 var ids=Object.keys(this.kaarten);
 if(this.klaar&&ids.length){
  h+='<div class="somkaarten">'+ids.map(function(id){var k=self.kaarten[id];var p=somCat(id);
   var img=p&&p.img?p.img:(k.img||"");
   return '<div class="somkaart"><a href="#/product/'+somH(id)+'" onclick="somDicht()">'+(img?'<img src="'+somH(img)+'" alt="" loading="lazy">':'')
    +'<span><b>'+somH(k.naam)+'</b><small>'+somH([k.stokerij,k.streek||k.land].filter(Boolean).join(" · "))+'</small></span></a>'
    +'<div class="somkrij">'+(k.van_prijs!=null&&k.prijs!=null?'<s>'+somEur(k.van_prijs)+'</s>':'')+(k.prijs!=null?'<b>'+somEur(k.prijs)+'</b>':'')
    +(k.aanbieding?'<span class="somlab">aanbieding</span>':'')+(k.nieuw?'<span class="somlab nw">nieuw binnen</span>':'')
    +(k.uit_assortiment?'<span class="somniet">nu niet te koop'+(k.laatste_prijs!=null?', laatste prijs '+somEur(k.laatste_prijs):'')+'</span>':k.voorraad?'<span class="somop">op voorraad</span>':'<span class="somniet">niet op voorraad</span>')
    +(k.sample_id?'<button onclick="wmToe(\''+somH(k.sample_id)+'\')">Sample'+(k.sample_prijs!=null?' '+somEur(k.sample_prijs):'')+'</button>':'')
    +(k.voorraad&&p&&!k.uit_assortiment?'<button onclick="wmToe(\''+somH(id)+'\')">In mandje</button>':'')+'</div></div>';}).join("")
   +'<p class="somnoot">Prijs en voorraad volgens de winkel'+(this.bijgewerkt?' ('+somH(this.bijgewerkt)+')':'')+'. De productpagina is leidend.</p></div>';
 }
 if(this.klaar&&this.bronnen.length){
  h+='<div class="sombronnen">Bronnen: '+this.bronnen.map(function(b,i){var lab=(i+1)+'. '+somH(b.titel)+(b.kop?' — '+somH(b.kop):'');
   return b.gids?'<a href="'+somH(b.gids)+'" onclick="somDicht()">'+lab+'</a>':'<span>'+lab+'</span>';}).join(" · ")+'</div>';
 }
 if(this.klaar&&this.log){
  h+='<div class="somduim" data-log="'+this.log+'">Was dit nuttig? <button onclick="somDuim(this,1)" aria-label="Ja">👍</button><button onclick="somDuim(this,-1)" aria-label="Nee">👎</button></div>';
 }
 this.el.innerHTML=h;somGast(this.el);somScroll();
};
/* Tekst voor het geheugen van het gesprek: flessen met naam en id, zodat een vervolgvraag ernaar kan verwijzen. */
SomAntwoord.prototype.platteTekst=function(){var self=this;return this.delen.map(function(d){
 if(d.t==="tekst")return d.d.replace(/\*\*/g,"");if(d.t==="fles"){var k=self.kaarten[d.id];return (k?k.naam:"fles")+" (fles "+d.id+")";}return "";}).join("").trim();};

function ask(preset){
 var inp=document.getElementById("somQ");var q=String(preset||inp.value||"").trim();if(!q||SOM.bezig)return;inp.value="";
 q=q.slice(0,600);
 var uitleg=document.getElementById("somUit");if(uitleg)uitleg.open=false;
 var b=document.getElementById("somB");
 b.insertAdjacentHTML("beforeend",'<div class="msg me">'+somH(q)+'</div>');
 var div=document.createElement("div");div.className="msg ai";b.appendChild(div);somScroll();
 var a=new SomAntwoord(div);a.status="Even nadenken…";a.teken();
 SOM.gesprek.push({rol:"klant",tekst:q});
 SOM.bezig=true;SOM.zelf=false;somScroll();
 var los=function(){if(a.sessie===SOM.sessie)SOM.bezig=false;};
 somVraag(a,q).then(los,los);
}
function somTerug(a,q,melding){
 if(a.sessie!==SOM.sessie)return; /* intussen op Opnieuw geklikt */
 a.klaar=true;a.status="";
 var html=typeof somLokaal==="function"?somLokaal(q):"Ik kan je nu even niet helpen.";
 a.el.innerHTML=(melding?'<div class="somstat">'+somH(melding)+'</div>':'')+html;somGast(a.el);
 SOM.gesprek.push({rol:"sommelier",tekst:a.el.textContent.slice(0,1500)});
 SOM.beeld.push({vraag:q,plat:a.el.textContent.slice(0,1500)});somBewaar();somScroll();
}
async function somVraag(a,q){
 var body={sessie:SOM.sessie,gesprek:SOM.gesprek.slice(-24),pas:SOM.pas};
 if(SOM_TURNSTILE&&!SOM.pas&&typeof turnstile!=="undefined"){try{body.turnstile=await somBotcheck();}catch(e){}}
 var r;
 try{r=await fetch(SOM_FUNCTIE,{method:"POST",headers:{"Content-Type":"application/json","apikey":SOM_SLEUTEL,"Authorization":"Bearer "+SOM_SLEUTEL},body:JSON.stringify(body)});}
 catch(e){return somTerug(a,q);}
 if(a.sessie!==SOM.sessie)return;
 var type=r.headers.get("Content-Type")||"";
 if(type.indexOf("ndjson")<0){
  var j=await r.json().catch(function(){return{};});
  if(j.botcheck){SOM.pas=null;return somTerug(a,q,"De sommelier kon niet controleren of je een mens bent. Hieronder het eenvoudige advies.");}
  if(j.melding){a.klaar=true;a.status="";a.delen=[{t:"tekst",d:j.melding}];a.teken();SOM.gesprek.pop();return;}
  return somTerug(a,q);
 }
 var lezer=r.body.getReader(),dec=new TextDecoder(),rest="",fout=false;
 while(true){
  var s=await lezer.read();
  if(a.sessie!==SOM.sessie){lezer.cancel().catch(function(){});return;}
  if(s.done)break;
  rest+=dec.decode(s.value,{stream:true});
  var regels=rest.split("\n");rest=regels.pop();
  regels.forEach(function(l){if(!l.trim())return;var e;try{e=JSON.parse(l);}catch(x){return;}
   if(e.t==="status"){a.status=e.s;}
   else if(e.t==="tekst"){a.status="";var l2=a.delen[a.delen.length-1];if(l2&&l2.t==="tekst")l2.d+=e.d;else a.delen.push({t:"tekst",d:e.d});}
   else if(e.t==="fles"||e.t==="bron"){a.delen.push(e);}
   else if(e.t==="wis"){a.delen=[];}
   else if(e.t==="fout"){fout=true;}
   else if(e.t==="klaar"){
    (e.kaarten||[]).forEach(function(k){a.kaarten[k.id]=k;});
    a.bronnen=e.bronnen||[];a.log=e.log_id;a.klaar=true;
    var t=(e.kaarten||[]).map(function(k){return k.bijgewerkt;}).filter(Boolean).sort().pop();
    if(t){try{a.bijgewerkt=new Date(t).toLocaleString("nl-NL",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"});}catch(x){}}
    if(e.pas){SOM.pas=e.pas;try{sessionStorage.setItem("wssompas",e.pas);}catch(x){}}
   }
   a.teken();});
 }
 if(fout&&!a.platteTekst())return somTerug(a,q);
 a.klaar=true;a.status="";a.teken();
 SOM.gesprek.push({rol:"sommelier",tekst:a.platteTekst().slice(0,3000)||"(geen antwoord)"});
 SOM.beeld.push({vraag:q,delen:a.delen,kaarten:a.kaarten,bronnen:a.bronnen,log:a.log,bijgewerkt:a.bijgewerkt});somBewaar();
}
function somBotcheck(){return new Promise(function(ok,nee){
 var h=document.getElementById("somTs");if(!h){h=document.createElement("div");h.id="somTs";h.style.cssText="position:fixed;bottom:0;right:0;opacity:.01";document.body.appendChild(h);}
 turnstile.render(h,{sitekey:SOM_TURNSTILE,size:"invisible",callback:ok,"error-callback":nee});});}
function somDuim(btn,w){
 var d=btn.parentNode,id=+d.getAttribute("data-log");if(!id)return;
 SOM.beeld.forEach(function(x){if(x.log===id)x.duim=w;});somBewaar();
 d.innerHTML=w>0?"Dank je.":"Dank je, we kijken ernaar.";
 fetch(SOM_FUNCTIE,{method:"POST",headers:{"Content-Type":"application/json","apikey":SOM_SLEUTEL,"Authorization":"Bearer "+SOM_SLEUTEL},
  body:JSON.stringify({sessie:SOM.sessie,duim:{log_id:id,waarde:w}})}).catch(function(){});
}

/* ======================= Beheer: blad Sommelier ======================= */
/* Gouden set: klantvragen waarvoor Jack zijn eigen top 3 geeft. De meting legt de sommelier ernaast
   (tools/sommelier/meet.mjs). Voorstel van John; Jack mag vragen vervangen door echte vragen uit de winkel. */
var SOM_GOUD=[
 "Ik drink graag Lagavulin 16, maar zoek iets vergelijkbaars onder de 60 euro.",
 "Wat is een goede eerste single malt voor iemand die nog nooit whisky dronk?",
 "Ik zoek een cadeau voor mijn vader, hij houdt van zoete sherry-whisky, budget 80 euro.",
 "Een rokerige whisky die niet te medicinaal is, rond de 50 euro.",
 "Welke Japanse whisky raden jullie aan onder de 100 euro?",
 "Iets fruitigs en lichts voor op een zomeravond.",
 "Ik vond Glendronach 12 heerlijk. Wat moet ik daarna proberen?",
 "Een stevige cask strength met sherry, mag tot 120 euro.",
 "Welke bourbon is goed om mee te beginnen?",
 "Ik zoek een Ierse whiskey die anders is dan Jameson.",
 "Wat is een mooie Speyside onder de 45 euro?",
 "Een whisky met veel kruidigheid, rye of iets in die richting.",
 "Kan ik eerst een sample proberen van een rokerige Islay?",
 "Welke Nederlandse whisky hebben jullie en wat is aan te raden?",
 "Een oude whisky, 18 jaar of ouder, voor een jubileum, budget 200 euro.",
 "Ik hou van port- of wijnvat-afwerkingen. Wat is een goede keuze?",
 "Iets van een onafhankelijke bottelaar dat de moeite waard is onder de 90 euro.",
 "Ik zoek een zachte blend voor in een cocktail.",
 "Wat lijkt op Talisker 10 maar dan iets zachter?",
 "Een verrassende whisky uit een land dat je niet verwacht."
];
var SOMB={stand:null,dagen:null,log:null,goud:null,bron:[],bezig:false,fout:"",voor:null,filter:"alles",open:null};
function somBLaad(){
 if(SOMB.bezig||!WS.sb||!WS.gebruiker)return;SOMB.bezig=true;SOMB.fout="";SOMB.voor=WS.gebruiker.id;
 Promise.all([
  WS.sb.from("ws_sommelier_stand").select("*").eq("id",1).maybeSingle(),
  WS.sb.from("ws_sommelier_kosten_dag").select("*").order("dag",{ascending:false}).limit(14),
  WS.sb.from("ws_sommelier_log").select("id,gemaakt,sessie,beurt,vraag,antwoord,flessen,stukken,model,kosten_eur,eerste_ms,duur_ms,verwijderd,duim,terugval,fout").order("gemaakt",{ascending:false}).limit(300),
  WS.sb.from("ws_sommelier_goud").select("*"),
  WS.sb.from("ws_sommelier_bron").select("*")
 ]).then(function(r){
  SOMB.bezig=false;
  if(r.some(function(x){return x.error;})){SOMB.fout="De gegevens van de sommelier konden niet worden geladen (is supabase/ws_sommelier.sql al uitgevoerd?).";console.warn(r);}
  SOMB.stand=r[0].data;SOMB.dagen=r[1].data||[];SOMB.log=r[2].data||[];
  SOMB.goud={};(r[3].data||[]).forEach(function(g){SOMB.goud[g.vraag_id]=g;});
  SOMB.bron=r[4].data||[];
  wsHerteken();
 });
}
function somBTekst(t){return somOpmaak(somH(t||"").replace(/\[\[fles:(\d+)\]\]/g,function(m,id){var p=somCat(id);return '<a href="#/product/'+id+'">'+somH(p?p.name:"fles "+id)+'</a>';}).replace(/\[\[bron:(k\d+)\]\]/g,'<sup>$1</sup>'));}
/* Losse logregels naar hele gesprekken, nieuwste bovenaan. Oudere gesprekken konden één code delen
   (Opnieuw of verversen hield de code); daar begint een nieuw gesprek waar de beurt terugspringt. */
function somBGesprekken(log){
 var per={},uit=[];
 log.slice().sort(function(a,b){return a.id-b.id;}).forEach(function(l){
  var g=per[l.sessie],v=g&&g.regels[g.regels.length-1];
  if(!g||l.beurt===1||l.beurt<v.beurt){g=per[l.sessie]={id:l.id,regels:[],kosten:0,op:0,neer:0};uit.push(g);}
  g.regels.push(l);g.kosten+=Number(l.kosten_eur||0);
  if(l.duim===1)g.op++;if(l.duim===-1)g.neer++;
 });
 return uit.sort(function(a,b){return b.id-a.id;});
}
function somBTijd(t){return somH(new Date(t).toLocaleString("nl-NL",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}));}
function vAdminSommelier(){
 var kop='<h3 style="font-size:20px;margin-bottom:6px">Sommelier</h3>'
  +'<p style="font-size:12.5px;color:var(--muted);margin-bottom:14px;max-width:76ch">De AI-sommelier adviseert uit de hele catalogus en beantwoordt vragen uit de kennisbank, met bron. Hier zie je wat klanten vragen en wat hij antwoordt, wat het kost, en zet je hem aan of uit. Gesprekken worden 90 dagen bewaard, zonder IP-adres.</p>';
 if(typeof WS==="undefined")return kop+'<p>De opslag kon niet worden geladen.</p>';
 if(!WS.gebruiker)return kop+wsLoginBlok("de sommelier te beheren");
 if(WS.rol==="marketing")return kop+'<p style="color:var(--muted)">Dit account kan de sommelier niet beheren.</p>';
 if(SOMB.voor!==WS.gebruiker.id)SOMB.stand=null;
 if(SOMB.stand===null&&!SOMB.fout){somBLaad();return kop+'<p style="color:var(--muted)">Laden…</p>';}
 if(SOMB.fout)return kop+'<p class="wsfout">'+somH(SOMB.fout)+'</p>';
 var st=SOMB.stand||{},beheer=WS.rol==="beheer";
 var vandaag=(SOMB.dagen[0]||{}),maand=SOMB.dagen.reduce(function(s,d){return String(d.dag).slice(0,7)===new Date().toISOString().slice(0,7)?s+Number(d.kosten_eur||0):s;},0);
 var h=kop+'<div class="sombst">'
  +'<div><b>'+(st.aan?'Aan':'Uit')+'</b><small>'+(st.aan?'Klanten praten met de AI-sommelier.':'Klanten krijgen het eenvoudige advies in de browser.')+'</small>'
  +(beheer?'<button class="btn '+(st.aan?'btn-g':'btn-a')+' btn-s" onclick="somBZet({aan:'+(!st.aan)+'})">'+(st.aan?'Zet uit':'Zet aan')+'</button>':'')+'</div>'
  +'<div><b>'+somEur(Number(vandaag.dag===new Date().toISOString().slice(0,10)?vandaag.kosten_eur:0)||0)+'</b><small>vandaag, plafond '+somEur(st.dagplafond_eur||0)+'</small>'
  +(beheer?'<button class="btn btn-g btn-s" onclick="somBPlafond(\'dagplafond_eur\')">Wijzig</button>':'')+'</div>'
  +'<div><b>'+somEur(maand)+'</b><small>deze maand, plafond '+somEur(st.maandplafond_eur||0)+'</small>'
  +(beheer?'<button class="btn btn-g btn-s" onclick="somBPlafond(\'maandplafond_eur\')">Wijzig</button>':'')+'</div>'
  +'<div><b>'+(st.max_vragen_uur||"–")+' / '+(st.max_vragen_dag||"–")+'</b><small>vragen per bezoeker per uur / dag</small></div></div>';
 /* Hoe actueel is wat de sommelier weet? */
 var BRONNAAM={lightspeed:["Prijs, voorraad, aanbiedingen","altijd live; nieuwe flessen en assortiment elke nacht na de sync"],oordelen:["Jouw oordelen","direct na elk oordeel in Beoordelen"],catalogus:["Catalogus en smaakprofielen","bij elke catalogusronde"],kennisbank:["Kennisbank en gidsen","na werk in de kennisbank"]};
 h+='<h4 class="sombh">Wat de sommelier weet, en van wanneer</h4><table class="sombt"><tr><th>Onderdeel</th><th>Bijgewerkt</th><th>Hoe</th><th></th></tr>'
  +["lightspeed","oordelen","catalogus","kennisbank"].map(function(k){var b=SOMB.bron.find(function(x){return x.onderdeel===k;})||{};
   var oud=b.bijgewerkt&&(Date.now()-Date.parse(b.bijgewerkt))>(k==="lightspeed"?2:k==="kennisbank"?30:60)*864e5;
   return '<tr><td>'+BRONNAAM[k][0]+'</td><td'+(oud?' class="somw"':'')+'>'+(b.bijgewerkt?somH(new Date(b.bijgewerkt).toLocaleString("nl-NL",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})):"–")+'</td><td style="color:var(--muted)">'+BRONNAAM[k][1]+'</td><td style="color:var(--muted)">'+somH(b.toelichting||(b.aantal!=null?b.aantal+" stuks":""))+'</td></tr>';}).join("")+'</table>';
 h+='<h4 class="sombh">Per dag</h4><table class="sombt"><tr><th>Dag</th><th>Vragen</th><th>Kosten</th><th>👍</th><th>👎</th><th>Terugval</th><th>Eerste tekst (mediaan)</th></tr>'
  +(SOMB.dagen.length?SOMB.dagen.map(function(d){return '<tr><td>'+somH(d.dag)+'</td><td>'+d.vragen+'</td><td>'+somEur(d.kosten_eur||0)+'</td><td>'+d.duim_op+'</td><td>'+d.duim_neer+'</td><td>'+d.terugval+'</td><td>'+(d.eerste_ms_mediaan!=null?(d.eerste_ms_mediaan/1000).toFixed(1)+' s':'–')+'</td></tr>';}).join(""):'<tr><td colspan="7" style="color:var(--muted)">Nog geen gesprekken.</td></tr>')+'</table>';
 var log=somBGesprekken(SOMB.log.filter(function(l){return SOMB.filter==="proef"?/^proef-/.test(l.sessie):!/^proef-/.test(l.sessie);}))
  .filter(function(g){return SOMB.filter!=="neer"||g.neer;});
 h+='<h4 class="sombh">Gesprekken</h4><p style="font-size:12.5px;color:var(--muted);max-width:76ch;margin-bottom:10px">Elke regel is één gesprek, met de eerste vraag. Klik erop om alle vragen en antwoorden op volgorde te lezen.</p>'
  +'<div class="bfilters">'+[["alles","Klanten"],["neer","Duim omlaag"],["proef","Metingen"]].map(function(f){return '<button class="bfil'+(SOMB.filter===f[0]?" aan":"")+'" onclick="SOMB.filter=\''+f[0]+'\';render()">'+f[1]+'</button>';}).join("")+'</div>'
  +(log.length?log.slice(0,40).map(function(g){var open=SOMB.open===g.id,n=g.regels.length;
   return '<div class="somblog'+(open?' open':'')+'"><div class="sombv" onclick="SOMB.open='+(open?'null':g.id)+';render()"><span>'+somBTijd(g.regels[0].gemaakt)+'</span><b>'+somH(g.regels[0].vraag)+'</b>'
    +'<i class="sombn">'+n+(n===1?' vraag':' vragen')+'</i>'+(g.op?'<i>👍'+(g.op>1?' '+g.op:'')+'</i>':'')+(g.neer?'<i>👎'+(g.neer>1?' '+g.neer:'')+'</i>':'')+'</div>'
    +(open?(g.regels[0].beurt>1?'<div class="somba"><small>Het begin van dit gesprek is niet geladen.</small></div>':'')
     +g.regels.map(function(l){return '<div class="somba"><p class="sombq"><b>'+somH(l.vraag)+'</b></p>'+somBTekst(l.antwoord)
      +'<small>'+somBTijd(l.gemaakt)+(l.duim===1?' · 👍':l.duim===-1?' · 👎':'')+' · '+somH(l.model||"")+' · '+somEur(l.kosten_eur||0)+(l.duur_ms?' · '+(l.duur_ms/1000).toFixed(1)+' s':'')
      +(l.terugval?' · <span class="somw">terugval</span>':'')+(l.verwijderd?' · <span class="somw">'+l.verwijderd+' geschrapt</span>':'')+(l.fout?' · '+somH(l.fout):'')+'</small></div>';}).join("")
     +(n>1?'<div class="somba"><small>Heel het gesprek: '+somEur(g.kosten)+'</small></div>':''):'')+'</div>';}).join(""):'<p style="color:var(--muted)">Geen gesprekken in deze lijst.</p>');
 h+='<h4 class="sombh">Gouden set — jouw top 3</h4><p style="font-size:12.5px;color:var(--muted);max-width:76ch;margin-bottom:10px">Geef bij elke klantvraag de drie flessen die jij zelf zou aanraden. Daarmee meten we of de sommelier goed adviseert. Typ een deel van de naam en kies uit de lijst. Vervang gerust een vraag door een echte vraag uit de winkel (zet die in de toelichting).</p>'
  +'<datalist id="somNamen">'+(typeof CAT!=="undefined"?CAT.filter(function(p){return !p._sample&&/^\d+$/.test(String(p.id));}).slice(0,8000).map(function(p){return '<option value="'+somH(p.name)+' #'+p.id+'">';}).join(""):"")+'</datalist>'
  +SOM_GOUD.map(function(v,i){var id="goud-"+(i+1),g=SOMB.goud[id]||{};var t=g.top3||[];
   return '<div class="sombg" id="sg-'+id+'"><b>'+(i+1)+'. '+somH(v)+'</b><div>'
    +[0,1,2].map(function(k){var p=t[k]?somCat(t[k]):null;return '<input list="somNamen" placeholder="Fles '+(k+1)+'" value="'+(t[k]?somH((p?p.name:"fles")+" #"+t[k]):"")+'">';}).join("")
    +'<input class="sombtl" placeholder="Toelichting (optioneel)" value="'+somH(g.toelichting||"")+'"><button class="btn btn-a btn-s" onclick="somBGoud(\''+id+'\')">Bewaar</button>'
    +(g.op?'<small>Bewaard '+somH(new Date(g.op).toLocaleDateString("nl-NL"))+'</small>':'')+'</div></div>';}).join("");
 return h;
}
function somBZet(w){
 if(!WS.sb)return;w.bijgewerkt_door=WS.gebruiker.id;w.bijgewerkt_op=new Date().toISOString();
 WS.sb.from("ws_sommelier_stand").update(w).eq("id",1).select().then(function(r){
  if(r.error||!r.data||!r.data.length){toast("Opslaan lukte niet (alleen beheer mag dit)");return;}
  SOMB.stand=r.data[0];toast("Opgeslagen");render();});
}
function somBPlafond(k){
 var huidig=SOMB.stand&&SOMB.stand[k];var v=prompt("Nieuw plafond in euro's:",huidig);if(v==null)return;
 v=parseFloat(String(v).replace(",","."));if(!isFinite(v)||v<0){toast("Geen geldig bedrag");return;}
 var w={};w[k]=v;somBZet(w);
}
function somBGoud(id){
 var d=document.getElementById("sg-"+id);if(!d)return;var ins=d.querySelectorAll("input");
 var top=[];for(var i=0;i<3;i++){var m=/#(\d+)\s*$/.exec(ins[i].value||"");if(m)top.push(+m[1]);else if(ins[i].value.trim()){toast("Kies fles "+(i+1)+" uit de lijst");return;}}
 if(!top.length){toast("Kies minstens één fles");return;}
 var rij={vraag_id:id,top3:top,toelichting:ins[3].value.trim().slice(0,1000)||null,door:WS.gebruiker.id,op:new Date().toISOString()};
 WS.sb.from("ws_sommelier_goud").upsert(rij).select().then(function(r){
  if(r.error){toast("Opslaan lukte niet");console.warn(r.error);return;}
  SOMB.goud[id]=r.data&&r.data[0]||rij;toast("Opgeslagen");render();});
}
