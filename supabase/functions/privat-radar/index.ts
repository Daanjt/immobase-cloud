// ============================================================
// Supabase Edge Function:  privat-radar
// Privater Wohnungsradar (nicht D&T): neue Flatfox-Inserate, die auf die
// Suchkriterien in app_config 'privat_radar_kriterien' (JSON) passen,
// landen in public.privat_radar und werden per Mail gemeldet.
// Standard: Stadt Zuerich (8000-8099), unbefristet, unmoebliert,
// Balkon oder Terrasse, ab 50 m2, max. CHF 4000 brutto.
// Empfaenger: Feld "empfaenger" in privat_radar_kriterien.
// ?tage=14 sucht rueckwirkend (sonst ab Cursor), ?still=1 ohne Mail.
// ============================================================
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { istAdminOderServer, verweigert } from "../_shared/auth.ts";

const FLATFOX = "https://flatfox.ch/api/v1/public-listing/";
const PAGE = 100;
const MAX_SCAN = 4000;
const WOHNEN = new Set(["APARTMENT","ATTIC","DUPLEX","STUDIO","ROOF_FLAT","MAISONETTE","TERRACE_FLAT","LOFT","ATTIC_FLAT","HOUSE","FLAT"]);
const STANDARD: Record<string, any> = { plz_von: 8000, plz_bis: 8099, max_preis: 4000, min_flaeche: 50, balkon: true, empfaenger: "" };

