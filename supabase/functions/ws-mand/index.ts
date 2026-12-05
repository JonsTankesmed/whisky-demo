// Whiskysite: winkelmand-hulp. Geeft per product-id het variant-id terug dat whiskysite.nl
// in /cart/add/{variant}/ verwacht, plus actuele prijs en of hij te koop is.
// Openbaar (geen login): het variant-id staat ook in de broncode van whiskysite.nl.
// Geeft GEEN voorraadaantallen, inkoopprijzen of andere handelsgegevens terug.
// Alleen lezen uit Supabase; raakt Lightspeed niet.
import { createClient } from "npm:@supabase/supabase-js@2";

// Toegestane websites (CORS). Per omgeving instelbaar met het geheim WS_TOEGESTAAN
// (komma-gescheiden, bv. "http://localhost:8768"); zonder instelling geldt de vaste lijst.
const TOEGESTAAN = (Deno.env.get("WS_TOEGESTAAN") ?? "").split(",").map((s) => s.trim()).filter(Boolean)
  .concat(["https://jonstankesmed.github.io", "https://www.whiskysite.nl", "http://localhost:8765"]);
const cors = (origin: string | null) => ({
  "Access-Control-Allow-Origin": origin && TOEGESTAAN.includes(origin) ? origin : TOEGESTAAN[0],
  "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});

Deno.serve(async (req) => {
  const h = cors(req.headers.get("Origin"));
  const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...h, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response(null, { headers: h });
  if (req.method !== "POST") return json({ fout: "alleen POST" }, 405);

  let body: { ids?: unknown } = {};
  try { body = await req.json(); } catch { return json({ fout: "ongeldige invoer" }, 400); }
  const ids = Array.isArray(body.ids)
    ? [...new Set(body.ids.map((x) => String(x)).filter((x) => /^\d{1,12}$/.test(x)))].slice(0, 40).map(Number)
    : [];
  if (!ids.length) return json({ fout: "geen product-ids" }, 400);

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data, error } = await db.from("ws_ls_varianten")
    .select("ls_id,product_ls_id,prijs_incl,voorraad,voorraad_bijgehouden").in("product_ls_id", ids);
  if (error) return json({ fout: "opzoeken mislukt" }, 500);

  // Per product één variant: bij voorkeur een die te koop is, anders de eerste.
  type Regel = { ls_id: number; product_ls_id: number; prijs_incl: number | null; voorraad: number | null; voorraad_bijgehouden: boolean | null };
  const uit: Record<string, { variant: number; prijs: number | null; te_koop: boolean }> = {};
  const neem = (rijen: Regel[] | null, sleutel: (r: Regel) => string | undefined) => {
    for (const r of rijen ?? []) {
      const k = sleutel(r); if (!k) continue;
      const te_koop = !(r.voorraad_bijgehouden && (r.voorraad ?? 0) <= 0), al = uit[k];
      if (!al || (!al.te_koop && te_koop)) uit[k] = { variant: r.ls_id, prijs: r.prijs_incl, te_koop };
    }
  };
  neem(data as Regel[], (r) => String(r.product_ls_id));

  // Niet gevonden op nummer: de site kent de fles onder het nummer van de kennisbank. Staat die
  // fles in deze winkel onder een ander nummer (testwinkel), dan wijst ws_koppeling de weg.
  // Alleen zekere koppelingen. Bestaat de tabel niet, dan blijft het bij het resultaat op nummer.
  const mist = ids.filter((i) => !uit[String(i)]);
  if (mist.length) {
    const { data: kop } = await db.from("ws_koppeling").select("ls_id,kennis_id")
      .in("kennis_id", mist.map(String)).eq("zekerheid", "zeker");
    if (kop?.length) {
      const naar = new Map(kop.map((k) => [Number(k.ls_id), String(k.kennis_id)]));
      const { data: v2 } = await db.from("ws_ls_varianten")
        .select("ls_id,product_ls_id,prijs_incl,voorraad,voorraad_bijgehouden").in("product_ls_id", [...naar.keys()]);
      neem(v2 as Regel[], (r) => naar.get(Number(r.product_ls_id)));
    }
  }
  return json({ producten: uit }, 200);
});
