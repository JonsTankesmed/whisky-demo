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
  const uit: Record<string, { variant: number; prijs: number | null; te_koop: boolean }> = {};
  for (const r of data ?? []) {
    const te_koop = !(r.voorraad_bijgehouden && (r.voorraad ?? 0) <= 0);
    const k = String(r.product_ls_id), al = uit[k];
    if (!al || (!al.te_koop && te_koop)) uit[k] = { variant: r.ls_id, prijs: r.prijs_incl, te_koop };
  }
  return json({ producten: uit }, 200);
});
