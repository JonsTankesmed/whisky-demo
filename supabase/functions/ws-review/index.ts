// ws-review: review van Words of Whisky of WhiskyNotes bij een nieuwe fles zoeken, een fragment
// vastleggen en plaatsen. De regels staan in kern.mjs; hier alleen de toegang en de opslag.
//
// Toegang: een ingelogde gebruiker met rol 'beheer' of 'beoordelaar'. Vraagt supabase/ws_reviews.sql.
// Geen geheimen, geen taalmodel, niets naar Lightspeed.
//
// Aanroep (POST, JSON): { actie, fles, ... }
//   zoek     { opnieuw? }                                      kandidaten van Words of Whisky, één keer per fles
//   haal     { link }                                          artikel als losse zinnen, met een vingerafdruk
//   bewaar   { link, vingerafdruk, van, tot, botteling, andere_uitgave, score }   legt het voorstel vast
//   besluit  { status: geplaatst | niet | voorstel, versie }
// Antwoord: { rij } of { artikel }, of { fout } met een tekst voor Jack.
import { createClient } from "npm:@supabase/supabase-js@2";
import { behandel, Melding } from "./kern.mjs";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { fout: "alleen POST" });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const userDb = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    });
    const sb = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: wie } = await userDb.auth.getUser();
    if (!wie?.user) return json(401, { fout: "niet ingelogd" });
    const { data: toegang } = await sb.from("ws_toegang").select("rol").eq("user_id", wie.user.id).maybeSingle();
    if (toegang?.rol !== "beheer" && toegang?.rol !== "beoordelaar") return json(403, { fout: "geen toegang" });

    const db = {
      async product(fles: string) {
        const { data, error } = await sb.from("ws_ls_producten").select("titel,merk,ls_aangemaakt").eq("ls_id", Number(fles)).maybeSingle();
        if (error) throw error;
        return data;
      },
      async peildatum() {
        const { data, error } = await sb.rpc("ws_seo_peildatum");
        if (error) throw error;
        return data as string;
      },
      async rij(fles: string) {
        const { data, error } = await sb.from("ws_reviews").select("*").eq("fles", Number(fles)).maybeSingle();
        if (error) throw error;
        return data;
      },
      async zet(fles: string, velden: Record<string, unknown>, versie: number | null) {
        const q = versie === null
          ? sb.from("ws_reviews").insert({ fles: Number(fles), ...velden })
          : sb.from("ws_reviews").update(velden).eq("fles", Number(fles)).eq("versie", versie);
        const { data, error } = await q.select().maybeSingle();
        if (error?.code === "23505") return null; // een ander was net eerder
        if (error) throw error;
        return data;
      },
    };
    const body = await req.json().catch(() => null);
    return json(200, await behandel(body, { db, haal: fetch, wie: wie.user.id }));
  } catch (e) {
    if (e instanceof Melding) return json(e.status, { fout: e.message });
    console.error("ws-review", e);
    return json(500, { fout: "Er ging iets mis. Probeer het later opnieuw." });
  }
});
