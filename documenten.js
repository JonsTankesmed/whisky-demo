/* Documenten ter beoordeling in het beheer (blad Documenten, onder Beoordelen).
   De tekst staat NIET in deze repo: hij komt na het inloggen uit Supabase (tabel ws_documenten).
   Lezen mag alleen een account met ws_heeft_toegang() (beheer, beoordelaar); bezoekers zonder
   login en de rol marketing krijgen niets terug. Dat regelt de database (supabase/ws_documenten.sql).
   Jacks oordeel komt in ws_antwoorden: lijst 'documenten', vraag_id 'doc-<id>', met in waarde de
   versie en de datum waarop die versie geplaatst werd. Elke wijziging komt ook in ws_antwoord_log.
   Staat er een nieuwere versie dan waarop Jack oordeelde, dan toont het blad zijn oordeel als
   verouderd en vraagt het opnieuw. */
var DOC={lijst:null,bezig:false,fout:"",voor:null};

function docLaad(){
 if(DOC.bezig||!WS.sb||!WS.gebruiker||WS.rol==="marketing")return;
 DOC.bezig=true;DOC.fout="";DOC.voor=WS.gebruiker.id;
 WS.sb.from("ws_documenten").select("id,versie,titel,inhoud,geplaatst_op").order("id").order("versie",{ascending:false}).then(function(r){
  DOC.bezig=false;
  if(r.error){DOC.fout="De documenten konden niet worden geladen.";DOC.lijst=[];console.warn("ws_documenten",r.error);wsHerteken();return;}
  /* Per document alleen de nieuwste versie tonen. */
  var gezien={};DOC.lijst=(r.data||[]).filter(function(d){if(gezien[d.id])return false;gezien[d.id]=1;return true;});
  wsHerteken();
 });
}
/* Na uitloggen of wisselen van account opnieuw laden. */
function docKlaar(){
 if(!WS.gebruiker){DOC.lijst=null;DOC.voor=null;return false;}
 if(DOC.voor!==WS.gebruiker.id){DOC.lijst=null;}
 if(DOC.lijst===null){docLaad();return false;}
 return true;
}
function docAnt(d){return WS.ant["documenten|doc-"+d.id]||null;}
function docZelfde(a,b){return a===b||(!!a&&!!b&&new Date(a).getTime()===new Date(b).getTime());}
/* 'actueel' = oordeel op deze versie; 'verouderd' = oordeel op een eerdere versie; null = nog geen. */
function docStand(d){
 var a=docAnt(d);if(!a||!a.oordeel)return null;
 var w=a.waarde||{};
 return (w.versie===d.versie&&docZelfde(w.geplaatst_op,d.geplaatst_op))?"actueel":"verouderd";
}
function docDatum(s){var t=new Date(s);if(isNaN(t))return "";return t.toLocaleDateString("nl-NL",{day:"numeric",month:"long",year:"numeric"});}
function docTijd(s){var t=new Date(s);if(isNaN(t))return "";return t.toLocaleString("nl-NL",{day:"numeric",month:"long",year:"numeric",hour:"2-digit",minute:"2-digit"});}

