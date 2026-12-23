// whatsapp-eingang - Webhook von YCloud fuer eingehende WhatsApp-Nachrichten.
// Speichert jede Nachricht in wa_nachrichten (Medien im Bucket "whatsapp"). Live (app_config.whatsapp_ki_live)
// antwortet die KI allen, sonst nur den Testnummern. Braucht eine Nachricht euch, geht eine Mail raus.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { normTelefon, waKey, WA_ABSENDER } from "../_shared/whatsapp.ts";
import { MEDIEN, LABEL, medienSpeichern, nachrichtTranskribieren } from "../_shared/wa-medien.ts";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ok = (b: unknown = { ok: true }) => new Response(JSON.stringify(b), { status: 200, headers: { "Content-Type": "application/json" } });

async function hmacHex(secret: string, data: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(data));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const esc = (x: string) => String(x || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// Mail an das Team, wenn eine WhatsApp-Nachricht eine Antwort von euch braucht. Hoechstens 1 Mail pro Chat in 30 Minuten.
async function benachrichtigen(sb: any, c: Record<string, string>, tel: string, name: string | null, text: string, grund: string, ki?: string) {
  try {
    // E-Mail-Benachrichtigung abschaltbar (app_config whatsapp_benachrichtigung_email = "aus"): dann nur Anzeige in ImmoBase
    if (String(c.whatsapp_benachrichtigung_email || "").trim().toLowerCase() === "aus") return;
    const apiKey = Deno.env.get("RESEND_API_KEY");
    const an = String(c.whatsapp_benachrichtigung_email || "daan.theijse@dthomes.ch").split(/[,;\s]+/).filter(Boolean);
    if (!apiKey || !an.length) return;
    const { data: ch } = await sb.from("wa_chats").select("benachrichtigt_at").eq("telefon", tel).maybeSingle();
    if (ch?.benachrichtigt_at && Date.now() - new Date(ch.benachrichtigt_at).getTime() < 30 * 60000) return;
    await sb.from("wa_chats").upsert({ telefon: tel, benachrichtigt_at: new Date().toISOString() }, { onConflict: "telefon" });
    const wer = name ? `${name} (${tel})` : tel;
    const link = `https://admin.dthomes.ch/?seite=whatsapp&chat=${tel.replace("+", "")}`;
    const zeilen = [
      `<div><b>${esc(wer)}</b> hat auf WhatsApp geschrieben:</div>`, `<div><br></div>`,
      `<div style="padding:8px 12px;background:#f4f1ea;border-radius:6px;white-space:pre-wrap">${esc(text).slice(0, 1500)}</div>`, `<div><br></div>`,
      `<div>${esc(grund)}</div>`,
      ...(ki ? [`<div><br></div>`, `<div>Antwort der KI:</div>`, `<div style="padding:8px 12px;background:#e8f6e4;border-radius:6px;white-space:pre-wrap">${esc(ki).slice(0, 1500)}</div>`] : []),
      `<div><br></div>`, `<div><a href="${link}">Im WhatsApp-Posteingang öffnen</a></div>`,
    ];
    await fetch("https://api.resend.com/emails", {
      method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: "D&T Homes <noreply@dthomes.ch>", to: an, subject: `WhatsApp: ${name || tel} braucht eine Antwort`,
        html: `<!DOCTYPE html><html><head><meta charset="UTF-8"></head><body style="font-family:Aptos,'Segoe UI',Calibri,Arial,sans-serif;font-size:11pt;color:#000">${zeilen.join("")}</body></html>` }),
    });
  } catch (e) { console.error("benachrichtigen", e); }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return ok();
  const roh = await req.text();
  const sb = createClient(URL_, KEY);
  const { data: cfg } = await sb.from("app_config").select("key,value").in("key", ["ycloud_webhook_secret", "whatsapp_testnummern", "whatsapp_ki_live", "whatsapp_benachrichtigung_email", "whatsapp_ki_verzoegerung_sek"]);
  const c: Record<string, string> = Object.fromEntries((cfg || []).map((r: any) => [r.key, r.value]));
  // Signatur pruefen: YCloud-Signature: t=TIMESTAMP,s=HEX(HMAC_SHA256(secret, t + "." + body))
  if (c.ycloud_webhook_secret) {
    const h = req.headers.get("YCloud-Signature") || "";
    const t = (h.match(/t=(\d+)/) || [])[1] || "";
    const s = (h.match(/s=([0-9a-f]+)/i) || [])[1] || "";
    const soll = t ? await hmacHex(c.ycloud_webhook_secret, `${t}.${roh}`) : "";
    if (!t || !s || soll.toLowerCase() !== s.toLowerCase()) {
      console.error("whatsapp-eingang: Signatur ungueltig");
      return new Response("invalid signature", { status: 401 });
    }
  }
  let ev: any = {}; try { ev = JSON.parse(roh); } catch { return ok(); }
  const m = ev.whatsappInboundMessage;
  // Zustellstatus gesendeter Nachrichten (z.B. "failed": Nummer nicht auf WhatsApp)
  if (ev.type === "whatsapp.message.updated" && ev.whatsappMessage) {
    const w = ev.whatsappMessage;
    const fehler = w.errorCode ? `${w.errorCode} ${w.errorMessage || ""}`.trim() : null;
    const upd: Record<string, unknown> = { zustell_status: w.status || null };
    if (fehler) upd.zustell_fehler = fehler;
    const ids = [w.id, w.wamid].filter(Boolean);
    if (ids.length) {
      await sb.from("wa_nachrichten").update(upd).in("ycloud_id", ids).then(() => {}, () => {});
      await sb.from("wa_nachrichten").update(upd).in("wamid", ids).then(() => {}, () => {});
    }
    return ok({ status: w.status || null });
  }
  if (ev.type !== "whatsapp.inbound_message.received" || !m) {
    // andere Ereignisse (Echos, Status) nur protokollieren
    if (ev.type && String(ev.type).includes("echo")) {
      const e = ev.whatsappMessage || ev.whatsappEchoMessage || ev.echoMessage || {};
      const tel = normTelefon(e.to);
      if (tel) await sb.from("wa_nachrichten").insert({ richtung: "aus", telefon: tel, text: e?.text?.body || null, typ: e.type || null, wamid: e.wamid || e.id || null, quelle: "handy", roh: ev }).then(() => {}, () => {});
    }
    return ok();
  }
  const tel = normTelefon(m.from);
  if (!tel) return ok();
  // Text bzw. Bildunterschrift; Medien (Bild, Video, Audio, Dokument, Sticker) werden in Storage gespeichert
  const med = MEDIEN.includes(m.type) ? m[m.type] || {} : null;
  const caption = med ? String(med.caption || "").trim() : "";
  let text = m.type === "text" ? String(m.text?.body || "") : m.type === "button" ? String(m.button?.text || "") : m.type === "interactive" ? String(m.interactive?.button_reply?.title || m.interactive?.list_reply?.title || "") : caption;
  const reaktion = m.type === "reaction" ? String(m.reaction?.emoji || "").trim() : "";
  let anzeige = m.type === "reaction" ? (reaktion ? `${reaktion} (Reaktion)` : "Reaktion entfernt") : text || (med ? (m.type === "document" && med.filename ? `📄 ${med.filename}` : LABEL[m.type]) : m.type === "location" ? `📍 Standort${m.location?.name ? ": " + m.location.name : ""}` : `[${m.type}]`);
  const { data: neu, error: dup } = await sb.from("wa_nachrichten").insert({ richtung: "ein", telefon: tel, name: m.customerProfile?.name || null, text: anzeige, typ: m.type, wamid: m.wamid || m.id, roh: ev }).select("id").maybeSingle();
  if (dup) return ok({ dup: true }); // schon verarbeitet (YCloud wiederholt Webhooks)
  const gespeichert = med && med.link && neu ? await medienSpeichern(sb, neu.id, tel, m.type, med).catch((e) => { console.error("medien", e); return null; }) : null;
  // Sprachnachricht: in Text umwandeln, damit ihr sie lesen und die KI darauf antworten kann
  if (m.type === "audio" && gespeichert && neu) {
    const t = await nachrichtTranskribieren(sb, neu.id, gespeichert.bytes, gespeichert.mime).catch((e) => { console.error("transkript", e); return null; });
    if (t && !text) { text = t; anzeige = `🎤 ${t}`; }
  }

  // Bild ohne Text: die KI schaut sich das Bild an und antwortet darauf
  const BILD_MIME = ["image/jpeg", "image/png", "image/webp", "image/gif"];
  if (m.type === "image" && gespeichert && !text && BILD_MIME.includes(gespeichert.mime)) text = "[Der Kunde hat ein Bild ohne Text geschickt]";
  // Reaktionen (Emoji auf eine Nachricht) nur speichern, keine KI und keine Benachrichtigung
  if (m.type === "reaction") return ok({ gespeichert: true });
  const name = m.customerProfile?.name || null;
  const melden = (grund: string, ki?: string) => benachrichtigen(sb, c, tel, name, anzeige, grund, ki);

  // Live (app_config.whatsapp_ki_live = "true"): alle bekommen eine KI-Antwort. Sonst nur die Testnummern.
  const live = String(c.whatsapp_ki_live || "").toLowerCase() === "true";
  const test = String(c.whatsapp_testnummern || "").split(/[,;\s]+/).map(normTelefon).filter(Boolean);
  if (!live && !test.includes(tel)) return ok({ gespeichert: true });
  if (!text || !waKey()) {
    await melden(m.type === "unsupported" ? "WhatsApp hat den Inhalt nicht übermittelt" : med ? "Medium ohne Text, die KI antwortet nicht" : "Nachricht ohne Text, die KI antwortet nicht");
    return ok({ gespeichert: true });
  }
  // KI pausiert: im Posteingang ausgeschaltet oder ein Mensch hat in den letzten 6 Stunden geantwortet
  const { data: chat } = await sb.from("wa_chats").select("ki_aus").eq("telefon", tel).maybeSingle();
  if (chat?.ki_aus) { await melden("KI ist für diesen Chat ausgeschaltet"); return ok({ gespeichert: true, ki: "aus" }); }
  // Habt ihr kürzlich selbst geantwortet, gilt dasselbe wie sonst: die KI antwortet nur, wenn sie es sicher weiss (siehe unten)

  // Mehrere Nachrichten kurz hintereinander: kurz warten, nur die letzte loest eine (einzige) KI-Antwort aus
  await new Promise((res) => setTimeout(res, 9000));
  if (neu) {
    const { data: neuere } = await sb.from("wa_nachrichten").select("id").eq("telefon", tel).eq("richtung", "ein").gt("id", neu.id).neq("typ", "reaction").limit(1);
    if (neuere && neuere.length) return ok({ gespeichert: true, ki: "spaeter_nachricht" });
  }
  // Verlauf der letzten 7 Tage fuer diese Nummer
  const seit = new Date(Date.now() - 30 * 86400000).toISOString();
  const { data: hist0 } = await sb.from("wa_nachrichten").select("id, richtung, text, wamid, typ").eq("telefon", tel).gte("created_at", seit).order("created_at", { ascending: false }).limit(80);
  const hist = (hist0 || []).filter((x: any) => x.typ !== "reaction").reverse();
  // Alle Kundennachrichten seit unserer letzten Nachricht zusammen beantworten
  let lAus = -1; hist.forEach((x: any, i: number) => { if (x.richtung === "aus") lAus = i; });
  const offen = hist.slice(lAus + 1).filter((x: any) => x.richtung === "ein" && x.wamid !== (m.wamid || m.id) && String(x.text || "").trim());
  if (offen.length) text = [...offen.map((x: any) => String(x.text)), text].join("\n");
  const offenIds = new Set(offen.map((x: any) => x.wamid));
  // reine Bestätigungen ("ok", "danke", "👍") brauchen keine Antwort: nicht antworten und Chat als erledigt markieren
  const BEST = /^(ok(ay)?|oki|okey|super|perfekt|perfect|great|top|alles klar|passt( so)?|danke( dir| schön| vielmals)?|vielen dank|merci( vielmals)?|thx|thanks?( a lot| you)?|thank you( so much)?|cool|nice|gut|sehr gut|bis bald|bis dann|bis morgen|see you( soon)?|tschüss|ciao|bye|gracias|grazie|dank je( wel)?|bedankt|top danke|super danke|ok danke|okay danke)( ?(dir|euch|you))?$/i;
  const istBestaetigung = (z: string) => { const n = String(z || "").replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\u200d\ufe0f]/gu, " ").replace(/[!.,]+/g, " ").trim(); return !n || BEST.test(n); };
  if (String(text || "").trim() && String(text).split(/\n+/).every(istBestaetigung)) {
    await sb.from("wa_chats").upsert({ telefon: tel, erledigt_at: new Date().toISOString(), updated_at: new Date().toISOString() }, { onConflict: "telefon" });
    return ok({ gespeichert: true, ki: "bestaetigung" });
  }
  const verlauf = (hist || []).filter((x: any) => x.wamid !== (m.wamid || m.id) && !offenIds.has(x.wamid)).slice(-40).map((x: any) => ({ von: x.richtung === "ein" ? "kunde" : "wir", text: x.text || "" }));
  // Bilder seit unserer letzten Antwort (max. 3, je max. 3.5 MB) mitgeben, damit die KI sie ansehen kann
  const bilder: { mime: string; data: string }[] = [];
  try {
    const { data: letzteAus } = await sb.from("wa_nachrichten").select("created_at").eq("telefon", tel).eq("richtung", "aus").order("created_at", { ascending: false }).limit(1);
    let q = sb.from("wa_nachrichten").select("medien_pfad, medien_mime").eq("telefon", tel).eq("richtung", "ein").eq("typ", "image").not("medien_pfad", "is", null).order("created_at", { ascending: false }).limit(3);
    if (letzteAus && letzteAus[0]) q = q.gt("created_at", letzteAus[0].created_at); else q = q.gte("created_at", seit);
    const { data: bl } = await q;
    for (const x of (bl || []).reverse()) {
      if (!BILD_MIME.includes(String(x.medien_mime))) continue;
      const { data: fb } = await sb.storage.from("whatsapp").download(x.medien_pfad);
      if (!fb) continue;
      const u8 = new Uint8Array(await fb.arrayBuffer());
      if (u8.length > 3_500_000) continue;
      let bin = ""; for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode(...u8.subarray(i, i + 0x8000));
      bilder.push({ mime: String(x.medien_mime), data: btoa(bin) });
    }
  } catch (e) { console.error("bilder", e); }
  const r = await fetch(`${URL_}/functions/v1/ki-antwort`, { method: "POST", headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ nachricht: text, verlauf, telefon: tel, bilder }) });
  const k = await r.json().catch(() => ({}));
  if (!r.ok || !k.antwort) { console.error("ki-antwort", k); await melden("Die KI konnte keine Antwort erstellen"); return ok({ ki: "fehler" }); }
  // Weiss die KI es nicht sicher (eskalieren), sendet sie nichts: die Nachricht bleibt offen in ImmoBase, mit ihrem Vorschlag zum Übernehmen
  const senden = typeof k.senden === "boolean" ? k.senden : !k.eskalieren;
  if (!senden) {
    if (neu) await sb.from("wa_nachrichten").update({ ki_eskalieren: true, ki_grund: k.grund || null, ki_vorschlag: k.antwort || null }).eq("id", neu.id);
    await melden(`Die KI hat nicht geantwortet${k.grund ? `: ${k.grund}` : ""}`, k.antwort);
    return ok({ gespeichert: true, ki: "offen" });
  }
  // Nicht sofort senden, damit es nicht wie ein Roboter wirkt: Antwort mit zufaelliger Verzoegerung in die Warteschlange.
  // Der Cron (whatsapp, aktion "ki_ausgang") sendet sie, ausser es kam inzwischen eine neue Nachricht oder ihr habt selbst geantwortet.
  const [vMin, vMax] = String(c.whatsapp_ki_verzoegerung_sek || "120-240").split("-").map((x) => Math.max(0, +x || 0));
  const sek = Math.round(vMin + Math.random() * Math.max(0, (vMax || vMin) - vMin));
  const { error: qErr } = await sb.from("wa_ki_ausgang").insert({ telefon: tel, text: k.antwort, eingang_id: neu?.id || null, faellig_at: new Date(Date.now() + sek * 1000).toISOString(), ki_eskalieren: !!k.eskalieren, ki_grund: k.grund || null });
  if (qErr) { console.error("wa_ki_ausgang", qErr); await melden("Die KI-Antwort konnte nicht eingeplant werden", k.antwort); return ok({ ki: "fehler" }); }
  return ok({ eingeplant: sek });
});
