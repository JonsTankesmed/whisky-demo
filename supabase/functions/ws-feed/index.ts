// Whiskysite: PROEFFEED voor Google Merchant Center (TSV). Om na te kijken, niet voor campagnes.
// Openbaar en alleen lezen (GET). Alleen gegevens die ook op whiskysite.nl staan: GEEN voorraadaantallen,
// inkoop, marge of orders. Raakt Lightspeed niet. Barcodes ontbreken nog: de sync haalt ze niet op.
// Prijs en voorraad zijn van de laatste nachtelijke sync. Is die mislukt of ouder dan 48 uur, dan komt er
// een foutmelding in plaats van verouderde prijzen. Nooit een halve feed.
// Uitrollen met verify_jwt uit, zoals ws-mand: Google en Dennis kunnen geen sleutel meesturen.
import { createClient } from "npm:@supabase/supabase-js@2";
import { feedRegel, naarTsv } from "./kern.mjs";

const WHISKY = [1037697, 1037923, 1037925, 1036277, 1050138, 1037926, 1050382, 1050383]; // zie ws-ls-sync
const BLAD = 1000, GELDIG_MS = 3600_000, MAX_OUD_MS = 48 * 3600_000;
let bewaard: { tsv: string; tot: number } | null = null;
let bezig: Promise<string> | null = null;

async function maak(): Promise<string> {
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: sync, error: sFout } = await db.from("ws_ls_sync_log").select("klaar_op")
    .eq("onderdeel", "prijzen").eq("soort", "volledig").eq("status", "ok")
    .order("klaar_op", { ascending: false }).limit(1).maybeSingle();
  if (sFout || !sync?.klaar_op || Date.now() - Date.parse(sync.klaar_op) > MAX_OUD_MS) throw new Error("sync te oud");

  const whisky = new Set<number>();
  for (let van = 0; ; van += BLAD) {
    const { data, error } = await db.from("ws_ls_categorie_producten").select("product_ls_id")
      .in("categorie_ls_id", WHISKY).order("categorie_ls_id").order("product_ls_id").range(van, van + BLAD - 1);
    if (error) throw new Error("categorieën");
    for (const x of data) whisky.add(x.product_ls_id);
    if (data.length < BLAD) break;
  }

  const regels: string[][] = [];
  for (let na = 0; ;) {
    const { data, error } = await db.from("ws_ls_varianten")
      .select("ls_id,titel,prijs_incl,voorraad,voorraad_bijgehouden,p:ws_ls_producten!inner(ls_id,titel,merk,url,zichtbaar,afbeelding_url,inhoud:ruwe_data->>content,zichtbaarheid:ruwe_data->>visibility)")
      .eq("p.zichtbaar", true).gt("ls_id", na).order("ls_id").limit(BLAD);
    if (error) throw new Error("producten");
    for (const x of data as any[]) { const r = feedRegel(x, whisky); if (r) regels.push(r); }
    if (data.length < BLAD) break;
    na = (data[data.length - 1] as any).ls_id;
  }
  if (!regels.length) throw new Error("leeg");
  return naarTsv(regels);
}

Deno.serve(async (req) => {
  const kop = { "X-Robots-Tag": "noindex", "X-Content-Type-Options": "nosniff" };
  if (req.method !== "GET" && req.method !== "HEAD") return new Response("alleen GET", { status: 405, headers: kop });
  try {
    if (!bewaard || bewaard.tot < Date.now()) {
      bezig ??= maak().finally(() => { bezig = null; });
      bewaard = { tsv: await bezig, tot: Date.now() + GELDIG_MS };
    }
    return new Response(req.method === "HEAD" ? null : bewaard.tsv, { headers: { ...kop,
      "Content-Type": "text/tab-separated-values; charset=utf-8", "Cache-Control": "public, max-age=3600",
      "Content-Disposition": 'inline; filename="whiskysite-proeffeed.tsv"' } });
  } catch (e) {
    console.error("ws-feed:", e instanceof Error ? e.message : "fout");
    return new Response("De feed is nu niet beschikbaar.", { status: 503, headers: { ...kop, "Retry-After": "3600" } });
  }
});
