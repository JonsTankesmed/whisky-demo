/* Samples in het beheer (9-12-2026): Jack vinkt per fles aan of hij er een sample van wil verkopen,
   ziet een voorgestelde prijs en kan die aanpassen. De keuze staat in Supabase (ws_samples, RLS:
   alleen accounts in ws_toegang). De knop "Zet in Lightspeed" per regel roept de Edge Function
   ws-samples aan; die maakt het sampleproduct aan (verborgen, voorraad 0) of werkt de prijs bij.
   De schrijfsleutel staat alleen in die functie, nooit in dit bestand.
   Prijsregel (afgeleid uit 912 bestaande samples van 6 cl bij een fles van 70 cl): 10,5% van de
   flesprijs, omgerekend per cl, naar boven afgerond op ,49 of ,99, minimaal € 4,49 (3 cl: € 2,49). */
var SM={fles:null,tel:0,keuze:{},bestaand:null,laden:false,fout:"",zoek:"",filter:"alle",pagina:0,stap:50,bezig:{},rev:0};
var SM_FACTOR=0.105;
function smKlaar(){return typeof WS!=="undefined"&&WS.sb&&WS.gebruiker&&!WS.fout;}
function smEur(n){return n==null||!isFinite(n)?"—":"€ "+Number(n).toLocaleString("nl-NL",{minimumFractionDigits:2,maximumFractionDigits:2});}
/* Naam zonder maat, alcohol en "sample": zo herkennen we fles en sample (zelfde regel als ws-samples). */
function smNaam(t){return String(t||"").toLowerCase().replace(/\d{2}(?:[.,]\d{1,2})?\s*%/g," ").replace(/\d+(?:[.,]\d+)?\s*(?:ltr|liter|l|cl)\b\.?/g," ").replace(/\b[01][,.]\d{2}\b/g," ").replace(/\bsample\b/g," ").replace(/[^a-z0-9]+/g," ").trim();}
/* Inhoud van de fles in cl uit de titel ("0,70 ltr", "70cl"); anders 70. */
function smVol(t){var m=String(t||"").match(/(\d+(?:[.,]\d+)?)\s*(ltr|liter|l|cl)\b/i);if(!m){var k=String(t||"").match(/\b([01][,.]\d{2})\b(?!\s*%)/);return k?parseFloat(k[1].replace(",","."))*100:70;}var n=parseFloat(m[1].replace(",","."));return /cl/i.test(m[2])?n:n*100;}
function smVoorstel(flesprijs,vol,maat){
 if(flesprijs==null||!(flesprijs>0))return null;
 maat=maat||6;var ruw=(flesprijs+0.01)*SM_FACTOR*(70/(vol||70))*(maat/6);
 var p=Math.ceil(ruw*2)/2-0.01,min=maat>=6?4.49:2.49;
 return Math.round(Math.max(p,min)*100)/100;
}
function smFlesprijs(p){var v=(p.ws_ls_varianten||[]).map(function(x){return x.prijs_incl;}).filter(function(x){return x!=null;});return v.length?Math.min.apply(null,v):null;}
function smVoorraad(p){var v=p.ws_ls_varianten||[];if(!v.some(function(x){return x.voorraad_bijgehouden;}))return null;return v.reduce(function(s,x){return s+(x.voorraad||0);},0);}

