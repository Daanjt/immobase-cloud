// WhatsApp-Versand ueber YCloud (offizielle WhatsApp Business API, Coexistence mit der Business-App).
// Ohne YCLOUD_API_KEY passiert nichts (still). Jede Nachricht (art + ref) geht hoechstens einmal raus (whatsapp_log).
// Nachrichten, die wir von uns aus schicken, brauchen von Meta genehmigte Vorlagen (VORLAGEN unten).

export const WA_ABSENDER = "+41766887091";
const API = "https://api.ycloud.com/v2";

export type WaArt = "vertrag" | "dokumente" | "uebernahme" | "namensschild" | "bewerbung" | "bewerbung_allgemein" | "verlaengerung" | "besichtigung";

// Vorlagen (Kategorie UTILITY). {{n}} = Parameter in dieser Reihenfolge.
export const VORLAGEN: Record<WaArt, { name: string; de: string; en: string; beispiel: string[] }> = {
  vertrag: {
    name: "dt_vertrag_unterschrift",
    de: "Hallo {{1}}, dein Vertrag bei D&T Homes ist bereit zur digitalen Unterschrift. Du findest ihn hier: {{2}}\n\nDen Link haben wir dir auch per E-Mail geschickt.",
    en: "Hi {{1}}, your contract with D&T Homes is ready to be signed digitally. You can find it here: {{2}}\n\nWe have also sent you the link by email.",
    beispiel: ["Anna", "https://mieter.dthomes.ch/abc123"],
  },
  dokumente: {
    name: "dt_dokumente_fehlen",
    de: "Hallo {{1}}, für deinen Mietvertrag bei D&T Homes fehlen uns noch Dokumente. Du kannst sie hier in wenigen Sekunden hochladen: {{2}}\n\nDie Details findest du auch in unserer E-Mail.",
    en: "Hi {{1}}, we are still missing some documents for your rental agreement with D&T Homes. You can upload them here in a few seconds: {{2}}\n\nYou can also find the details in our email.",
    beispiel: ["Anna", "https://mieter.dthomes.ch/dokumente/abc123"],
  },
  uebernahme: {
    name: "dt_uebernahmeprotokoll",
    de: "Hallo {{1}}, bitte fülle bis am {{2}} dein Übernahmeprotokoll online aus und halte allfällige Mängel mit Fotos fest: {{3}}\n\nDen Link findest du auch in unserer E-Mail.",
    en: "Hi {{1}}, please complete your handover protocol online by {{2}} and record any defects with photos: {{3}}\n\nYou can also find the link in our email.",
    beispiel: ["Anna", "30.11.2026", "https://mieter.dthomes.ch/uebernahme/abc123"],
  },
  bewerbung: {
    name: "dt_bewerbung_interesse",
    de: "Hallo {{1}}, hier ist {{2}} von D&T Homes.\n\nVielen Dank für deine Bewerbung. Du hast dich für {{3}} für {{4}} pro Monat beworben, und dein Profil könnte gut passen.\n\nIst das für dich noch aktuell? Wenn ja, gehen wir gemeinsam die nächsten Schritte an. Bei Fragen bin ich gerne für dich da.\n\nLiebe Grüsse",
    en: "Hi {{1}}, this is {{2}} from D&T Homes.\n\nThank you for your application. You applied for {{3}} for {{4}} per month, and your profile could be a great fit.\n\nIs this still relevant for you? If so, we will go through the next steps together. Happy to answer any questions.\n\nKind regards",
    beispiel: ["Anna", "Daan", "ein Zimmer an der Albisriederstrasse 268, Zürich", "CHF 1'090"],
  },
  bewerbung_allgemein: {
    // fuer Bewerber ohne angegebenes Zimmer bzw. ohne angegebene Wohnung
    name: "dt_bewerbung_allgemein",
    de: "Hallo {{1}}, hier ist {{2}} von D&T Homes.\n\nVielen Dank für deine Bewerbung. Dein Profil könnte gut zu uns passen.\n\nUnsere aktuell freien Zimmer und Wohnungen findest du hier: www.dthomes.ch\n\nWelches Angebot interessiert dich, und ab wann suchst du? Dann gehen wir gemeinsam die nächsten Schritte an. Bei Fragen bin ich gerne für dich da.\n\nLiebe Grüsse",
    en: "Hi {{1}}, this is {{2}} from D&T Homes.\n\nThank you for your application. Your profile could be a great fit.\n\nYou can find our currently available rooms and apartments here: www.dthomes.ch\n\nWhich one are you interested in, and from when are you looking? Then we will go through the next steps together. Happy to answer any questions.\n\nKind regards",
    beispiel: ["Anna", "Daan"],
  },
  verlaengerung: {
    // Anfrage an bestehende Mieter, ob sie verlaengern moechten (Antwort kommt im Chat)
    name: "dt_verlaengerung_angebot",
    de: "Hallo {{1}}, hier ist {{2}} von D&T Homes.\n\nDein Mietverhältnis an der {{3}} kann bis {{4}} verlängert werden. Hast du Interesse an einer Verlängerung?\n\nAntworte einfach hier im Chat, dann schicken wir dir den Nachtrag zur digitalen Unterschrift.\n\nLiebe Grüsse",
    en: "Hi {{1}}, this is {{2}} from D&T Homes.\n\nYour tenancy at {{3}} can be extended until {{4}}. Are you interested in an extension?\n\nJust reply here in the chat and we will send you the addendum to sign digitally.\n\nKind regards",
    beispiel: ["Anna", "Daan", "Feldeggstrasse 30, Zürich", "28.02.2027"],
  },
  besichtigung: {
    // Besichtigungstermin bestaetigen (aus dem WhatsApp-Posteingang)
    name: "dt_besichtigung_termin",
    de: "Hallo {{1}}, hier ist {{2}} von D&T Homes.\n\nGerne bestätigen wir dir den Besichtigungstermin für {{3}} am {{4}} um {{5}} Uhr.\n\nFalls der Termin nicht passt, antworte einfach hier im Chat.\n\nLiebe Grüsse",
    en: "Hi {{1}}, this is {{2}} from D&T Homes.\n\nWe are happy to confirm your viewing appointment for {{3}} on {{4}} at {{5}}.\n\nIf the time does not suit you, just reply here in the chat.\n\nKind regards",
    beispiel: ["Anna", "Daan", "das Zimmer an der Engimattstrasse 31, Zürich", "10.12.2026", "18:15"],
  },
  namensschild: {
    name: "dt_namensschild",
    de: "Hallo {{1}}, bitte gib uns im Mieterportal an, welcher Name auf Briefkasten und Klingel stehen soll: {{2}}\n\nDanke dir!",
    en: "Hi {{1}}, please let us know in the tenant portal which name should be on your mailbox and doorbell: {{2}}\n\nThank you!",
    beispiel: ["Anna", "https://mieter.dthomes.ch/p/abc123"],
  },
};

