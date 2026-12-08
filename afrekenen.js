/* Afrekenen op de eigen site — VOORBEELD (route 2, "headless").
   De klant blijft op de site: gegevens, bezorging, betaalmethode en overzicht in de eigen huisstijl.
   In dit voorbeeld wordt NIETS besteld en NIETS verstuurd: ingevulde gegevens blijven alleen in het
   geheugen van deze pagina (niet in localStorage, niet naar een server). In de echte uitvoering maakt
   een Supabase-functie met de checkout-API van Lightspeed de bestelling aan en gaat de klant alleen
   voor het betalen zelf even naar het scherm van de bank of betaalprovider.
   Verzendtarieven: openbare verzendpagina van whiskysite.nl (2026), per land en aantal flessen. */
var AF={stap:1,g:{land:"NL"},bez:"",bet:"",akkoord:false,leeftijd:false,fout:""};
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
function afSub(){return WM.items.reduce(function(s,i){return s+wmPrijs(i)*i.n;},0);}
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
function afKeuze(){return afOpties().find(function(o){return o.id===AF.bez;})||null;}
function afZet(veld,w){AF.g[veld]=w;}
function afLand(w){AF.g.land=w;AF.bez="";}
function afNaar(s){
 AF.fout="";
 if(s>1&&AF.stap===1){var g=AF.g;if(!g.naam||!g.mail||!/@/.test(g.mail)||!g.straat||!g.postcode||!g.plaats){AF.fout="Vul je naam, e-mail en adres in.";render();return;}if(!AF.leeftijd){AF.fout="Je moet 18 jaar of ouder zijn om alcohol te bestellen.";render();return;}}
 if(s>2&&AF.stap===2&&!afKeuze()){AF.fout="Kies hoe je je flessen wilt ontvangen.";render();return;}
 if(s>3&&AF.stap===3){if(!AF.bet){AF.fout="Kies een betaalmethode.";render();return;}if(AF.bet==="winkel"&&AF.bez!=="afhalen"){AF.fout="Betalen in de winkel kan alleen bij afhalen.";render();return;}}
 AF.stap=s;render();window.scrollTo(0,0);
}
function afBestel(){
 if(!AF.akkoord){AF.fout="Ga akkoord met de algemene voorwaarden.";render();return;}
 AF.fout="";AF.stap=5;render();window.scrollTo(0,0);
}
function vAfrekenen(){
 var e=function(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];});};
 var kop='<section><div class="wrap" style="max-width:980px"><div class="kicker">Afrekenen</div><h1 style="font-family:var(--serif);font-size:clamp(28px,4vw,40px);margin:6px 0 14px">Bijna van jou</h1>'
  +'<div class="bouwband"><b>Voorbeeld.</b> Zo ziet afrekenen op de eigen site eruit. Er wordt niets besteld en niets verstuurd; wat je invult blijft alleen in dit venster.</div>';
 if(!WM.items.length)return kop+'<div class="sync-box"><b>Je mandje is leeg</b><p><a href="#/collectie" style="color:var(--amber)">Naar de collectie</a></p></div></div></section>';
 var stappen=["Gegevens","Bezorging","Betalen","Overzicht"];
 var balk='<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:4px 0 22px">'+stappen.map(function(s,i){var nr=i+1,klaar=AF.stap>nr,nu=AF.stap===nr;
  return '<div style="border-top:3px solid '+(nu||klaar?'var(--amber)':'var(--line)')+';padding-top:7px;font-size:12.5px;'+(nu?'font-weight:700;color:var(--text)':'color:var(--muted)')+'">'+(klaar?'<a href="javascript:afNaar('+nr+')" style="color:inherit">':'')+nr+'. '+s+(klaar?'</a>':'')+'</div>';}).join("")+'</div>';
 var fout=AF.fout?'<div style="background:#fbeaea;border:1px solid #e3b3b3;color:#8a1c26;border-radius:10px;padding:10px 14px;margin-bottom:14px;font-size:13.5px">'+e(AF.fout)+'</div>':'';
 var veld=function(id,lab,type,brd){return '<label style="display:block;'+(brd?'grid-column:span '+brd+';':'')+'"><span style="display:block;font-size:12.5px;color:var(--muted);margin-bottom:4px">'+lab+'</span><input type="'+(type||"text")+'" value="'+e(AF.g[id]||"")+'" oninput="afZet(\''+id+'\',this.value)" autocomplete="'+({naam:"name",mail:"email",straat:"street-address",postcode:"postal-code",plaats:"address-level2",tel:"tel"}[id]||"on")+'" style="width:100%;padding:11px 12px;border:1px solid var(--line);border-radius:10px;font:inherit;background:#fff"></label>';};
 var keuze=function(naam,id,huidig,titel,sub,rechts,klik,uit){var aan=huidig===id;return '<label style="display:flex;gap:12px;align-items:center;padding:14px 16px;border:1px solid '+(aan?'var(--amber)':'var(--line)')+';background:'+(aan?'var(--card2)':'#fff')+';border-radius:12px;cursor:'+(uit?'default':'pointer')+';opacity:'+(uit?'.6':'1')+'"><input type="radio" name="'+naam+'" '+(aan?'checked':'')+(uit?' disabled':'')+' onchange="'+klik+'" style="accent-color:var(--amber)"><span style="flex:1"><b style="font-weight:600">'+e(titel)+'</b>'+(sub?'<span style="display:block;font-size:12.5px;color:var(--muted)">'+e(sub)+'</span>':'')+'</span><b>'+rechts+'</b></label>';};
 var lijn=function(a,b,st){return '<div style="display:flex;justify-content:space-between;gap:10px;'+(st||'')+'"><span>'+a+'</span><span>'+b+'</span></div>';};
 var kies=afKeuze(),vk=kies&&kies.p!=null?kies.p:null,sub=afSub();
 var samen='<aside style="background:var(--bg2);border:1px solid var(--line);border-radius:14px;padding:16px;align-self:start;position:sticky;top:90px"><b style="font-family:var(--serif);font-size:18px">Je bestelling</b><div style="display:grid;gap:10px;margin:12px 0">'
  +WM.items.map(function(i){return '<div style="display:grid;grid-template-columns:44px 1fr auto;gap:10px;align-items:center;font-size:13px"><img src="'+e(i.img)+'" alt="" style="width:44px;height:44px;object-fit:contain;background:#fff;border-radius:8px"><span>'+i.n+'× '+e(i.naam)+'</span><span>'+eur(wmPrijs(i)*i.n)+'</span></div>';}).join("")
  +'</div><div style="border-top:1px solid var(--line);padding-top:10px;display:grid;gap:6px;font-size:13.5px">'+lijn("Subtotaal",eur(sub))+lijn("Bezorging",kies?(vk===0?"Gratis":eur(vk)):"nog kiezen")
  +lijn("<b>Totaal</b>","<b>"+eur(sub+(vk||0))+"</b>","font-size:16px;margin-top:4px")+'<span style="font-size:11.5px;color:var(--muted)">Inclusief btw</span></div></aside>';
 var hoofd="";
 if(AF.stap===1){
  hoofd='<h2 style="font-size:20px;margin:0 0 12px">Je gegevens</h2><div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">'
   +veld("naam","Naam","text",2)+veld("mail","E-mailadres","email")+veld("tel","Telefoon (voor de bezorger)","tel")
   +'<label style="display:block;grid-column:span 2"><span style="display:block;font-size:12.5px;color:var(--muted);margin-bottom:4px">Land</span><select onchange="afLand(this.value)" style="width:100%;padding:11px 12px;border:1px solid var(--line);border-radius:10px;font:inherit;background:#fff">'
   +Object.keys(AF_LANDEN).map(function(k){return '<option value="'+k+'"'+(AF.g.land===k?' selected':'')+'>'+AF_LANDEN[k][0]+'</option>';}).join("")+'</select></label>'
   +veld("straat","Straat en huisnummer","text",2)+veld("postcode","Postcode")+veld("plaats","Plaats")+'</div>'
   +'<label style="display:flex;gap:10px;align-items:flex-start;margin:16px 0 4px;font-size:13.5px"><input type="checkbox" '+(AF.leeftijd?'checked':'')+' onchange="AF.leeftijd=this.checked" style="margin-top:3px;accent-color:var(--amber)"><span>Ik ben 18 jaar of ouder. <span style="color:var(--muted)">Bij bezorging of afhalen vragen we om een identiteitsbewijs (NIX18).</span></span></label>'
   +'<p style="font-size:12px;color:var(--muted)">We verzenden niet naar België, Zweden, Ierland, Finland en buiten de EU, behalve Groot-Brittannië, Noorwegen en Zwitserland.</p>'
   +'<div style="display:flex;justify-content:space-between;margin-top:18px"><a href="#/winkelwagen" style="color:var(--muted);align-self:center">← Terug naar je mandje</a><button class="btn btn-a" onclick="afNaar(2)">Verder naar bezorging →</button></div>';
 }else if(AF.stap===2){
  hoofd='<h2 style="font-size:20px;margin:0 0 12px">Hoe wil je je flessen ontvangen?</h2><div style="display:grid;gap:10px">'
   +afOpties().map(function(o){return keuze("bez",o.id,AF.bez,o.t,o.s,o.p==null?"":o.p===0?"Gratis":eur(o.p),"AF.bez='"+o.id+"';render()",o.uit);}).join("")+'</div>'
   +'<p style="font-size:12px;color:var(--muted);margin-top:10px">Tarief voor '+e((AF_LANDEN[AF.g.land]||["?"])[0])+' bij '+afFlessen()+' fles'+(afFlessen()===1?'':'sen')+', volgens de verzendtabel van Whiskysite.nl.</p>'
   +'<div style="display:flex;justify-content:space-between;margin-top:18px"><a href="javascript:afNaar(1)" style="color:var(--muted);align-self:center">← Gegevens</a><button class="btn btn-a" onclick="afNaar(3)">Verder naar betalen →</button></div>';
 }else if(AF.stap===3){
  hoofd='<h2 style="font-size:20px;margin:0 0 12px">Hoe wil je betalen?</h2><div style="display:grid;gap:10px">'
   +AF_BETAAL.map(function(b){var uit=b[0]==="winkel"&&AF.bez!=="afhalen";return keuze("bet",b[0],AF.bet,b[1],b[2],"","AF.bet='"+b[0]+"';render()",uit);}).join("")+'</div>'
   +'<p style="font-size:12px;color:var(--muted);margin-top:10px">Welke betaalmethodes er echt zijn, komt straks uit Lightspeed. Deze lijst is een voorbeeld.</p>'
   +'<div style="display:flex;justify-content:space-between;margin-top:18px"><a href="javascript:afNaar(2)" style="color:var(--muted);align-self:center">← Bezorging</a><button class="btn btn-a" onclick="afNaar(4)">Naar het overzicht →</button></div>';
 }else if(AF.stap===4){
  var g=AF.g,bt=AF_BETAAL.find(function(b){return b[0]===AF.bet;})||["","?"];
  hoofd='<h2 style="font-size:20px;margin:0 0 12px">Klopt alles?</h2><div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">'
   +'<div class="sync-box" style="margin:0"><b>Bezorgen bij</b><p style="margin:6px 0 0;font-size:13.5px">'+e(g.naam)+'<br>'+e(g.straat)+'<br>'+e(g.postcode)+' '+e(g.plaats)+'<br>'+e((AF_LANDEN[g.land]||[""])[0])+'<br>'+e(g.mail)+'</p><a href="javascript:afNaar(1)" style="font-size:12.5px;color:var(--amber)">wijzigen</a></div>'
   +'<div class="sync-box" style="margin:0"><b>Bezorging en betalen</b><p style="margin:6px 0 0;font-size:13.5px">'+e(kies?kies.t:"")+'<br>'+e(bt[1])+'</p><a href="javascript:afNaar(2)" style="font-size:12.5px;color:var(--amber)">wijzigen</a></div></div>'
   +'<label style="display:flex;gap:10px;align-items:flex-start;margin:16px 0;font-size:13.5px"><input type="checkbox" '+(AF.akkoord?'checked':'')+' onchange="AF.akkoord=this.checked" style="margin-top:3px;accent-color:var(--amber)"><span>Ik ga akkoord met de algemene voorwaarden en het privacybeleid van Whiskysite.nl.</span></label>'
   +'<div style="display:flex;justify-content:space-between;align-items:center"><a href="javascript:afNaar(3)" style="color:var(--muted)">← Betalen</a><button class="btn btn-a" onclick="afBestel()">Bestellen en betalen · '+eur(sub+(vk||0))+'</button></div>';
 }else{
  hoofd='<div class="sync-box" style="border-color:var(--gold)"><b>Hier zou je nu betalen</b><p style="font-size:13.5px;line-height:1.6">In de echte uitvoering maakt de site op dit moment de bestelling aan in Lightspeed, met de checkout-API. Daarna ga je voor het betalen zelf even naar het scherm van '+e((AF_BETAAL.find(function(b){return b[0]===AF.bet;})||["","je bank"])[1])+', en kom je terug op een bedankpagina op deze site. Bestelling, voorraad, factuur en verzending lopen gewoon via Lightspeed.</p>'
   +'<p style="font-size:13.5px"><b>In dit voorbeeld is niets besteld en niets verstuurd.</b></p><button class="btn" onclick="AF.stap=4;render()">← Terug naar het overzicht</button></div>';
 }
 return kop+balk+fout+'<div style="display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:24px" class="af-grid"><div>'+hoofd+'</div>'+samen+'</div>'
  +'<style>@media(max-width:760px){.af-grid{grid-template-columns:1fr!important}.af-grid aside{position:static!important}}</style></div></section>';
}