/* Alle bestaande samples in de winkel (titel met "sample"), per naam. Eén keer per bezoek. */
function smLaadBestaand(){
 var uit={},stap=1000;
 function blad(van){
  return WS.sb.from("ws_ls_producten").select("ls_id,titel,zichtbaar,ws_ls_varianten(prijs_incl)").ilike("titel","%sample%").order("ls_id").range(van,van+stap-1).then(function(r){
   if(r.error)throw r.error;
   (r.data||[]).forEach(function(s){var k=smNaam(s.titel);(uit[k]=uit[k]||[]).push({id:s.ls_id,titel:s.titel,zichtbaar:s.zichtbaar,prijs:smFlesprijs(s),maat:/\b3\s*cl\b/i.test(s.titel)?3:/\b6\s*cl\b/i.test(s.titel)?6:null});});
   return (r.data||[]).length===stap?blad(van+stap):uit;
  });
 }
 return blad(0);
}
function smLaad(){
 if(SM.laden||!smKlaar())return;SM.laden=true;SM.fout="";var rev=++SM.rev;
 var keuzes=WS.sb.from("ws_samples").select("*");
 var best=SM.bestaand?Promise.resolve(SM.bestaand):smLaadBestaand();
 Promise.all([keuzes,best]).then(function(r){
  if(r[0].error)throw r[0].error;
  SM.keuze={};(r[0].data||[]).forEach(function(k){SM.keuze[k.fles_ls_id]=k;});
  SM.bestaand=r[1];
  var van=SM.pagina*SM.stap,q=WS.sb.from("ws_ls_producten").select("ls_id,titel,merk,zichtbaar,afbeelding_url,ws_ls_varianten(prijs_incl,voorraad,voorraad_bijgehouden)",{count:"exact"}).not("titel","ilike","%sample%").order("titel").range(van,van+SM.stap-1);
  if(SM.zoek)q=q.ilike("titel","%"+SM.zoek.replace(/[%_,()]/g,"")+"%");
  if(SM.filter==="aan"){var ids=Object.keys(SM.keuze).filter(function(k){return SM.keuze[k].aan;});q=q.in("ls_id",ids.length?ids:[0]);}
  return q;
 }).then(function(r){
  if(rev!==SM.rev)return;
  SM.laden=false;
  if(r.error)throw r.error;
  SM.fles=r.data||[];SM.tel=r.count||0;wsHerteken();
 }).catch(function(e){
  SM.laden=false;var m=(e&&(e.message||e.code))||"";
  SM.fout=/ws_samples|relation|does not exist|42P01|PGRST20/.test(m)?"De tabel ws_samples bestaat nog niet. Voer eerst supabase/ws_samples.sql uit.":"Laden mislukt.";
  wsHerteken();
 });
}
function smVernieuw(){SM.fles=null;smLaad();}
function smZoek(v){clearTimeout(SM.zt);SM.zt=setTimeout(function(){SM.zoek=v.trim();SM.pagina=0;smVernieuw();},350);}
function smFilter(f){SM.filter=f;SM.pagina=0;smVernieuw();}
function smBlad(d){SM.pagina=Math.max(0,SM.pagina+d);smVernieuw();}
function smFles(id){return (SM.fles||[]).filter(function(p){return p.ls_id===id;})[0];}
function smBestaandeVan(p){return (SM.bestaand&&SM.bestaand[smNaam(p.titel)])||[];}

/* Keuze bewaren: eerst bijwerken, bestaat de regel nog niet, dan toevoegen. */
function smBewaar(id,wijz){
 var p=smFles(id);if(!p)return;
 var oud=SM.keuze[id]||{fles_ls_id:id,aan:false,prijs:null,maat_cl:6,status:"nieuw"};
 var nieuw=Object.assign({},oud,wijz);
 if(nieuw.aan&&nieuw.prijs==null)nieuw.prijs=smVoorstel(smFlesprijs(p),smVol(p.titel),nieuw.maat_cl);
 SM.keuze[id]=nieuw;wsHerteken();
 var rij={aan:!!nieuw.aan,prijs:nieuw.prijs,maat_cl:nieuw.maat_cl,fles_titel:String(p.titel||"").slice(0,200)};
 WS.sb.from("ws_samples").update(rij).eq("fles_ls_id",id).select().then(function(r){
  if(r.error)throw r.error;
  if(r.data&&r.data.length)return r;
  return WS.sb.from("ws_samples").insert(Object.assign({fles_ls_id:id},rij)).select();
 }).then(function(r){
  if(r.error)throw r.error;
  if(r.data&&r.data[0])SM.keuze[id]=r.data[0];
  toast(nieuw.aan?"Bewaard: sample "+smEur(nieuw.prijs):"Bewaard: geen sample");wsHerteken();
 }).catch(function(){SM.keuze[id]=oud;toast("Bewaren mislukt");wsHerteken();});
}
function smVink(id,aan){smBewaar(id,{aan:aan});}
function smPrijs(id,v){
 var n=parseFloat(String(v).replace(/[^\d,.]/g,"").replace(",","."));
 if(!isFinite(n)||n<0.5||n>999){toast("Vul een prijs in tussen € 0,50 en € 999");wsHerteken();return;}
 n=Math.round(n*100)/100;var k=SM.keuze[id];if(k&&Number(k.prijs)===n)return;
 smBewaar(id,{prijs:n});
}
function smMaat(id,m){var p=smFles(id);m=Number(m)===3?3:6;smBewaar(id,{maat_cl:m,prijs:smVoorstel(smFlesprijs(p),smVol(p&&p.titel),m)});}
function smVoorstelTerug(id){var p=smFles(id),k=SM.keuze[id]||{};smBewaar(id,{prijs:smVoorstel(smFlesprijs(p),smVol(p&&p.titel),k.maat_cl||6)});}