export function waKey(): string | null { return Deno.env.get("YCLOUD_API_KEY") || null; }

// Telefonnummer ins internationale Format (+41...). Schweizer Nummern ohne Vorwahl werden ergaenzt.
export function normTelefon(t: string | null | undefined): string | null {
  let s = String(t || "").replace(/[^\d+]/g, "");
  if (!s) return null;
  if (s.startsWith("00")) s = "+" + s.slice(2);
  if (!s.startsWith("+")) { if (s.startsWith("0")) s = "+41" + s.slice(1); else return null; }
  // Nationale Null nach der Landesvorwahl entfernen (z.B. "+49 0179..." -> "+49179...", "+41 079..." -> "+4179...")
  s = s.replace(/^\+(41|49|43|33|31|32|44)0(?=\d)/, "+$1");
  const ziffern = s.slice(1);
  if (!/^\d{8,15}$/.test(ziffern)) return null;
  return s;
}

// Telefonnummer zu Mieter / Bewerber suchen
export async function telefonVon(sb: any, o: { tenant_id?: string | null; bewerber_id?: string | null; fallback?: string | null }): Promise<string | null> {
  if (o.tenant_id) { const { data } = await sb.from("tenants").select("phone").eq("id", o.tenant_id).maybeSingle(); const n = normTelefon(data?.phone); if (n) return n; }
  if (o.bewerber_id) { const { data } = await sb.from("applicants").select("phone").eq("id", o.bewerber_id).maybeSingle(); const n = normTelefon(data?.phone); if (n) return n; }
  return normTelefon(o.fallback);
}

