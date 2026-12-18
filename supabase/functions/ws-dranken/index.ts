// Whiskysite: flessen van een andere drank (rum, gin) voor de drankomgevingen in de demo.
// Openbaar (GET, geen login), zoals ws-mand. Alleen gegevens die ook op whiskysite.nl staan:
// naam, merk, prijs, doorgestreepte prijs, foto, productadres en of de fles te koop is.
// GEEN voorraadaantallen, inkoop, marge of orders. Alleen lezen uit Supabase; raakt Lightspeed niet.
// Besluit John 18-12-2026 (rumproef). Uitrollen met verify_jwt uit.
//
// Welke flessen: de koppelingen van de Lightspeed-categorie (ws_ls_categorie_producten, gevuld door
// ws-ls-sync v11, onderdeel "acties"). Zolang die er nog niet zijn, een noodweg op productnaam,
// zonder flessen uit de whiskycategorieën en zonder vatnamen (rum cask, rum finish). Het antwoord
// zegt welke weg is gebruikt ("bron"), zodat de demo dat eerlijk kan tonen.
import { createClient } from "npm:@supabase/supabase-js@2";

// Alleen deze categorieën zijn openbaar op te vragen (hoofdcategorieën uit Lightspeed).
const DRANKEN: Record<string, { cat: number; zoek: string; naam: RegExp; niet: RegExp }> = {
  "1038383": { cat: 1038383, zoek: "titel.ilike.%rum%,titel.ilike.%rhum%,titel.ilike.%ron%", naam: /\b(rum|rhum|ron)\b/i, niet: /\b(cask|barrel|finish|whisk(e)?y|malt|bourbon|rye)\b/i }, // rum
  "1038389": { cat: 1038389, zoek: "titel.ilike.%gin%", naam: /\bgin\b/i, niet: /\b(cask|barrel|finish|whisk(e)?y|malt)\b/i },                        // gin
};
const WHISKY = [1037697, 1037923, 1037925, 1036277, 1050138, 1037926, 1050382, 1050383]; // zie ws-ls-sync
const BLAD = 1000, GELDIG_MS = 15 * 60_000;
const bewaard = new Map<string, { body: string; tot: number }>();

const TOEGESTAAN = (Deno.env.get("WS_TOEGESTAAN") ?? "").split(",").map((s) => s.trim()).filter(Boolean)
  .concat(["https://jonstankesmed.github.io", "https://www.whiskysite.nl", "http://localhost:8765"]);
const cors = (origin: string | null) => ({
  "Access-Control-Allow-Origin": origin && TOEGESTAAN.includes(origin) ? origin : TOEGESTAAN[0],
  "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Vary": "Origin",
});