/* Per regel naar Lightspeed: Jacks vinkje plus deze knop is het akkoord voor deze ene regel. */
function smZet(id){
 var p=smFles(id),k=SM.keuze[id];if(!p||!k||!k.aan||SM.bezig[id])return;
 var best=smBestaandeVan(p),koppel=!k.sample_ls_id&&best.length?best[0]:null;
 var wat=k.sample_ls_id||koppel?"De prijs van de sample in Lightspeed wordt "+smEur(k.prijs)+".":"Er komt een nieuw sampleproduct van "+k.maat_cl+" cl in Lightspeed voor "+smEur(k.prijs)+" (verborgen, voorraad 0).";
 if(!confirm(p.titel+"\n\n"+wat+"\n\nDoorgaan?"))return;
 SM.bezig[id]=true;wsHerteken();
 WS.sb.functions.invoke("ws-samples",{body:koppel?{fles:id,sample:koppel.id}:{fles:id}}).then(function(r){
  var d=r.data||{};
  if(r.error&&r.error.context&&typeof r.error.context.json==="function")return r.error.context.json().then(function(j){return j||{};}).catch(function(){return {};});
  return d;
 }).then(function(d){
  SM.bezig[id]=false;SM.laatste={fles:id,antwoord:d};
  toast(d.status==="ok"?d.melding:"Niet gelukt: "+(d.melding||d.fout||"onbekende fout"));
  return WS.sb.from("ws_samples").select("*").eq("fles_ls_id",id).maybeSingle();
 }).then(function(r){if(r&&r.data)SM.keuze[id]=r.data;wsHerteken();})
 .catch(function(){SM.bezig[id]=false;toast("Verbinding mislukt");wsHerteken();});
}

