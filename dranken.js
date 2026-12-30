/* Drankomgevingen binnen één winkel (proef, fase 3 punt 15-17 van de vindbaarheidsopdracht).
   Besluit John 18-12-2026: rum eerst, als proef in de demo. Eén winkelmandje en één zoekfunctie.
   Een nieuwe drank = één instelling in DRANKEN hieronder, zonder nieuwe code.

   De flessen komen pas bij het openen van een drankpagina (of bij een zoekopdracht) uit de openbare
   functie ws-dranken: naam, merk, prijs, foto, inhoud en productadres. Geen voorraadaantallen,
   inkoop of marge. Stijl, land en leeftijd staan niet in Lightspeed; die leidt deze laag af uit naam
   en merk volgens de regels per drank. Is de stijl afgeleid uit een producent in plaats van uit een
   woord op het etiket, dan toont de kaart "stijl automatisch bepaald".

   Instelling per drank:
   slug         deel van het adres: #/dranken/<slug>
   naam         kop en knoppen
   kleur        accentkleur van de kop (huisstijl De Druiventuin blijft paars en goud)
   intro        korte inleiding onder de kop
   zichtbaar    false = niet in de zoekfunctie en niet in de Druiventuin, wel bereikbaar via het adres
   categorieIds Lightspeed-categorie(ën); ws-dranken geeft alleen deze categorieën vrij
   filters      welke filters de pagina toont: stijl, land, leeftijd, prijs
   stijlen      [{id, naam, etiket: woorden op het etiket (zeker), producent: namen (gok)}], laatste = rest
   landen       [[land, regel]], eerste treffer telt
   brug         {titel, tekst, cask} whisky's uit de catalogus met dat vat; null = geen brugblok */