const negiert = (t: string, i: number) => /(nicht|keine?n?|ohne|not|no|un)\s*$/i.test(t.slice(Math.max(0, i - 14), i));
function textTrifft(r: any, rx: RegExp): boolean {
  for (const f of [r.description_title, r.pitch_title, r.public_title, r.short_title, r.description]) {
    const t = String(f || "").replace(/[*_#]+/g, "");
    for (const m of t.matchAll(new RegExp(rx.source, "gi"))) if (!negiert(t, m.index ?? 0)) return true;
  }
  return false;
}
const BEFRIST = /(befrist|befr\.|zwischennutzung|zwischenmiete|untermiete|temporär|temporaer|temporary|fixed[- ]term|limited (period|time|term))/;
const MOEBLIERT = /(möbliert|moebliert|furnished|möbiliert)/;
const WG = /(wg-zimmer|wg zimmer|zimmer in (einer )?wg|shared flat|flat ?share|room available|room in a|mitbewohner)/;
const BALKON = /(balkon|terrasse|loggia|balcon|balcony|terrace|dachgarten|sitzplatz)/;

function bildUrl(c: any): string | null {
  const u = c && typeof c === "object" ? (c.url_listing_search || c.url_thumb_m || c.url) : null;
  return u ? (String(u).startsWith("http") ? u : `https://flatfox.ch${u}`) : null;
}

function preis(r: any): number | null {
  if (r.rent_gross) return Number(r.rent_gross);
  if (r.rent_net) return Number(r.rent_net) + Number(r.rent_charges || 0);
  return r.price_display ? Number(r.price_display) : null;
}

Deno.serve(async (req) => {
  if (!(await istAdminOderServer(req))) return verweigert({});
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const url = new URL(req.url);
  const { data: cfgRows } = await sb.from("app_config").select("key,value").in("key", ["privat_radar_kriterien", "privat_radar_cursor"]);
  const cfg = Object.fromEntries((cfgRows || []).map((x: any) => [x.key, x.value]));
  let k = { ...STANDARD };
  try { if (cfg.privat_radar_kriterien) k = { ...k, ...JSON.parse(cfg.privat_radar_kriterien) }; } catch (_e) { /* Standard */ }
  // ?bilder=1: Bilder bestehender Eintraege neu holen (alte, falsche Bild-URLs)
  if (url.searchParams.get("bilder") === "1") {
    const { data: alt } = await sb.from("privat_radar").select("flatfox_pk").or("bild.is.null,bild.like.%/w-480/%").limit(200);
    let ok = 0;
    for (const x of alt || []) {
      try {
        const r = await fetch(`${FLATFOX}?pk=${x.flatfox_pk}&expand=cover_image&limit=1`, { headers: { "User-Agent": "Mozilla/5.0 (privat-radar)" } });
        const d = await r.json();
        const it = (d.results || []).find((y: any) => String(y.pk) === String(x.flatfox_pk));
        const b = it ? bildUrl(it.cover_image) : null;
        if (b) { await sb.from("privat_radar").update({ bild: b }).eq("flatfox_pk", x.flatfox_pk); ok++; }
      } catch (_e) { /* naechster */ }
    }
    return json({ geprueft: (alt || []).length, aktualisiert: ok });
  }
  const tage = Number(url.searchParams.get("tage") || 0);
  let cursor = cfg.privat_radar_cursor ? new Date(cfg.privat_radar_cursor).getTime() : 0;
  if (tage > 0) cursor = Date.now() - tage * 86400000;
  if (!cursor) cursor = Date.now() - 2 * 86400000;

  const ff = async (off: number, lim = PAGE) => {
    const r = await fetch(`${FLATFOX}?limit=${lim}&offset=${off}&expand=cover_image`, { headers: { "User-Agent": "Mozilla/5.0 (privat-radar)" } });
    if (!r.ok) throw new Error(`flatfox ${r.status}`);
    return await r.json();
  };
  const total = (await ff(0, 1)).count;
  let neuster = cursor, gescannt = 0, fertig = false;
  const treffer: any[] = [];
  for (let off = Math.max(0, total - PAGE); off >= 0 && gescannt < MAX_SCAN && !fertig; off -= PAGE) {
    let d; try { d = await ff(off); } catch (_e) { continue; }
    for (const r of d.results ?? []) {
      gescannt++;
      const c = r.created ? new Date(r.created).getTime() : 0;
      if (c > neuster) neuster = c;
      if (c <= cursor) { fertig = true; continue; }
      if (r.offer_type !== "RENT" || r.status !== "act") continue;
      const z = Number(r.zipcode); if (Array.isArray(k.plz_liste) && k.plz_liste.length ? !k.plz_liste.map(Number).includes(z) : !(z >= k.plz_von && z <= k.plz_bis)) continue;
      if (r.object_category && !WOHNEN.has(r.object_category)) continue;
      if (r.is_furnished || r.object_type === "FURNISHED_FLAT" || textTrifft(r, MOEBLIERT)) continue;
      if (r.is_temporary || textTrifft(r, BEFRIST)) continue;
      if (r.object_category === "SINGLE_ROOM" || r.object_type === "SHARED_FLAT" || textTrifft(r, WG)) continue;
      const p = preis(r); if (!p || p > k.max_preis) continue;
      const m2 = Number(r.livingspace ?? r.surface_living ?? 0); if (!m2 || m2 < k.min_flaeche) continue;
      if (k.balkon) {
        const attr = Array.isArray(r.attributes) && r.attributes.some((a: any) => a?.name === "balconygarden");
        if (!(attr || ["TERRACE_FLAT", "ROOF_FLAT"].includes(r.object_type) || textTrifft(r, BALKON))) continue;
      }
      treffer.push({
        flatfox_pk: r.pk, adresse: [r.street, `${r.zipcode} ${r.city}`].filter(Boolean).join(", "),
        zimmer: r.number_of_rooms ? Number(r.number_of_rooms) : null, flaeche: m2, preis: p,
        frei_ab: r.moving_date || (r.moving_date_type === "imm" ? "sofort" : r.moving_date_type === "agr" ? "nach Vereinbarung" : null),
        titel: r.description_title || r.public_title, url: `https://flatfox.ch${r.short_url || r.url}`,
        bild: bildUrl(r.cover_image),
        ff_created: r.created,
      });
    }
  }
  let neu: any[] = [];
  if (treffer.length) {
    const { data, error } = await sb.from("privat_radar").upsert(treffer, { onConflict: "flatfox_pk", ignoreDuplicates: true }).select("*");
    if (error) return json({ error: error.message }, 500);
    neu = data || [];
  }
  await sb.from("app_config").upsert({ key: "privat_radar_cursor", value: new Date(neuster).toISOString() }, { onConflict: "key" });

  let mail = null;
  if (neu.length && k.empfaenger && url.searchParams.get("still") !== "1") {
    const chf = (n: number) => "CHF " + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "'");
    const karten = neu.sort((a, b) => a.preis - b.preis).map((x) => `
      <div style="border:1px solid #e6e0d6;border-radius:10px;padding:14px;margin:0 0 12px">
        ${x.bild ? `<a href="${x.url}"><img src="${x.bild}" alt="" style="width:100%;max-width:480px;border-radius:6px;display:block;margin-bottom:10px"></a>` : ""}
        <div style="font-size:16px;color:#1f1d1a"><a href="${x.url}" style="color:#1f1d1a;text-decoration:none">${esc(x.adresse)}</a></div>
        <div style="font-size:14px;color:#5a5448;margin-top:4px">${x.zimmer ?? "?"} Zimmer · ${x.flaeche} m² · <b>${chf(x.preis)}</b>${x.frei_ab ? " · frei ab " + esc(String(x.frei_ab)) : ""}</div>
        ${x.titel ? `<div style="font-size:13px;color:#8a8174;margin-top:4px">${esc(String(x.titel)).slice(0, 140)}</div>` : ""}
        <div style="margin-top:8px"><a href="${x.url}" style="color:#9b4a3e">Inserat auf Flatfox ansehen</a></div>
      </div>`).join("");
    const html = `<div style="font-family:Aptos,Arial,sans-serif;max-width:560px">
      <div style="font-size:18px;margin-bottom:6px">${neu.length} neue Wohnung${neu.length > 1 ? "en" : ""} für dich</div>
      <div style="font-size:13px;color:#8a8174;margin-bottom:14px">${Array.isArray(k.plz_liste) && k.plz_liste.length ? "Kreis " + (k.kreise || "") : "Stadt Zürich"} · unbefristet · unmöbliert · Balkon/Terrasse · ab ${k.min_flaeche} m² · bis ${chf(k.max_preis)}</div>
      ${karten}</div>`;
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST", headers: { Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: "Wohnungsradar <noreply@dthomes.ch>", to: [k.empfaenger],
        subject: neu.length === 1 ? `Neue Wohnung: ${neu[0].adresse}, ${chf(neu[0].preis)}` : `${neu.length} neue Wohnungen in Zürich`, html }),
    });
    mail = r.ok ? "gesendet" : `Fehler ${r.status}: ${(await r.text()).slice(0, 200)}`;
    if (r.ok) await sb.from("privat_radar").update({ gemeldet_at: new Date().toISOString() }).in("flatfox_pk", neu.map((x) => x.flatfox_pk));
  }
  return json({ total, gescannt, treffer: treffer.length, neu: neu.length, mail });
});

function esc(s: string) { return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!)); }
function json(b: unknown, s = 200) { return new Response(JSON.stringify(b, null, 2), { status: s, headers: { "Content-Type": "application/json" } }); }
