// ─── WHATSAPP-POSTEINGANG ────────────────────────────────────────────────────
// Alle Chats der D&T-Nummer (wa_nachrichten), KI-Vorschlag zum Freigeben, Senden innerhalb des 24h-Fensters.
function waNorm(t) {
  let s = String(t || "").replace(/[^\d+]/g, "");
  if (!s) return null;
  if (s.startsWith("00")) s = "+" + s.slice(2);
  if (!s.startsWith("+")) { if (s.startsWith("0")) s = "+41" + s.slice(1); else return null; }
  return /^\+\d{8,15}$/.test(s) ? s : null;
}
function waZeit(d) {
  if (!d) return "";
  const x = new Date(d), h = new Date();
  const gleicherTag = x.toDateString() === h.toDateString();
  return gleicherTag ? x.toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" }) : x.toLocaleDateString("de-CH", { day: "2-digit", month: "2-digit" }) + " " + x.toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" });
}
async function waFn(body) {
  const tok = ((await supabase.auth.getSession()).data.session || {}).access_token || "";
  const res = await fetch(`${SUPABASE_URL}/functions/v1/whatsapp`, { method: "POST", headers: { "Content-Type": "application/json", apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${tok}` }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error(j.error || `Fehler ${res.status}`);
  return j;
}
// Bild, Audio, Video oder Datei aus dem privaten Bucket "whatsapp" anzeigen
function WaMedium({ m }) {
  const [url, setUrl] = useState(null);
  useEffect(() => { let weg = false; supabase.storage.from("whatsapp").createSignedUrl(m.medien_pfad, 3600).then(({ data }) => { if (!weg && data) setUrl(data.signedUrl); }); return () => { weg = true; }; }, [m.medien_pfad]);
  if (!url) return <div style={{ fontSize: 12, color: "#8a8174" }}>Lädt…</div>;
  const mime = m.medien_mime || "";
  if (mime.startsWith("image/")) return <a href={url} target="_blank" rel="noreferrer"><img src={url} alt="" style={{ maxWidth: "100%", maxHeight: 320, borderRadius: 6, display: "block" }} /></a>;
  if (mime.startsWith("audio/")) return <audio controls src={url} style={{ maxWidth: 260 }} />;
  if (mime.startsWith("video/")) return <video controls src={url} style={{ maxWidth: "100%", maxHeight: 320, borderRadius: 6 }} />;
  return <a href={url} target="_blank" rel="noreferrer" style={{ color: "#3a5f8a" }}>📄 {m.medien_name || "Datei öffnen"}</a>;
}
// Zustellstatus von YCloud/WhatsApp (per Webhook "whatsapp.message.updated")
const WA_ZUSTELLUNG = { sent: "✓", delivered: "✓✓", read: "✓✓ gelesen" };
function waFehlerText(f) {
  const s = String(f || "");
  if (/131026|not.*whatsapp|undeliverable|not a valid whatsapp/i.test(s)) return "Diese Nummer ist nicht auf WhatsApp (oder hat die Nachricht nicht empfangen). Bitte per Mail oder Telefon melden.";
  if (/131047|re-engagement|24 ?h/i.test(s)) return "Das 24-Stunden-Fenster ist abgelaufen, nur noch Vorlagen möglich.";
  return s || "WhatsApp hat die Nachricht nicht zugestellt.";
}
const WA_QUELLE = { ki: "🤖 KI automatisch", ki_fehler: "⚠ KI-Fehler", handy: "📱 vom Handy", immobase: "💻 ImmoBase", immobase_ki: "💻 ImmoBase (KI-Vorschlag)", vorlage: "📋 Vorlage" };

function WhatsAppPage({ tenants, bewerber, navigateTo }) {
  const [chats, setChats] = useState([]);
  const [laden, setLaden] = useState(true);
  const [suche, setSuche] = useState("");
  // Direktlink aus der Benachrichtigungs-Mail: ?seite=whatsapp&chat=41791234567
  const [aktiv, setAktiv] = useState(() => { try { const q = new URLSearchParams(window.location.search).get("chat"); if (q) { window.history.replaceState(null, "", window.location.pathname); return "+" + q.replace(/[^\d]/g, ""); } } catch (e) {} return null; });
  const [verlauf, setVerlauf] = useState([]);
  const [text, setText] = useState("");
  // Diktat: Aufnahme im Browser, die KI formuliert aus der Abschrift einen Vorschlag im Textfeld (wird nicht automatisch gesendet)
  // aktuelle Werte fuer das Diktat (der Recorder-Callback sieht sonst alte Werte)
  const textRef = React.useRef(""); const vorschlagRef = React.useRef(null);
  const [diktat, setDiktat] = useState(null); // null | "auf" | "tr"
  const diktatRef = React.useRef(null);
  async function diktatStart() {
    if (!navigator.mediaDevices || !window.MediaRecorder) { toast("Aufnehmen wird von diesem Browser nicht unterstützt", "error"); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const typ = ["audio/webm", "audio/mp4", "audio/ogg"].find(t => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || "";
      const rec = new MediaRecorder(stream, typ ? { mimeType: typ } : undefined);
      const teile = [];
      rec.ondataavailable = e => { if (e.data && e.data.size) teile.push(e.data); };
      rec.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        const blob = new Blob(teile, { type: rec.mimeType || typ || "audio/webm" });
        if (!blob.size) { setDiktat(null); return; }
        setDiktat("tr");
        try {
          const b64 = await new Promise((ok, err) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result || "")); fr.onerror = err; fr.readAsDataURL(blob); });
          const j = await waFn({ aktion: "diktat", audio: b64, mime: blob.type });
          const t = String((j && j.text) || "").trim();
          if (!t) toast((j && j.error) ? "Abschrift fehlgeschlagen: " + j.error : "Keine Sprache erkannt", "error");
          else {
            // Eingesprochenes ist eine Anweisung bzw. Stichpunkte: die KI formuliert daraus direkt eine schoene Nachricht (Vorschlag im Textfeld, wird nicht gesendet)
            const bisher = textRef.current && textRef.current.trim() && !(vorschlagRef.current && textRef.current.trim() === String(vorschlagRef.current.antwort || "").trim()) ? textRef.current.trim() + "\n" : "";
            const stich = bisher + t;
            setText(stich);
            setDiktat(null);
            await kiVorschlag(stich, true);
            return;
          }
        } catch (e) { toast("Abschrift fehlgeschlagen: " + ((e && e.message) || e), "error"); }
        setDiktat(null);
      };
      diktatRef.current = rec; rec.start(); setDiktat("auf");
    } catch (e) { toast("Kein Zugriff aufs Mikrofon", "error"); setDiktat(null); }
  }
  function diktatStopp() { const r = diktatRef.current; if (r && r.state !== "inactive") r.stop(); }
  const [vorschlag, setVorschlag] = useState(null);
  textRef.current = text; vorschlagRef.current = vorschlag;
  const [nurOffen, setNurOffen] = useState(false);
  const [meName, setMeName] = useState("");
  useEffect(() => { typeof resolveMeName === "function" && resolveMeName().then(n => setMeName(n || "")).catch(() => {}); }, []);
  const [busy, setBusy] = useState("");
  const dateiRef = React.useRef(null);
  const endeRef = React.useRef(null);

  // Telefonnummer -> Mieter / Bewerber
  const kontakte = React.useMemo(() => {
    const m = {};
    (bewerber || []).forEach(b => { const n = waNorm(b.phone || b.telefon); if (n && !m[n]) m[n] = { art: "Bewerber", name: [b.vorname, b.nachname].filter(Boolean).join(" "), id: b.id }; });
    (tenants || []).forEach(t => { const n = waNorm(t.phone); if (n) m[n] = { art: "Mieter", name: [t.vorname, t.nachname].filter(Boolean).join(" ") || t.name, id: t.id }; });
    return m;
  }, [tenants, bewerber]);

  const ladeChats = async () => {
    const { data, error } = await supabase.from("wa_chat_liste").select("*").order("letzte_at", { ascending: false }).limit(300);
    if (!error) setChats(data || []);
    setLaden(false);
  };
  const ladeVerlauf = async (tel) => {
    if (!tel) return;
    const { data } = await supabase.from("wa_nachrichten").select("id, richtung, text, typ, quelle, ki_eskalieren, ki_grund, ki_vorschlag, created_at, name, medien_pfad, medien_mime, medien_name, transkript, zustell_status, zustell_fehler").eq("telefon", tel).order("created_at", { ascending: true }).limit(300);
    setVerlauf(data || []);
  };
  useEffect(() => { ladeChats(); const iv = setInterval(ladeChats, 15000); return () => clearInterval(iv); }, []);
  useEffect(() => { if (!aktiv) return; ladeVerlauf(aktiv); const iv = setInterval(() => ladeVerlauf(aktiv), 10000); return () => clearInterval(iv); }, [aktiv]);
  useEffect(() => { if (endeRef.current) endeRef.current.scrollIntoView({ block: "end" }); }, [verlauf.length, aktiv]);

  // Schadenmeldungen der Wohnung des Mieters (auch von Mitbewohnern), damit man sie im Chat sieht
  const [schaeden, setSchaeden] = useState([]);
  useEffect(() => {
    setSchaeden([]);
    const k = aktiv ? kontakte[waNorm(aktiv)] : null;
    if (!k || k.art !== "Mieter") return;
    (async () => {
      const { data: rm } = await supabase.from("rooms").select("apt_id").eq("tenant_id", k.id).limit(1);
      const t = (tenants || []).find(x => x.id === k.id) || {};
      const aptId = (rm && rm[0] && rm[0].apt_id) || t.apt_id || t.aptId || null;
      const q = supabase.from("schadenmeldungen").select("id, titel, status, created_at, tenant_id").neq("status", "erledigt").order("created_at", { ascending: false }).limit(10);
      const { data } = aptId ? await q.or(`apt_id.eq.${aptId},tenant_id.eq.${k.id}`) : await q.eq("tenant_id", k.id);
      setSchaeden(data || []);
    })().catch(() => {});
  }, [aktiv, kontakte]);

  const chatStatus = async (tel, felder) => {
    const { error } = await supabase.from("wa_chats").upsert({ telefon: tel, ...felder, updated_at: new Date().toISOString(), updated_by: "ImmoBase" }, { onConflict: "telefon" });
    if (error) toast("Speichern fehlgeschlagen", "error");
    ladeChats();
  };
  const oeffnen = (c) => {
    setAktiv(c.telefon); setText(""); setVorschlag(null); setVerlauf([]);
    if (c.ungelesen > 0) chatStatus(c.telefon, { gelesen_at: new Date().toISOString() });
  };

  const istOffen = (c) => !c.erledigt_at || new Date(c.letzte_ein_at || 0) > new Date(c.erledigt_at);
  // alle Chats zeigen (neueste oben); unbeantwortete sind markiert
  // unbeantwortet: Kunde hat zuletzt geschrieben; zu prüfen: KI hat geantwortet, aber das Team soll etwas anschauen
  const unbeantwortet = (c) => istOffen(c) && (c.letzte_richtung === "ein" || (!!c.eskaliert && c.letzte_quelle === "ki"));
  const gefiltert = chats.filter(c => {
    if (nurOffen && !unbeantwortet(c)) return false;
    if (suche.trim()) { const q = suche.toLowerCase(); const k = kontakte[c.telefon]; if (![c.telefon, c.name, k && k.name, c.letzte_text].some(x => String(x || "").toLowerCase().includes(q))) return false; }
    return true;
  });
  const anzOffen = chats.filter(unbeantwortet).length;
  const c = chats.find(x => x.telefon === aktiv);
  const k = aktiv ? kontakte[aktiv] : null;
  const letzteEin = c && c.letzte_ein_at ? new Date(c.letzte_ein_at) : null;
  const fensterOffen = letzteEin && (Date.now() - letzteEin.getTime()) < 24 * 3600000;
  const restStd = letzteEin ? Math.max(0, Math.floor((24 * 3600000 - (Date.now() - letzteEin.getTime())) / 3600000)) : 0;

  const kiVorschlag = async (stichOverride, gesprochen) => {
    // Steht schon Text im Feld (und ist es nicht der letzte KI-Vorschlag), gilt er als Stichpunkte: die KI formuliert daraus die Nachricht
    const stichpunkte = typeof stichOverride === "string" ? stichOverride.trim() : (text.trim() && !(vorschlag && text.trim() === String(vorschlag.antwort || "").trim()) ? text.trim() : "");
    const ein = [...verlauf].reverse().find(x => x.richtung === "ein" && (x.typ === "text" || x.transkript));
    if (!ein && !stichpunkte) { toast("Keine Kundennachricht zum Beantworten", "error"); return; }
    setBusy("ki");
    try {
      const idx = ein ? verlauf.indexOf(ein) : verlauf.length - 1;
      // alle Kundennachrichten seit unserer letzten Antwort zusammen beantworten
      let start = idx; while (ein && start > 0 && verlauf[start - 1].richtung === "ein") start--;
      const offen = ein ? verlauf.slice(start, idx + 1).filter(x => x.richtung === "ein" && (x.typ === "text" || x.transkript)).map(x => x.transkript || x.text).join("\n") : "";
      // Ist die letzte Nachricht schon von uns, ist alles beantwortet: dann den ganzen Verlauf (inkl. unserer Antworten) mitgeben
      const beantwortet = !!stichpunkte && verlauf.length && verlauf[verlauf.length - 1].richtung !== "ein";
      const vorher = (beantwortet ? verlauf.slice(Math.max(0, verlauf.length - 16)) : verlauf.slice(Math.max(0, start - 12), ein ? start : verlauf.length)).filter(x => x.text || x.transkript).map(x => ({ von: x.richtung === "ein" ? "kunde" : "wir", text: x.transkript || x.text }));
      const r = await kiAntwortHolen(beantwortet ? "(keine neue Kundennachricht, wir schreiben von uns aus)" : (offen || "(keine neue Kundennachricht, wir schreiben von uns aus)"), vorher, { telefon: aktiv, ...(stichpunkte ? { anweisung: stichpunkte, absender: meName || "Daan", ...(gesprochen ? { gesprochen: true } : {}) } : {}) });
      setVorschlag(r); setText(r.antwort || "");
    } catch (e) { toast(e.message || "KI-Fehler", "error"); }
    setBusy("");
  };
  const senden = async () => {
    const t = text.trim(); if (!t || !aktiv) return;
    setBusy("senden");
    try {
      await waFn({ aktion: "senden", telefon: aktiv, text: t, ki: vorschlag && t === String(vorschlag.antwort || "").trim() ? { eskalieren: vorschlag.eskalieren, grund: vorschlag.grund } : (vorschlag ? { eskalieren: false, grund: "KI-Vorschlag bearbeitet" } : null) });
      setText(""); setVorschlag(null); toast("Gesendet");
      await ladeVerlauf(aktiv); ladeChats();
    } catch (e) { toast(e.message, "error"); }
    setBusy("");
  };

  // Besichtigungstermin per WhatsApp (innerhalb 24h als Text, sonst ueber die genehmigte Vorlage)
  const [bes, setBes] = React.useState(null);
  const besSenden = async () => {
    if (!bes || !aktiv) return;
    const o = String(bes.objekt || "").trim(), d = String(bes.datum || ""), z = String(bes.zeit || "");
    if (!o || !d || !z) { toast("Bitte Objekt, Datum und Uhrzeit angeben", "error"); return; }
    const [jj, mm, tt] = d.split("-"); const datum = `${tt}.${mm}.${jj}`;
    setBusy("bes");
    try {
      const r = await waFn({ aktion: "besichtigung", telefon: aktiv, objekt: o, datum, zeit: z });
      setBes(null); toast(r && r.weg === "vorlage" ? "Termin per Vorlage gesendet" : "Termin gesendet");
      await ladeVerlauf(aktiv); ladeChats();
    } catch (e) { toast(e.message, "error"); }
    setBusy("");
  };

  const dateiSenden = async (f) => {
    if (!f || !aktiv) return;
    if (f.size > 16 * 1024 * 1024) { toast("Datei zu gross (max. 16 MB)", "error"); return; }
    setBusy("datei");
    try {
      const name = f.name.replace(/[^\w.\-]+/g, "_").slice(-80);
      const pfad = `${aktiv.replace("+", "")}/aus-${Date.now()}-${name}`;
      const { error } = await supabase.storage.from("whatsapp").upload(pfad, f, { contentType: f.type || "application/octet-stream" });
      if (error) throw new Error("Upload fehlgeschlagen: " + error.message);
      await waFn({ aktion: "senden_datei", telefon: aktiv, pfad, mime: f.type || "", name: f.name, caption: text.trim() });
      setText(""); setVorschlag(null); toast("Datei gesendet");
      await ladeVerlauf(aktiv); ladeChats();
    } catch (e) { toast(e.message, "error"); }
    setBusy("");
    if (dateiRef.current) dateiRef.current.value = "";
  };

  // Initialen fuer den runden Avatar
  const initialen = (n) => { const t = String(n || "").replace(/[^\p{L}\s]/gu, "").trim().split(/\s+/).filter(Boolean); return t.length ? (t[0][0] + (t.length > 1 ? t[t.length - 1][0] : "")).toUpperCase() : "#"; };
  const tagLabel = (d) => { const x = new Date(d), h = new Date(); const g = new Date(); g.setDate(h.getDate() - 1);
    if (x.toDateString() === h.toDateString()) return "Heute"; if (x.toDateString() === g.toDateString()) return "Gestern";
    return x.toLocaleDateString("de-CH", { weekday: "long", day: "numeric", month: "long" }); };
  const nurZeit = (d) => new Date(d).toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" });
  const schmal = window.innerWidth <= 860;

  const Liste = (
    <div className="wa-liste">
      <div className="wa-kopf">
        <div className="seg voll klein">
          <button className={!nurOffen ? "on" : ""} onClick={() => setNurOffen(false)}>Alle · {chats.length}</button>
          <button className={nurOffen ? "on" : ""} onClick={() => setNurOffen(true)}>Unbeantwortet{anzOffen ? ` · ${anzOffen}` : ""}</button>
        </div>
        <input className="fi" placeholder="Suchen: Name, Nummer, Text" value={suche} onChange={e => setSuche(e.target.value)} style={{ margin: "8px 0 0" }} />
      </div>
      <div className="wa-scroll">
        {laden && <div className="wa-leer">Lädt…</div>}
        {!laden && !gefiltert.length && <div className="wa-leer">{suche.trim() ? "Nichts gefunden" : nurOffen ? "Alles beantwortet 🎉" : "Keine Chats"}</div>}
        {gefiltert.map(x => {
          const kk = kontakte[x.telefon];
          const name = (kk && kk.name) || x.name || x.telefon;
          const ung = x.ungelesen > 0, offen = unbeantwortet(x), kiAntwort = x.letzte_richtung === "aus" && x.letzte_quelle === "ki";
          return (
            <div key={x.telefon} onClick={() => oeffnen(x)} className={"wa-zeile" + (x.telefon === aktiv ? " aktiv" : "")}>
              <div className={"wa-av" + (kk ? " " + (kk.art === "Mieter" ? "mieter" : "bewerber") : "")}>{initialen(kk ? kk.name : x.name)}</div>
              <div className="wa-mitte">
                <div className="wa-z1"><span className={"wa-name" + (ung || offen ? " fett" : "")}>{name}</span><span className={"wa-zeit" + (ung || offen ? " neu" : "")}>{waZeit(x.letzte_at)}</span></div>
                <div className="wa-z2">
                  <span className="wa-vorschau">{x.letzte_richtung === "aus" ? (kiAntwort ? "KI: " : "Du: ") : ""}{x.letzte_text}</span>
                  {ung ? <span className="wa-badge">{x.ungelesen}</span> : offen ? <span className="wa-punkt" title="Muss noch beantwortet werden" /> : null}
                </div>
                {(kk || kiAntwort || (offen && x.eskaliert)) && <div className="wa-art">{kk ? kk.art : ""}
                  {offen && x.eskaliert && !kiAntwort && x.letzte_richtung === "ein" && <span className="wa-tag warn" title="Die KI hat nicht geantwortet, ihr Vorschlag liegt im Chat">KI-Vorschlag</span>}
                  {kiAntwort && <span className="wa-tag" title="Die KI hat selbst geantwortet">KI hat geantwortet</span>}
                  {kiAntwort && x.eskaliert && istOffen(x) && <span className="wa-tag warn" title={"Die KI hat geantwortet, ihr sollt aber etwas prüfen oder entscheiden. Mit «Erledigt» im Chat abhaken."}>Zu prüfen</span>}</div>}
              </div>
            </div>);
        })}
      </div>
    </div>
  );

  // Nachrichten mit Tagestrennern
  const zeilen = []; let letzterTag = "";
  verlauf.forEach(m => { const t = new Date(m.created_at).toDateString(); if (t !== letzterTag) { zeilen.push({ trenner: tagLabel(m.created_at), key: "t" + m.id }); letzterTag = t; } zeilen.push(m); });

  const Chat = c ? (
    <div className="wa-chat">
      <div className="wa-chatkopf">
        {schmal && <button className="wa-zurueck" onClick={() => setAktiv(null)} aria-label="Zurück">←</button>}
        <div className={"wa-av" + (k ? " " + (k.art === "Mieter" ? "mieter" : "bewerber") : "")}>{initialen(k ? k.name : c.name)}</div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="wa-titel">{k && k.id ? (k.art === "Mieter" ? <MieterLink id={k.id}>{k.name || c.name || c.telefon}</MieterLink> : <BewerberLink id={k.id}>{k.name || c.name || c.telefon}</BewerberLink>) : ((k && k.name) || c.name || c.telefon)}</div>
          <div className="wa-sub"><Tel n={c.telefon}/>{k ? ` · ${k.art}` : " · nicht zugeordnet"}{c.name && k && k.name !== c.name ? ` · WhatsApp: ${c.name}` : ""}</div>
          {schaeden.length > 0 && <div className="wa-sub" style={{ cursor: navigateTo ? "pointer" : "default", color: "#8a3a2e" }} title={schaeden.map(x => `${x.titel} (${x.status === "in_arbeit" ? "in Bearbeitung" : x.status})`).join("\n")} onClick={() => navigateTo && navigateTo("schaeden", null)}>🔧 {schaeden.length} offene Schadenmeldung{schaeden.length > 1 ? "en" : ""}: {schaeden.map(x => x.titel).join(", ")}</div>}
        </div>
        <div className="wa-aktionen">
          {k && navigateTo && <button className="btn btn-g btn-sm" style={{ width: "auto" }} onClick={() => navigateTo(k.art === "Mieter" ? "mieter" : "bewerber", k.id)}>Profil</button>}
          <button className={"btn btn-sm " + (c.ki_aus ? "btn-g" : "btn-g")} style={{ width: "auto" }} title="Automatische KI-Antworten für diesen Chat" onClick={() => chatStatus(c.telefon, { ki_aus: !c.ki_aus })}>{c.ki_aus ? "KI aus" : "KI an"}</button>
          <select className="fi" style={{ width: "auto", padding: "4px 8px", fontSize: 12, margin: 0 }} title="In welcher Sprache die KI mit diesem Kontakt schreibt" value={c.ki_sprache || ""} onChange={e => chatStatus(c.telefon, { ki_sprache: e.target.value || null })}>
            <option value="">KI-Sprache: automatisch</option><option value="de">KI: Deutsch</option><option value="en">KI: Englisch</option><option value="nl">KI: Niederländisch</option><option value="fr">KI: Französisch</option><option value="it">KI: Italienisch</option><option value="es">KI: Spanisch</option>
          </select>
          {istOffen(c) ? <button className="btn btn-p btn-sm" style={{ width: "auto" }} onClick={() => chatStatus(c.telefon, { erledigt_at: new Date().toISOString(), gelesen_at: new Date().toISOString() })}>Erledigt</button>
            : <button className="btn btn-g btn-sm" style={{ width: "auto" }} onClick={() => chatStatus(c.telefon, { erledigt_at: null })}>Wieder öffnen</button>}
        </div>
      </div>
      <div className="wa-verlauf">
        {zeilen.map(m => {
          if (m.trenner) return <div key={m.key} className="wa-tagtrenner"><span>{m.trenner}</span></div>;
          const aus = m.richtung === "aus";
          return (
            <div key={m.id} className={"wa-blase " + (aus ? "aus" : "ein") + (m.quelle === "ki_fehler" ? " fehler" : "")}>
              {m.medien_pfad && <div style={{ marginBottom: m.text && !/^(📷|🎬|🎤|📄|Sticker)/.test(m.text) ? 4 : 0 }}><WaMedium m={m} /></div>}
              {m.typ === "audio" && m.transkript ? <div style={{ fontStyle: "italic", marginTop: 4 }}><span style={{ fontSize: 10.5, color: "#8a8174", fontStyle: "normal", display: "block" }}>Abschrift</span>{m.transkript}</div>
                : m.typ === "audio" && m.medien_pfad ? <button className="btn btn-g btn-sm" style={{ width: "auto", marginTop: 4 }} disabled={busy === "tr" + m.id} onClick={async () => { setBusy("tr" + m.id); try { const j = await waFn({ aktion: "transkribieren", id: m.id }); if (!j.text) toast("Keine Sprache erkannt", "error"); await ladeVerlauf(aktiv); } catch (e) { toast(e.message, "error"); } finally { setBusy(""); } }}>{busy === "tr" + m.id ? "Wird umgewandelt…" : "📝 In Text umwandeln"}</button>
                : m.medien_pfad && /^(📷 Bild|🎬 Video|🎤 Sprachnachricht|📄 |Sticker)/.test(m.text || "") ? null
                : m.typ === "unsupported" ? <span style={{ color: "#8a8174", fontStyle: "italic" }}>Nachricht von WhatsApp nicht übermittelt</span>
                : (m.text || `[${m.typ || "?"}]`)}
              <div className="wa-meta">{aus && WA_QUELLE[m.quelle] ? WA_QUELLE[m.quelle] + " · " : ""}{nurZeit(m.created_at)}{aus && WA_ZUSTELLUNG[m.zustell_status] ? " " + WA_ZUSTELLUNG[m.zustell_status] : ""}</div>
              {aus && m.zustell_status === "failed" && <div className="wa-esk" style={{ color: "#a4442e" }}>⚠ Nicht zugestellt: {waFehlerText(m.zustell_fehler)}</div>}
              {aus && m.ki_eskalieren && <div className="wa-esk">An euch weitergeleitet{m.ki_grund ? `: ${m.ki_grund}` : ""}</div>}
              {!aus && m.ki_eskalieren && <div className="wa-esk">KI hat nicht geantwortet{m.ki_grund ? `: ${m.ki_grund}` : ""}</div>}
            </div>);
        })}
        <div ref={endeRef} />
      </div>
      <div className="wa-eingabe">
        {(() => { const l = verlauf[verlauf.length - 1]; return l && l.richtung === "ein" && l.ki_vorschlag && fensterOffen && !text.trim() ? (
          <div className="wa-hinweis" style={{ display: "flex", gap: 10, alignItems: "flex-start", justifyContent: "space-between" }}>
            <div style={{ minWidth: 0 }}><b>Vorschlag der KI (nicht gesendet):</b><div style={{ whiteSpace: "pre-wrap", marginTop: 3 }}>{l.ki_vorschlag}</div></div>
            <button className="btn btn-g btn-sm" style={{ width: "auto", flexShrink: 0 }} onClick={() => setText(l.ki_vorschlag)}>Übernehmen</button>
          </div>) : null; })()}
        {!fensterOffen && <div className="wa-hinweis warn">Letzte Nachricht des Kontakts ist älter als 24 Stunden. Freier Text ist erst wieder möglich, wenn der Kontakt schreibt.</div>}
        {vorschlag && <div className="wa-hinweis" style={{ color: vorschlag.eskalieren ? "#a4442e" : "#3a5230" }}>KI-Vorschlag{vorschlag.eskalieren ? " · KI würde weiterleiten" : ""}{vorschlag.grund ? ` · ${vorschlag.grund}` : ""}. Du kannst den Text anpassen.</div>}
        {bes && <div className="wa-hinweis" style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
          <b style={{ flex: "1 1 100%" }}>Besichtigungstermin senden</b>
          <input className="fi" style={{ flex: "1 1 220px", margin: 0 }} placeholder="Objekt, z.B. das Zimmer an der Engimattstrasse 31, Zürich" value={bes.objekt} onChange={e => setBes({ ...bes, objekt: e.target.value })} />
          <input className="fi" type="date" style={{ flex: "0 1 150px", margin: 0 }} value={bes.datum} onChange={e => setBes({ ...bes, datum: e.target.value })} />
          <input className="fi" type="time" style={{ flex: "0 1 110px", margin: 0 }} value={bes.zeit} onChange={e => setBes({ ...bes, zeit: e.target.value })} />
          <button className="btn btn-p btn-sm" style={{ width: "auto" }} disabled={!!busy} onClick={besSenden}>{busy === "bes" ? "Sendet…" : "Termin senden"}</button>
          <button className="btn btn-g btn-sm" style={{ width: "auto" }} disabled={!!busy} onClick={() => setBes(null)}>Abbrechen</button>
        </div>}
        <textarea className="fi" rows={Math.min(8, Math.max(2, text.split("\n").length))} value={text} onChange={e => setText(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); if (!busy && fensterOffen && text.trim()) senden(); } }}
          placeholder={fensterOffen ? "Nachricht schreiben… oder Stichpunkte eingeben und «✨ KI formulieren» klicken" : "Kein freier Text möglich"} disabled={!fensterOffen} style={{ fontFamily: "inherit", lineHeight: 1.45, margin: 0, resize: "none" }} />
        <div className="wa-knoepfe">
          <button className="btn btn-g btn-sm" style={{ width: "auto" }} disabled={!!busy || !fensterOffen} onClick={kiVorschlag}>{busy === "ki" ? "KI denkt…" : (text.trim() && !(vorschlag && text.trim() === String(vorschlag.antwort || "").trim()) ? "✨ KI formulieren" : "KI-Vorschlag")}</button>
          <button className={"btn btn-sm " + (diktat === "auf" ? "btn-p" : "btn-g")} style={{ width: "auto" }} disabled={(!!busy || !fensterOffen || diktat === "tr")} title="Einsprechen, was du ungefähr sagen willst (auch Stichworte). Die KI macht daraus eine fertige Nachricht im Textfeld, die du vor dem Senden prüfen kannst." onClick={() => diktat === "auf" ? diktatStopp() : diktatStart()}>{diktat === "auf" ? "⏹ Stopp" : diktat === "tr" ? "Schreibt ab…" : "🎤 Diktieren"}</button>
          <input ref={dateiRef} type="file" accept="image/jpeg,image/png,video/mp4,application/pdf,.doc,.docx,.xls,.xlsx" style={{ display: "none" }} onChange={e => dateiSenden(e.target.files && e.target.files[0])} />
          <button className="btn btn-g btn-sm" style={{ width: "auto" }} disabled={!!busy || !fensterOffen} title="Bild, Video oder PDF senden. Der Text im Feld wird als Bildunterschrift mitgeschickt." onClick={() => dateiRef.current && dateiRef.current.click()}>{busy === "datei" ? "Sendet…" : "Datei"}</button>
          <button className="btn btn-g btn-sm" style={{ width: "auto" }} disabled={!!busy} title="Besichtigungstermin per WhatsApp bestätigen. Geht auch, wenn die letzte Nachricht älter als 24 Stunden ist." onClick={() => setBes(bes ? null : { objekt: "", datum: "", zeit: "" })}>📅 Besichtigung</button>
          {text && <button className="btn btn-g btn-sm" style={{ width: "auto" }} disabled={!!busy} onClick={() => { setText(""); setVorschlag(null); }}>Verwerfen</button>}
          <span style={{ flex: 1 }} />
          {fensterOffen && <span className="wa-fenster">noch {restStd} Std.</span>}
          <button className="btn btn-p btn-sm" style={{ width: "auto" }} disabled={!!busy || !fensterOffen || !text.trim()} onClick={senden}>{busy === "senden" ? "Sendet…" : "Senden"}</button>
        </div>
      </div>
    </div>
  ) : (
    <div className="wa-chat wa-nichts"><span>Chat links auswählen</span></div>
  );

  return (
    <div>
      <div className="pt">WhatsApp</div>
      {!(schmal && aktiv) && <div className="ps">Alle Nachrichten an +41 76 688 70 91. Die KI antwortet nur, wenn sie es sicher weiss. Alles andere bleibt hier offen, mit ihrem Vorschlag zum Übernehmen.</div>}
      <div className={"wa-rahmen" + (schmal ? " schmal" : "")}>
        {(!aktiv || !schmal) && Liste}
        {(aktiv || !schmal) && Chat}
      </div>
    </div>
  );
}