function smStatus(p,k,best){
 if(k&&k.status==="in_lightspeed")return '<span class="st ok" title="'+wsH(k.melding||"")+'">In Lightspeed '+smEur(k.ls_prijs)+'</span>'+(k.lightspeed_op&&typeof lsTijd==="function"?'<br><small style="color:var(--muted)">'+lsTijd(k.lightspeed_op)+'</small>':'');
 if(k&&k.melding&&k.aan)return '<span class="st warn" title="'+wsH(k.melding)+'">'+wsH(k.melding.slice(0,60))+'</span>';
 if(best.length)return '<span style="color:var(--muted)">Bestaat al: '+best.map(function(s){return (s.maat?s.maat+" cl ":"")+smEur(s.prijs)+(s.zichtbaar?"":" (verborgen)");}).join(", ")+'</span>';
 return '<span style="color:var(--muted)">Nog geen sample</span>';
}
function smRij(p){
 var k=SM.keuze[p.ls_id]||{},aan=!!k.aan,maat=k.maat_cl||6,fp=smFlesprijs(p),vol=smVol(p.titel);
 var voorstel=smVoorstel(fp,vol,maat),prijs=k.prijs!=null?Number(k.prijs):voorstel,best=smBestaandeVan(p);
 var vr=smVoorraad(p),bezig=!!SM.bezig[p.ls_id];
 var bijwerken=!!(k.sample_ls_id||best.length),gelijk=k.status==="in_lightspeed"&&Number(k.ls_prijs)===prijs;
 var knop=aan?'<button class="btn '+(gelijk?"btn-g":"btn-a")+' btn-s" '+(bezig||gelijk||prijs==null?"disabled":"")+' onclick="smZet('+p.ls_id+')">'+(bezig?"Bezig…":gelijk?"Staat erin":bijwerken?"Prijs bijwerken":"Zet in Lightspeed")+'</button>':'';
 var eigen=k.prijs!=null&&voorstel!=null&&Number(k.prijs)!==voorstel;
 return '<tr'+(aan?' style="background:rgba(63,143,79,.06)"':'')+'>'
 +'<td style="width:40px">'+(p.afbeelding_url?'<img src="'+wsH(p.afbeelding_url)+'" alt="" loading="lazy" style="width:34px;height:46px;object-fit:contain">':'')+'</td>'
 +'<td><b>'+wsH(p.titel)+'</b><br><span style="color:var(--muted)">'+wsH(p.merk||"")+(vr==null?"":" · "+(vr>0?vr+" op voorraad":"uitverkocht"))+'</span></td>'
 +'<td>'+smEur(fp)+'</td>'
 +'<td style="text-align:center"><input type="checkbox" aria-label="Sample verkopen van '+wsH(p.titel)+'" '+(aan?"checked":"")+' onchange="smVink('+p.ls_id+',this.checked)" style="width:18px;height:18px;cursor:pointer"></td>'
 +'<td><select aria-label="Maat" onchange="smMaat('+p.ls_id+',this.value)" '+(aan?"":"disabled")+' style="'+(aan?"":"opacity:.45;")+'font:inherit;font-size:12.5px;padding:5px;border:1px solid var(--line);border-radius:7px;background:var(--card);color:var(--text)"><option value="6"'+(maat===6?" selected":"")+'>6 cl</option><option value="3"'+(maat===3?" selected":"")+'>3 cl</option></select></td>'
 +'<td style="white-space:nowrap">€ <input aria-label="Prijs sample" inputmode="decimal" value="'+(prijs==null?"":prijs.toFixed(2).replace(".",","))+'" '+(aan?"":"disabled")+' onchange="smPrijs('+p.ls_id+',this.value)" style="'+(aan?"":"opacity:.45;")+'font:inherit;font-size:12.5px;width:68px;padding:5px 7px;border:1px solid var(--line);border-radius:7px;background:var(--card);color:var(--text)">'
 +(aan&&eigen?'<br><a href="javascript:void 0" onclick="smVoorstelTerug('+p.ls_id+')" style="font-size:11px;color:var(--amber)" title="Voorstel volgens de prijsregel">voorstel '+smEur(voorstel)+'</a>':aan?'<br><small style="color:var(--muted)">voorstel</small>':'')+'</td>'
 +'<td>'+smStatus(p,k,best)+'</td>'
 +'<td>'+knop+'</td></tr>';
}
function vAdminSamples(){
 var kop='<h3 style="font-size:20px;margin-bottom:6px">Samples</h3>';
 if(!smKlaar())return kop+(typeof lsNietIngelogd==="function"?lsNietIngelogd():'<p>Log in via Vragen voor Jack.</p>');
 if(SM.fles===null&&!SM.fout){smLaad();return kop+'<p style="color:var(--muted)">Laden…</p>';}
 var n=Object.keys(SM.keuze).filter(function(k){return SM.keuze[k].aan;}).length;
 var inLs=Object.keys(SM.keuze).filter(function(k){return SM.keuze[k].aan&&SM.keuze[k].status==="in_lightspeed";}).length;
 var h=kop+'<p style="font-size:12.5px;color:var(--muted);margin:0 0 12px;max-width:760px">Vink aan van welke flessen je een sample wilt verkopen. De prijs is een voorstel: 10,5% van de flesprijs (per cl), afgerond op ,49 of ,99, minimaal € 4,49. Pas hem gerust aan; jouw prijs gaat voor. Met <b>Zet in Lightspeed</b> komt de sample per fles in de winkel, verborgen en met voorraad 0. Zichtbaar zetten doe je zelf in Lightspeed zodra de flesjes klaarstaan.</p>'
 +'<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:12px">'
 +'<input value="'+wsH(SM.zoek)+'" oninput="smZoek(this.value)" placeholder="Zoek op naam…" style="font:inherit;font-size:13px;padding:9px 12px;border:1px solid var(--line);border-radius:9px;background:var(--card);color:var(--text);width:min(300px,100%)">'
 +[["alle","Alle flessen"],["aan","Aangevinkt ("+n+")"]].map(function(f){return '<button class="btn '+(SM.filter===f[0]?"btn-a":"btn-g")+' btn-s" onclick="smFilter(\''+f[0]+'\')">'+f[1]+'</button>';}).join("")
 +'<span style="font-size:12px;color:var(--muted)">'+inLs+' van '+n+' aangevinkt staan in Lightspeed</span></div>';
 if(SM.fout)return h+'<p class="wsfout">'+wsH(SM.fout)+'</p>';
 if(!SM.fles.length)return h+'<div class="sync-box"><b>Geen flessen</b><p>'+(SM.zoek||SM.filter!=="alle"?"Niets gevonden.":"Er is nog geen sync gedraaid. Start er een onder Lightspeed-sync.")+'</p></div>';
 h+='<table class="atable"><tr><th></th><th>Fles</th><th>Flesprijs</th><th>Sample</th><th>Maat</th><th>Prijs sample</th><th>Status</th><th></th></tr>'+SM.fles.map(smRij).join("")+'</table>';
 var max=Math.ceil((SM.tel||0)/SM.stap);
 if(max>1)h+='<div style="display:flex;gap:10px;align-items:center;margin-top:12px">'
  +'<button class="btn btn-g btn-s" '+(SM.pagina?'':'disabled')+' onclick="smBlad(-1)">← Vorige</button>'
  +'<span style="font-size:12.5px;color:var(--muted)">Pagina '+(SM.pagina+1)+' van '+max+'</span>'
  +'<button class="btn btn-g btn-s" '+(SM.pagina+1<max?'':'disabled')+' onclick="smBlad(1)">Volgende →</button></div>';
 return h+'<p style="font-size:12px;color:var(--muted);margin-top:12px">Je keuze wordt meteen bewaard. Er gaat pas iets naar Lightspeed als je per fles op de knop drukt. Een nieuwe sample krijgt de naam van de fles met "6 CL Sample" (of 3 CL) en jouw sample-foto, net als de samples die er al zijn.</p>';
}
