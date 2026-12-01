// Whiskysite: EENMALIG. Haalt de productbeelden uit de openbare bucket ws-beelden van het oude
// project (TankeSmed-Web) en zet ze in de bucket ws-beelden van dit project.
// Kopieert alleen openbare beelden die hier nog ontbreken; herhaald aanroepen kan dus geen kwaad.
// Draait kort na de verhuizing en wordt daarna verwijderd.
// Gebruikt geen sleutels van het oude project: de bron is openbaar leesbaar.
import { createClient } from "npm:@supabase/supabase-js@2";

const BRON = "https://fbtsezpjutzhvjodexpa.supabase.co/storage/v1/object/public/ws-beelden/";
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ fout: "alleen POST" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;

  const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: rijen, error } = await db.from("ws_beelden").select("product_id").order("product_id");
  if (error) return json({ fout: "ws_beelden niet leesbaar" }, 500);

  const { data: al } = await db.storage.from("ws-beelden").list("", { limit: 1000 });
  const bestaat = new Set((al ?? []).map((o) => o.name));
  let gelukt = 0, overgeslagen = 0;
  const mislukt: string[] = [];
  for (const r of rijen ?? []) {
    const naam = `${r.product_id}.webp`;
    if (!/^[0-9]+\.webp$/.test(naam)) { mislukt.push(naam); continue; }
    if (bestaat.has(naam)) { overgeslagen++; continue; }
    const res = await fetch(BRON + naam);
    if (!res.ok) { mislukt.push(naam + " (" + res.status + ")"); continue; }
    const { error: upFout } = await db.storage.from("ws-beelden")
      .upload(naam, await res.arrayBuffer(), { contentType: "image/webp", upsert: true });
    if (upFout) mislukt.push(naam + " (upload)"); else gelukt++;
  }
  return json({ totaal: rijen?.length ?? 0, gelukt, overgeslagen, mislukt });
});
