// Eingegangene Mails eines Postfachs seit einem Zeitpunkt holen und in Code abgleichen.
// Grund: Der Graph-Filter "from/emailAddress/address eq ..." hat Antworten verpasst
// (z.B. andere Gross-/Kleinschreibung der Adresse oder Antwort von einer Kollegin derselben Firma).
export const FREEMAIL = new Set(["gmail.com", "googlemail.com", "gmx.ch", "gmx.net", "gmx.de", "gmx.at", "web.de", "bluewin.ch", "hotmail.com", "hotmail.ch", "outlook.com", "live.com", "yahoo.com", "yahoo.de", "icloud.com", "me.com", "protonmail.com", "proton.me", "sunrise.ch", "hispeed.ch", "swissonline.ch", "dthomes.ch"]);

export const klein = (e: unknown) => String(e || "").trim().toLowerCase();
export function domainVon(e: unknown): string { const m = /@([^@\s>]+)$/.exec(klein(e)); return m ? m[1] : ""; }
// Firmendomain (keine Freemail-Domain), sonst ""
export function firmenDomain(e: unknown): string { const d = domainVon(e); return d && !FREEMAIL.has(d) ? d : ""; }

export type EingangMail = { receivedDateTime: string; subject?: string; bodyPreview?: string; from?: any; internetMessageHeaders?: any[] };
export const absenderVon = (m: EingangMail) => klein(m?.from?.emailAddress?.address);

const cache = new Map<string, EingangMail[]>();
// Alle eingegangenen Mails seit "seit" (neueste zuerst), max. 5 Seiten a 100
export async function eingangSeit(tok: string, postfach: string, seit: Date): Promise<EingangMail[]> {
  const key = postfach + "|" + seit.toISOString();
  if (cache.has(key)) return cache.get(key)!;
  const flt = `receivedDateTime ge ${seit.toISOString()}`;
  const out: EingangMail[] = [];
  // Alle Ordner des Postfachs (Posteingang und Unterordner); eigene Mails fallen beim Abgleich raus
  let url: string | null = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(postfach)}/messages?$filter=${encodeURIComponent(flt)}&$orderby=receivedDateTime desc&$top=100&$select=receivedDateTime,subject,bodyPreview,from,internetMessageHeaders`;
  for (let i = 0; url && i < 5; i++) {
    const r: Response = await fetch(url, { headers: { Authorization: `Bearer ${tok}` } });
    const j: any = await r.json().catch(() => ({}));
    for (const m of (Array.isArray(j?.value) ? j.value : [])) out.push(m);
    url = j?.["@odata.nextLink"] || null;
  }
  cache.set(key, out);
  return out;
}

// Erste (neueste) Mail, deren Absender in "adressen" ist oder deren Domain in "domains" ist
export function findeAntwort(list: EingangMail[], adressen: string[], domains: string[], istAuto: (m: any) => boolean): EingangMail | null {
  const A = new Set(adressen.map(klein).filter(Boolean));
  const D = new Set(domains.map(klein).filter(Boolean));
  for (const m of list) {
    const a = absenderVon(m); if (!a) continue;
    if (!(A.has(a) || D.has(domainVon(a)))) continue;
    if (istAuto(m)) continue;
    return m;
  }
  return null;
}
