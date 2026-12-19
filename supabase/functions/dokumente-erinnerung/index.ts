// dokumente-erinnerung - stuendlicher Cron-Job
// Nach der Unterschrift des Mieters: Mail mit Upload-Link, falls noch Dokumente fehlen.
// Welche Dokumente noetig sind (Wohnung / WG / Kautionsreduktion): _shared/dokumente.ts 1. Mail ab 1 Stunde nach Unterschrift,
// eine einzige Erinnerung nach 7 Tagen. Danach keine weiteren Mails. Nur solange der Vertrag noch nicht gegengezeichnet ist.
// Body {"dry":true} zeigt nur, wer eine Mail bekaeme.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { istAdminOderServer, verweigert } from "../_shared/auth.ts";
import { benoetigteDokumente, DOK_FELDER, KAT_A, KAT_B } from "../_shared/dokumente.ts";
import { waSenden, telefonVon } from "../_shared/whatsapp.ts";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const PORTAL = "https://mieter.dthomes.ch";
// nur Vertraege ab Start der Funktion anschreiben (Wohnungen ab 23.10., Zimmer ab 23.10. 13:45)
const AB_WOHNUNG = Date.parse("2026-10-23T00:00:00Z"), AB_ZIMMER = Date.parse("2026-10-23T11:45:00Z");
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
const H = 3600 * 1000;

function text(en: boolean, vorname: string, adresse: string, fehltB: boolean, fehltA: boolean, link: string, nr: number, wohnung: boolean) {
  const anz = (fehltB ? 1 : 0) + (fehltA ? 1 : 0);
  const objEn = wohnung ? "flat" : "room";
  const sigDe = "Liebe Grüsse\nDein D&T Homes Team", sigEn = "Best regards\nYour D&T Homes Team";
  if (en) {
    const liste = [fehltB ? "- a current extract from the debt collection register (Betreibungsregisterauszug, not older than 3 months)" : "", fehltA ? "- a copy of your passport or ID card" : ""].filter(Boolean).join("\n");
    return {
      betreff: nr === 0 ? (anz > 1 ? `Two more documents for your ${objEn}` : `One more document for your ${objEn}`) : `Reminder: documents for your ${objEn}`,
      text: `Hi ${vorname},\n\n${nr === 0 ? `thank you for signing the rental agreement for the ${objEn} at ${adresse}!` : `a friendly reminder about the documents for your ${objEn} at ${adresse}.`}\n\nTo confirm your contract, we still need:\n${liste}\n\nYou can upload ${anz > 1 ? "them" : "it"} here in a few seconds:\n${link}${fehltB ? "\n\nYou can order the extract online via EasyGov (www.easygov.swiss) or at the debt collection office (Betreibungsamt) of your municipality." : ""}\n\n${sigEn}`,
    };
  }
  const liste = [fehltB ? "- einen aktuellen Betreibungsregister-Auszug (nicht älter als 3 Monate)" : "", fehltA ? "- eine Kopie deines Passes oder deiner ID" : ""].filter(Boolean).join("\n");
  return {
    betreff: nr === 0 ? (anz > 1 ? `Noch zwei Dokumente für ${wohnung ? "deine Wohnung" : "dein Zimmer"}` : `Noch ein Dokument für ${wohnung ? "deine Wohnung" : "dein Zimmer"}`) : `Erinnerung: Dokumente für ${wohnung ? "deine Wohnung" : "dein Zimmer"}`,
    text: `Hallo ${vorname},\n\n${nr === 0 ? `vielen Dank, dass du den Mietvertrag für ${wohnung ? "die Wohnung" : "dein Zimmer"} an der ${adresse} unterschrieben hast!` : `eine kurze Erinnerung zu den Dokumenten für ${wohnung ? "deine Wohnung" : "dein Zimmer"} an der ${adresse}.`}\n\nDamit wir deinen Vertrag bestätigen können, brauchen wir noch:\n${liste}\n\nDu kannst ${anz > 1 ? "sie" : "es"} hier ganz einfach hochladen:\n${link}${fehltB ? "\n\nDen Betreibungsregister-Auszug kannst du online über EasyGov (www.easygov.swiss) oder beim Betreibungsamt deiner Wohngemeinde bestellen." : ""}\n\n${sigDe}`,
  };
}

