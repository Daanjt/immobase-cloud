// whatsapp - Verwaltung des WhatsApp-Versands (YCloud). Nur Admin oder Service-Key.
// {aktion:"status"}              -> ist der Key gesetzt, Nummer, Vorlagen-Status, letzte Nachrichten
// {aktion:"vorlagen_einreichen"} -> Vorlagen (DE/EN) bei Meta zur Genehmigung einreichen
// {aktion:"ausstehend"}          -> Cron: Einladung zum Übernahmeprotokoll per WhatsApp (neue Protokolle)
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { istAdminOderServer, verweigert } from "../_shared/auth.ts";
import { waKey, waSenden, chatSprache, telefonVon, vorlagenEinreichen, VORLAGEN, normTelefon, WA_ABSENDER } from "../_shared/whatsapp.ts";
import { MEDIEN, LABEL, medienSpeichern } from "../_shared/wa-medien.ts";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const PORTAL = "https://mieter.dthomes.ch";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const fmt = (d: string | null) => { if (!d) return ""; const x = new Date(d); return isNaN(x.getTime()) ? "" : x.toLocaleDateString("de-CH", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Zurich" }); };

// Prueft mit der KI, ob eine automatische Bewerbungs-Erinnerung zum bisherigen Verlauf passt.
// Gibt {senden:boolean, grund, text} zurueck; bei Fehlern null (dann wird nichts gesendet).
async function nachfassPruefen(sb: any, ms: any[], link: string, wohnung: boolean) {
  try {
    const { data: cfg } = await sb.from("app_config").select("key,value").in("key", ["anthropic_api_key", "anthropic_model"]);
    const c: any = {}; (cfg || []).forEach((x: any) => { c[x.key] = x.value; });
    const apiKey = Deno.env.get("ANTHROPIC_API_KEY") || c.anthropic_api_key || "";
    const model = Deno.env.get("ANTHROPIC_MODEL") || c.anthropic_model || "claude-sonnet-5";
    if (!apiKey) return null;
    const verlauf = ms.slice(-40).map((m: any) => {
      const wer = m.richtung === "ein" ? "INTERESSENT" : (/^immobase/.test(String(m.quelle || "")) ? "TEAM (Mensch)" : "KI");
      const d = new Date(m.created_at).toLocaleString("de-CH", { timeZone: "Europe/Zurich", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
      return `[${d}] ${wer}: ${String(m.text || "").slice(0, 600)}`;
    }).join("\n");
    const system = `Du entscheidest für D&T Homes (Zimmer und Wohnungen in Zürich), ob ein Interessent per WhatsApp eine einmalige, freundliche Erinnerung bekommen soll, sich online zu bewerben (${link}).
Lies den GANZEN Verlauf. Sende NUR, wenn die Erinnerung wirklich passt und hilfreich ist. NICHT senden (senden=false), wenn zum Beispiel:
- das Team abgesagt hat oder gesagt hat, dass aktuell nichts Passendes da ist,
- das Team oder die KI versprochen hat, sich zu melden (Besichtigung, Termin, Rückfrage), oder eine Frage des Interessenten offen beim Team liegt,
- der Interessent schon versucht hat, sich zu bewerben, und dabei Probleme hat (dann braucht es einen Menschen, keine Erinnerung),
- der Interessent kein Interesse mehr hat, etwas anderes gefunden hat oder das Gespräch nicht um Zimmer/Wohnungen zur Miete geht,
- ihm in den letzten Tagen schon gesagt wurde, er solle sich online bewerben,
- eine Erinnerung sonst unpassend, aufdringlich oder verwirrend wirken würde.
Wenn du sendest: kurze Nachricht (2 bis 3 Sätze) in der Sprache, in der der Interessent schreibt, Du-Form im Deutschen, mit seinem Vornamen, falls er im Verlauf erkennbar ist (sonst ohne Namen, nie den Nachnamen oder Kontaktnamen raten), Link ${link} genau so, unterschrieben mit "Daan". Keine Gedankenstriche. Nichts erfinden, keine Termine zusagen.
Antworte NUR mit JSON: {"senden": true|false, "grund": "kurz auf Deutsch", "text": "Nachricht oder leer"}`;
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model, max_tokens: 500, system, messages: [{ role: "user", content: `Verlauf (älteste zuerst):\n${verlauf}\n\nSoll jetzt eine Erinnerung zur ${wohnung ? "Wohnungs" : "Zimmer"}-Bewerbung gesendet werden?` }] }),
    });
    if (!r.ok) return null;
    const j = await r.json();
    const t = (j.content || []).map((x: any) => x.text || "").join("");
    const m = t.match(/\{[\s\S]*\}/);
    if (!m) return null;
    const o = JSON.parse(m[0]);
    if (typeof o.senden !== "boolean") return null;
    if (o.text) o.text = String(o.text).replace(/\s+[–—]\s+/g, ", ").replace(/[–—]/g, "-");
    return o;
  } catch (_) { return null; }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (!(await istAdminOderServer(req))) return verweigert(CORS);
  const b = await req.json().catch(() => ({}));
  const sb = createClient(URL_, KEY);
  try {
    if (b.aktion === "status") {
      const key = waKey();
      const { data: log } = await sb.from("whatsapp_log").select("art, ref, status, fehler, created_at").order("created_at", { ascending: false }).limit(20);
      if (!key) return json({ aktiv: false, log });
      const h = { "X-API-Key": key };
      const nummern = await fetch("https://api.ycloud.com/v2/whatsapp/phoneNumbers?limit=10", { headers: h }).then((r) => r.json()).catch((e) => ({ fehler: String(e) }));
      const namen = Object.values(VORLAGEN).map((v) => v.name);
      const vorlagen = await fetch("https://api.ycloud.com/v2/whatsapp/templates?limit=100", { headers: h }).then((r) => r.json()).catch((e) => ({ fehler: String(e) }));
      return json({ aktiv: true, nummern: (nummern.items || []).map((n: any) => ({ nummer: n.phoneNumber, name: n.verifiedName, status: n.status, qualitaet: n.qualityRating })),
        vorlagen: (vorlagen.items || []).filter((v: any) => namen.includes(v.name)).map((v: any) => ({ name: v.name, sprache: v.language, status: v.status, grund: v.reason || null })), log });
    }
    if (b.aktion === "test") {
      // jede Vorlage einmal an die Testnummer(n) senden, mit Beispielwerten
      const { data: tm } = await sb.from("app_config").select("value").eq("key", "whatsapp_testnummern").maybeSingle();
      const nr = String(tm?.value || "").split(/[,;\s]+/).filter(Boolean)[0];
      if (!nr) return json({ error: "keine Testnummer hinterlegt" }, 400);
      const ts = Date.now();
      const erg: any[] = [];
      for (const [art, v] of Object.entries(VORLAGEN)) {
        for (const en of (b.sprachen || ["de"]).map((x: string) => x === "en")) {
          erg.push({ art, en, ...(await waSenden(sb, { art: art as any, ref: `test:${ts}:${en ? "en" : "de"}`, telefon: nr, en, fest: true, params: v.beispiel })) });
        }
      }
      return json({ ergebnis: erg });
    }
    if (b.aktion === "webhook_info") {
      // Webhook-Endpunkte bei YCloud anzeigen (ohne Secrets)
      const key = waKey(); if (!key) return json({ error: "YCLOUD_API_KEY fehlt" }, 400);
      const r = await fetch("https://api.ycloud.com/v2/webhookEndpoints?limit=50", { headers: { "X-API-Key": key } });
      const j = await r.json().catch(() => ({}));
      return json({ endpunkte: (j.items || []).map((x: any) => ({ id: x.id, url: x.url, status: x.status, events: x.enabledEvents, erstellt: x.createTime, aktualisiert: x.updateTime })) });
    }
    if (b.aktion === "webhook_status_events") {
      // Bestehenden Webhook um Zustell-Status ("whatsapp.message.updated") erweitern
      const key = waKey(); if (!key) return json({ error: "YCLOUD_API_KEY fehlt" }, 400);
      const ziel = `${URL_}/functions/v1/whatsapp-eingang`;
      const r = await fetch("https://api.ycloud.com/v2/webhookEndpoints?limit=50", { headers: { "X-API-Key": key } });
      const j = await r.json().catch(() => ({}));
      const ep = (j.items || []).find((x: any) => x.url === ziel);
      if (!ep) return json({ error: "Webhook nicht gefunden", anzahl: (j.items || []).length }, 404);
      const events = Array.from(new Set([...(ep.enabledEvents || []), "whatsapp.message.updated"]));
      const p = await fetch(`https://api.ycloud.com/v2/webhookEndpoints/${ep.id}`, { method: "PATCH", headers: { "X-API-Key": key, "Content-Type": "application/json" }, body: JSON.stringify({ enabledEvents: events }) });
      const pj = await p.json().catch(() => ({}));
      return json({ ok: p.ok, events: pj.enabledEvents || events, status: p.status, fehler: p.ok ? null : JSON.stringify(pj).slice(0, 300) });
    }
    if (b.aktion === "webhook_einrichten") {
      const key = waKey(); if (!key) return json({ error: "YCLOUD_API_KEY fehlt" }, 400);
      const url = `${URL_}/functions/v1/whatsapp-eingang`;
      const versuche = [["whatsapp.inbound_message.received", "whatsapp.smb.message.echoes", "whatsapp.message.updated"], ["whatsapp.inbound_message.received", "whatsapp.message.updated"], ["whatsapp.inbound_message.received"]];
      let letzte: any = null;
      for (const ev of versuche) {
        const r = await fetch("https://api.ycloud.com/v2/webhookEndpoints", { method: "POST", headers: { "X-API-Key": key, "Content-Type": "application/json" },
          body: JSON.stringify({ url, enabledEvents: ev, description: "ImmoBase whatsapp-eingang" }) });
        const j = await r.json().catch(() => ({}));
        if (r.ok && j.secret) {
          await sb.from("app_config").upsert({ key: "ycloud_webhook_secret", value: j.secret }, { onConflict: "key" });
          return json({ ok: true, id: j.id, events: ev });
        }
        letzte = { status: r.status, j };
      }
      return json({ error: "Webhook konnte nicht angelegt werden", details: JSON.stringify(letzte).slice(0, 400) }, 502);
    }
    if (b.aktion === "konto") {
      // WhatsApp-Business-Konto(en) bei YCloud: Besitzer, Status, Zahlungsmethode
      const key = waKey(); if (!key) return json({ error: "YCLOUD_API_KEY fehlt" }, 400);
      const h = { "X-API-Key": key };
      const waba = await fetch("https://api.ycloud.com/v2/whatsapp/businessAccounts?limit=10", { headers: h }).then((r) => r.json()).catch((e) => ({ fehler: String(e) }));
      const nummern = await fetch("https://api.ycloud.com/v2/whatsapp/phoneNumbers?limit=10", { headers: h }).then((r) => r.json()).catch((e) => ({ fehler: String(e) }));
      return json({ waba, nummern });
    }
    if (b.aktion === "nachricht_status") {
      // Zustellstatus der letzten gesendeten Nachrichten direkt bei YCloud nachschauen
      const key = waKey(); if (!key) return json({ error: "YCLOUD_API_KEY fehlt" }, 400);
      const { data: logs } = await sb.from("whatsapp_log").select("art, sprache, telefon, ycloud_id, created_at").not("ycloud_id", "is", null).order("created_at", { ascending: false }).limit(Math.min(20, +b.anzahl || 10));
      const erg: any[] = [];
      for (const l of logs || []) {
        const r = await fetch(`https://api.ycloud.com/v2/whatsapp/messages/${l.ycloud_id}`, { headers: { "X-API-Key": key } });
        const j = await r.json().catch(() => ({}));
        erg.push({ art: l.art, sprache: l.sprache, telefon: l.telefon, status: j.status, fehler: j.errorCode ? `${j.errorCode} ${j.errorMessage || ""}` : null, wamid: j.wamid || null });
      }
      return json({ ergebnis: erg });
    }
    if (b.aktion === "senden") {
      // Freitext aus dem ImmoBase-Posteingang. Nur innerhalb von 24h nach der letzten Kundennachricht erlaubt (WhatsApp-Regel).
      const key = waKey(); if (!key) return json({ error: "YCLOUD_API_KEY fehlt" }, 400);
      const tel = normTelefon(b.telefon);
      const text = String(b.text || "").trim();
      if (!tel || !text) return json({ error: "Telefon und Text nötig" }, 400);
      const { data: le } = await sb.from("wa_nachrichten").select("created_at").eq("telefon", tel).eq("richtung", "ein").order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (!le || Date.now() - new Date(le.created_at).getTime() > 24 * 3600000) {
        return json({ error: "Die letzte Nachricht dieses Kontakts ist älter als 24 Stunden. WhatsApp erlaubt dann nur noch genehmigte Vorlagen, kein freier Text." }, 400);
      }
      const r = await fetch("https://api.ycloud.com/v2/whatsapp/messages/sendDirectly", {
        method: "POST", headers: { "X-API-Key": key, "Content-Type": "application/json" },
        body: JSON.stringify({ from: WA_ABSENDER, to: tel, type: "text", text: { body: text.slice(0, 4000) } }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return json({ error: "WhatsApp-Versand fehlgeschlagen: " + JSON.stringify(j).slice(0, 300) }, 502);
      await sb.from("wa_nachrichten").insert({ richtung: "aus", telefon: tel, text, typ: "text", wamid: j.wamid || j.id || null, ycloud_id: j.id || null, zustell_status: j.status || null, zustell_fehler: j.errorCode ? `${j.errorCode} ${j.errorMessage || ""}`.trim() : null,
        quelle: b.ki ? "immobase_ki" : "immobase", ki_eskalieren: b.ki ? !!b.ki.eskalieren : null, ki_grund: b.ki ? (b.ki.grund || null) : null });
      await sb.from("wa_chats").upsert({ telefon: tel, gelesen_at: new Date().toISOString(), updated_at: new Date().toISOString(), updated_by: String(b.von || "ImmoBase") }, { onConflict: "telefon" });
      if (j.status === "failed") return json({ error: "WhatsApp hat die Nachricht nicht zugestellt" + (j.errorCode ? ` (${j.errorCode} ${j.errorMessage || ""})` : "") }, 502);
      return json({ ok: true, status: j.status || null });
    }
    if (b.aktion === "besichtigung") {
      // Besichtigungstermin per WhatsApp schicken. Innerhalb von 24h nach der letzten Kundennachricht als normaler Text,
      // sonst ueber die genehmigte Vorlage dt_besichtigung_termin.
      const key = waKey(); if (!key) return json({ error: "YCLOUD_API_KEY fehlt" }, 400);
      const tel = normTelefon(b.telefon);
      const objekt = String(b.objekt || "").trim(), datum = String(b.datum || "").trim(), zeit = String(b.zeit || "").trim();
      if (!tel || !objekt || !datum || !zeit) return json({ error: "Telefon, Objekt, Datum und Uhrzeit nötig" }, 400);
      const k9 = tel.replace(/\D/g, "").slice(-9);
      // Vorname und Sprache aus Bewerber oder Mieter mit dieser Nummer (Sprache im Chat hat Vorrang)
      const { data: ap } = await sb.from("applicants").select("vorname,sprache,phone,created_at").not("phone", "is", null).order("created_at", { ascending: false }).limit(2000);
      const { data: tn } = await sb.from("tenants").select("vorname,sprache,phone").not("phone", "is", null);
      const treffer = [...(ap || []), ...(tn || [])].find((x: any) => String(x.phone || "").replace(/\D/g, "").slice(-9) === k9);
      const { data: ch } = await sb.from("wa_chats").select("ki_sprache").eq("telefon", tel).maybeSingle();
      const sprache = ch?.ki_sprache === "en" || ch?.ki_sprache === "de" ? ch.ki_sprache : (treffer?.sprache === "en" ? "en" : "de");
      const en = sprache === "en";
      const vorname = String(b.vorname || treffer?.vorname || "").trim().split(/\s+/)[0] || (en ? "there" : "");
      const von = String(b.absender_name || "Daan").trim();
      const params = [vorname, von, objekt, datum, zeit];
      const { data: le } = await sb.from("wa_nachrichten").select("created_at").eq("telefon", tel).eq("richtung", "ein").order("created_at", { ascending: false }).limit(1).maybeSingle();
      const imFenster = !!le && Date.now() - new Date(le.created_at).getTime() < 23.5 * 3600000;
      if (imFenster) {
        const text = VORLAGEN.besichtigung[sprache].replace(/\{\{(\d+)\}\}/g, (_m: string, n: string) => String(params[+n - 1] ?? ""));
        const r = await fetch("https://api.ycloud.com/v2/whatsapp/messages/sendDirectly", {
          method: "POST", headers: { "X-API-Key": key, "Content-Type": "application/json" },
          body: JSON.stringify({ from: WA_ABSENDER, to: tel, type: "text", text: { body: text } }),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) return json({ error: "WhatsApp-Versand fehlgeschlagen: " + JSON.stringify(j).slice(0, 300) }, 502);
        await sb.from("wa_nachrichten").insert({ richtung: "aus", telefon: tel, text, typ: "text", wamid: j.wamid || j.id || null, ycloud_id: j.id || null, zustell_status: j.status || null, zustell_fehler: j.errorCode ? `${j.errorCode} ${j.errorMessage || ""}`.trim() : null, quelle: "immobase", ki_grund: "besichtigung" });
        return json({ ok: true, weg: "text", sprache });
      }
      const res = await waSenden(sb, { art: "besichtigung", ref: `${tel}:${datum}:${zeit}:${Date.now()}`, telefon: tel, en, params });
      if (res.status !== "gesendet") return json({ error: res.status === "fehler" ? ("Vorlage konnte nicht gesendet werden (ist sie schon von Meta genehmigt?): " + (res.fehler || "")) : ("Nicht gesendet: " + res.status) }, 400);
      return json({ ok: true, weg: "vorlage", sprache });
    }
    if (b.aktion === "medien_nachladen") {
      // Medien alter Nachrichten nachtraeglich speichern (solange der YCloud-Link noch gilt)
      const { data: rows } = await sb.from("wa_nachrichten").select("id, telefon, typ, roh").eq("richtung", "ein").in("typ", MEDIEN).is("medien_pfad", null).limit(50);
      const erg: any[] = [];
      for (const r of rows || []) {
        const med = r.roh?.whatsappInboundMessage?.[r.typ];
        if (!med?.link) { erg.push({ id: r.id, fehler: "kein Link" }); continue; }
        try { await medienSpeichern(sb, r.id, r.telefon, r.typ, med); erg.push({ id: r.id, ok: true }); } catch (e) { erg.push({ id: r.id, fehler: String((e as Error).message || e) }); }
      }
      return json({ ergebnis: erg });
    }
    if (b.aktion === "senden_datei") {
      // Datei (vorher vom Posteingang in den Bucket "whatsapp" hochgeladen) per WhatsApp senden
      const key = waKey(); if (!key) return json({ error: "YCLOUD_API_KEY fehlt" }, 400);
      const tel = normTelefon(b.telefon);
      const pfad = String(b.pfad || "");
      if (!tel || !pfad) return json({ error: "Telefon und Datei nötig" }, 400);
      const { data: le } = await sb.from("wa_nachrichten").select("created_at").eq("telefon", tel).eq("richtung", "ein").order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (!le || Date.now() - new Date(le.created_at).getTime() > 24 * 3600000) return json({ error: "Die letzte Nachricht dieses Kontakts ist älter als 24 Stunden. Dann sind nur genehmigte Vorlagen erlaubt." }, 400);
      const { data: su, error: se } = await sb.storage.from("whatsapp").createSignedUrl(pfad, 3600);
      if (se || !su?.signedUrl) return json({ error: "Datei nicht gefunden" }, 400);
      const mime = String(b.mime || "");
      const typ = mime.startsWith("image/") && /jpe?g|png/.test(mime) ? "image" : mime.startsWith("video/mp4") ? "video" : "document";
      const caption = String(b.caption || "").trim().slice(0, 1000);
      const inhalt: any = { link: su.signedUrl };
      if (caption) inhalt.caption = caption;
      if (typ === "document") inhalt.filename = String(b.name || pfad.split("/").pop());
      const r = await fetch("https://api.ycloud.com/v2/whatsapp/messages/sendDirectly", {
        method: "POST", headers: { "X-API-Key": key, "Content-Type": "application/json" },
        body: JSON.stringify({ from: WA_ABSENDER, to: tel, type: typ, [typ]: inhalt }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return json({ error: "WhatsApp-Versand fehlgeschlagen: " + JSON.stringify(j).slice(0, 300) }, 502);
      await sb.from("wa_nachrichten").insert({ richtung: "aus", telefon: tel, text: caption || (typ === "document" ? `📄 ${inhalt.filename}` : LABEL[typ]), typ, wamid: j.wamid || j.id || null, ycloud_id: j.id || null, zustell_status: j.status || null, zustell_fehler: j.errorCode ? `${j.errorCode} ${j.errorMessage || ""}`.trim() : null,
        quelle: "immobase", medien_pfad: pfad, medien_mime: mime || null, medien_name: b.name || null });
      await sb.from("wa_chats").upsert({ telefon: tel, gelesen_at: new Date().toISOString(), updated_at: new Date().toISOString(), updated_by: String(b.von || "ImmoBase") }, { onConflict: "telefon" });
      return json({ ok: true });
    }
    if (b.aktion === "diktat") {
      // Diktat aus ImmoBase: Audio (Base64) in Text umwandeln, nichts wird gespeichert oder gesendet
      const { transkribieren } = await import("../_shared/wa-medien.ts");
      try {
        const roh = String(b.audio || "").replace(/^data:[^,]*,/, "");
        if (!roh || roh.length > 14_000_000) return json({ error: "Aufnahme fehlt oder ist zu lang" }, 400);
        const bin = atob(roh); const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const mime = String(b.mime || "audio/webm").split(";")[0];
        return json({ text: (await transkribieren(sb, bytes, mime)) || "" });
      } catch (e) { return json({ error: String((e as Error)?.message || e) }, 400); }
    }
    if (b.aktion === "transkribieren") {
      const { nachrichtTranskribieren } = await import("../_shared/wa-medien.ts");
      try { return json({ text: await nachrichtTranskribieren(sb, String(b.id || "")) }); }
      catch (e) { return json({ error: String((e as Error)?.message || e) }, 400); }
    }
    if (b.aktion === "vorlagen_einreichen") return json({ ergebnis: await vorlagenEinreichen(Array.isArray(b.nur) ? b.nur : undefined) });
    if (b.aktion === "bewerber_kontakt") {
      // Erste Kontaktaufnahme mit einem Bewerber (Vorlage dt_bewerbung_interesse)
      const { data: a } = await sb.from("applicants").select("id, vorname, phone, sprache, zimmer_wunsch, zugeteiltes_zimmer, owner").eq("id", String(b.bewerber_id || "")).maybeSingle();
      if (!a) return json({ error: "Bewerber nicht gefunden" }, 404);
      const tel = normTelefon(a.phone);
      if (!tel) return json({ error: "Keine gültige Telefonnummer beim Bewerber" }, 400);
      const rid = a.zugeteiltes_zimmer || a.zimmer_wunsch;
      const { data: r } = rid ? await sb.from("rooms").select("id, apt_id, miete").eq("id", rid).maybeSingle() : { data: null };
      const { data: ap } = r ? await sb.from("apartments").select("adresse, ort, vermietungsart").eq("id", r.apt_id).maybeSingle() : { data: null };
      const en = a.sprache === "en";
      const absender = String(b.absender || a.owner || "Daan").trim().split(/\s+/)[0];
      const vn = (e: boolean) => String(a.vorname || "").trim().split(/\s+/)[0] || (e ? "there" : "zusammen");
      if (!r || !ap) {
        // kein Zimmer bzw. keine Wohnung angegeben: allgemeine Vorlage mit Link auf die freien Angebote
        const res = await waSenden(sb, { art: "bewerbung_allgemein", ref: b.erneut ? `${a.id}:${Date.now()}` : String(a.id), telefon: tel, en, params: (e) => [vn(e), absender] });
        await sb.from("applicants").update({ whatsapp_followup_status: res.status, whatsapp_followup_error: res.fehler || null,
          whatsapp_followup_language: (await chatSprache(sb, tel)) || (en ? "en" : "de"), ...(res.status === "gesendet" ? { whatsapp_followup_sent_at: new Date().toISOString() } : {}) }).eq("id", a.id);
        return json({ ...res, vorlage: "allgemein" });
      }
      const wohnung = ap.vermietungsart === "wohnung";
      const objekt = (en: boolean) => en ? `${wohnung ? "the apartment" : "a room"} at ${ap.adresse}, ${ap.ort || "Zürich"}` : `${wohnung ? "die Wohnung" : "ein Zimmer"} an der ${ap.adresse}, ${ap.ort || "Zürich"}`;
      const preis = `CHF ${Number(r.miete || 0).toLocaleString("de-CH").replace(/[’\u2019]/g, "'")}`;
      const res = await waSenden(sb, { art: "bewerbung", ref: b.erneut ? `${a.id}:${Date.now()}` : String(a.id), telefon: tel, en,
        params: (e) => [vn(e), absender, objekt(e), preis] });
      await sb.from("applicants").update({ whatsapp_followup_status: res.status, whatsapp_followup_error: res.fehler || null,
        whatsapp_followup_language: (await chatSprache(sb, tel)) || (en ? "en" : "de"), ...(res.status === "gesendet" ? { whatsapp_followup_sent_at: new Date().toISOString() } : {}) }).eq("id", a.id);
      return json(res);
    }
    if (b.aktion === "verlaengerung_angebot") {
      // Bestehenden Mieter per Vorlage fragen, ob er verlaengern moechte. {tenant_id, bis, absender}
      const { data: t } = await sb.from("tenants").select("id, vorname, phone, sprache, room_id, apt_id").eq("id", String(b.tenant_id || "")).maybeSingle();
      if (!t) return json({ error: "Mieter nicht gefunden" }, 404);
      const tel = normTelefon(t.phone);
      if (!tel) return json({ error: "Keine gültige Telefonnummer beim Mieter" }, 400);
      const bis = String(b.bis || "").trim();
      if (!/^\d{2}\.\d{2}\.\d{4}$/.test(bis)) return json({ error: "Datum im Format TT.MM.JJJJ nötig" }, 400);
      let aptId = String(b.apt_id || t.apt_id || "");
      if (!aptId) { const { data: r } = await sb.from("rooms").select("apt_id").or(`tenant_id.eq.${t.id}${t.room_id ? `,id.eq.${t.room_id}` : ""}`).limit(1).maybeSingle(); aptId = r?.apt_id || ""; }
      const { data: ap } = aptId ? await sb.from("apartments").select("adresse, ort").eq("id", aptId).maybeSingle() : { data: null };
      if (!ap) return json({ error: "Wohnung des Mieters nicht gefunden" }, 404);
      const en = t.sprache === "en";
      const vn = (e: boolean) => String(t.vorname || "").trim().split(/\s+/)[0] || (e ? "there" : "zusammen");
      const absender = String(b.absender || "Daan").trim().split(/\s+/)[0];
      const res = await waSenden(sb, { art: "verlaengerung", ref: `${t.id}:${bis}${b.erneut ? ":" + Date.now() : ""}`, telefon: tel, en,
        params: (e) => [vn(e), absender, `${ap.adresse}, ${ap.ort || "Zürich"}`, bis] });
      return json(res);
    }
    if (b.aktion === "nachfassen") {
      // Interessenten, die per WhatsApp gefragt, sich aber nicht beworben haben: einmalige Erinnerung mit Bewerbungslink,
      // solange das 24h-Fenster noch offen ist (16 bis 23.5 Std. nach ihrer letzten Nachricht, nur 8 bis 20 Uhr).
      const key = waKey(); if (!key) return json({ aktiv: false });
      const { data: cfg } = await sb.from("app_config").select("value").eq("key", "wa_nachfassen").maybeSingle();
      if (String(cfg?.value || "an") === "aus" && !b.dry) return json({ aus: true });
      const std = +new Date().toLocaleString("en-GB", { timeZone: "Europe/Zurich", hour: "2-digit", hour12: false });
      if ((std < 8 || std > 20) && !b.dry) return json({ ruhezeit: true });
      const jetzt = Date.now();
      const { data: chats } = await sb.from("wa_chat_liste").select("telefon, name, letzte_ein_at, letzte_richtung, ki_aus, ki_sprache")
        .gte("letzte_ein_at", new Date(jetzt - 23.5 * 3600000).toISOString()).lte("letzte_ein_at", new Date(jetzt - 16 * 3600000).toISOString());
      const { data: schon } = await sb.from("wa_chats").select("telefon").not("nachgefasst_at", "is", null);
      const gefasst = new Set((schon || []).map((x: any) => x.telefon));
      const end9 = (t: string) => String(t || "").replace(/\D/g, "").slice(-9);
      const { data: aps } = await sb.from("applicants").select("phone");
      const { data: tns } = await sb.from("tenants").select("phone");
      const bekannt = new Set([...(aps || []), ...(tns || [])].map((x: any) => end9(x.phone)).filter((x: string) => x.length === 9));
      const erg: any[] = [];
      for (const c of chats || []) {
        const tel = c.telefon;
        if (c.ki_aus || gefasst.has(tel) || bekannt.has(end9(tel)) || c.letzte_richtung !== "aus") { continue; }
        // die NEUESTEN 60 Nachrichten (vorher wurden die aeltesten gelesen, Absagen am Ende gingen verloren)
        const { data: msNeu } = await sb.from("wa_nachrichten").select("richtung, text, quelle, ki_eskalieren, created_at").eq("telefon", tel).order("created_at", { ascending: false }).limit(60);
        const ms = (msNeu || []).slice().reverse();
        const aus = (ms || []).filter((m: any) => m.richtung === "aus").map((m: any) => String(m.text || "")).join("\n");
        const letzteAus: any = [...ms].reverse().find((m: any) => m.richtung === "aus");
        // Das Team hat zuletzt selbst geschrieben, oder die KI hat ans Team eskaliert: dann keine automatische Erinnerung
        if (letzteAus && /^immobase/.test(String(letzteAus.quelle || ""))) { erg.push({ tel, skip: "Team hat zuletzt geschrieben" }); continue; }
        if (ms.some((m: any) => m.richtung === "aus" && m.ki_eskalieren === true && Date.parse(m.created_at) > jetzt - 7 * 86400000)) { erg.push({ tel, skip: "offen beim Team (eskaliert)" }); continue; }
        const ein = (ms || []).filter((m: any) => m.richtung === "ein").map((m: any) => String(m.text || "")).join("\n");
        // nur Interessenten fuer Zimmer/Wohnungen (nicht Ferienwohnungen, nicht Absagen)
        if (!/dthomes\.ch\/(zimmer|wohnungen)|bewerb|apply|application/i.test(aus)) { erg.push({ tel, skip: "kein Interessent" }); continue; }
        if (/leider|tut mir leid|nichts passendes|keine passende|unfortunately|nothing (suitable|available)|not available/i.test(aus.slice(-600))) { erg.push({ tel, skip: "Absage" }); continue; }
        if (/gefunden|found (a|another|something)|kein interesse|not interested|hat sich erledigt/i.test(ein.slice(-400))) { erg.push({ tel, skip: "kein Interesse mehr" }); continue; }
        const wohnung = /dthomes\.ch\/wohnungen/i.test(aus) && !/dthomes\.ch\/zimmer/i.test(aus);
        const link = wohnung ? "https://www.dthomes.ch/wohnungen" : "https://www.dthomes.ch/zimmer";
        // KI prueft den ganzen Verlauf, ob eine Erinnerung jetzt passt, und schreibt sie im Ton und in der Sprache des Gesprächs
        const pruef = await nachfassPruefen(sb, ms, link, wohnung);
        if (!pruef) { erg.push({ tel, skip: "KI-Prüfung nicht möglich, lieber nichts senden" }); continue; }
        if (pruef.senden === false) { erg.push({ tel, skip: "KI: " + String(pruef.grund || "passt nicht") }); continue; }
        const en = c.ki_sprache === "en" || (!c.ki_sprache && /\b(the|and|is|are|room|looking|hello|thanks|please)\b/i.test(ein) && !/\b(ich|und|das|zimmer|hallo|danke|bitte)\b/i.test(ein));
        const roh = String(c.name || "").trim().split(/\s+/)[0];
        const vn = /^[A-Za-zÀ-ÿ'-]{2,20}$/.test(roh) ? roh.charAt(0).toUpperCase() + roh.slice(1) : "";
        const text = en
          ? `Hi${vn ? " " + vn : ""}, a quick reminder from D&T Homes: if one of our ${wohnung ? "apartments" : "rooms"} is a fit for you, the best next step is to apply online, it only takes a few minutes: ${link}\n\nThat way we can reserve it for you. If you have any questions, just reply here.\n\nBest regards, Daan`
          : `Hallo${vn ? " " + vn : ""}, kurze Erinnerung von D&T Homes: Wenn dich ${wohnung ? "eine unserer Wohnungen" : "eines unserer Zimmer"} interessiert, bewirb dich am besten direkt online, das dauert nur ein paar Minuten: ${link}\n\nSo können wir ${wohnung ? "sie" : "es"} für dich reservieren. Bei Fragen schreib mir einfach hier.\n\nLiebe Grüsse, Daan`;
        const textFinal = (pruef && pruef.senden === true && String(pruef.text || "").trim().length > 20) ? String(pruef.text).trim() : text;
        if (b.dry) { erg.push({ tel, text: textFinal, ki: pruef }); continue; }
        await sb.from("wa_chats").upsert({ telefon: tel, nachgefasst_at: new Date().toISOString() }, { onConflict: "telefon" });
        const r = await fetch("https://api.ycloud.com/v2/whatsapp/messages/sendDirectly", {
          method: "POST", headers: { "X-API-Key": key, "Content-Type": "application/json" },
          body: JSON.stringify({ from: WA_ABSENDER, to: tel, type: "text", text: { body: textFinal } }),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) { erg.push({ tel, fehler: JSON.stringify(j).slice(0, 200) }); continue; }
        await sb.from("wa_nachrichten").insert({ richtung: "aus", telefon: tel, text: textFinal, typ: "text", wamid: j.wamid || j.id || null, ycloud_id: j.id || null, zustell_status: j.status || null, zustell_fehler: j.errorCode ? `${j.errorCode} ${j.errorMessage || ""}`.trim() : null, quelle: "ki", ki_grund: "Automatische Erinnerung zur Bewerbung" });
        erg.push({ tel, ok: true });
      }
      // Abgebrochene Bewerbungen auf der Webseite (bewerbung_entwuerfe): einmal per Mail erinnern, 2 bis 48 Std. danach
      const { data: ents } = await sb.from("bewerbung_entwuerfe").select("*").is("erinnert_at", null).is("erledigt", null)
        .lte("created_at", new Date(jetzt - 2 * 3600000).toISOString()).gte("created_at", new Date(jetzt - 48 * 3600000).toISOString()).limit(50);
      const { data: apsMail } = await sb.from("applicants").select("email, phone, created_at").gte("created_at", new Date(jetzt - 60 * 86400000).toISOString());
      for (const e of ents || []) {
        const beworben = (apsMail || []).some((a: any) => (e.email && String(a.email || "").toLowerCase() === String(e.email).toLowerCase()) || (e.phone && end9(a.phone) === end9(e.phone) && end9(e.phone).length === 9));
        if (beworben || bekannt.has(end9(e.phone || "")) && end9(e.phone || "").length === 9) { if (!b.dry) await sb.from("bewerbung_entwuerfe").update({ erledigt: "beworben" }).eq("id", e.id); erg.push({ entwurf: e.id, skip: "beworben" }); continue; }
        if (!e.email) { if (!b.dry) await sb.from("bewerbung_entwuerfe").update({ erledigt: "keine_mail" }).eq("id", e.id); continue; }
        // gleiche Mail nur einmal erinnern
        const { data: dup } = await sb.from("bewerbung_entwuerfe").select("id").ilike("email", e.email).not("erinnert_at", "is", null).limit(1);
        if (dup?.length) { if (!b.dry) await sb.from("bewerbung_entwuerfe").update({ erledigt: "schon_erinnert" }).eq("id", e.id); continue; }
        const en = e.sprache === "en";
        let objekt = "", aptId = "";
        if (e.zimmer) {
          const { data: r } = await sb.from("rooms").select("apt_id, miete").eq("id", e.zimmer).maybeSingle();
          const { data: ap } = r ? await sb.from("apartments").select("adresse").eq("id", r.apt_id).maybeSingle() : { data: null };
          if (r && ap) { aptId = r.apt_id; const preis = `CHF ${Number(r.miete || 0).toLocaleString("de-CH").replace(/[’\u2019]/g, "'")}`; objekt = en ? ` for a room at ${ap.adresse} (${preis} per month)` : ` für ein Zimmer an der ${ap.adresse} (${preis} pro Monat)`; }
        }
        const link = `https://www.dthomes.ch/${en ? "en/" : ""}zimmer${aptId ? "?zimmer=" + aptId : ""}`;
        const vn = String(e.vorname || "").trim().split(/\s+/)[0];
        const betreff = en ? "Your application at D&T Homes is not submitted yet" : "Deine Bewerbung bei D&T Homes ist noch nicht abgeschickt";
        const text = en
          ? `Hi${vn ? " " + vn : ""},\n\nyou started applying${objekt}, but the application has not been submitted yet.\n\nYou can finish it here in a few minutes, no account or registration needed:\n${link}\n\nIf you have any questions, just reply to this email or message us on WhatsApp: +41 76 688 70 91.\n\nBest regards\nYour D&T Homes Team`
          : `Hallo${vn ? " " + vn : ""},\n\ndu hast angefangen, dich${objekt} zu bewerben, die Bewerbung aber noch nicht abgeschickt.\n\nHier kannst du sie in wenigen Minuten fertig ausfüllen, ein Konto oder eine Registrierung brauchst du nicht:\n${link}\n\nBei Fragen antworte einfach auf diese Mail oder schreib uns auf WhatsApp: +41 76 688 70 91.\n\nLiebe Grüsse\nDein D&T Homes Team`;
        if (b.dry) { erg.push({ entwurf: e.id, an: e.email, betreff, text }); continue; }
        await sb.from("bewerbung_entwuerfe").update({ erinnert_at: new Date().toISOString() }).eq("id", e.id);
        const r = await fetch(`${URL_}/functions/v1/send-message`, { method: "POST", headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
          body: JSON.stringify({ to: e.email, betreff, text, sprache: en ? "en" : "de" }) });
        erg.push({ entwurf: e.id, ok: r.ok, status: r.status });
      }
      return json({ ergebnis: erg });
    }
    if (b.aktion === "asset_bild") {
      // Bild (base64) in den Bucket "assets" unter apartments/<ID>/ legen (z.B. Fotos von der Verwaltung). Nur Admin/Server.
      const pfad = String(b.pfad || "");
      if (!/^apartments\/A\d+\/[\w.-]+\.(jpg|jpeg|png|webp)$/i.test(pfad)) return json({ error: "ungueltiger Pfad" }, 400);
      const bytes = Uint8Array.from(atob(String(b.base64 || "")), (c) => c.charCodeAt(0));
      if (!bytes.length || bytes.length > 4_000_000) return json({ error: "Datei leer oder zu gross" }, 400);
      const { error } = await sb.storage.from("assets").upload(pfad, bytes, { contentType: pfad.endsWith(".png") ? "image/png" : pfad.endsWith(".webp") ? "image/webp" : "image/jpeg", upsert: true });
      if (error) return json({ error: error.message }, 500);
      return json({ ok: true, pfad });
    }
    if (b.aktion === "ki_ausgang") {
      // Cron: verzoegerte KI-Antworten senden, wenn faellig
      const { data: q } = await sb.from("wa_ki_ausgang").select("*").eq("status", "wartet").lte("faellig_at", new Date().toISOString()).order("faellig_at").limit(20);
      const erg: any[] = [];
      for (const a of q || []) {
        // Platz reservieren, damit ein paralleler Lauf nicht doppelt sendet
        const { data: res } = await sb.from("wa_ki_ausgang").update({ status: "sendet" }).eq("id", a.id).eq("status", "wartet").select("id");
        if (!res || !res.length) continue;
        const zurueck = async (status: string, info?: string) => { await sb.from("wa_ki_ausgang").update({ status, info: info || null, erledigt_at: new Date().toISOString() }).eq("id", a.id); erg.push({ id: a.id, status }); };
        if (a.eingang_id) {
          const { data: neuer } = await sb.from("wa_nachrichten").select("id").eq("telefon", a.telefon).eq("richtung", "ein").gt("id", a.eingang_id).neq("typ", "reaction").limit(1);
          if (neuer && neuer.length) { await zurueck("verworfen", "neue Nachricht eingegangen"); continue; }
        }
        const { data: aus } = await sb.from("wa_nachrichten").select("id").eq("telefon", a.telefon).eq("richtung", "aus").gt("created_at", a.created_at).limit(1);
        if (aus && aus.length) { await zurueck("verworfen", "inzwischen selbst geantwortet"); continue; }
        const { data: ch } = await sb.from("wa_chats").select("ki_aus").eq("telefon", a.telefon).maybeSingle();
        if (ch?.ki_aus) { await zurueck("verworfen", "KI ausgeschaltet"); continue; }
        const r = await fetch("https://api.ycloud.com/v2/whatsapp/messages/sendDirectly", {
          method: "POST", headers: { "X-API-Key": waKey()!, "Content-Type": "application/json" },
          body: JSON.stringify({ from: WA_ABSENDER, to: a.telefon, type: "text", text: { body: a.text } }),
        });
        const j = await r.json().catch(() => ({}));
        await sb.from("wa_nachrichten").insert({ richtung: "aus", telefon: a.telefon, text: a.text, typ: "text", wamid: j.wamid || j.id || null, ycloud_id: j.id || null, zustell_status: j.status || null, zustell_fehler: j.errorCode ? `${j.errorCode} ${j.errorMessage || ""}`.trim() : null, ki_eskalieren: !!a.ki_eskalieren, ki_grund: a.ki_grund || null, quelle: r.ok ? "ki" : "ki_fehler", roh: r.ok ? null : j });
        await zurueck(r.ok ? "gesendet" : "fehler", r.ok ? undefined : JSON.stringify(j).slice(0, 300));
      }
      return json({ ok: true, erg });
    }
    if (b.aktion === "ausstehend") {
      if (!waKey()) return json({ aktiv: false });
      const seit = new Date(Date.now() - 3 * 86400000).toISOString();
      const { data: ps } = await sb.from("handover_protocols").select("id, token, tenant_id, bewerber_id, mieter_vorname, mieter_telefon, deadline, status, started_at")
        .eq("status", "sent").gte("started_at", seit);
      const erg: any[] = [];
      for (const p of ps || []) {
        let en = false;
        if (p.tenant_id) { const { data: t } = await sb.from("tenants").select("sprache").eq("id", p.tenant_id).maybeSingle(); en = t?.sprache === "en"; }
        const tel = await telefonVon(sb, { tenant_id: p.tenant_id, bewerber_id: p.bewerber_id, fallback: p.mieter_telefon });
        const r = await waSenden(sb, { art: "uebernahme", ref: `${p.id}:einladung`, telefon: tel, en,
          params: (e) => [String(p.mieter_vorname || "").trim().split(/\s+/)[0] || (e ? "there" : "zusammen"), fmt(p.deadline), `${PORTAL}/uebernahme/${p.token}${e ? "?lang=en" : ""}`] });
        erg.push({ id: p.id, ...r });
      }
      return json({ ergebnis: erg });
    }
    return json({ error: "Unbekannte Aktion" }, 400);
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});