async function alle<T>(maak: (van: number, tot: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const uit: T[] = [];
  for (let van = 0; ; van += BLAD) {
    const { data, error } = await maak(van, van + BLAD - 1);
    if (error) throw new Error("lezen mislukt");
    uit.push(...(data ?? []));
    if ((data ?? []).length < BLAD) return uit;
  }
}

async function maak(sleutel: string): Promise<string> {
  const d = DRANKEN[sleutel];
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  // 1. Welke producten: eerst de Lightspeed-categorie.
  let bron = "categorie";
  let ids = (await alle<{ product_ls_id: number }>((a, b) => db.from("ws_ls_categorie_producten")
    .select("product_ls_id").eq("categorie_ls_id", d.cat).order("product_ls_id").range(a, b))).map((x) => x.product_ls_id);

  type Prod = { ls_id: number; titel: string | null; merk: string | null; url: string | null; afbeelding_url: string | null; inhoud: string | null };
  const kolommen = "ls_id,titel,merk,url,afbeelding_url,inhoud:ruwe_data->>content";
  let prods: Prod[] = [];
  if (ids.length) {
    for (let i = 0; i < ids.length; i += 300) {
      const { data, error } = await db.from("ws_ls_producten").select(kolommen).eq("zichtbaar", true).in("ls_id", ids.slice(i, i + 300));
      if (error) throw new Error("producten");
      prods.push(...(data as Prod[]));
    }
  } else {
    // 2. Noodweg op naam, zonder whisky.
    bron = "naam";
    const whisky = new Set((await alle<{ product_ls_id: number }>((a, b) => db.from("ws_ls_categorie_producten")
      .select("product_ls_id").in("categorie_ls_id", WHISKY).order("categorie_ls_id").order("product_ls_id").range(a, b)))
      .map((x) => x.product_ls_id));
    const kand = await alle<Prod>((a, b) => db.from("ws_ls_producten").select(kolommen).eq("zichtbaar", true)
      .or(d.zoek).order("ls_id").range(a, b));
    prods = kand.filter((p) => !whisky.has(p.ls_id) && d.naam.test(p.titel ?? "") && !d.niet.test(p.titel ?? ""));
  }
  ids = prods.map((p) => p.ls_id);

  // 3. Prijs en te koop uit de varianten (geen aantallen naar buiten).
  type Var = { product_ls_id: number; prijs_incl: number | null; prijs_oud_incl: number | null; voorraad: number | null; voorraad_bijgehouden: boolean | null };
  const per = new Map<number, { prijs: number | null; oud: number | null; te_koop: boolean }>();
  for (let i = 0; i < ids.length; i += 300) {
    const { data, error } = await db.from("ws_ls_varianten")
      .select("product_ls_id,prijs_incl,prijs_oud_incl,voorraad,voorraad_bijgehouden").in("product_ls_id", ids.slice(i, i + 300));
    if (error) throw new Error("varianten");
    for (const v of data as Var[]) {
      const te_koop = !(v.voorraad_bijgehouden && (v.voorraad ?? 0) <= 0), al = per.get(v.product_ls_id);
      if (!al || (!al.te_koop && te_koop)) per.set(v.product_ls_id, { prijs: v.prijs_incl, oud: v.prijs_oud_incl, te_koop });
    }
  }

  const schoon = (s: string | null) => (s ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || null;
  const producten = prods.map((p) => {
    const v = per.get(p.ls_id);
    return { id: String(p.ls_id), naam: p.titel ?? "", merk: p.merk ?? null, inhoud: schoon(p.inhoud),
      prijs: v?.prijs ?? null, oud: v?.oud && v.prijs && v.oud > v.prijs ? v.oud : null,
      img: p.afbeelding_url ?? null, url: p.url ? "https://www.whiskysite.nl/nl/" + p.url + ".html" : null,
      te_koop: v ? v.te_koop : false };
  }).filter((p) => p.prijs != null).sort((a, b) => a.naam.localeCompare(b.naam));

  return JSON.stringify({ categorie: d.cat, bron, aantal: producten.length, opgehaald: new Date().toISOString(), producten });
}

Deno.serve(async (req) => {
  const h = cors(req.headers.get("Origin"));
  if (req.method === "OPTIONS") return new Response(null, { headers: h });
  const kop = { ...h, "Content-Type": "application/json; charset=utf-8", "X-Robots-Tag": "noindex" };
  if (req.method !== "GET") return new Response(JSON.stringify({ fout: "alleen GET" }), { status: 405, headers: kop });
  const sleutel = new URL(req.url).searchParams.get("cat") ?? "";
  if (!DRANKEN[sleutel]) return new Response(JSON.stringify({ fout: "onbekende categorie" }), { status: 400, headers: kop });
  try {
    let b = bewaard.get(sleutel);
    if (!b || b.tot < Date.now()) { b = { body: await maak(sleutel), tot: Date.now() + GELDIG_MS }; bewaard.set(sleutel, b); }
    return new Response(b.body, { headers: { ...kop, "Cache-Control": "public, max-age=600" } });
  } catch (e) {
    console.error("ws-dranken:", e instanceof Error ? e.message : "fout");
    return new Response(JSON.stringify({ fout: "nu niet beschikbaar" }), { status: 503, headers: kop });
  }
});
