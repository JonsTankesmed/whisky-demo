// ws-seo-schrijf: schrijft per fles een SEO-titel en meta-omschrijving (Nederlands) en bewaart
// die als concept in ws_seo. Jack ziet de tekst onder het smaakprofiel; zijn akkoord daarop
// keurt beide goed (supabase/ws_seo_auto.sql). Er wordt niets gepubliceerd en niets naar
// Lightspeed geschreven.
//
// Toegang: een ingelogde gebruiker met rol 'beheer' of 'beoordelaar' (het beheer start het schrijven
// vanzelf, ook bij Jack). Kosten blijven begrensd door de daglimiet.
// Geheim: WS_ANTHROPIC_API_KEY (alleen server-side, zetten met tools/ws-geheimen.ps1).
// Optioneel: WS_SEO_MODEL (standaard claude-opus-5-5), WS_SEO_DAGLIMIET (standaard 200 flessen per dag).
//
// Aanroep (POST, JSON):
//   { flessen: [{ id, streek, land, assen:[rook,zoet,fruit,kruidig] }], proef?: true }
//   - hooguit 20 flessen per aanroep; titel en merk komen uit ws_ls_producten, niet van de aanroeper
//   - gewoon: alleen flessen van na de peildatum zonder tekst (of met een onaangeraakte automatische
//     tekst die opnieuw moet); bewaart wat de harde controles doorstaat
//   - proef: bewaart niets en geeft de teksten met de uitkomst van de controles terug
//     (voor de steekproef en tools/seotoets.js --bestand)
// Zuinig: één aanroep van het model per portie, vaste korte systeemprompt, hooguit één herkansing
// voor teksten die zakken. Een fles die al een tekst heeft wordt niet opnieuw geschreven.
import { createClient } from "npm:@supabase/supabase-js@2";
import Anthropic from "npm:@anthropic-ai/sdk";
import { controleer, MAX_OMS, MAX_TITEL } from "./controle.mjs";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const env = (n: string) => (Deno.env.get("WS_" + n) ?? Deno.env.get(n) ?? "").trim();

const MAX_PER_AANROEP = 20;
const MODEL = env("SEO_MODEL") || "claude-opus-5-5";
const DAGLIMIET = Math.max(1, parseInt(env("SEO_DAGLIMIET") || "200", 10) || 200);

const SYSTEEM = `Je schrijft voor een Nederlandse whiskywinkel per fles een SEO-titel en een meta-omschrijving.

Regels, zonder uitzondering:
- Gebruik alleen de gegevens die je per fles krijgt: titel, merk, streek, land en het smaakprofiel. Verzin niets: geen vat, rijping, jaartal, prijs, bekroning, verhaal of herkomst die er niet staat.
- Getallen (leeftijd, alcohol, inhoud) neem je letterlijk over zoals ze in de titel staan, of je laat ze weg. Reken niet om (dus niet "70 cl" als er "0,70 ltr" staat).
- Noem de soort (single malt, blended, bourbon, rye, cask strength) alleen als die in de titel staat. Anders schrijf je "whisky".
- SEO-titel: hooguit ${MAX_TITEL} tekens, begint met merk en naam van de fles. Mag eindigen op " | Whiskysite.nl" als dat past.
- Meta-omschrijving: 110 tot ${MAX_OMS} tekens, één of twee gewone zinnen: wat het is, waar het vandaan komt als dat gegeven is, en hoe het smaakt volgens het profiel.
- Smaakprofiel: vier assen van 0 tot 5 (rook, zoet, fruit, kruidig). Noem alleen een smaak waarvan de as 3 of hoger is. Is een as onbekend of zijn alle assen laag, noem dan geen smaak.
- Alcoholreclame: niets over gezondheid, ontspanning, prestaties, succes of jongeren; geen aansporing om (veel) te drinken of te kopen; geen superlatieven ("beste", "uniek", "perfect"); niets over prijs, korting, voorraad of levering.
- Afwisseling: geef de omschrijvingen van één aanvraag niet dezelfde opbouw. Wissel de opening af (de naam, de smaak, de herkomst of het formaat van de fles voorop) en varieer zinsbouw en woordkeus. Gebruik "is een whisky uit" en "het smaakprofiel is" elk hooguit twee keer per aanvraag. Zeg niets dubbel.
- Gangbaar Nederlands: "de Highlands", "de Lowlands", "de Schotse eilanden". Een whisky noem je whisky; alleen een fles die geen whisky is (zoals shochu) noem je bij zijn eigen soort.
- Nuchter Nederlands, geen uitroeptekens, geen hoofdletterwoorden, geen opmaak.

Geef voor elke fles precies één resultaat terug, met het id van die fles.`;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["teksten"],
  properties: {
    teksten: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "titel", "omschrijving"],
        properties: { id: { type: "string" }, titel: { type: "string" }, omschrijving: { type: "string" } },
      },
    },
  },
};

