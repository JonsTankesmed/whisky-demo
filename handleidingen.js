/* Handleidingen: korte uitlegvideo's in het beheer (groep Werkt al).
   De video's staan NIET in deze repo maar in de besloten opslag ws-handleidingen
   (supabase/ws_handleidingen.sql). Na het inloggen vragen we per video een tijdelijke link aan.
   Kijken: rollen beheer en beoordelaar. Uploaden: alleen beheer. De database bewaakt dat.
   Bestandsnaam in de opslag: <letter>.mp4, met ondertitels in <letter>.vtt. */
var HL_BAK="ws-handleidingen",HL_UREN=2;
/* Volgorde = kijkvolgorde. n: letter uit het draaiboek; ob: ondertitels zitten al in het beeld. */
var HANDLEIDINGEN=[
 {n:"d",t:"Inloggen en je weg vinden",w:"Hoe je in het beheer komt en waar je wat vindt.",l:"1:49"},
 {n:"c",t:"Hoe de site werkt voor de bezoeker",w:"Wat je klant ziet, en waar die informatie vandaan komt.",l:"1:54",ob:1},
 {n:"a",t:"Een actie maken",w:"Van de flessen kiezen tot de actie op de site.",l:"3:13",p:["acties","Acties en banners"]},
 {n:"b",t:"Een nieuwe fles klaarzetten",w:"Tekst, smaakprofiel en de tekst voor Google nakijken.",l:"1:57",p:["nieuw","Nieuwe flessen"]},
 {n:"e",t:"De AI-sommelier",w:"Wat hij voor je klanten doet, en hoe je hem volgt.",l:"1:57",p:["sommelier","Sommelier"]},
 {n:"f",t:"Een productfoto opmaken",w:"Elke foto dezelfde achtergrond en hetzelfde formaat.",l:"1:41",p:["beeldtool","Beeldtool"]},
 {n:"g",t:"Een sample verkopen",w:"Van een vinkje in het beheer tot een product in Lightspeed.",l:"1:41",p:["samples","Samples"]},
 {n:"h",t:"Je winkelcijfers lezen",w:"Dashboard, orders en producten. De bedragen in de video zijn verzonnen.",l:"1:45",p:["dashboard","Winkeldashboard"]}
];
var HL={best:null,bezig:false,fout:"",voor:null,open:null,url:"",vtt:"",laadt:false,werk:""};

