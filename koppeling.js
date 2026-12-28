/* Koppeling winkel ↔ kennisbank op titel en merk.
   De kennisbank (smaakprofiel, proefnotities, producenttekst, fles ↔ sample) hangt aan het
   productnummer van de winkel waar hij uit is opgebouwd. In een andere winkel (de testwinkel)
   of bij een opnieuw aangemaakt product is dat nummer anders. Dit bestand zoekt dan dezelfde
   fles terug op wat een mens ook leest: merk, naam, leeftijd, jaartal, inhoud en alcohol.
   Het SKU-veld (daar staat het land in) en het EAN-veld doen niet mee.

   Regel: "zeker" alleen als er niets te kiezen valt. Dezelfde woorden en getallen, dezelfde
   inhoud en hetzelfde alcoholpercentage, het merk komt overeen, en er is precies één kandidaat.
   Al het andere is "twijfel" (een mens kiest) of "geen". Een fles krijgt dus nooit stilzwijgend
   de proefnotities van een andere.

   Uitzondering (27 december 2026): draagt het winkelproduct in Data_03 het nummer uit de echte
   winkel (eigen import in de testwinkel), dan beslist dat nummer, mits de titel gelijk is. Zo
   blijven ook flessen bestelbaar waarvan de titel vaker voorkomt.

   Werkt in de browser en in Node (tools/koppeltoets.js). Leest alleen; schrijft nergens heen. */
