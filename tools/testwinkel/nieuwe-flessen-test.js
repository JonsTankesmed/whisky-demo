/* Alleen voor de lokale testsite (tools/testsite.js voegt dit script toe; de site voor Jack krijgt
   het nooit). De flessen in de Lightspeed-testwinkel staan niet in de kennisbank, dus ze hebben geen
   omschrijving en geen smaakprofiel. Om Beheer › Nieuwe flessen te kunnen testen, krijgt een
   testfles hier de omschrijving en het profiel van dezelfde fles in de echte winkel (Data_03 uit de
   import, zie testflessen.csv). Vindt hij die niet, dan leent hij die van de eerste fles met een
   volledig profiel. Hooguit twee testflessen, en alleen in het geheugen van deze browser. */
window.wsTestNieuw=function(rijen){
 if(!rijen||!rijen.length||typeof BEOORDELING==="undefined"||typeof CAT==="undefined")return null;
 var ids=rijen.map(function(r){return r.ls_id;});
 return WS.sb.from("ws_ls_producten").select("ls_id,data03:ruwe_data->>data03").in("ls_id",ids).then(function(r){
  var echt={};(r.data||[]).forEach(function(x){if(x.data03)echt[String(x.ls_id)]=String(x.data03);});
  var reserve=BEOORDELING.items.filter(function(x){return x.k==="product"&&x.assen&&x.assen.every(function(v){return v!=null;})&&byId(x.pid)&&byId(x.pid).sum;})[0];
  var n=0;
  rijen.forEach(function(rij){
   if(n>=2)return;
   var pid=String(rij.ls_id);
   if(BEOORDELING.items.some(function(x){return x.pid===pid;}))return;
   var bron=BEOORDELING.items.filter(function(x){return x.k==="product"&&x.pid===echt[pid]&&x.assen;})[0]||reserve;
   if(!bron)return;
   var item=JSON.parse(JSON.stringify(bron));item.id="product:"+pid;item.pid=pid;
   item.bronnen=(item.bronnen||[]).concat([{n:"testsite: geleend van "+(byId(bron.pid)||{}).name}]);
   BEOORDELING.items.push(item);
   var p=JSON.parse(JSON.stringify(byId(bron.pid)||{}));
   p.id=pid;p.name=rij.titel;if(rij.afbeelding_url)p.img=rij.afbeelding_url;
   CAT.push(p);n++;
  });
  if(typeof spItems==="function")spItems._c=null;
  if(n)console.info("testsite: "+n+" testflessen kregen een profiel");
 });
};