function docBewaar(id,oordeel){
 if(!wsKanOpslaan()){toast("Log eerst in om op te slaan.");return;}
 var d=(DOC.lijst||[]).filter(function(x){return x.id===id;})[0];if(!d)return;
 var ta=document.getElementById("doc-t-"+id),tekst=ta?ta.value.trim().slice(0,4000):"";
 if(oordeel!=="akkoord"&&!tekst){toast(oordeel==="vraag"?"Typ eerst je vraag.":"Schrijf eerst wat er anders moet.");if(ta)ta.focus();return;}
 if(oordeel==="akkoord"&&!confirm("Je geeft akkoord op versie "+d.versie+" van: "+d.titel+".\n\nDaarna tekenen we hem samen. Akkoord?"))return;
 var rij={vraag_id:"doc-"+id,lijst:"documenten",oordeel:oordeel,antwoord:tekst||null,bron:null,
  vraag_tekst:(d.titel+" (versie "+d.versie+")").slice(0,4000),
  waarde:{document:d.id,versie:d.versie,geplaatst_op:d.geplaatst_op,titel:d.titel}};
 WS.sb.from("ws_antwoorden").upsert(rij,{onConflict:"vraag_id"}).select("vraag_id,lijst,oordeel,antwoord,bron,waarde,bijgewerkt_op").then(function(r){
  if(r.error){toast("Opslaan mislukt. Probeer het zo opnieuw.");console.warn(r.error);return;}
  var n=(r.data&&r.data[0])||rij;WS.ant["documenten|"+n.vraag_id]=n;
  toast(oordeel==="akkoord"?"Je akkoord is opgeslagen.":"Opgeslagen. We reageren in het beheer.");
  wsHerteken();
 });
}