function hlMag(){return !!(WS.sb&&WS.gebruiker)&&(WS.rol==="beheer"||WS.rol==="beoordelaar");}
function hlBak(){return WS.sb.storage.from(HL_BAK);}
/* Een video die uit beeld verdwijnt laadt anders door en houdt een verbinding bezet; na een paar stuks start de volgende niet. */
function hlLos(){[HL.vid,document.querySelector("video[data-hl]")].forEach(function(v){if(v&&v.hasAttribute("src")){v.pause();v.removeAttribute("src");v.load();}});HL.vid=null;}
window.addEventListener("hashchange",function(){if(!/^#\/admin\/handleidingen/.test(location.hash))hlLos();});
function hlSluit(her){hlLos();if(HL.vtt)URL.revokeObjectURL(HL.vtt);HL.open=null;HL.url="";HL.vtt="";HL.laadt=false;if(her)wsHerteken();}
function hlLaad(){
 if(HL.bezig||!hlMag())return;
 var wie=WS.gebruiker.id;HL.bezig=true;HL.fout="";HL.voor=wie;
 hlBak().list("",{limit:100}).then(function(r){
  HL.bezig=false;if(!WS.gebruiker||WS.gebruiker.id!==wie)return;
  HL.best={};
  if(r.error){HL.fout="De video's konden niet worden geladen.";console.warn("handleidingen",r.error);}
  else (r.data||[]).forEach(function(b){HL.best[b.name]=1;});
  wsHerteken();
 }).catch(function(e){HL.bezig=false;HL.best={};HL.fout="De video's konden niet worden geladen.";console.warn("handleidingen",e);wsHerteken();});
}
function hlOpen(n){
 if(!hlMag()||HL.laadt)return;
 hlSluit();HL.open=n;HL.laadt=true;wsHerteken();
 var h=HANDLEIDINGEN.filter(function(x){return x.n===n;})[0]||{};
 Promise.all([hlBak().createSignedUrl(n+".mp4",HL_UREN*3600),
  !h.ob&&HL.best&&HL.best[n+".vtt"]?hlBak().download(n+".vtt"):null]).then(function(r){
  if(HL.open!==n)return;
  HL.laadt=false;
  if(r[0].error||!r[0].data){hlSluit();toast("De video kon niet worden geopend. Probeer het opnieuw.");wsHerteken();return;}
  HL.url=r[0].data.signedUrl;
  /* Als eigen blob: een ondertitelspoor van een ander domein weigert de browser. */
  if(r[1]&&r[1].data)HL.vtt=URL.createObjectURL(new Blob([r[1].data],{type:"text/vtt"}));
  wsHerteken();
 }).catch(function(e){console.warn("handleidingen",e);if(HL.open===n)hlSluit(true);toast("De video kon niet worden geopend. Probeer het opnieuw.");});
}

/* ---------- uploaden (alleen beheer) ---------- */
/* video-a-stem.mp4 of video-c-stem-v2.mp4 -> a.mp4; video-a.srt -> a.vtt. De versie zonder stem weigeren we. */
function hlDoel(naam){
 var m=/^video-([a-z])(-stem(?:-v\d+)?)?\.(mp4|srt)$/i.exec(naam);
 if(!m)return {fout:"naam niet herkend"};
 var n=m[1].toLowerCase(),e=m[3].toLowerCase();
 if(!HANDLEIDINGEN.some(function(h){return h.n===n;}))return {fout:"hoort niet bij een handleiding"};
 if(e==="mp4"&&!m[2])return {fout:"dit is de versie zonder stem"};
 return {pad:n+(e==="mp4"?".mp4":".vtt"),srt:e==="srt"};
}
function hlVtt(s){return "WEBVTT\n\n"+s.replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n").replace(/(\d\d:\d\d:\d\d),(\d{3})/g,"$1.$2");}
function hlUpload(inp){
 var fs=[].slice.call(inp.files||[]);inp.value="";
 if(!fs.length||HL.werk||!hlMag()||WS.rol!=="beheer")return;
 var mis=[],doen=[],bezet={};
 fs.forEach(function(f){
  var d=hlDoel(f.name);
  if(!d.fout&&bezet[d.pad])d={fout:"dubbel, kies één versie"};
  if(!d.fout&&f.size>50*1024*1024)d={fout:"groter dan 50 MB"};
  if(d.fout){mis.push(f.name+" ("+d.fout+")");return;}
  bezet[d.pad]=1;doen.push({f:f,d:d});
 });
 var klaar=0,i=0;
 (function volgende(){
  if(i>=doen.length){
   HL.werk="";HL.best=null;HL.melding=klaar+" van "+fs.length+" bestanden geüpload."+(mis.length?" Niet gelukt: "+mis.join(", ")+".":"");
   wsHerteken();return;
  }
  var x=doen[i++];HL.werk="Uploaden "+i+" van "+doen.length+": "+x.f.name;wsHerteken();
  (x.d.srt?x.f.text().then(function(t){return new Blob([hlVtt(t)],{type:"text/vtt"});}):Promise.resolve(x.f)).then(function(b){
   return hlBak().upload(x.d.pad,b,{upsert:true,contentType:x.d.srt?"text/vtt":"video/mp4",cacheControl:"60"});
  }).then(function(r){if(r.error)throw r.error;klaar++;}).catch(function(e){console.warn("handleidingen",e);mis.push(x.f.name+" (upload geweigerd of onderbroken)");}).then(volgende);
 })();
}

function hlKaart(h){
 var er=!!(HL.best&&HL.best[h.n+".mp4"]),open=HL.open===h.n;
 return '<div class="hrij" style="max-width:90ch">'
  +'<div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap"><div style="flex:1 1 260px"><b style="font-size:16px">'+wsH(h.t)+'</b>'
  +'<p style="font-size:13px;color:var(--muted);margin:3px 0 0">'+wsH(h.w)+' '+h.l+' min.'
  +(h.p?' <a href="#/admin/'+h.p[0]+'" style="color:var(--amber)">Naar '+wsH(h.p[1])+' →</a>':'')+'</p></div>'
  +(!er?'<span style="font-size:12.5px;color:var(--muted)">Volgt nog</span>'
   :open?'<button class="btn btn-g btn-s" onclick="hlSluit(true)">Sluiten</button>'
   :'<button class="btn btn-a btn-s" onclick="hlOpen(\''+h.n+'\')" aria-label="Bekijk: '+wsH(h.t)+'">Bekijken</button>')+'</div>'
  +(open?(HL.laadt?'<p style="color:var(--muted);margin-top:12px">Video laden…</p>'
   :'<video data-hl onloadstart="HL.vid=this" controls autoplay playsinline preload="metadata" src="'+wsH(HL.url)+'" style="display:block;width:100%;aspect-ratio:16/9;background:#000;border-radius:10px;margin-top:12px">'
    +(HL.vtt?'<track kind="subtitles" srclang="nl" label="Nederlands" src="'+wsH(HL.vtt)+'" default>':'')+'</video>'):'')
  +'</div>';
}
function vAdminHandleidingen(){
 hlLos();
 var kop='<h3 style="font-size:20px;margin-bottom:6px">Handleidingen</h3>'
  +'<p style="font-size:12.5px;color:var(--muted);margin-bottom:14px;max-width:72ch">Korte video\'s over hoe de site en het beheer werken. Begin bij de eerste, of kies wat je nu nodig hebt.</p>';
 if(typeof WS==="undefined")return kop+'<p>De opslag kon niet worden geladen.</p>';
 if(!WS.gebruiker){HL.best=null;HL.voor=null;HL.melding="";hlSluit();return kop+wsLoginBlok("de video's te bekijken");}
 if(WS.rol&&!hlMag())return kop+'<p style="color:var(--muted)">Dit account kan de handleidingen niet bekijken.</p>';
 if(HL.voor!==WS.gebruiker.id){HL.best=null;HL.melding="";hlSluit();}
 if(HL.best===null){hlLaad();return kop+'<p style="color:var(--muted)">Handleidingen laden…</p>';}
 return kop+(HL.fout?'<p class="wsfout">'+wsH(HL.fout)+' <button class="bbtn" onclick="HL.best=null;wsHerteken()">Opnieuw</button></p>':'')
  +HANDLEIDINGEN.map(hlKaart).join("")
  +(WS.rol==="beheer"?'<div class="sync-box" style="margin-top:18px;max-width:90ch"><b>Video\'s uploaden</b> (alleen zichtbaar voor beheer)'
   +'<p style="font-size:12.5px;color:var(--muted);margin:4px 0 10px">Kies uit de map opnames de bestanden die eindigen op -stem.mp4, en de .srt-bestanden voor de ondertitels. Meerdere tegelijk mag. Een bestaande video wordt vervangen.</p>'
   +(HL.werk?'<p role="status">'+wsH(HL.werk)+'…</p>':'<input type="file" multiple accept=".mp4,.srt" aria-label="Video\'s en ondertitels kiezen" onchange="hlUpload(this)">')
   +(HL.melding?'<p role="status" style="margin-top:10px">'+wsH(HL.melding)+'</p>':'')+'</div>':'');
}