type Fles = { id: string; titel: string; merk: string; streek: string; land: string; assen: (number | null)[] };
type Tekst = { titel: string; omschrijving: string };
type Fout = { regel: string; detail: string };

async function schrijf(client: Anthropic, flessen: Fles[], vorige?: Record<string, { tekst: Tekst; fouten: Fout[] }>) {
  const invoer = flessen.map((f) => ({
    id: f.id, titel: f.titel, merk: f.merk, streek: f.streek || null, land: f.land || null,
    smaakprofiel: { rook: f.assen[0] ?? null, zoet: f.assen[1] ?? null, fruit: f.assen[2] ?? null, kruidig: f.assen[3] ?? null },
    ...(vorige && vorige[f.id]
      ? { vorige_poging: vorige[f.id].tekst, afgekeurd_omdat: vorige[f.id].fouten.map((x) => x.regel + ": " + x.detail) }
      : {}),
  }));
  const r = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
    system: [{ type: "text", text: SYSTEEM, cache_control: { type: "ephemeral" } }],
    messages: [{
      role: "user",
      content: (vorige ? "Schrijf deze teksten opnieuw; de vorige poging is afgekeurd om de genoemde reden.\n" : "Schrijf de teksten voor deze flessen.\n") +
        JSON.stringify(invoer),
    }],
    // deno-lint-ignore no-explicit-any
  } as any);
  if (r.stop_reason === "refusal") throw new Error("het model weigerde de aanvraag");
  if (r.stop_reason === "max_tokens") throw new Error("antwoord afgekapt");
  // deno-lint-ignore no-explicit-any
  const blok = (r.content as any[]).find((b) => b.type === "text");
  const uit: Record<string, Tekst> = {};
  for (const t of (JSON.parse(blok?.text ?? "{}").teksten ?? [])) {
    uit[String(t.id)] = { titel: String(t.titel ?? "").trim(), omschrijving: String(t.omschrijving ?? "").trim() };
  }
  return { teksten: uit, tokens_in: r.usage?.input_tokens ?? 0, tokens_uit: r.usage?.output_tokens ?? 0, model: r.model };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { fout: "alleen POST" });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const userDb = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    });
    const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: wie } = await userDb.auth.getUser();
    if (!wie?.user) return json(401, { fout: "niet ingelogd" });
    const { data: toegang } = await db.from("ws_toegang").select("rol").eq("user_id", wie.user.id).maybeSingle();
    if (toegang?.rol !== "beheer" && toegang?.rol !== "beoordelaar") return json(403, { fout: "alleen beheer en beoordelaar kunnen teksten laten schrijven" });

    const sleutel = env("ANTHROPIC_API_KEY");
    if (!sleutel) return json(503, { fout: "de schrijver is nog niet ingericht (geen sleutel op de server)" });

    const body = await req.json().catch(() => null);
    const proef = body?.proef === true;
    const gevraagd: Record<string, { streek: string; land: string; assen: (number | null)[] }> = {};
    for (const f of (Array.isArray(body?.flessen) ? body.flessen : [])) {
      const id = String(f?.id ?? "");
      if (!/^[0-9]{1,12}$/.test(id)) continue;
      const assen = (Array.isArray(f?.assen) ? f.assen : []).slice(0, 4)
        .map((v: unknown) => (typeof v === "number" && v >= 0 && v <= 5 ? Math.round(v) : null));
      gevraagd[id] = { streek: String(f?.streek ?? "").slice(0, 60), land: String(f?.land ?? "").slice(0, 60), assen };
    }
    const ids = Object.keys(gevraagd);
    if (!ids.length) return json(400, { fout: "geen flessen opgegeven" });
    if (ids.length > MAX_PER_AANROEP) return json(400, { fout: "hooguit " + MAX_PER_AANROEP + " flessen per aanroep" });

    const overgeslagen: { id: string; reden: string }[] = [];
    const { data: producten, error: e1 } = await db.from("ws_ls_producten")
      .select("ls_id,titel,merk,ls_aangemaakt").in("ls_id", ids.map(Number));
    if (e1) throw e1;
    const { data: peil, error: e2 } = await db.rpc("ws_seo_peildatum");
    if (e2) throw e2;
    const sleutels = ids.map((id) => "product:" + id);
    const { data: bestaand, error: e3 } = await db.from("ws_seo").select("sleutel,herkomst,opnieuw,status").in("sleutel", sleutels);
    if (e3) throw e3;
    // Heeft Jack de assen bijgesteld, dan gelden zijn cijfers, niet die van de aanroeper.
    const { data: oordelen, error: e4 } = await db.from("ws_antwoorden").select("vraag_id,waarde").in("vraag_id", sleutels);
    if (e4) throw e4;

    const perId = new Map((producten ?? []).map((p) => [String(p.ls_id), p]));
    const seo = new Map((bestaand ?? []).map((s) => [s.sleutel, s]));
    const bijgesteld = new Map<string, (number | null)[]>();
    for (const o of (oordelen ?? [])) {
      // deno-lint-ignore no-explicit-any
      const a = (o.waarde as any)?.w?.a;
      if (Array.isArray(a)) bijgesteld.set(o.vraag_id, a.slice(0, 4).map((v) => (typeof v === "number" ? v : null)));
    }

    const flessen: Fles[] = [];
    for (const id of ids) {
      const p = perId.get(id);
      if (!p || !p.titel) { overgeslagen.push({ id, reden: "staat niet in de winkel" }); continue; }
      const assen = bijgesteld.get("product:" + id) ?? gevraagd[id].assen;
      if (!assen.some((v) => v !== null)) { overgeslagen.push({ id, reden: "geen smaakprofiel" }); continue; }
      if (!proef) {
        if (!p.ls_aangemaakt || String(p.ls_aangemaakt).slice(0, 10) < String(peil)) {
          overgeslagen.push({ id, reden: "van voor de peildatum" }); continue;
        }
        const s = seo.get("product:" + id);
        if (s && !(s.herkomst === "automatisch" && s.opnieuw && s.status === "concept")) {
          overgeslagen.push({ id, reden: "heeft al een tekst" }); continue;
        }
      }
      flessen.push({ id, titel: p.titel, merk: p.merk ?? "", streek: gevraagd[id].streek, land: gevraagd[id].land, assen });
    }
    if (!flessen.length) return json(200, { bewaard: [], gezakt: [], overgeslagen, proef: [] });

    if (!proef) {
      const vandaag = new Date().toISOString().slice(0, 10) + "T00:00:00Z";
      const { count, error: e5 } = await db.from("ws_seo").select("sleutel", { count: "exact", head: true })
        .eq("herkomst", "automatisch").gte("voorgesteld_op", vandaag);
      if (e5) throw e5;
      if ((count ?? 0) + flessen.length > DAGLIMIET) {
        return json(429, { fout: "daglimiet bereikt (" + DAGLIMIET + " flessen per dag)", vandaag: count ?? 0 });
      }
    }

    const client = new Anthropic({ apiKey: sleutel });
    const eerste = await schrijf(client, flessen);
    let tokensIn = eerste.tokens_in, tokensUit = eerste.tokens_uit;
    const uitkomst: Record<string, { tekst: Tekst; fouten: Fout[] }> = {};
    for (const f of flessen) {
      const tekst = eerste.teksten[f.id] ?? { titel: "", omschrijving: "" };
      uitkomst[f.id] = { tekst, fouten: controleer(f, tekst) };
    }
    const opnieuw = flessen.filter((f) => uitkomst[f.id].fouten.length);
    if (opnieuw.length) {
      const tweede = await schrijf(client, opnieuw, uitkomst);
      tokensIn += tweede.tokens_in; tokensUit += tweede.tokens_uit;
      for (const f of opnieuw) {
        const tekst = tweede.teksten[f.id];
        if (tekst) uitkomst[f.id] = { tekst, fouten: controleer(f, tekst) };
      }
    }

    const verbruik = { model: eerste.model, tokens_in: tokensIn, tokens_uit: tokensUit, herkansingen: opnieuw.length };
    if (proef) {
      return json(200, {
        proef: flessen.map((f) => ({
          fles: { id: f.id, titel: f.titel, merk: f.merk, streek: f.streek, land: f.land, assen: f.assen },
          tekst: uitkomst[f.id].tekst, fouten: uitkomst[f.id].fouten,
        })),
        overgeslagen, verbruik,
      });
    }

    const goed = flessen.filter((f) => !uitkomst[f.id].fouten.length);
    let bewaard: string[] = [];
    if (goed.length) {
      const rijen = goed.map((f) => ({
        sleutel: "product:" + f.id, titel: uitkomst[f.id].tekst.titel, omschrijving: uitkomst[f.id].tekst.omschrijving,
        bron: { titel: f.titel, merk: f.merk, streek: f.streek, land: f.land, assen: f.assen, model: eerste.model },
      }));
      const { data, error } = await db.rpc("ws_seo_auto_zet", { rijen, door: wie.user.id });
      if (error) throw error;
      bewaard = (data ?? []) as string[];
    }
    return json(200, {
      bewaard,
      gezakt: flessen.filter((f) => uitkomst[f.id].fouten.length)
        .map((f) => ({ id: f.id, titel: f.titel, regels: uitkomst[f.id].fouten.map((x) => x.regel) })),
      overgeslagen, verbruik,
    });
  } catch (e) {
    console.error("ws-seo-schrijf", e);
    return json(500, { fout: "schrijven mislukt" });
  }
});