function docAlinea(s){
 s=String(s==null?"":s);
 if(!s.trim())return '<div style="height:8px"></div>';
 if(s.indexOf("## ")===0)return '<h4 style="font-size:15px;margin:18px 0 6px">'+wsH(s.slice(3))+'</h4>';
 /* Open plekken [zo] vallen op, zodat Jack ziet wat nog moet worden ingevuld. */
 return '<p style="font-size:14px;line-height:1.6;margin:0 0 8px">'+wsH(s).replace(/\[([^\]]+)\]/g,'<mark style="background:#FFF2CC;padding:0 3px;border-radius:3px">[$1]</mark>')
  /* Een https-adres in de tekst wordt een link (alleen veilige tekens, zonder leesteken aan het eind). */
  .replace(/https:\/\/[A-Za-z0-9\-._~\/?#=%]*[A-Za-z0-9\-_~\/#=%]/g,function(u){return '<a href="'+u+'" target="_blank" rel="noopener">'+u+'</a>';})+'</p>';
}

function docKaart(d){
 var a=docAnt(d)||{},st=docStand(d),kan=wsKanOpslaan(),dis=kan?'':' disabled';
 var w=a.waarde||{},label={akkoord:"Akkoord","graag anders":"Graag anders",vraag:"Vraag"};
 var stand="";
 if(st==="actueel"){
  stand='<div class="'+(a.oordeel==="akkoord"?"echtband":"sync-box")+'" style="margin:0 0 14px"><b>Jouw oordeel: '+wsH(label[a.oordeel]||a.oordeel)+'</b> op versie '+d.versie
   +(a.bijgewerkt_op?', '+wsH(docTijd(a.bijgewerkt_op)):'')+'.'
   +(a.antwoord?'<br>'+wsH(a.antwoord):'')
   +(a.oordeel==="akkoord"?'<br>Daarna tekenen we hem samen; dat is een aparte stap.':'<br>We passen de tekst aan of reageren hier. Komt er een nieuwe versie, dan vragen we opnieuw om je oordeel.')+'</div>';
 }else if(st==="verouderd"){
  stand='<div class="sync-box" style="margin:0 0 14px;border-color:#c98a1b"><b>Er staat een nieuwe versie.</b> Je gaf eerder '+wsH(label[a.oordeel]||a.oordeel)
   +' op versie '+wsH(w.versie!=null?w.versie:"?")+(w.geplaatst_op?' (geplaatst '+wsH(docDatum(w.geplaatst_op))+')':'')
   +'. Dat oordeel geldt niet voor versie '+d.versie+'. Lees de tekst opnieuw en geef je oordeel.</div>';
 }
 var knop=function(o,l,kl){return '<button class="bbtn'+(st==="actueel"&&a.oordeel===o?" aan "+kl:"")+'"'+dis+' onclick="docBewaar(\''+d.id+'\',\''+o+'\')">'+wsH(l)+'</button>';};
 return '<div class="hrij" style="max-width:90ch">'
  +'<div class="hkop"><b style="font-size:17px">'+wsH(d.titel)+'</b></div>'
  +'<p style="font-size:12.5px;color:var(--muted);margin:4px 0 12px">Versie '+d.versie+', geplaatst op '+wsH(docDatum(d.geplaatst_op))+'.</p>'
  +stand
  +'<div style="border:1px solid var(--line);border-radius:10px;padding:16px 20px;background:var(--card);margin-bottom:14px">'
  +(Array.isArray(d.inhoud)?d.inhoud.map(docAlinea).join(""):'')+'</div>'
  +'<div class="hkeuze">'+knop("akkoord","Akkoord met versie "+d.versie,"ja")+knop("graag anders","Graag anders","nee")+knop("vraag","Ik heb een vraag","neutraal")+'</div>'
  +'<div class="hvelden"><textarea id="doc-t-'+d.id+'" rows="3" maxlength="4000" placeholder="Wat moet er anders, of wat is je vraag? Bij Graag anders en Vraag is dit nodig."'+dis+'>'+wsH(st==="actueel"?(a.antwoord||""):"")+'</textarea></div>'
  +'</div>';
}

function vAdminDocumenten(){
 var kop='<h3 style="font-size:20px;margin-bottom:6px">Documenten</h3>'
  +'<p style="font-size:12.5px;color:var(--muted);margin-bottom:14px;max-width:72ch">Stukken die we je ter beoordeling voorleggen. Lees de tekst, en geef akkoord of zeg wat er anders moet. Je oordeel wordt bewaard met de versie van de tekst. Komt er een nieuwe versie, dan vragen we opnieuw om je oordeel.</p>';
 if(typeof WS==="undefined")return kop+'<p>De opslag kon niet worden geladen.</p>';
 if(!WS.gebruiker)return kop+wsLoginBlok("de documenten te lezen")+'<p style="font-size:12.5px;color:var(--muted)">De tekst staat achter de login en is niet openbaar.</p>';
 if(WS.rol==="marketing")return kop+'<p style="color:var(--muted)">Dit account kan de documenten niet inzien.</p>';
 var uit=kop+wsStatusRegel("")+(WS.fout?'<p class="wsfout">'+wsH(WS.fout)+'</p>':'');
 if(!docKlaar()||!WS.geladen)return uit+'<p style="color:var(--muted)">Documenten laden…</p>';
 if(DOC.fout)return uit+'<p class="wsfout">'+wsH(DOC.fout)+'</p>';
 if(!DOC.lijst.length)return uit+'<p style="color:var(--muted)">Er ligt nu geen document voor je klaar.</p>';
 return uit+DOC.lijst.map(docKaart).join("");
}

/* Melding bovenaan Vragen voor Jack. Zonder login een algemene melding (geen inhoud);
   na inloggen alleen zolang er een document zonder actueel oordeel ligt. */
function docMelding(){
 if(typeof WS==="undefined"||WS.rol==="marketing")return "";
 var open=null;
 if(WS.gebruiker&&docKlaar()&&WS.geladen){
  var o=(DOC.lijst||[]).filter(function(d){return docStand(d)!=="actueel";});
  if(!o.length)return "";
  open=o[0];
 }
 var titel=open?open.titel:"de verwerkersovereenkomst";
 var nieuw=open&&docStand(open)==="verouderd";
 return '<div class="echtband" style="max-width:72ch"><b>'+(nieuw?'Nieuwe versie om te lezen: ':'Er ligt een document voor je klaar: ')+wsH(titel)+'.</b> '
  +'Dit is de overeenkomst over wat TankeSmed met gegevens van Whiskysite mag doen. Lees hem en geef akkoord of zeg wat er anders moet. '
  +'<a href="#/admin/documenten" style="color:var(--amber)">Naar Documenten →</a></div>';
}