(function(root){
 var STOP={the:1,years:1,year:1,old:1,yo:1,jaar:1,jr:1,ltr:1,liter:1,cl:1,ml:1,l:1,sample:1,x:1};
 function plat(s){
  return String(s==null?"":s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"")
   .replace(/&/g," and ").replace(/['’`´]/g,"").replace(/[^a-z0-9%.,#]+/g," ").replace(/\s+/g," ").trim();
 }
 function getal(s){return parseFloat(String(s).replace(",","."));}
 /* Haalt uit een titel: alcohol, inhoud (in cl), sample ja/nee en de overige woorden. */
 function lees(titel){
  var t=" "+plat(titel)+" ",abv=null,vol=null,m;
  var re=/(\d{1,2}(?:[.,]\d{1,2})?)\s*%/g,laatste=null;
  while((m=re.exec(t)))laatste=m;
  if(laatste){abv=getal(laatste[1]);t=t.slice(0,laatste.index)+" "+t.slice(laatste.index+laatste[0].length);}
  /* "3 x 0,05 ltr" is een set: die maat telt niet als flesinhoud. */
  t=t.replace(/\b\d+\s*x\s*\d+(?:[.,]\d+)?\s*(?:cl|ml|ltr|liter|l)\b/g," set ");
  m=/(\d+(?:[.,]\d+)?)\s*(cl|ml|ltr|liter|l)\b/.exec(t);
  if(m){var g=getal(m[1]);vol=m[2]==="cl"?g:m[2]==="ml"?g/10:g*100;t=t.slice(0,m.index)+" "+t.slice(m.index+m[0].length);}
  else{m=/\s(\d[.,]\d{2})\s/.exec(t);if(m){vol=getal(m[1])*100;t=t.slice(0,m.index)+" "+t.slice(m.index+m[0].length);}}
  var sample=/\bsample\b/.test(t);
  var woorden=[],gezien={};
  t.replace(/[.,%]+(?=\s)|(?<=\s)[.,%]+/g," ").split(" ").forEach(function(w){
   w=w.replace(/^[.,#]+|[.,]+$/g,"");
   if(!w||STOP[w]||gezien[w])return;gezien[w]=1;woorden.push(w);
  });
  return{abv:abv,vol:vol==null?null:Math.round(vol*10)/10,sample:sample,woorden:woorden,sleutel:woorden.slice().sort().join(" ")};
 }
 function isGetal(w){return /\d/.test(w);}
 /* Bouwt de zoekindex over de kennisbank: [{id,name,dist,_voorraad}]. */
 function index(kennis){
  var ix={items:[],opWoord:{},opId:{},idf:{},n:0};
  kennis.forEach(function(k){
   var it={id:String(k.id),naam:k.name,merk:plat(k.dist),voorraad:k._voorraad!==false,k:lees(k.name)};
   ix.opId[it.id]=it;ix.items.push(it);
   it.k.woorden.forEach(function(w){(ix.opWoord[w]=ix.opWoord[w]||[]).push(it);});
  });
  ix.n=ix.items.length;
  Object.keys(ix.opWoord).forEach(function(w){ix.idf[w]=Math.log(1+ix.n/ix.opWoord[w].length);});
  return ix;
 }
 function gewicht(ix,w){return ix.idf[w]||Math.log(1+ix.n);}
 function botst(a,b){
  if(a.abv!=null&&b.abv!=null&&Math.abs(a.abv-b.abv)>0.011)return"alcohol";
  if(a.vol!=null&&b.vol!=null&&Math.abs(a.vol-b.vol)>0.05)return"inhoud";
  if(a.sample!==b.sample)return"sample";
  return"";
 }
 function merkKlopt(merk,it){
  if(!merk)return true;
  if(merk===it.merk)return true;
  var naam=" "+plat(it.naam)+" ";
  return merk.split(" ").filter(function(w){return w&&!STOP[w]&&w!=="distillery"&&w!=="and";})
   .every(function(w){return naam.indexOf(" "+w+" ")>=0;});
 }
 /* Zoekt één winkelproduct {ls_id,titel,merk} terug in de kennisbank.
    Uit: {kennis_id, zekerheid:"zeker"|"twijfel"|"geen", score, reden, kandidaten:[{id,naam,score}]}. */
 function zoek(ix,prod,opties){
  opties=opties||{};
  var zelf=String(prod.ls_id==null?"":prod.ls_id);
  if(!opties.zonderNummer&&zelf&&ix.opId[zelf])
   return{kennis_id:zelf,zekerheid:"zeker",score:1,reden:"zelfde nummer",kandidaten:[]};
  var k=lees(prod.titel),merk=plat(prod.merk);
  /* Testwinkel: bij een eigen import staat het nummer uit de echte winkel in Data_03 (prod.controle).
     Dat nummer beslist, ook als dezelfde titel vaker voorkomt. De titel moet wel dezelfde fles
     beschrijven; anders is het een geval om na te kijken en telt het niet mee. */
  var c=opties.zonderControle?"":String(prod.controle==null?"":prod.controle).trim();
  if(c&&ix.opId[c]&&!(opties.zonder&&c===opties.zonder)){
   var doel=ix.opId[c],kd=[{id:doel.id,naam:doel.naam,score:1}];
   if(k.sleutel===doel.k.sleutel&&!botst(k,doel.k))
    return{kennis_id:c,zekerheid:"zeker",score:1,reden:"nummer uit Data_03, titel gelijk",kandidaten:kd};
   return{kennis_id:c,zekerheid:"twijfel",score:0,reden:"Data_03 wijst naar een fles met een andere titel",kandidaten:kd};
  }
  if(!k.woorden.length)return{kennis_id:null,zekerheid:"geen",score:0,reden:"geen titel",kandidaten:[]};
  var tot=0,punten={},lijst=[];
  k.woorden.forEach(function(w){tot+=gewicht(ix,w);});
  k.woorden.forEach(function(w){
   var g=gewicht(ix,w);(ix.opWoord[w]||[]).forEach(function(it){
    if(opties.zonder&&it.id===opties.zonder)return;
    if(punten[it.id]==null){punten[it.id]=0;lijst.push(it);}
    punten[it.id]+=g;
   });
  });
  var kand=lijst.map(function(it){
   var eigen=0;it.k.woorden.forEach(function(w){eigen+=gewicht(ix,w);});
   return{it:it,score:2*punten[it.id]/(tot+eigen),botsing:botst(k,it.k),gelijk:it.k.sleutel===k.sleutel,merk:merkKlopt(merk,it)};
  }).filter(function(c){return c.score>=0.55;}).sort(function(a,b){return b.score-a.score||(a.it.id<b.it.id?1:-1);});
  var top=kand.slice(0,3).map(function(c){return{id:c.it.id,naam:c.it.naam,score:Math.round(c.score*100)/100};});
  if(!kand.length)return{kennis_id:null,zekerheid:"geen",score:0,reden:"niets gevonden dat erop lijkt",kandidaten:[]};
  var raak=kand.filter(function(c){return c.gelijk&&!c.botsing&&c.merk;});
  if(raak.length){
   /* Meer dan één: alleen zeker als het aantoonbaar dezelfde fles is (ook inhoud en alcohol gelijk
      en bij beide bekend). Dan de fles die op voorraad is, anders de nieuwste. */
   var eerste=raak[0].it.k,dezelfde=raak.every(function(c){var x=c.it.k;return x.abv===eerste.abv&&x.vol===eerste.vol;});
   var volledig=(k.abv!=null||eerste.abv==null)&&(k.vol!=null||eerste.vol==null);
   if(raak.length===1&&volledig||raak.length>1&&dezelfde&&volledig){
    raak.sort(function(a,b){return (b.it.voorraad-a.it.voorraad)||(+b.it.id-+a.it.id);});
    return{kennis_id:raak[0].it.id,zekerheid:"zeker",score:1,reden:raak.length>1?"zelfde titel, staat "+raak.length+" keer in de kennisbank":"zelfde titel en merk",kandidaten:top};
   }
   if(raak.length===1)return{kennis_id:raak[0].it.id,zekerheid:"twijfel",score:raak[0].score,reden:"inhoud of alcohol ontbreekt in de titel",kandidaten:top};
   return{kennis_id:raak[0].it.id,zekerheid:"twijfel",score:raak[0].score,reden:"meerdere flessen met deze naam",kandidaten:top};
  }
  var b=kand[0],reden=b.botsing?"andere "+b.botsing:!b.merk?"ander merk":"titel wijkt af";
  /* Een ander getal (leeftijd, jaartal, vatnummer) is een andere fles. */
  var mijn=k.woorden.filter(isGetal).sort().join(" "),zijn=b.it.k.woorden.filter(isGetal).sort().join(" ");
  if(mijn!==zijn)reden="ander getal in de titel (leeftijd, jaartal of vat)";
  /* Een ander merk met een andere titel is een andere fles (zelfde bottelaar, andere distilleerderij).
     Alleen bij een woordelijk gelijke titel blijft het een geval om na te kijken. */
  if(b.score<0.75||b.botsing||mijn!==zijn||!b.merk&&!b.gelijk)return{kennis_id:null,zekerheid:"geen",score:b.score,reden:"lijkt het meest op een andere fles: "+reden,kandidaten:top};
  return{kennis_id:b.it.id,zekerheid:"twijfel",score:b.score,reden:reden,kandidaten:top};
 }
 /* Koppelt een hele lijst. Twee winkelproducten mogen niet zeker aan dezelfde fles hangen. */
 function koppel(ix,producten,opties){
  var uit=producten.map(function(p){var r=zoek(ix,p,opties);r.ls_id=p.ls_id;r.titel=p.titel;r.merk=p.merk;r.controle=p.controle||null;return r;});
  var per={};
  uit.forEach(function(r){if(r.zekerheid==="zeker")(per[r.kennis_id]=per[r.kennis_id]||[]).push(r);});
  Object.keys(per).forEach(function(id){if(per[id].length>1)per[id].forEach(function(r){
   if(r.reden==="zelfde nummer")return;r.zekerheid="twijfel";r.reden="twee winkelproducten wijzen naar dezelfde fles";});});
  return uit;
 }
 var api={plat:plat,lees:lees,index:index,zoek:zoek,koppel:koppel};
 if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.WK_ZOEK=api;
})(typeof window!=="undefined"?window:globalThis);
