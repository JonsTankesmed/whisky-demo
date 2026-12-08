<script>
/* Whiskysite: klant na betalen terug naar de eigen site (afrekenen route 2).
   Plaats in Lightspeed: Instellingen > Web Extras > Custom JavaScript (draait op alle pagina's).
   1. Brug: de site stuurt de klant naar /nl/?ws_terug=<site>&ws_betaal=/nl/payment/start/<order>/.
      Het script onthoudt het terugkeeradres (alleen uit de vaste lijst) en gaat door naar het betalen.
   2. Na het betalen eindigt Lightspeed op /nl/checkouts/?status=... . Staat er een terugkeeradres van
      minder dan een uur oud, dan stuurt het script de klant naar <site>#/bedankt?order=...&status=... .
   Klanten die gewoon in de winkel afrekenen hebben geen terugkeeradres en merken hier niets van. */
(function(){try{
 // Vaste lijst terugkeeradressen. Lightspeed weigert de letters h-t-t-p-dubbele-punt in dit veld, dus
 // localhost (alleen zonder https) wordt zo gecontroleerd: schema van 5 tekens plus een localhost-poort.
 var SITES=["jonstankesmed.github.io/whisky-demo/","localhost:8768/","localhost:8765/"];
 function ok(t){var a=String(t).split("//");if(a.length!==2||SITES.indexOf(a[1])<0)return false;
  return a[0]==="https:"||(a[0].length===5&&a[0].indexOf("ht")===0&&a[1].indexOf("localhost:")===0);}
 var u=new URL(location.href),p=u.searchParams;
 if(p.get("ws_terug")&&p.get("ws_betaal")){
  var t=p.get("ws_terug"),b=p.get("ws_betaal"),m=b.match(/^\/[a-z]{2}\/payment\/start\/(\d+)\/$/);
  if(ok(t)&&m){
   localStorage.setItem("ws_terug",JSON.stringify({u:t,o:m[1],tijd:Date.now()}));
   location.replace(b);
  }
  return;
 }
 if(/\/checkouts\/?$/.test(u.pathname)&&p.has("status")){
  var w=JSON.parse(localStorage.getItem("ws_terug")||"null");
  if(w&&ok(w.u)&&Date.now()-w.tijd<3600000){
   localStorage.removeItem("ws_terug");
   location.replace(w.u+"#/bedankt?order="+encodeURIComponent(w.o)+"&status="+encodeURIComponent(p.get("status")||""));
  }
 }
}catch(e){}})();
</script>
