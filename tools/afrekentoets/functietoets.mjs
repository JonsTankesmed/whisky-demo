// Toets van supabase/functions/ws-afrekenen met nagebootste Supabase en Lightspeed. Geen internet.
//   node --experimental-strip-types --no-warnings tools/afrekentoets/functietoets.mjs
import assert from "node:assert/strict";
const TESTER = "00000000-0000-4000-8000-00000000000a", ANDER = "00000000-0000-4000-8000-00000000000b", VREEMD = "00000000-0000-4000-8000-00000000000c";
const ACCOUNT = { "a.a.a": TESTER, "b.b.b": ANDER, "c.c.c": VREEMD };
const ENV = { WS_AFREKENEN: "aan", WS_LS_CHECKOUT_KEY: "k", WS_LS_CHECKOUT_SECRET: "s", SUPABASE_URL: "https://sb.test",
  SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "dienst", WS_TOEGESTAAN: "http://localhost:8768" };
let handler, ls = [], stand = {};
globalThis.Deno = { env: { get: (n) => ENV[n] }, serve: (f) => { handler = f; } };
console.error = () => {};
const js = (x, status = 200) => new Response(JSON.stringify(x), { status });
globalThis.fetch = async (u, o = {}) => {
  u = String(u);
  if (u === "https://sb.test/auth/v1/user") {
    if (stand.auth) return js({}, stand.auth);
    const id = ACCOUNT[o.headers.Authorization.slice(7)];
    return id ? js({ id, is_anonymous: !!stand.anoniem }) : js({}, 401);
  }
  if (u === "https://sb.test/rest/v1/rpc/ws_afreken_mag") {
    assert.equal(o.headers.Authorization, "Bearer dienst");
    if (stand.rpc) return js(stand.rpcUit ?? {}, stand.rpc);
    const b = JSON.parse(o.body);
    if (b.p_gebruiker === VREEMD) return js("geen");
    return js(stand.limiet === b.p_soort ? "limiet" : "ok");
  }
  if (u.startsWith("https://api.webshopapp.com/nl/checkouts")) {
    ls.push(`${o.method} ${u.slice(30)}`);
    if (u.endsWith("/validate.json")) return js({ validated: true });
    if (u.endsWith("/order.json")) return js({ order_id: 9, payment_url: "https://x" });
    if (u.endsWith("_methods.json")) return js([]);
    return js({ id: 77, quote: { price_incl: 10 } });
  }
  throw new Error("onverwacht adres " + u);
};
await import("../../supabase/functions/ws-afrekenen/index.ts");
const doe = async (body, jwt) => { ls = [];
  const r = await handler(new Request("https://f.test", { method: "POST", headers: { Origin: "http://localhost:8768", ...(jwt ? { Authorization: "Bearer " + jwt } : {}) }, body: JSON.stringify(body) }));
  return { s: r.status, d: await r.json(), ls: ls.length, cors: r.headers.get("Access-Control-Allow-Origin") }; };
const START = { actie: "start", leeftijd: true, klant: { voornaam: "Test", achternaam: "Klant", mail: "testklant@example.com" },
  adres: { straat: "Rosmolen", huisnummer: "32", postcode: "2317 SK", plaats: "Leiden", land: "NL" }, regels: [{ variant: 5, aantal: 1 }] };
let n = 0;
const toets = async (naam, f) => { stand = {}; try { await f(); n++; console.log("goed  " + naam); } catch (e) { console.log("FOUT  " + naam + "\n", e); process.exitCode = 1; } };

await toets("zonder login: elke actie 401, niets naar Lightspeed", async () => {
  for (const actie of ["start", "verzend", "betaal", "bestel"]) { const r = await doe({ ...START, actie }); assert.deepEqual([r.s, r.d.code, r.ls], [401, "login", 0]); }
});
await toets("publieke sleutel, onzin of verlopen token telt niet als login", async () => {
  for (const t of ["sb_publishable_x", "x", "z.z.z", "a.a.a b"]) { const r = await doe(START, t); assert.deepEqual([r.s, r.ls], [401, 0], t); }
});
await toets("anoniem account geweigerd", async () => { stand.anoniem = true; assert.equal((await doe(START, "a.a.a")).s, 401); });
await toets("ingelogd maar geen tester: 403, niets naar Lightspeed", async () => {
  const r = await doe(START, "c.c.c"); assert.deepEqual([r.s, r.d.code, r.ls], [403, "geen_tester", 0]);
});
await toets("storing bij Auth of database: dicht, niet open", async () => {
  stand.auth = 500; let r = await doe(START, "a.a.a"); assert.deepEqual([r.s, r.ls], [500, 0]);
  stand = { rpc: 404 }; r = await doe(START, "a.a.a"); assert.deepEqual([r.s, r.ls], [500, 0]);
  stand = { rpc: 200, rpcUit: { ok: true } }; r = await doe(START, "a.a.a"); assert.deepEqual([r.s, r.ls], [500, 0]);
});
await toets("tester doorloopt start tot en met bestel", async () => {
  const a = await doe(START, "a.a.a"); assert.equal(a.s, 200); assert.equal(a.d.checkout, 77); assert.equal(a.cors, "http://localhost:8768");
  const c = { checkout: 77, token: a.d.token };
  assert.equal((await doe({ actie: "verzend", ...c, verzend_id: "v" }, "a.a.a")).s, 200);
  assert.equal((await doe({ actie: "betaal", ...c, betaal_id: "p|m" }, "a.a.a")).s, 200);
  const b = await doe({ actie: "bestel", ...c, akkoord: true }, "a.a.a"); assert.equal(b.d.order_id, 9);
});
await toets("checkout van een ander is niet over te nemen", async () => {
  const a = await doe(START, "a.a.a"), r = await doe({ actie: "bestel", checkout: 77, token: a.d.token, akkoord: true }, "b.b.b");
  assert.deepEqual([r.s, r.ls], [422, 0]);
});
await toets("limiet op beginnen en op bestellen", async () => {
  const a = await doe(START, "a.a.a");
  stand = { limiet: "start" }; let r = await doe(START, "a.a.a"); assert.deepEqual([r.s, r.d.code, r.ls], [429, "limiet", 0]);
  stand = { limiet: "bestel" }; r = await doe({ actie: "bestel", checkout: 77, token: a.d.token, akkoord: true }, "a.a.a");
  assert.equal(r.s, 429); assert.ok(!ls.some((x) => x.includes("/order")), "geen order");
});
await toets("onbekende actie, ook van het prototype", async () => {
  for (const actie of ["x", "toString", "constructor"]) assert.equal((await doe({ actie }, "a.a.a")).s, 400);
});
console.log(process.exitCode ? "NIET GOED" : `ALLE ${n} TOETSEN GOED`);