var DRANKEN=[
 {slug:"rum",naam:"Rum",kleur:"#8a3b12",zichtbaar:true,categorieIds:[1038383],
  intro:"Van de zware, fruitige rums uit Jamaica tot de grassige rhum agricole uit Martinique: dezelfde winkel, dezelfde mand, dezelfde zorg als bij onze whisky. Filter op stijl, land, leeftijd en prijs.",
  filters:["stijl","land","leeftijd","prijs"],
  stijlen:[
   {id:"spiced",naam:"Spiced",etiket:/\b(spiced|spice[ds]?|kruiden)\b/i,producent:/\b(kraken|sailor jerry|captain morgan original)\b/i},
   {id:"agricole",naam:"Rhum agricole",etiket:/\bagricole\b/i,producent:/\b(clement|clément|rhum j\.?m|j\.m|neisson|depaz|trois rivi[eè]res|la favorite|saint james|st\.? james|damoiseau|bielle|longueteau|h\.?s\.?e\.?|dillon|karukera|reimonenq|bologne|montebello|p[eè]re labat|la mauny|clairin|savanna)\b/i},
   {id:"jamaica",naam:"Jamaica",etiket:/\bjamaica(n)?\b/i,producent:/\b(appleton|hampden|worthy park|long pond|clarendon|monymusk|new yarmouth|myers'?s?|wray|smith ?& ?cross|blackwell|xaymaca)\b/i},
   {id:"demerara",naam:"Demerara / Guyana",etiket:/\b(demerara|guyana)\b/i,producent:/\b(el dorado|diamond|port mourant|enmore|versailles|uitvlugt|skeldon|albion|blairmont|lbi)\b/i},
   {id:"wit",naam:"Wit / licht",etiket:/\b(white|blanco|blanc|silver|plata|wit|light|carta blanca|blanca)\b/i,producent:null},
   {id:"overig",naam:"Overig",etiket:null,producent:null}],
  landen:[
   ["Jamaica",/jamaica|appleton|hampden|worthy park|long pond|clarendon|monymusk|new yarmouth|myers|wray|smith ?& ?cross|blackwell/i],
   ["Guyana",/guyana|demerara|el dorado|port mourant|enmore|versailles|uitvlugt|diamond distillery/i],
   ["Barbados",/barbados|mount gay|foursquare|doorly|r\.?l\.? seale|st\.? nicholas abbey|west indies rum/i],
   ["Trinidad",/trinidad|angostura|caroni/i],
   ["Martinique",/martinique|clement|clément|rhum j\.?m|neisson|depaz|trois rivi|la favorite|saint james|h\.?s\.?e\.?\b|la mauny|dillon/i],
   ["Guadeloupe",/guadeloupe|damoiseau|bielle|longueteau|karukera|reimonenq|bologne|montebello|labat|marie[- ]galante/i],
   ["Cuba",/cuba|havana club|santiago de cuba|varadero/i],
   ["Dominicaanse Republiek",/dominican|dominicaanse|brugal|barcel[oó]|matusalem|atlantico|oliver ?& ?oliver/i],
   ["Venezuela",/venezuela|diplom[aá]tico|santa teresa|pampero|carupano/i],
   ["Guatemala",/guatemala|zacapa|botran/i],
   ["Nicaragua",/nicaragua|flor de ca/i],
   ["Panama",/panama|abuelo|panamonte/i],
   ["Colombia",/colombia|dictador|parce\b/i],
   ["Filipijnen",/philippin|filipijn|don papa|tanduay/i],
   ["Mauritius",/mauritius|maurice|chamarel|new grove|lazy dodo/i],
   ["Réunion",/r[ée]union|savanna|isautier|rivi[eè]re du mat/i],
   ["Haïti",/ha[iï]ti|clairin|barbancourt/i],
   ["Puerto Rico",/puerto rico|bacard[ií]|don q\b/i],
   ["Australië",/australi|bundaberg/i],
   ["India",/\bindia|old monk|amrut/i],
   ["Fiji",/fiji/i],["Belize",/belize|travellers/i],["Peru",/\bper[uú]\b|cartavio|millonario/i],
   ["Thailand",/thailand|chalong/i],["Japan",/japan|ryoma|kiyomi|nine leaves/i],
   ["Madagascar",/madagascar|dzama/i],["Seychellen",/seychel|takamaka/i],
   ["Saint Lucia",/st\.? lucia|saint lucia|chairman'?s reserve|admiral rodney/i],
   ["Grenada",/grenada|westerhall|rivers royale/i],["Antigua",/antigua|english harbour/i],
   ["Bermuda",/bermuda|gosling/i],["Costa Rica",/costa rica|centenario/i],["Paraguay",/paraguay/i],
   ["Mexico",/mexic/i],["Nederland",/nederland|dutch|holland/i]],
  brug:{titel:"Whisky gerijpt op rumvaten",cask:"Rum",
   tekst:"Rum en whisky ontmoeten elkaar in het vat. Deze whisky's rijpten (deels) op vaten waar eerder rum in zat: vaak tropisch fruit, banaan en bruine suiker in de afdronk."}},
 {slug:"gin",naam:"Gin",kleur:"#2f6f5a",zichtbaar:false,categorieIds:[1038389],
  intro:"Verborgen proef: dezelfde bouwsteen als rum, met alleen een andere instelling. Nog niet zichtbaar voor bezoekers.",
  filters:["stijl","land","prijs"],
  stijlen:[
   {id:"sloe",naam:"Sloe gin",etiket:/\bsloe\b/i,producent:null},
   {id:"london",naam:"London Dry",etiket:/\blondon dry\b/i,producent:/\b(tanqueray|beefeater|gordon'?s|sipsmith)\b/i},
   {id:"oldtom",naam:"Old Tom",etiket:/\bold tom\b/i,producent:null},
   {id:"navy",naam:"Navy strength",etiket:/\bnavy\b/i,producent:null},
   {id:"overig",naam:"Overig",etiket:null,producent:null}],
  landen:[
   ["Nederland",/nederland|dutch|holland|meyendel|nolet|rutte|bobby'?s|loyd'?s/i],
   ["Schotland",/scotland|scottish|hendrick|caorunn|the botanist|isle of harris|edinburgh gin|monkey ?47 ?scot/i],
   ["Engeland",/england|english|london|tanqueray|beefeater|gordon|sipsmith|plymouth|greenall|bombay|berkshire/i],
   ["Duitsland",/germany|duits|monkey 47|ferdinand|siegfried/i],
   ["Spanje",/spain|spaans|gin mare|puerto de indias|xoriguer/i],
   ["Italië",/italy|itali|malfy|amalfi/i],["Japan",/japan|roku|ki no bi|nikka|etsu/i],
   ["België",/belgi|copperhead|buss/i],["Ierland",/ireland|irish|drumshanbo|gunpowder/i]],
  brug:null}
];

var DR={fn:"https://fbtsezpjutzhvjodexpa.supabase.co/functions/v1/ws-dranken",data:{},bezig:{},f:{},css:false,toon:{}};
var DR_LEEFTIJD=["Zonder leeftijd","Tot 7 jaar","8 t/m 14 jaar","15 jaar en ouder"];
var DR_PRIJS=[["Tot € 30",0,30],["€ 30 – 50",30,50],["€ 50 – 100",50,100],["€ 100 en meer",100,1e9]];

function drVan(slug){return DRANKEN.find(function(d){return d.slug===slug;})||null;}
function drE(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];});}
function drEur(n){return "€ "+(+n).toFixed(2).replace(".",",");}

/* Afleiden uit naam en merk volgens de instelling. */
function drVerrijk(d,p){
 var t=p.naam+" "+(p.merk||""),st=null,zeker=false;
 for(var i=0;i<d.stijlen.length&&!st;i++){var s=d.stijlen[i];
  if(s.etiket&&s.etiket.test(p.naam)){st=s;zeker=true;}
  else if(s.producent&&s.producent.test(t)){st=s;}}
 if(!st)st=d.stijlen[d.stijlen.length-1];
 var land="Onbekend";for(var j=0;j<d.landen.length;j++)if(d.landen[j][1].test(t)){land=d.landen[j][0];break;}
 var lm=p.naam.match(/\b(\d{1,2})\s*(?:-?\s*)(?:years?|yrs?|yo|y\.o\.|jaar|años|anos|ans|jahre)\b/i),jr=lm?+lm[1]:null;
 var am=p.naam.match(/(\d{2}(?:[.,]\d{1,2})?)\s*%/),ab=am?am[1].replace(".",",")+"%":"";
 var im=p.naam.match(/(\d+[,.]\d+)\s*(?:ltr|l)\b/i)||p.naam.match(/(\d+)\s*cl\b/i);
 var inh=im?(/cl/i.test(im[0])?im[1]+" cl":Math.round(parseFloat(im[1].replace(",","."))*100)+" cl"):"";
 return {id:p.id,name:p.naam,merk:p.merk||"",price:+p.prijs,was:p.oud?+p.oud:null,img:p.img||"",
  url:(p.url||"").replace("https://www.whiskysite.nl/nl/","").replace(/\.html$/,""),link:p.url||"",
  te_koop:p.te_koop!==false,stijl:st.id,stijlNaam:st.naam,stijlZeker:zeker,stijlRest:st===d.stijlen[d.stijlen.length-1],land:land,jaar:jr,
  leeftijd:jr==null?DR_LEEFTIJD[0]:jr<=7?DR_LEEFTIJD[1]:jr<=14?DR_LEEFTIJD[2]:DR_LEEFTIJD[3],
  abv:ab,inhoud:inh,_drank:d.slug};
}

/* Data ophalen: pas bij het openen, daarna uit het geheugen of de sessie (10 min). */
function drLaad(d){
 if(DR.data[d.slug])return Promise.resolve(DR.data[d.slug]);
 if(DR.bezig[d.slug])return DR.bezig[d.slug];
 var sl="drdata:"+d.slug;
 try{var c=JSON.parse(sessionStorage.getItem(sl)||"null");if(c&&Date.now()-c.t<600000){DR.data[d.slug]=drZet(d,c.j);return Promise.resolve(DR.data[d.slug]);}}catch(e){}
 DR.bezig[d.slug]=Promise.all(d.categorieIds.map(function(id){
  return fetch(DR.fn+"?cat="+id).then(function(r){if(!r.ok)throw new Error("HTTP "+r.status);return r.json();});
 })).then(function(js){
  var j={bron:js.map(function(x){return x.bron;}).join(","),opgehaald:js[0].opgehaald,producten:[].concat.apply([],js.map(function(x){return x.producten||[];}))};
  try{sessionStorage.setItem(sl,JSON.stringify({t:Date.now(),j:j}));}catch(e){}
  DR.data[d.slug]=drZet(d,j);delete DR.bezig[d.slug];return DR.data[d.slug];
 }).catch(function(e){delete DR.bezig[d.slug];throw e;});
 return DR.bezig[d.slug];
}
function drZet(d,j){var gezien={};return {bron:j.bron,opgehaald:j.opgehaald,lijst:j.producten.filter(function(p){if(gezien[p.id])return false;gezien[p.id]=1;return true;}).map(function(p){return drVerrijk(d,p);})};}

/* Eén winkelmandje: rumflessen gaan via de bestaande wmToe in hetzelfde mandje. */
if(typeof wmProd==="function"){var drWmProd=wmProd;wmProd=function(id){
 var p=drWmProd(id);if(p)return p;id=String(id);
 for(var k in DR.data){var x=DR.data[k].lijst.find(function(q){return q.id===id;});if(x)return x;}return null;};}

function drCss(){
 if(DR.css)return;DR.css=true;var s=document.createElement("style");
 s.textContent='.drk{--drp:#600063;--drg:#f1d600;--drm:#600032;font-family:"Barlow",system-ui,sans-serif}'
 +'.drk .drkop{background:linear-gradient(135deg,var(--drp),#3a0040);color:#f3e6f4;padding:38px 0 30px;border-bottom:4px solid var(--drg)}'
 +'.drk .drkop .kick{font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:var(--drg);font-weight:700}'
 +'.drk .drkop h1{font-family:Georgia,serif;color:#fff;font-size:clamp(30px,5vw,48px);margin:8px 0 10px;text-transform:uppercase}'
 +'.drk .drkop p{max-width:640px;font-size:15.5px;line-height:1.55;opacity:.92}'
 +'.drk .drkop .drnoot{display:inline-block;margin-top:12px;font-size:12.5px;background:rgba(255,255,255,.12);border-radius:6px;padding:5px 10px}'
 +'.drk .drverborgen{background:var(--drg);color:#3a0040;font-weight:700;font-size:13px;text-align:center;padding:7px 12px}'
 +'.drk .drfil{display:flex;flex-direction:column;gap:10px;margin:22px 0 14px}'
 +'.drk .drrij{display:flex;flex-wrap:wrap;gap:7px;align-items:center}'
 +'.drk .drrij>b{font-size:12px;text-transform:uppercase;letter-spacing:.08em;color:var(--muted);min-width:70px}'
 +'.drk .drchip{padding:6px 13px;border-radius:20px;font-size:13px;font-weight:600;cursor:pointer;background:var(--card);color:var(--drp);border:1.5px solid #e0d5e3}'
 +'.drk .drchip.on{background:var(--drp);color:#fff;border-color:var(--drp)}'
 +'.drk .drchip small{opacity:.7;font-weight:500;margin-left:4px}'
 +'.drk select,.drk input[type=search]{font:inherit;font-size:13px;padding:7px 11px;border:1.5px solid #e0d5e3;border-radius:20px;background:var(--card);color:var(--text)}'
 +'.drk .drtel{font-size:13px;color:var(--muted);margin-bottom:12px}'
 +'.drk .drgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:16px}'
 +'.drk .drcard{background:var(--card);border:1px solid #e0d5e3;border-radius:10px;overflow:hidden;display:flex;flex-direction:column}'
 +'.drk .drimg{height:180px;display:grid;place-items:center;background:radial-gradient(120% 90% at 50% 0%,#fff,#f4eef5);position:relative}'
 +'.drk .drimg img{max-height:160px;max-width:85%;object-fit:contain}'
 +'.drk .drstijl{position:absolute;top:8px;left:8px;font-size:10px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;background:var(--drp);color:#fff;padding:3px 8px;border-radius:4px}'
 +'.drk .drstijl.gok{background:#fff;color:var(--drp);border:1px dashed var(--drp)}'
 +'.drk .drsale{position:absolute;top:8px;right:8px;font-size:11px;font-weight:800;background:var(--drg);color:#3a0040;padding:3px 7px;border-radius:4px}'
 +'.drk .drbody{padding:12px 13px 14px;display:flex;flex-direction:column;gap:3px;flex:1}'
 +'.drk .drmerk{font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--drp);font-weight:700}'
 +'.drk .drnaam{font-family:Georgia,serif;font-size:15px;color:var(--text);line-height:1.25}'
 +'.drk .drmeta{font-size:12px;color:var(--muted)}.drk .drauto{font-size:11px;color:var(--muted);font-style:italic}'
 +'.drk .drkoop{margin-top:auto;display:flex;align-items:center;justify-content:space-between;gap:8px;padding-top:10px;flex-wrap:wrap}'
 +'.drk .drprijs{font-weight:800;font-size:17px;color:var(--drm);white-space:nowrap}.drk .drprijs s{display:block;font-size:12px;font-weight:600;color:#a99}'
 +'.drk .dradd{background:var(--drp);color:#fff;border:none;border-radius:8px;padding:8px 11px;font-size:12.5px;font-weight:700;cursor:pointer;white-space:nowrap}'
 +'.drk .dradd[disabled]{background:#bbb;cursor:default}'
 +'.drk .drlink{font-size:12px;color:var(--drp);text-decoration:underline}'
 +'.drk .drmeer{display:block;margin:20px auto 0}'
 +'.drk .drbrug{margin:40px 0 10px;background:linear-gradient(120deg,#2b2118,#3a2b1f);border-radius:12px;padding:24px;color:#f3ece2}'
 +'.drk .drbrug .pcard{color:var(--text)}'
 +'.drk .drbrug h2{color:#fff;font-family:Georgia,serif;font-size:22px;margin-bottom:6px}.drk .drbrug p{opacity:.85;font-size:14px;max-width:640px;margin-bottom:16px}'
 +'.drk .drbrug .grid{margin-top:6px}.drk .drbrug a.alles{color:var(--drg);font-weight:700;font-size:14px}'
 +'.drk .drleeg,.drk .drlaad{text-align:center;padding:40px 10px;color:var(--muted)}'
 +'.drzoek{margin:14px 0 0;background:#f7eef8;border:1px solid #e0c9e4;border-radius:12px;padding:12px 16px;font-size:14px;color:#3a0040}'
 +'.drzoek a{color:#600063;font-weight:700}'
 +'.dtdrank{margin:0 0 18px;background:#fff;border:1.5px solid #600063;border-radius:10px;padding:14px 18px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;color:#3a0040}'
 +'.dtdrank b{font-family:Georgia,serif;font-size:18px;color:#600063}.dtdrank button{background:#600063;color:#fff;border:0;border-radius:22px;padding:9px 16px;font-weight:700;cursor:pointer}'
 +'@media(max-width:600px){.drk .drgrid{grid-template-columns:repeat(2,1fr);gap:10px}.drk .drimg{height:140px}.drk .drimg img{max-height:122px}.drk .drrij>b{min-width:100%}.drk .drnaam{font-size:13.5px}.drk .dradd{padding:7px 8px;font-size:11.5px}.drk .drprijs{font-size:15px}}';
 document.head.appendChild(s);
}

/* Pagina #/dranken/<slug>: skelet; drNa vult het na de render. */
function drPagina(rt){
 drCss();var d=drVan(rt.slug);
 if(!d)return '<section><div class="wrap">Deze drank bestaat (nog) niet. <a href="#/" style="color:var(--amber)">Terug</a></div></section>';
 return '<div class="drk">'+(d.zichtbaar?"":'<div class="drverborgen">Verborgen proef — alleen via dit adres bereikbaar, niet zichtbaar voor bezoekers</div>')
 +'<div class="drkop" style="background:linear-gradient(135deg,#600063,'+drE(d.kleur)+')"><div class="wrap"><div class="kick">De Druiventuin · Whiskysite.nl</div><h1>'+drE(d.naam)+'</h1><p>'+drE(d.intro)+'</p>'
 +'<span class="drnoot" id="drNoot">Flessen laden…</span></div></div>'
 +'<section style="padding-top:0"><div class="wrap"><div id="drFil" class="drfil"></div><div id="drTel" class="drtel"></div><div id="drRaster"><div class="drlaad">De flessen worden opgehaald…</div></div>'
 +(d.brug?drBrug(d):"")+'</div></section></div>';
}
function drNa(rt){
 var d=drVan(rt.slug);if(!d)return;
 if(!DR.f[d.slug])DR.f[d.slug]={stijl:"",land:"",leeftijd:"",prijs:"",q:"",sort:"naam"};
 drLaad(d).then(function(){if((location.hash.split("/")[2]||"").split("?")[0]===d.slug)drTeken(d);})
  .catch(function(){var r=document.getElementById("drRaster");if(r)r.innerHTML='<div class="drleeg">De flessen konden niet worden opgehaald. Probeer het later opnieuw.</div>';
   var n=document.getElementById("drNoot");if(n)n.textContent="Niet geladen";});
}
function drFilter(d,sla){
 var f=DR.f[d.slug],q=(f.q||"").trim().toLowerCase(),pr=DR_PRIJS.find(function(x){return x[0]===f.prijs;});
 return DR.data[d.slug].lijst.filter(function(p){
  if(sla!=="stijl"&&f.stijl&&p.stijl!==f.stijl)return false;
  if(sla!=="land"&&f.land&&p.land!==f.land)return false;
  if(sla!=="leeftijd"&&f.leeftijd&&p.leeftijd!==f.leeftijd)return false;
  if(sla!=="prijs"&&pr&&(p.price<pr[1]||p.price>=pr[2]))return false;
  if(q&&q.split(/\s+/).some(function(w){return (p.name+" "+p.merk+" "+p.land+" "+p.stijlNaam).toLowerCase().indexOf(w)<0;}))return false;
  return true;});
}
function drTel(lijst,k){var t={};lijst.forEach(function(p){t[p[k]]=(t[p[k]]||0)+1;});return t;}
function drChips(d,soort,label,waarden,tel){
 var f=DR.f[d.slug];
 return '<div class="drrij"><b>'+label+'</b>'+waarden.filter(function(w){return tel[w[0]]||f[soort]===w[0];}).map(function(w){
  return '<span class="drchip'+(f[soort]===w[0]?" on":"")+'" onclick="drZet1(\''+d.slug+'\',\''+soort+'\',\''+drE(w[0]).replace(/'/g,"\\'")+'\')">'+drE(w[1])+'<small>'+(tel[w[0]]||0)+'</small></span>';}).join("")+'</div>';
}
function drZet1(slug,k,v){var f=DR.f[slug];f[k]=f[k]===v?"":v;DR.toon[slug]=60;drTeken(drVan(slug));}
function drTeken(d){
 var data=DR.data[d.slug],f=DR.f[d.slug],fil=document.getElementById("drFil");if(!fil)return;
 var auto=data.lijst.filter(function(p){return !p.stijlZeker&&!p.stijlRest;}).length;
 document.getElementById("drNoot").textContent=data.lijst.length+" flessen uit de winkel · stijl en land automatisch bepaald"
  +(data.bron.indexOf("naam")>=0?" · voorlopig herkend op productnaam":"");
 var h="";
 if(d.filters.indexOf("stijl")>=0)h+=drChips(d,"stijl","Stijl",d.stijlen.map(function(s){return [s.id,s.naam];}),drTel(drFilter(d,"stijl"),"stijl"));
 if(d.filters.indexOf("leeftijd")>=0)h+=drChips(d,"leeftijd","Leeftijd",DR_LEEFTIJD.map(function(x){return [x,x];}),drTel(drFilter(d,"leeftijd"),"leeftijd"));
 if(d.filters.indexOf("prijs")>=0){var pl=drFilter(d,"prijs"),pt={};DR_PRIJS.forEach(function(x){pt[x[0]]=pl.filter(function(p){return p.price>=x[1]&&p.price<x[2];}).length;});
  h+=drChips(d,"prijs","Prijs",DR_PRIJS.map(function(x){return [x[0],x[0]];}),pt);}
 var lt=drTel(drFilter(d,"land"),"land"),ln=Object.keys(lt).sort(function(a,b){return a==="Onbekend"?1:b==="Onbekend"?-1:a.localeCompare(b);});
 h+='<div class="drrij">'+(d.filters.indexOf("land")>=0?'<b>Land</b><select aria-label="Land" onchange="drZet2(\''+d.slug+'\',\'land\',this.value)"><option value="">Alle landen</option>'
  +ln.map(function(l){return '<option value="'+drE(l)+'"'+(f.land===l?" selected":"")+'>'+drE(l==="Onbekend"?"Land niet bepaald":l)+' ('+lt[l]+')</option>';}).join("")+'</select>':"")
  +'<input type="search" aria-label="Zoek binnen '+drE(d.naam)+'" placeholder="Zoek '+drE(d.naam.toLowerCase())+'…" value="'+drE(f.q)+'" onchange="drZet2(\''+d.slug+'\',\'q\',this.value)">'
  +'<select aria-label="Sorteren" onchange="drZet2(\''+d.slug+'\',\'sort\',this.value)">'+[["naam","Naam A–Z"],["prijsOp","Prijs laag–hoog"],["prijsAf","Prijs hoog–laag"],["oud","Oudste eerst"]].map(function(s){return '<option value="'+s[0]+'"'+(f.sort===s[0]?" selected":"")+'>'+s[1]+'</option>';}).join("")+'</select>'
  +((f.stijl||f.land||f.leeftijd||f.prijs||f.q)?'<span class="drchip" onclick="drWis(\''+d.slug+'\')">Wis filters ×</span>':"")+'</div>';
 fil.innerHTML=h;
 var lijst=drFilter(d,null).slice();
 var so={naam:function(a,b){return a.name.localeCompare(b.name);},prijsOp:function(a,b){return a.price-b.price;},prijsAf:function(a,b){return b.price-a.price;},oud:function(a,b){return (b.jaar||0)-(a.jaar||0);}}[f.sort]||null;
 if(so)lijst.sort(so);
 var n=DR.toon[d.slug]||60;
 document.getElementById("drTel").textContent=lijst.length+(lijst.length===1?" fles":" flessen")+(lijst.length>n?" — eerste "+n+" getoond":"")+" · "+auto+" met automatisch bepaalde stijl";
 document.getElementById("drRaster").innerHTML=lijst.length?'<div class="drgrid">'+lijst.slice(0,n).map(drKaart).join("")+'</div>'
  +(lijst.length>n?'<button class="btn btn-g drmeer" onclick="DR.toon[\''+d.slug+'\']='+(n+60)+';drTeken(drVan(\''+d.slug+'\'))">Toon meer</button>':"")
  :'<div class="drleeg">Geen flessen met deze filters. Haal een filter weg.</div>';
}
function drZet2(slug,k,v){DR.f[slug][k]=v;DR.toon[slug]=60;drTeken(drVan(slug));}
function drWis(slug){DR.f[slug]={stijl:"",land:"",leeftijd:"",prijs:"",q:"",sort:DR.f[slug].sort};drTeken(drVan(slug));}
function drKaart(p){
 return '<article class="drcard"><div class="drimg">'+(p.img?'<img loading="lazy" src="'+drE(p.img)+'" alt="">':"")
 +(p.stijlRest?"":'<span class="drstijl'+(p.stijlZeker?"":" gok")+'" title="'+(p.stijlZeker?"Stijl staat op het etiket":"Stijl automatisch bepaald uit de producent")+'">'+drE(p.stijlNaam)+'</span>')
 +(p.was?'<span class="drsale">-'+Math.round((1-p.price/p.was)*100)+'%</span>':"")+'</div>'
 +'<div class="drbody">'+(p.merk?'<span class="drmerk">'+drE(p.merk)+'</span>':"")+'<div class="drnaam">'+drE(p.name)+'</div>'
 +'<div class="drmeta">'+[p.land!=="Onbekend"?p.land:"",p.jaar?p.jaar+" jaar":"",p.inhoud,p.abv].filter(Boolean).map(drE).join(" · ")+'</div>'
 +(p.stijlZeker||p.stijlRest?"":'<div class="drauto">stijl automatisch bepaald</div>')
 +(p.link?'<a class="drlink" href="'+drE(p.link)+'" target="_blank" rel="noopener">Bekijk op Whiskysite.nl</a>':"")
 +'<div class="drkoop"><div class="drprijs">'+drEur(p.price)+(p.was?'<s>'+drEur(p.was)+'</s>':"")+'</div>'
 +'<button class="dradd" '+(p.te_koop?"":"disabled ")+'onclick="wmToe(\''+p.id+'\')">'+(p.te_koop?"In winkelwagen":"Uitverkocht")+'</button></div></div></article>';
}
/* Brugblok: whisky uit de eigen catalogus die op vaten van deze drank rijpte. */
function drBrug(d){
 if(typeof CAT==="undefined"||typeof card!=="function")return "";
 var w=CAT.filter(function(p){return p.cask===d.brug.cask&&!p._sample&&!p.demo&&p._voorraad!==false;});
 if(!w.length)return "";
 return '<div class="drbrug"><h2>'+drE(d.brug.titel)+'</h2><p>'+drE(d.brug.tekst)+'</p>'
 +'<div class="grid">'+w.slice(0,4).map(function(p){return card(p,null,{compact:true});}).join("")+'</div>'
 +'<p style="margin:14px 0 0"><a class="alles" href="#/collectie?q='+encodeURIComponent(d.brug.cask.toLowerCase())+'">Alle '+w.length+' whisky\'s op '+drE(d.brug.cask.toLowerCase())+'vaten in de collectie →</a></p></div>';
}

/* Eén zoekfunctie: de collectie toont ook treffers in de zichtbare dranken (pas ophalen bij zoeken). */
function drZoekBlok(q){
 q=String(q||"").trim();if(q.length<2)return "";drCss();
 var vis=DRANKEN.filter(function(d){return d.zichtbaar;});if(!vis.length)return "";
 setTimeout(function(){vis.forEach(function(d){drLaad(d).then(function(){
  /* Op woordbegin, zodat "gin" niet in "Original" treft. */
  var w=q.toLowerCase().split(/\s+/).map(function(x){return new RegExp("(^|[^a-z0-9à-ÿ])"+x.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"));}),
   n=DR.data[d.slug].lijst.filter(function(p){var h=(p.name+" "+p.merk+" "+p.land+" "+p.stijlNaam+" "+d.naam).toLowerCase();return w.every(function(x){return x.test(h);});}).length;
  var el=document.getElementById("drZoek-"+d.slug);if(!el)return;
  if(!n){el.style.display="none";return;}
  el.innerHTML='Ook gevonden in <b>'+drE(d.naam)+'</b>: '+n+(n===1?" fles":" flessen")+' voor "'+drE(q)+'". <a href="#/dranken/'+d.slug+'" onclick="drZoekNaar(\''+d.slug+'\',this)" data-q="'+drE(q)+'">Bekijk in de '+drE(d.naam.toLowerCase())+'omgeving →</a>';el.style.display="";
 }).catch(function(){});});},0);
 return vis.map(function(d){return '<div class="drzoek" id="drZoek-'+d.slug+'" style="display:none"></div>';}).join("");
}
function drZoekNaar(slug,a){var f=DR.f[slug]||(DR.f[slug]={stijl:"",land:"",leeftijd:"",prijs:"",q:"",sort:"naam"});
 f.q=a.getAttribute("data-q")||"";var d=drVan(slug),w=f.q.toLowerCase().split(/\s+/);
 /* Alleen de zoekterm meenemen als die iets oplevert op naam/merk/land/stijl (niet de drankterm zelf). */
 if(d&&w.every(function(x){return d.naam.toLowerCase().indexOf(x)>=0;}))f.q="";}

/* De Druiventuin: een ingang naar de zichtbare drankomgevingen, en de categorie Rum leidt daarheen. */
document.addEventListener("DOMContentLoaded",function(){
 var vis=DRANKEN.filter(function(d){return d.zichtbaar;}),shop=document.querySelector("#druiventuin .dtshop .dtwrap");
 if(!vis.length||!shop)return;drCss();
 vis.forEach(function(d){var b=document.createElement("div");b.className="dtdrank";
  b.innerHTML='<div><b>Nieuw: onze '+drE(d.naam.toLowerCase())+'omgeving</b><div style="font-size:13.5px">Alle '+drE(d.naam.toLowerCase())+'s uit de winkel, met filters op stijl, land, leeftijd en prijs. Zelfde mandje als de whisky.</div></div>'
  +'<button type="button">Naar '+drE(d.naam)+' →</button>';
  b.querySelector("button").onclick=function(ev){drNaarDrank(ev,d.slug);};shop.insertBefore(b,shop.firstChild);});
 if(typeof window.dtSetCat==="function"){var oud=window.dtSetCat;window.dtSetCat=function(c){
  var d=vis.find(function(x){return x.naam===c;});if(d)return drNaarDrank(null,d.slug);return oud(c);};}
});
function drNaarDrank(ev,slug){location.hash="#/dranken/"+slug;if(typeof window.dtClose==="function")window.dtClose(ev);}

/* Champagnebellen onder de knop "Andere dranken" (wens John 18-12-2026).
   Een klik op de knop laat bellen opborrelen met de dranken. Een drank met een eigen omgeving
   (zichtbaar in DRANKEN) gaat naar #/dranken/<slug>; de rest opent De Druiventuin op die categorie.
   Wordt gin later zichtbaar, dan gaat de gin-bel vanzelf naar #/dranken/gin.
   CSS en bellen worden pas bij de eerste klik gemaakt: geen extra laadtijd voor de whiskykant. */
var DR_BELLEN=["Rum","Gin","Champagne","Rode wijn","Witte wijn","Cognac","Vodka","Port & Sherry","Likeur"];
function drBelCss(){if(document.getElementById("drBelCss"))return;var s=document.createElement("style");s.id="drBelCss";
 s.textContent=
  '#drBel{position:fixed;inset:0;z-index:1150;background:rgba(40,0,45,.3);-webkit-backdrop-filter:blur(2px);backdrop-filter:blur(2px);opacity:0;transition:opacity .25s}'
 +'#drBel.op{opacity:1}'
 +'#drBel .drbwolk{position:fixed;display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:6px 4px;width:360px;max-width:calc(100vw - 16px);padding:6px 0 2px}'
 +'#drBel .drb{--d:84px;width:var(--d);height:var(--d);border-radius:50%;border:none;cursor:pointer;position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:6px;'
 +'font-family:inherit;font-weight:600;font-size:13px;line-height:1.1;color:#3a0040;'
 +'background:radial-gradient(circle at 32% 28%,rgba(255,255,255,.98) 0 9%,rgba(255,255,255,.55) 15%,rgba(255,250,232,.82) 42%,var(--t,rgba(233,206,140,.7)) 78%,rgba(201,162,74,.95) 100%);'
 +'box-shadow:inset 0 -6px 14px rgba(150,110,30,.28),inset 0 3px 6px rgba(255,255,255,.7),0 6px 18px rgba(96,0,99,.22);'
 +'opacity:0;transform:translateY(70px) scale(.15);animation:drbOp .62s cubic-bezier(.2,1.5,.45,1) forwards,drbZweef 3.2s ease-in-out infinite alternate;animation-delay:var(--w,0s),calc(var(--w,0s) + .62s)}'
 +'#drBel .drb:hover,#drBel .drb:focus-visible{outline:none;box-shadow:inset 0 -6px 14px rgba(150,110,30,.28),inset 0 3px 6px rgba(255,255,255,.7),0 0 0 3px #e8c547,0 8px 22px rgba(96,0,99,.3)}'
 +'#drBel .drb small{display:block;margin-top:3px;font-size:10.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#7a4a00}'
 +'#drBel .drb.groot{--d:112px;font-size:16px}'
 +'#drBel .drb.weg{animation:drbKnap .32s ease-out forwards!important}'
 +'#drBel .drbal{flex-basis:100%;display:flex;justify-content:center;margin-top:6px;opacity:0;animation:drbOp .5s ease-out forwards;animation-delay:.55s}'
 +'#drBel .drbal button{border:none;border-radius:20px;padding:8px 16px;background:#600063;color:#fff;font-family:inherit;font-weight:600;font-size:13px;cursor:pointer;box-shadow:0 4px 14px rgba(96,0,99,.35)}'
 +'#drBel .fz{position:fixed;width:var(--s);height:var(--s);border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff,rgba(232,197,71,.55));opacity:0;animation:drbFz var(--t) ease-out forwards;animation-delay:var(--w)}'
 +'@keyframes drbOp{to{opacity:1;transform:translateY(0) scale(1)}}'
 +'@keyframes drbZweef{from{translate:0 0}to{translate:0 -6px}}'
 +'@keyframes drbKnap{to{opacity:0;transform:scale(1.45)}}'
 +'@keyframes drbFz{0%{opacity:0;transform:translateY(0)}15%{opacity:.9}100%{opacity:0;transform:translateY(var(--h))}}'
 +'@media (prefers-reduced-motion:reduce){#drBel .drb,#drBel .drbal{animation:none;opacity:1;transform:none}#drBel .fz{display:none}}'
 +'@media (max-width:600px){#drBel .drb{--d:76px;font-size:12px}#drBel .drb.groot{--d:100px;font-size:15px}}';
 document.head.appendChild(s);}
function drBelDicht(){var b=document.getElementById("drBel");if(!b)return;b.classList.remove("op");
 var k=document.querySelector(".dt-switch");if(k)k.setAttribute("aria-expanded","false");
 document.removeEventListener("keydown",drBelToets);setTimeout(function(){if(b.parentNode)b.parentNode.removeChild(b);},250);}
function drBelToets(e){if(e.key==="Escape")drBelDicht();}
function drBelOpen(ev){
 if(ev){ev.preventDefault();ev.stopPropagation();}
 if(document.getElementById("drBel")){drBelDicht();return;}
 drBelCss();var knop=ev&&ev.currentTarget||document.querySelector(".dt-switch"),r=knop.getBoundingClientRect();
 var eigen={};DRANKEN.forEach(function(d){if(d.zichtbaar)eigen[d.naam]=d;});
 var w=document.createElement("div");w.id="drBel";w.setAttribute("role","dialog");w.setAttribute("aria-label","Andere dranken");
 var h='<div class="drbwolk" role="menu">';
 DR_BELLEN.forEach(function(n,i){var d=eigen[n];
  h+='<button type="button" role="menuitem" class="drb'+(d?' groot':'')+'" data-n="'+drE(n)+'" style="--w:'+(i*0.06).toFixed(2)+'s;margin-top:'+[0,14,4,18,2,12,6,16,0][i%9]+'px'+(d?';--t:'+d.kleur+'55':'')+'">'
   +drE(n)+(d?'<small>Nieuw</small>':'')+'</button>';});
 h+='<div class="drbal"><button type="button" data-n="">Alles in De Druiventuin →</button></div></div>';
 for(var i=0;i<14;i++){var s=4+Math.round(Math.random()*7);
  h+='<i class="fz" style="--s:'+s+'px;--t:'+(1.1+Math.random()*1.2).toFixed(2)+'s;--w:'+(Math.random()*0.5).toFixed(2)+'s;--h:'+(-60-Math.random()*120).toFixed(0)+'px;left:'+(r.left+r.width/2-30+Math.random()*60).toFixed(0)+'px;top:'+(r.bottom+20+Math.random()*140).toFixed(0)+'px"></i>';}
 w.innerHTML=h;document.body.appendChild(w);
 var wolk=w.querySelector(".drbwolk"),bw=wolk.offsetWidth,links=Math.min(Math.max(8,r.right-bw),innerWidth-bw-8);
 wolk.style.top=(r.bottom+10)+"px";wolk.style.left=links+"px";
 requestAnimationFrame(function(){w.classList.add("op");});
 knop.setAttribute("aria-expanded","true");document.addEventListener("keydown",drBelToets);
 var eerste=w.querySelector(".drb");if(eerste)eerste.focus({preventScroll:true});
 w.addEventListener("click",function(e){var b=e.target.closest("button[data-n]");if(!b){drBelDicht();return;}
  var n=b.getAttribute("data-n"),d=eigen[n];b.classList.add("weg");
  setTimeout(function(){drBelDicht();
   if(d){location.hash="#/dranken/"+d.slug;return;}
   if(typeof window.dtOpen==="function"){window.dtOpen({currentTarget:b});if(n)setTimeout(function(){window.dtSetCat(n);},500);}},240);});
}
document.addEventListener("DOMContentLoaded",function(){var k=document.querySelector(".dt-switch");if(!k)return;
 k.removeAttribute("onclick");k.setAttribute("aria-haspopup","true");k.setAttribute("aria-expanded","false");
 k.title="Onze andere dranken: rum, gin, wijn, champagne en meer";k.addEventListener("click",drBelOpen);});