// Sprache eines WhatsApp-Kontakts: fest eingestellt im Posteingang (wa_chats.ki_sprache), sonst aus seinen letzten Nachrichten erkannt.
// Gibt "de" oder "en" zurueck, oder null, wenn es keinen klaren Hinweis gibt (Vorlagen gibt es nur auf Deutsch und Englisch).
export async function chatSprache(sb: any, telefon: string | null): Promise<"de" | "en" | null> {
  const tel = normTelefon(telefon);
  if (!tel) return null;
  try {
    const { data: ch } = await sb.from("wa_chats").select("ki_sprache").eq("telefon", tel).maybeSingle();
    if (ch?.ki_sprache === "en" || ch?.ki_sprache === "de") return ch.ki_sprache;
    if (ch?.ki_sprache) return null; // andere Sprache (z.B. Niederländisch): Vorlage gibt es nicht, Angabe beim Mieter gilt
    const { data: ms } = await sb.from("wa_nachrichten").select("text").eq("telefon", tel).eq("richtung", "ein").not("text", "is", null).order("created_at", { ascending: false }).limit(10);
    const t = (ms || []).map((m: any) => String(m.text || "")).join(" \n ").toLowerCase();
    const w = (re: RegExp) => (t.match(re) || []).length;
    const en = w(/\b(the|and|is|are|can|you|my|we|please|hello|hi|thanks|thank|available|room|rent|would|what|how|i'm|i am|yes|okay)\b/g);
    const de = w(/\b(und|ist|ich|das|der|die|nicht|ein|eine|bitte|hallo|danke|kann|wie|wann|zimmer|wohnung|möchte|gerne|ja|grüezi|merci)\b/g);
    if (en >= 2 && en > de * 1.5) return "en";
    if (de >= 2 && de > en * 1.5) return "de";
  } catch (e) { console.error("chatSprache", e); }
  return null;
}

// Vorlage senden. Gibt {status} zurueck, wirft nie (WhatsApp ist Zusatz zur Mail).
export async function waSenden(sb: any, o: { art: WaArt; ref: string; telefon: string | null; en: boolean; params: string[] | ((en: boolean) => string[]); fest?: boolean }): Promise<{ status: string; fehler?: string }> {
  const key = waKey();
  if (!key) return { status: "aus" };
  const tel = normTelefon(o.telefon);
  if (!tel) return { status: "keine_nummer" };
  // Testmodus: solange app_config.whatsapp_testnummern gesetzt ist, nur an diese Nummern senden
  const { data: tm } = await sb.from("app_config").select("value").eq("key", "whatsapp_testnummern").maybeSingle();
  const test = String(tm?.value || "").split(/[,;\s]+/).map(normTelefon).filter(Boolean);
  if (test.length && !test.includes(tel)) return { status: "testmodus" };
  const v = VORLAGEN[o.art];
  // Sprache: wie mit diesem Kontakt im Chat geschrieben wird hat Vorrang vor der Angabe beim Mieter/Bewerber
  // (fest: nur fuer Tests, dann gilt o.en). Texte in den Parametern koennen als Funktion je Sprache uebergeben werden.
  const sprache = (!o.fest && (await chatSprache(sb, tel))) || (o.en ? "en" : "de");
  const params: string[] = typeof o.params === "function" ? o.params(sprache === "en") : o.params;
  // zuerst reservieren (unique art+ref verhindert Doppelversand)
  const { error: dup } = await sb.from("whatsapp_log").insert({ art: o.art, ref: o.ref, telefon: tel, vorlage: v.name, sprache, status: "senden" });
  if (dup) return { status: "schon_gesendet" };
  try {
    const r = await fetch(`${API}/whatsapp/messages/sendDirectly`, {
      method: "POST",
      headers: { "X-API-Key": key, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: WA_ABSENDER, to: tel, type: "template", externalId: `${o.art}:${o.ref}`.slice(0, 64),
        template: { name: v.name, language: { code: sprache }, components: [{ type: "body", parameters: params.map((p) => ({ type: "text", text: String(p || "").slice(0, 900) || "-" })) }] },
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`HTTP ${r.status} ${JSON.stringify(j).slice(0, 300)}`);
    await sb.from("whatsapp_log").update({ status: j.status || "gesendet", ycloud_id: j.id || null }).eq("art", o.art).eq("ref", o.ref);
    // auch im Chatverlauf (Posteingang) zeigen, mit eingesetzten Werten
    const textV = v[sprache].replace(/\{\{(\d+)\}\}/g, (_m, n) => String(params[+n - 1] ?? ""));
    await sb.from("wa_nachrichten").insert({ richtung: "aus", telefon: tel, text: textV, typ: "template", wamid: j.wamid || j.id || null, ycloud_id: j.id || null, zustell_status: j.status || null, zustell_fehler: j.errorCode ? `${j.errorCode} ${j.errorMessage || ""}`.trim() : null, quelle: "vorlage", ki_grund: v.name }).then(() => {}, () => {});
    return { status: "gesendet" };
  } catch (e) {
    const fehler = String((e as Error)?.message || e).slice(0, 500);
    await sb.from("whatsapp_log").update({ status: "fehler", fehler }).eq("art", o.art).eq("ref", o.ref);
    console.error("whatsapp", o.art, o.ref, fehler);
    return { status: "fehler", fehler };
  }
}

// Vorlagen bei YCloud/Meta zur Genehmigung einreichen (einmalig)
export async function vorlagenEinreichen(nur?: string[]): Promise<any[]> {
  const key = waKey();
  if (!key) throw new Error("YCLOUD_API_KEY fehlt");
  const pn = await fetch(`${API}/whatsapp/phoneNumbers?limit=10`, { headers: { "X-API-Key": key } }).then((r) => r.json());
  const nummer = (pn.items || []).find((x: any) => String(x.phoneNumber || "").replace(/\D/g, "").endsWith("766887091")) || (pn.items || [])[0];
  if (!nummer?.wabaId) throw new Error("Keine WhatsApp-Nummer in YCloud gefunden: " + JSON.stringify(pn).slice(0, 300));
  const erg: any[] = [];
  for (const v of Object.values(VORLAGEN)) {
    if (nur && nur.length && !nur.includes(v.name)) continue;
    for (const sprache of ["de", "en"] as const) {
      const r = await fetch(`${API}/whatsapp/templates`, {
        method: "POST", headers: { "X-API-Key": key, "Content-Type": "application/json" },
        body: JSON.stringify({ wabaId: nummer.wabaId, name: v.name, language: sprache, category: "UTILITY",
          components: [{ type: "BODY", text: v[sprache], example: { body_text: [v.beispiel] } }] }),
      });
      const j = await r.json().catch(() => ({}));
      erg.push({ name: v.name, sprache, ok: r.ok, status: j.status || null, fehler: r.ok ? null : JSON.stringify(j).slice(0, 300) });
    }
  }
  return erg;
}