Deno.serve(async (req) => {
  if (!(await istAdminOderServer(req))) return verweigert();
  const { dry } = await req.json().catch(() => ({}));
  const sb = createClient(URL_, KEY);
  const { data: vertraege, error } = await sb.from("contracts")
    .select(`id, token, status, tenant_id, bewerber_id, mieter_email, mieter_vorname, signed_at, dok_mail_count, dok_mail_last, adresse:contract_data->>adresse, sprache:contract_data->>sprache, lang:contract_data->>lang, bsprache:contract_data->bewerber->>sprache, ${DOK_FELDER}`)
    .gte("signed_at", new Date(AB_WOHNUNG).toISOString()).lt("dok_mail_count", 2)
    .eq("status", "mieter_signiert"); // nach unserer Gegenzeichnung keine Dokument-Mails mehr
  if (error) return json({ error: error.message }, 500);
  const jetzt = Date.now();
  const plan: any[] = [];
  for (const c of vertraege || []) {
    if (!c.mieter_email) continue;
    const bedarf = await benoetigteDokumente(sb, c);
    if (!bedarf) continue;
    if (new Date(c.signed_at).getTime() < (bedarf.wohnung ? AB_WOHNUNG : AB_ZIMMER)) continue;
    let adresse = c.adresse || "";
    if (!adresse && c.apt_id) {
      const { data: a } = await sb.from("apartments").select("adresse").eq("id", c.apt_id).maybeSingle();
      adresse = (a && a.adresse) || "";
    }
    const ent = c.tenant_id ? ["tenant", String(c.tenant_id)] : (c.bewerber_id ? ["applicant", String(c.bewerber_id)] : null);
    if (!ent) continue;
    const { data: docs } = await sb.from("documents").select("category").eq("entity_type", ent[0]).eq("entity_id", ent[1]).in("category", [KAT_B, KAT_A]);
    const fehltB = bedarf.betreibung && !(docs || []).some((d: any) => d.category === KAT_B);
    const fehltA = bedarf.ausweis && !(docs || []).some((d: any) => d.category === KAT_A);
    if (!fehltB && !fehltA) continue;
    const nr = c.dok_mail_count || 0;
    const signiert = new Date(c.signed_at).getTime();
    const faellig = nr === 0 ? signiert + 1 * H : signiert + 168 * H;
    if (jetzt < faellig) continue;
    plan.push({ c, nr, fehltB, fehltA, adresse, wohnung: bedarf.wohnung });
  }
  if (dry) return json({ plan: plan.map((p) => ({ vertrag: p.c.id, nr: p.nr, wohnung: p.wohnung, fehltB: p.fehltB, fehltA: p.fehltA })) });

  const res: any[] = [];
  for (const p of plan) {
    // zuerst hochzaehlen (verhindert Doppelversand bei ueberlappenden Laeufen)
    const { data: claim } = await sb.from("contracts").update({ dok_mail_count: p.nr + 1, dok_mail_last: new Date().toISOString() })
      .eq("id", p.c.id).eq("dok_mail_count", p.nr).select("id");
    if (!claim || !claim.length) continue;
    const en = [p.c.sprache, p.c.lang, p.c.bsprache].includes("en");
    const m = text(!!en, String(p.c.mieter_vorname || "").trim().split(/\s+/)[0] || "", p.adresse, p.fehltB, p.fehltA, `${PORTAL}/dokumente/${p.c.token}`, p.nr, p.wohnung);
    try {
      const r = await fetch(`${URL_}/functions/v1/send-message`, {
        method: "POST", headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ to: p.c.mieter_email, betreff: m.betreff, text: m.text, sprache: en ? "en" : "de" }),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
      let wa: any = null;
      // Erinnerungen (nr >= 1) nur per Mail, keine WhatsApp
      if (p.nr === 0) try {
        const tel = await telefonVon(sb, { tenant_id: p.c.tenant_id, bewerber_id: p.c.bewerber_id });
        wa = await waSenden(sb, { art: "dokumente", ref: `${p.c.id}:${p.nr}`, telefon: tel, en: !!en, params: (e) => [String(p.c.mieter_vorname || "").trim().split(/\s+/)[0] || (e ? "there" : "zusammen"), `${PORTAL}/dokumente/${p.c.token}`] });
      } catch (e) { console.error("whatsapp dokumente", e); }
      res.push({ vertrag: p.c.id, nr: p.nr, ok: true, whatsapp: wa?.status || null });
    } catch (e) {
      await sb.from("contracts").update({ dok_mail_count: p.nr }).eq("id", p.c.id);
      res.push({ vertrag: p.c.id, nr: p.nr, error: String(e).slice(0, 200) });
    }
  }
  return json({ ergebnis: res });
});
