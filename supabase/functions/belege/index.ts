// belege - Rechnungen und Quittungen: KI-Erkennung und Verbuchung als Ausgabe in bexio.
// Aktionen: erkennen {id}, konten, config_speichern {config}, verbuchen {id}
// Nur ImmoBase-Admins (oder Server). Der bexio-Token kommt aus app_config (Verwaltung > bexio).
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { PDFDocument, StandardFonts } from "https://esm.sh/pdf-lib@1.17.1";
import { istAdminOderServer, verweigert } from "../_shared/auth.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const j = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const BX = "https://api.bexio.com";

export const KATEGORIEN_STANDARD = [
  "Möbel & Einrichtung", "Reinigung", "Reparaturen & Unterhalt", "Material & Verbrauch",
  "Miete Hauptmietverträge", "Nebenkosten & Energie", "Internet & Telefon", "Software & Abos",
  "Werbung & Inserate", "Versicherungen", "Gebühren & Verwaltung", "Transport & Umzug", "Sonstiges",
];

function b64(buf: ArrayBuffer) {
  const a = new Uint8Array(buf); let s = "";
  for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000));
  return btoa(s);
}
const datumOk = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) ? v : null;
const zahlOk = (v: unknown) => { const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(/'/g, "").replace(",", ".")); return isFinite(n) ? Math.round(n * 100) / 100 : null; };

// Quittungen, die nur im Mailtext stehen (z.B. Online-Shops, weitergeleitete Belege):
// Text aus dem HTML holen und als einfaches PDF ablegen, damit der Beleg wie ein Anhang behandelt wird.
function htmlZuText(html: string): string {
  return html
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>(?!\n)/gi, "\n").replace(/<\/(p|div|tr|li|h[1-6]|table)>/gi, "\n").replace(/<\/t[dh]>/gi, "  ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(+n))
    .replace(/[ \t\u00a0]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
async function textZuPdf(titel: string, text: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const sauber = (t: string) => t.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, "-").replace(/\u20ac/g, "EUR").replace(/[^\x09\x0a\x20-\x7e\xa0-\xff]/g, "");
  const zeilen: string[] = [];
  for (const roh of sauber(titel + "\n\n" + text).split("\n")) {
    let rest = roh;
    while (font.widthOfTextAtSize(rest, 10) > 495) {
      let k = rest.length; while (k > 1 && font.widthOfTextAtSize(rest.slice(0, k), 10) > 495) k--;
      const sp = rest.lastIndexOf(" ", k); const cut = sp > 20 ? sp : k;
      zeilen.push(rest.slice(0, cut)); rest = rest.slice(cut).trimStart();
    }
    zeilen.push(rest);
  }
  let page = doc.addPage([595, 842]); let y = 800;
  for (const z of zeilen.slice(0, 900)) {
    if (y < 50) { page = doc.addPage([595, 842]); y = 800; }
    page.drawText(z, { x: 50, y, size: 10, font }); y -= 14;
  }
  return await doc.save();
}

// KI liest einen Beleg aus. Mit pruefen=true entscheidet sie zusaetzlich, ob es ueberhaupt
// eine Rechnung/Quittung an D&T ist (fuer Mail-Anhaenge).
async function analysiere(key: string, model: string, daten: string, mime: string, katListe: string[], pruefen: boolean): Promise<any> {
  const quelle = mime.includes("pdf")
    ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: daten } }
    : { type: "image", source: { type: "base64", media_type: /png|webp|gif/.test(mime) ? mime : "image/jpeg", data: daten } };
  const heute = new Date().toISOString().slice(0, 10);
  const pruef = pruefen ? `Zuerst: Ist das eine Rechnung, Quittung oder Zahlungsaufforderung, die D&T Homes / D&T Partners GmbH (oder Daan bzw. Martijn Theijse für D&T) selbst bezahlen muss oder bezahlt hat? NICHT gemeint sind: Rechnungen oder Einzahlungsscheine, die D&T an eigene Mieter oder Gäste stellt, Mietverträge, Protokolle, Offerten ohne Zahlungsaufforderung, Kontoauszüge, Lohnabrechnungen, Werbung, Fotos, Logos, Ausweise. Setze "ist_beleg" entsprechend.\n` : "";
  const prompt = `Das ist ein Dokument an die Firma D&T Homes (D&T Partners GmbH, möblierte Wohnungen und WG-Zimmer in Zürich). Heute ist ${heute}.
${pruef}Lies es aus und antworte NUR mit einem JSON-Objekt ohne weiteren Text:
{${pruefen ? '"ist_beleg": true|false, "grund": kurz warum, ' : ""}"lieferant": Name des Ausstellers, "titel": kurze Beschreibung was gekauft/verrechnet wurde (max 60 Zeichen, deutsch), "rechnungsnummer": string oder null, "rechnungsdatum": "YYYY-MM-DD" oder null, "faellig_am": "YYYY-MM-DD" oder null (Zahlungsfrist; aus Zahlungsbedingungen wie "30 Tage" berechnen), "betrag": Gesamtbetrag inkl. MWST als Zahl, "waehrung": "CHF" oder andere, "mwst_betrag": Zahl oder null, "kategorie": genau eine aus ${JSON.stringify(katListe)}, "bereits_bezahlt": true wenn es eine Quittung, ein Kassenbon oder ein bereits bezahlter Beleg ist (Kartenzahlung, "bezahlt", "Quittung"), sonst false, "bezahlt_am": "YYYY-MM-DD" oder null, "objekt_adresse": Liefer- oder Objektadresse falls angegeben, sonst null, "sicherheit": "hoch"|"mittel"|"tief"}
Keine Kontonummern oder IBAN ausgeben.`;
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model, max_tokens: 900, messages: [{ role: "user", content: [quelle, { type: "text", text: prompt }] }] }),
  });
  const res = await r.json();
  if (!r.ok) throw new Error(res?.error?.message || "KI-Fehler");
  const txt = (res.content || []).map((c: any) => c.text || "").join("");
  const m = txt.match(/\{[\s\S]*\}/);
  if (!m) throw new Error("Keine Daten erkannt");
  const e = JSON.parse(m[0]);
  delete e.iban;
  return e;
}
function felderAus(e: any, katListe: string[], b: any = {}) {
  return {
    lieferant: b.lieferant || (e.lieferant ? String(e.lieferant).slice(0, 120) : null),
    titel: b.titel || (e.titel ? String(e.titel).slice(0, 80) : null),
    rechnungsnummer: b.rechnungsnummer || (e.rechnungsnummer ? String(e.rechnungsnummer).slice(0, 60) : null),
    rechnungsdatum: b.rechnungsdatum || datumOk(e.rechnungsdatum),
    faellig_am: b.faellig_am || datumOk(e.faellig_am),
    betrag: b.betrag ?? zahlOk(e.betrag),
    waehrung: (e.waehrung && /^[A-Z]{3}$/.test(e.waehrung)) ? e.waehrung : (b.waehrung || "CHF"),
    mwst_betrag: b.mwst_betrag ?? zahlOk(e.mwst_betrag),
    kategorie: b.kategorie || (katListe.includes(e.kategorie) ? e.kategorie : "Sonstiges"),
  };
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (!(await istAdminOderServer(req))) return verweigert(cors);
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  try {
    const p = await req.json();
    const { data: cfgRows } = await sb.from("app_config").select("key,value")
      .in("key", ["bexio_api_token", "bexio_belege_config", "anthropic_api_key", "anthropic_model"]);
    const cfg: Record<string, string> = {};
    (cfgRows || []).forEach((r: any) => (cfg[r.key] = r.value));
    let bcfg: any = {};
    try { bcfg = cfg.bexio_belege_config ? JSON.parse(cfg.bexio_belege_config) : {}; } catch { bcfg = {}; }
    const kategorien: string[] = (bcfg.kategorien || []).map((k: any) => k.name).filter(Boolean);
    const katListe = kategorien.length ? kategorien : KATEGORIEN_STANDARD;
    const token = cfg.bexio_api_token || Deno.env.get("BEXIO_API_TOKEN") || "";
    const bx = async (method: string, path: string, body?: unknown) => {
      const r = await fetch(BX + path, { method, headers: { Authorization: `Bearer ${token}`, Accept: "application/json", "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
      const t = await r.text(); let d: any = null; try { d = t ? JSON.parse(t) : null; } catch { d = t; }
      return { ok: r.ok, status: r.status, data: d };
    };
    const bxFehler = (r: any) => {
      const d = r.data; const m = d && (d.message || d.error || (d.errors && JSON.stringify(d.errors)));
      return `bexio ${r.status}${m ? ": " + String(m).slice(0, 300) : ""}`;
    };

    // ── Einstellungen ─────────────────────────────────────────
    if (p.aktion === "konten") {
      const basis = { config: bcfg, kategorien_standard: KATEGORIEN_STANDARD };
      if (!token) return j({ ...basis, error: "Kein bexio-Token hinterlegt." });
      const [acc, bank, tax] = await Promise.all([bx("GET", "/2.0/accounts?limit=2000"), bx("GET", "/3.0/banking/accounts?limit=200"), bx("GET", "/3.0/taxes?scope=active&types=pre_tax&limit=200")]);
      if (!acc.ok) return j({ ...basis, error: bxFehler(acc) });
      return j({
        ...basis,
        konten: (acc.data || []).filter((a: any) => a.is_active !== false && !a.is_locked && ![3, 4, 5].includes(+a.account_type))
          .map((a: any) => ({ id: a.id, nr: a.account_no, name: a.name, typ: a.account_type })),
        bankkonten: bank.ok ? (bank.data || []).map((b: any) => ({ id: b.id, name: b.name || b.bank_name })) : [],
        steuern: tax.ok ? (tax.data || []).map((t: any) => {
          const roh = String(t.display_name || t.name || "");
          const art = /investment/.test(roh) ? "Investitionen" : /import/.test(roh) ? "Import" : "Material/Dienstleistungen";
          const name = t.code ? `${t.code} · ${+t.value}%${String(t.code).toUpperCase() === "V00" ? " · ohne MWST" : ` · Vorsteuer ${art}`}` : (roh.startsWith("lib.") ? `Vorsteuer ${art} ${t.value}%` : roh);
          return { id: t.id, name, satz: t.value };
        }) : [],
      });
    }
    if (p.aktion === "config_speichern") {
      const c = p.config || {};
      const sauber = {
        kategorien: (c.kategorien || []).filter((k: any) => k && String(k.name || "").trim())
          .map((k: any) => ({ name: String(k.name).trim().slice(0, 60), konto_id: k.konto_id ? +k.konto_id : null })),
        zahlwege: (c.zahlwege || []).filter((z: any) => z && String(z.name || "").trim())
          .map((z: any) => ({ name: String(z.name).trim().slice(0, 40), bank_id: z.bank_id ? +z.bank_id : null })),
        tax_id: c.tax_id ? +c.tax_id : null,
      };
      const { error } = await sb.from("app_config").upsert({ key: "bexio_belege_config", value: JSON.stringify(sauber), updated_at: new Date().toISOString() }, { onConflict: "key" });
      if (error) return j({ error: error.message });
      return j({ ok: true, config: sauber });
    }

    // ── Rechnungen aus dem Postfach holen (Cron alle 15 Min.) ─
    if (p.aktion === "mail_scan") {
      const { data: mc } = await sb.from("app_config").select("key,value").in("key", ["belege_postfach", "belege_mail_seit", "graph_tenant_id", "graph_client_id", "graph_client_secret", "graph_mailbox"]);
      const g: Record<string, string> = {}; (mc || []).forEach((r: any) => (g[r.key] = r.value));
      const postfach = (g.belege_postfach || "").trim().toLowerCase();
      if (!postfach) return j({ ok: true, info: "kein Postfach" });
      const key = Deno.env.get("ANTHROPIC_API_KEY") || cfg.anthropic_api_key || "";
      if (!key) return j({ error: "Kein Anthropic-Schlüssel" });
      const tr = await fetch(`https://login.microsoftonline.com/${g.graph_tenant_id}/oauth2/v2.0/token`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: g.graph_client_id, client_secret: g.graph_client_secret, grant_type: "client_credentials", scope: "https://graph.microsoft.com/.default" }) });
      const gt = (await tr.json().catch(() => ({}))).access_token;
      if (!gt) return j({ error: "Kein Graph-Token" });
      const H = { Authorization: `Bearer ${gt}` };
      const box = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(postfach)}`;
      const ab = new Date(Math.max(new Date(g.belege_mail_seit || Date.now()).getTime(), Date.now() - (+p.tage || 3) * 86400000));
      const flt = encodeURIComponent(`receivedDateTime ge ${ab.toISOString()} and hasAttachments eq true`);
      const lr = await fetch(`${box}/messages?$filter=${flt}&$orderby=receivedDateTime desc&$top=50&$select=id,internetMessageId,subject,from,receivedDateTime,webLink`, { headers: H });
      const lj = await lr.json().catch(() => ({}));
      if (!lr.ok) return j({ error: "Graph: " + (lj?.error?.message || lr.status) });
      const start = Date.now(); const ergebnis: any[] = [];
      const IGNORIEREN = /^(noreply|no-reply)@dthomes\.ch$|@(evorest\.ch|skribble\.com|airbnb\.com|booking\.com|homegate\.ch|smg\.ch|flatfox\.ch|wgzimmer\.ch)$/i;
      // bexio: Lieferanten (z.B. NeuFi) schicken ihre Rechnungen "via bexio.com". Nur unsere eigenen
      // bexio-Mails (D&T als Absender) und bexio-Systemmails ueberspringen, Lieferantenrechnungen pruefen.
      const eigeneBexio = (adr: string, name: string) => /@bexio\.com$/i.test(adr) && (!/ via bexio/i.test(name) || /D&T|D & T|Theijse/i.test(name));
      const model = Deno.env.get("ANTHROPIC_MODEL") || cfg.anthropic_model || "claude-sonnet-5";
      // Doppelte Rechnungen vermeiden (z.B. gleiche Rechnung einmal als Anhang und einmal als bexio-Link):
      // gleiche Rechnungsnummer vom gleichen Lieferanten, die nicht ignoriert ist = schon vorhanden.
      const norm = (x: unknown) => String(x || "").toLowerCase().replace(/[^a-z0-9]/g, "");
      const schonErfasst = async (nr: unknown, lief: unknown): Promise<number | null> => {
        const n = String(nr || "").trim(); if (!n) return null;
        const { data } = await sb.from("belege").select("id,lieferant,ignoriert").eq("rechnungsnummer", n.slice(0, 60)).limit(10);
        const l = norm(lief);
        const t = (data || []).find((r: any) => !r.ignoriert && (!l || !norm(r.lieferant) || norm(r.lieferant).includes(l.slice(0, 6)) || l.includes(norm(r.lieferant).slice(0, 6))));
        return t ? t.id : null;
      };
      for (const m of (lj.value || [])) {
        if (Date.now() - start > 100000) break;
        const von = String(m.from?.emailAddress?.address || "").toLowerCase();
        const mid = String(m.internetMessageId || m.id);
        if (IGNORIEREN.test(von) || eigeneBexio(von, String(m.from?.emailAddress?.name || ""))) continue;
        const ar = await fetch(`${box}/messages/${m.id}/attachments?$select=id,name,contentType,size,isInline`, { headers: H });
        const aj = await ar.json().catch(() => ({}));
        for (const a of (aj.value || [])) {
          if (Date.now() - start > 100000) break;
          if (a["@odata.type"] && !/fileAttachment/.test(a["@odata.type"])) continue;
          const ct = String(a.contentType || "").toLowerCase(), nm = String(a.name || "");
          const istPdf = ct.includes("pdf") || /\.pdf$/i.test(nm), istBild = /^image\/(jpe?g|png|webp|heic)/.test(ct);
          if (!istPdf && !istBild) continue;
          if (a.isInline || (istBild && a.size < 60000) || a.size > 12 * 1024 * 1024) continue;
          // Graph-IDs aendern sich, wenn die Mail in einen anderen Ordner verschoben wird:
          // daher Mail-ID (internetMessageId) + Dateiname + Grösse als stabiler Schlüssel
          const anhangKey = (nm + "|" + a.size).slice(0, 200);
          const { data: gesehen } = await sb.from("belege_mail_log").select("ergebnis").eq("message_id", mid).eq("attachment_id", anhangKey).maybeSingle();
          if (gesehen) continue;
          const { data: schon } = await sb.from("belege").select("id").eq("mail_message_id", mid).eq("datei_name", nm.slice(0, 150)).limit(1);
          if (schon && schon.length) { await sb.from("belege_mail_log").upsert({ message_id: mid, attachment_id: anhangKey, ergebnis: "doppelt", beleg_id: schon[0].id }); continue; }
          const log = async (erg: string, info: string | null, beleg_id: number | null = null) => {
            await sb.from("belege_mail_log").upsert({ message_id: mid, attachment_id: anhangKey, ergebnis: erg, info: info ? info.slice(0, 300) : null, beleg_id });
            ergebnis.push({ betreff: m.subject, datei: nm, ergebnis: erg, info });
          };
          try {
            const fr = await fetch(`${box}/messages/${m.id}/attachments/${a.id}`, { headers: H });
            const fj = await fr.json();
            if (!fj.contentBytes) { await log("fehler", "kein Inhalt"); continue; }
            const mime = istPdf ? "application/pdf" : (ct.includes("png") ? "image/png" : ct.includes("webp") ? "image/webp" : "image/jpeg");
            if (ct.includes("heic")) { await log("uebersprungen", "HEIC"); continue; }
            const e = await analysiere(key, model, fj.contentBytes, mime, katListe, true);
            if (!e.ist_beleg) { await log("kein_beleg", e.grund || null); continue; }
            const dop = await schonErfasst(e.rechnungsnummer, e.lieferant);
            if (dop) { await log("doppelt", "Rechnung " + e.rechnungsnummer + " schon erfasst", dop); continue; }
            const bytes = Uint8Array.from(atob(fj.contentBytes), (c) => c.charCodeAt(0));
            const jetzt = new Date();
            const pfad = `belege/${jetzt.getFullYear()}/${jetzt.getTime()}-${Math.random().toString(36).slice(2, 8)}.${istPdf ? "pdf" : "jpg"}`;
            const up = await sb.storage.from("documents").upload(pfad, bytes, { contentType: mime, upsert: false });
            if (up.error) { await log("fehler", up.error.message); continue; }
            const { data: ins, error: ie } = await sb.from("belege").insert({
              datei_pfad: pfad, datei_name: nm.slice(0, 150), mime_type: mime, hochgeladen_von: "E-Mail",
              quelle: "mail", mail_message_id: mid, mail_attachment_id: anhangKey,
              mail_absender: (m.from?.emailAddress?.name ? m.from.emailAddress.name + " <" + von + ">" : von).slice(0, 200),
              mail_betreff: String(m.subject || "").slice(0, 200), mail_empfangen: m.receivedDateTime, mail_weblink: m.webLink || null,
              erkennung_status: "fertig", erkannt: e, ...felderAus(e, katListe),
            }).select("id").single();
            if (ie) { await log("fehler", ie.message); continue; }
            await log("beleg", e.lieferant || null, ins.id);
          } catch (err) { await log("fehler", String((err as Error).message || err)); }
        }
      }
      // Lieferantenrechnungen via bexio ohne Anhang: nur ein Link auf network.bexio.com/invoice/<id>.
      // Das PDF liegt unter <link>/pdf und wird gleich verarbeitet wie ein Anhang.
      const fltB = encodeURIComponent(`receivedDateTime ge ${ab.toISOString()} and from/emailAddress/address eq 'noreply@bexio.com'`);
      const br = await fetch(`${box}/messages?$filter=${fltB}&$top=50&$select=id,internetMessageId,subject,from,receivedDateTime,webLink,hasAttachments,body`, { headers: H });
      const bj = await br.json().catch(() => ({}));
      if (!br.ok) ergebnis.push({ fehler: "Graph (bexio-Link): " + (bj?.error?.message || br.status) });
      for (const m of (br.ok ? (bj.value || []) : [])) {
        if (Date.now() - start > 110000) break;
        if (m.hasAttachments) continue;
        const von = String(m.from?.emailAddress?.address || "").toLowerCase();
        if (eigeneBexio(von, String(m.from?.emailAddress?.name || ""))) continue;
        const link = String(m.body?.content || "").match(/https:\/\/network\.bexio\.com\/invoice\/[a-f0-9]{20,}/i);
        if (!link) continue;
        const mid = String(m.internetMessageId || m.id);
        const nm = (String(m.subject || "Rechnung").replace(/[^\w\- ]+/g, "").trim() || "Rechnung") + ".pdf";
        const anhangKey = ("link|" + link[0]).slice(0, 200);
        const { data: gesehen } = await sb.from("belege_mail_log").select("ergebnis").eq("message_id", mid).eq("attachment_id", anhangKey).maybeSingle();
        if (gesehen) continue;
        const log = async (erg: string, info: string | null, beleg_id: number | null = null) => {
          await sb.from("belege_mail_log").upsert({ message_id: mid, attachment_id: anhangKey, ergebnis: erg, info: info ? info.slice(0, 300) : null, beleg_id });
          ergebnis.push({ betreff: m.subject, datei: nm, ergebnis: erg, info });
        };
        const nrBetreff = String(m.subject || "").match(/(\d{6,})/);
        const vorab = nrBetreff ? await schonErfasst(nrBetreff[1], ((String(m.from?.emailAddress?.name || "").match(/\(([^)]*?)\s+via bexio/i) || [])[1] || "")) : null;
        if (vorab) { await log("doppelt", "Rechnung " + nrBetreff![1] + " schon erfasst", vorab); continue; }
        try {
          const pr = await fetch(link[0] + "/pdf");
          const buf = new Uint8Array(await pr.arrayBuffer());
          if (!pr.ok || buf.length < 500 || String.fromCharCode(...buf.slice(0, 4)) !== "%PDF") { await log("fehler", "PDF über bexio-Link nicht abrufbar"); continue; }
          let bin = ""; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
          const e = await analysiere(key, model, btoa(bin), "application/pdf", katListe, true);
          if (!e.ist_beleg) { await log("kein_beleg", e.grund || null); continue; }
          const dop = await schonErfasst(e.rechnungsnummer, e.lieferant);
          if (dop) { await log("doppelt", "Rechnung " + e.rechnungsnummer + " schon erfasst", dop); continue; }
          const pfad = `belege/${new Date().getFullYear()}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.pdf`;
          const up = await sb.storage.from("documents").upload(pfad, buf, { contentType: "application/pdf", upsert: false });
          if (up.error) { await log("fehler", up.error.message); continue; }
          const { data: ins, error: ie } = await sb.from("belege").insert({
            datei_pfad: pfad, datei_name: nm.slice(0, 150), mime_type: "application/pdf", hochgeladen_von: "E-Mail",
            quelle: "mail", mail_message_id: mid, mail_attachment_id: anhangKey,
            mail_absender: (m.from?.emailAddress?.name ? m.from.emailAddress.name + " <" + von + ">" : von).slice(0, 200),
            mail_betreff: String(m.subject || "").slice(0, 200), mail_empfangen: m.receivedDateTime, mail_weblink: m.webLink || null,
            erkennung_status: "fertig", erkannt: e, ...felderAus(e, katListe),
          }).select("id").single();
          if (ie) { await log("fehler", ie.message); continue; }
          await log("beleg", e.lieferant || null, ins.id);
        } catch (err) { await log("fehler", String((err as Error).message || err)); }
      }
      // Belege nur im Mailtext (kein Anhang, kein bexio-Link): z.B. Online-Quittungen oder weitergeleitete Belege
      const BELEG_BETREFF = /(beleg|quittung|rechnung|receipt|invoice|bestellbest|order confirmation|kaufbest|zahlungsbest|payment confirmation)/i;
      const fltT = encodeURIComponent(`receivedDateTime ge ${ab.toISOString()} and hasAttachments eq false`);
      // Viele Mails ohne Anhang: nur die Betreffzeilen holen (alle Seiten), den Text nur fuer passende Mails
      const kandidaten: any[] = [];
      let nextT: string | null = `${box}/messages?$filter=${fltT}&$orderby=receivedDateTime desc&$top=100&$select=id,internetMessageId,subject,from,receivedDateTime,webLink`;
      for (let seite = 0; nextT && seite < 5; seite++) {
        const tr2 = await fetch(nextT, { headers: H });
        const tj2 = await tr2.json().catch(() => ({}));
        if (!tr2.ok) { ergebnis.push({ fehler: "Graph (Mailtext): " + (tj2?.error?.message || tr2.status) }); break; }
        for (const m of (tj2.value || [])) if (BELEG_BETREFF.test(String(m.subject || ""))) kandidaten.push(m);
        nextT = tj2["@odata.nextLink"] || null;
      }
      for (const m of kandidaten) {
        const brr = await fetch(`${box}/messages/${m.id}?$select=body`, { headers: H });
        m.body = (await brr.json().catch(() => ({})))?.body;
        if (Date.now() - start > 120000) break;
        if (!BELEG_BETREFF.test(String(m.subject || ""))) continue;
        const von = String(m.from?.emailAddress?.address || "").toLowerCase();
        if (IGNORIEREN.test(von) || /@bexio\.com$/i.test(von)) continue;
        const html = String(m.body?.content || "");
        if (/network\.bexio\.com\/invoice\//i.test(html)) continue;
        const text = htmlZuText(html);
        if (text.length < 80) continue;
        const mid = String(m.internetMessageId || m.id);
        const anhangKey = "mailtext";
        const { data: gesehen } = await sb.from("belege_mail_log").select("ergebnis").eq("message_id", mid).eq("attachment_id", anhangKey).maybeSingle();
        if (gesehen) continue;
        const nm = (String(m.subject || "Beleg").replace(/^(fwd?|wg|aw|re):\s*/i, "").replace(/[^\w\- ]+/g, "").trim() || "Beleg").slice(0, 80) + ".pdf";
        const log = async (erg: string, info: string | null, beleg_id: number | null = null) => {
          await sb.from("belege_mail_log").upsert({ message_id: mid, attachment_id: anhangKey, ergebnis: erg, info: info ? info.slice(0, 300) : null, beleg_id });
          ergebnis.push({ betreff: m.subject, datei: nm, ergebnis: erg, info });
        };
        try {
          const kopf = `${m.subject || ""}\nVon: ${m.from?.emailAddress?.name || ""} <${von}>\nEmpfangen: ${m.receivedDateTime || ""}`;
          const buf = await textZuPdf(kopf, text.slice(0, 40000));
          let bin = ""; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
          // Von Daan oder Martijn selbst weitergeleitet (Fwd/WG): sie wollen es als Beleg, also nicht nochmals pruefen
          const weitergeleitet = /^\s*(fwd?|wg|fw)\s*:/i.test(String(m.subject || "")) && /theijse/i.test(String(m.from?.emailAddress?.name || "") + " " + von);
          const e = await analysiere(key, model, btoa(bin), "application/pdf", katListe, !weitergeleitet);
          if (!weitergeleitet && !e.ist_beleg) { await log("kein_beleg", e.grund || null); continue; }
          const dop = await schonErfasst(e.rechnungsnummer, e.lieferant);
          if (dop) { await log("doppelt", "Rechnung " + e.rechnungsnummer + " schon erfasst", dop); continue; }
          const pfad = `belege/${new Date().getFullYear()}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.pdf`;
          const up = await sb.storage.from("documents").upload(pfad, buf, { contentType: "application/pdf", upsert: false });
          if (up.error) { await log("fehler", up.error.message); continue; }
          const { data: ins, error: ie } = await sb.from("belege").insert({
            datei_pfad: pfad, datei_name: nm.slice(0, 150), mime_type: "application/pdf", hochgeladen_von: "E-Mail",
            quelle: "mail", mail_message_id: mid, mail_attachment_id: anhangKey,
            mail_absender: (m.from?.emailAddress?.name ? m.from.emailAddress.name + " <" + von + ">" : von).slice(0, 200),
            mail_betreff: String(m.subject || "").slice(0, 200), mail_empfangen: m.receivedDateTime, mail_weblink: m.webLink || null,
            erkennung_status: "fertig", erkannt: e, ...felderAus(e, katListe),
          }).select("id").single();
          if (ie) { await log("fehler", ie.message); continue; }
          await log("beleg", e.lieferant || null, ins.id);
        } catch (err) { await log("fehler", String((err as Error).message || err)); }
      }
      return j({ ok: true, mails: (lj.value || []).length, ergebnis });
    }

    const id = +p.id;
    if (!id) return j({ error: "Beleg fehlt." });
    const { data: b, error: bErr } = await sb.from("belege").select("*").eq("id", id).maybeSingle();
    if (bErr || !b) return j({ error: "Beleg nicht gefunden." });
    const holeDatei = async () => {
      const { data, error } = await sb.storage.from("documents").download(b.datei_pfad);
      if (error || !data) throw new Error("Datei nicht gefunden");
      return data;
    };

    // ── KI-Erkennung ─────────────────────────────────────────
    if (p.aktion === "erkennen") {
      const key = Deno.env.get("ANTHROPIC_API_KEY") || cfg.anthropic_api_key || "";
      if (!key) return j({ error: "Kein Anthropic-Schlüssel hinterlegt." });
      await sb.from("belege").update({ erkennung_status: "laeuft", erkennung_fehler: null }).eq("id", id);
      try {
        const datei = await holeDatei();
        const mime = (b.mime_type || datei.type || "").toLowerCase();
        const daten = b64(await datei.arrayBuffer());
        const e = await analysiere(key, Deno.env.get("ANTHROPIC_MODEL") || cfg.anthropic_model || "claude-sonnet-5", daten, mime, katListe, false);
        const upd: Record<string, unknown> = { erkennung_status: "fertig", erkannt: e, ...felderAus(e, katListe, b) };
        await sb.from("belege").update(upd).eq("id", id);
        return j({ ok: true, erkannt: e });
      } catch (err) {
        await sb.from("belege").update({ erkennung_status: "fehler", erkennung_fehler: String((err as Error).message || err).slice(0, 300) }).eq("id", id);
        return j({ error: "Erkennung fehlgeschlagen: " + String((err as Error).message || err) });
      }
    }

    // ── Verbuchen in bexio (als bezahlte Ausgabe) ────────────
    if (p.aktion === "verbuchen") {
      if (!token) { await sb.from("belege").update({ bexio_status: "fehler", bexio_fehler: "Kein bexio-Token hinterlegt (unten bei Einstellungen)." }).eq("id", id); return j({ error: "Kein bexio-Token hinterlegt." }); }
      if (b.zahlung_status !== "bezahlt" || !b.bezahlt_am) return j({ error: "Erst als bezahlt bestätigen." });
      if (b.bexio_status === "verbucht" && !p.neu) return j({ ok: true, schon: true });
      if (!(+b.betrag > 0)) return j({ error: "Betrag fehlt." });
      if (b.waehrung && b.waehrung !== "CHF") return j({ error: "Fremdwährung: bitte in bexio manuell verbuchen." });
      const fehler = async (msg: string, extra: Record<string, unknown> = {}) => {
        await sb.from("belege").update({ bexio_status: "fehler", bexio_fehler: msg.slice(0, 500), ...extra }).eq("id", id);
        return j({ error: msg });
      };
      const kat = (bcfg.kategorien || []).find((k: any) => k.name === b.kategorie);
      const kontoId = kat && kat.konto_id;
      if (!kontoId) return await fehler(`Für die Kategorie "${b.kategorie || "-"}" ist noch kein bexio-Konto zugeordnet (unten bei Einstellungen).`);
      const zw = (bcfg.zahlwege || []).find((z: any) => z.name === b.bezahlt_via) || (bcfg.zahlwege || [])[0];
      const bankId = zw && zw.bank_id;
      if (!bankId) return await fehler("Für diesen Zahlweg ist noch kein bexio-Bankkonto zugeordnet (unten bei Einstellungen).");
      await sb.from("belege").update({ bexio_status: "laeuft", bexio_fehler: null }).eq("id", id);
      try {
        let expId = b.bexio_id as string | null;
        if (expId && p.neu) {
          const dr = await bx("PUT", `/4.0/expenses/${expId}/bookings/DRAFT`);
          if (!dr.ok) return await fehler("Buchung in bexio konnte nicht geöffnet werden: " + bxFehler(dr));
        }
        let uuid = b.bexio_datei_uuid as string | null;
        if (!uuid) {
          const datei = await holeDatei();
          const fd = new FormData();
          fd.append("file", new File([datei], b.datei_name || ("beleg-" + id + (String(b.mime_type).includes("pdf") ? ".pdf" : ".jpg")), { type: b.mime_type || datei.type || "application/octet-stream" }));
          const up = await fetch(BX + "/3.0/files", { method: "POST", headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, body: fd });
          const ut = await up.text(); let ud: any = null; try { ud = JSON.parse(ut); } catch { ud = ut; }
          if (!up.ok) return await fehler(bxFehler({ status: up.status, data: ud }));
          uuid = Array.isArray(ud) ? ud[0]?.uuid : ud?.uuid;
          if (!uuid) return await fehler("bexio hat keine Datei-ID zurückgegeben");
          await sb.from("belege").update({ bexio_datei_uuid: uuid }).eq("id", id);
        }
        const titel = [b.lieferant, b.titel].filter(Boolean).join(": ").slice(0, 80) || ("Beleg " + id);
        // bexio verlangt fuer jede Ausgabe einen Steuercode; ohne MWST-Pflicht der 0%-Vorsteuercode
        let taxId = bcfg.tax_id || null;
        if (!taxId) {
          const tx = await bx("GET", "/3.0/taxes?scope=active&types=pre_tax&limit=200");
          const v00 = (tx.data || []).find((t: any) => String(t.code || "").toUpperCase() === "V00");
          taxId = v00 ? v00.id : null;
        }
        const body: Record<string, unknown> = {
          title: titel, paid_on: b.bezahlt_am, currency_code: "CHF", amount: +b.betrag,
          bank_account_id: bankId, booking_account_id: kontoId, attachment_ids: [uuid],
          address: null, tax_id: taxId,
        };
        if (expId) {
          // Beim Aktualisieren muss die von bexio vergebene Belegnummer mitgeschickt werden
          const alt = await bx("GET", `/4.0/expenses/${expId}`);
          const nr = alt.ok && alt.data && alt.data.document_no;
          const upd = await bx("PUT", `/4.0/expenses/${expId}`, { ...body, document_no: (p.document_no ? String(p.document_no) : "") || nr || ("IB-" + id) });
          if (!upd.ok) return await fehler(bxFehler(upd));
        } else {
          const cr = await bx("POST", "/4.0/expenses", body);
          if (!cr.ok) return await fehler(bxFehler(cr));
          expId = String(cr.data?.id || "");
          if (!expId) return await fehler("bexio hat keine Ausgaben-ID zurückgegeben");
          await sb.from("belege").update({ bexio_id: expId }).eq("id", id);
        }
        const done = await bx("PUT", `/4.0/expenses/${expId}/bookings/DONE`);
        if (!done.ok) return await fehler("Ausgabe in bexio angelegt, aber nicht verbucht: " + bxFehler(done));
        await sb.from("belege").update({ bexio_status: "verbucht", bexio_fehler: null, verbucht_am: new Date().toISOString() }).eq("id", id);
        return j({ ok: true, bexio_id: expId });
      } catch (err) {
        return await fehler(String((err as Error).message || err));
      }
    }
    return j({ error: "Unbekannte Aktion" }, 400);
  } catch (e) {
    return j({ error: String((e as Error).message || e) });
  }
});
