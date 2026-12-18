// ── bexio: Belege hochladen (PDF, Foto, Kamera), KI-Erkennung, offen/bezahlt, Verbuchung als Ausgabe ──
const BX_ZAHLWEGE_STANDARD = ["Bankkonto", "Geschäftskarte"];

function bxFn(body) {
  return supabase.functions.invoke("belege", { body }).then(({ data, error }) => {
    if (error) throw new Error(error.message || "Fehler");
    if (data && data.error) throw new Error(data.error);
    return data;
  });
}
const bxCHF = (n) => n == null || n === "" ? "-" : "CHF " + (+n).toLocaleString("de-CH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const bxDat = (s) => { const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}.${m[2]}.${m[1]}` : "-"; };
const bxHeute = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };

// Fotos verkleinern (schneller Upload, reicht für die Erkennung); PDFs unverändert
function bxBildVerkleinern(file) {
  return new Promise((resolve) => {
    if (!/^image\//.test(file.type) || /gif|svg/.test(file.type)) return resolve(file);
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => {
      const max = 2200, f = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas"); c.width = Math.round(img.width * f); c.height = Math.round(img.height * f);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((bl) => { URL.revokeObjectURL(url); resolve(bl ? new File([bl], (file.name || "foto").replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : file); }, "image/jpeg", 0.85);
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
    img.src = url;
  });
}

function BexioVerbindung() {
  const [st, setSt] = React.useState(null);
  const [tok, setTok] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  async function laden() { try { const { data } = await supabase.functions.invoke("bexio-invoice", { body: { aktion: "token_status" } }); setSt(data || null); } catch (_) { setSt(null); } }
  React.useEffect(() => { laden(); }, []);
  async function speichern() {
    if (!tok.trim()) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke("bexio-invoice", { body: { aktion: "token_setzen", token: tok.trim() } });
      if (error || (data && data.error)) toast((data && data.error) || "Speichern fehlgeschlagen", "error");
      else { setTok(""); setSt(data); toast("bexio-Token gespeichert und geprüft"); }
    } finally { setBusy(false); }
  }
  const tage = st && st.ablauf ? Math.ceil((new Date(st.ablauf) - new Date()) / 86400000) : null;
  const farbe = !st ? "var(--muted)" : (!st.gueltig ? "#9b4a3e" : (tage != null && tage <= 7 ? "#8a6a2e" : "#3d6b4a"));
  const text = !st ? "Status wird geladen…" : !st.hinterlegt ? "Kein Token hinterlegt" : !st.gueltig ? `Token ungültig oder abgelaufen (bexio-Status ${st.status})` : `Verbunden · gültig bis ca. ${bxDat(st.ablauf)}${tage != null ? ` (noch ${tage} Tage)` : ""}`;
  return (
    <div>
      <div className="fl">Verbindung</div>
      <div style={{ fontSize: 12.5, color: farbe, marginBottom: 8 }}>{text}</div>
      <div style={{ fontSize: 11.5, color: "var(--muted)", marginBottom: 8 }}>Neuen Token auf developer.bexio.com/pat erstellen (gilt 60 Tage) und hier einfügen. Eine Woche vor Ablauf kommt eine Erinnerungsmail.</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input className="inp" type="password" autoComplete="off" value={tok} onChange={e => setTok(e.target.value)} placeholder="Neuen bexio-Token einfügen" style={{ flex: "1 1 240px", minWidth: 0 }} />
        <button className="btn btn-sm btn-p" style={{ width: "auto" }} disabled={busy || !tok.trim()} onClick={speichern}>{busy ? "Wird geprüft…" : "Speichern"}</button>
      </div>
    </div>
  );
}

function BexioEinstellungen({ onConfig }) {
  const [d, setD] = React.useState(null);
  const [cfg, setCfg] = React.useState(null);
  const [fehler, setFehler] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  async function laden() {
    setFehler("");
    try {
      const { data } = await supabase.functions.invoke("belege", { body: { aktion: "konten" } });
      setD(data || {});
      if (data && data.error) setFehler(data.error);
      const c = (data && data.config) || {};
      const kats = (c.kategorien && c.kategorien.length) ? c.kategorien : ((data && data.kategorien_standard) || []).map(n => ({ name: n, konto_id: null }));
      const zw = (c.zahlwege && c.zahlwege.length) ? c.zahlwege : BX_ZAHLWEGE_STANDARD.map(n => ({ name: n, bank_id: null }));
      const neu = { kategorien: kats, zahlwege: zw, tax_id: c.tax_id || null };
      setCfg(neu); onConfig && onConfig(neu);
    } catch (e) { setFehler(String(e.message || e)); }
  }
  React.useEffect(() => { laden(); }, []);
  async function speichern() {
    setBusy(true);
    try { const r = await bxFn({ aktion: "config_speichern", config: cfg }); setCfg(r.config); onConfig && onConfig(r.config); toast("Zuordnung gespeichert"); }
    catch (e) { toast(String(e.message || e), "error"); }
    setBusy(false);
  }
  if (!cfg) return <div style={{ fontSize: 12.5, color: "var(--muted)" }}>Lädt…</div>;
  const konten = (d && d.konten) || [], banken = (d && d.bankkonten) || [], steuern = (d && d.steuern) || [];
  const setKat = (i, k, v) => setCfg(c => ({ ...c, kategorien: c.kategorien.map((x, j) => j === i ? { ...x, [k]: v } : x) }));
  const setZw = (i, k, v) => setCfg(c => ({ ...c, zahlwege: c.zahlwege.map((x, j) => j === i ? { ...x, [k]: v } : x) }));
  const zeile = { display: "flex", gap: 8, alignItems: "center", marginBottom: 6, flexWrap: "wrap" };
  return (
    <div>
      {fehler && <div style={{ fontSize: 12, color: "#9b4a3e", marginBottom: 10 }}>{fehler}{/token/i.test(fehler) ? " Konten werden angezeigt, sobald der Token gültig ist." : ""}</div>}
      <div className="fl" style={{ marginTop: 6 }}>Kategorie → bexio-Buchungskonto</div>
      {cfg.kategorien.map((k, i) => (
        <div key={i} style={zeile}>
          <input className="inp" value={k.name} onChange={e => setKat(i, "name", e.target.value)} style={{ flex: "1 1 160px", minWidth: 0 }} />
          <select className="inp" value={k.konto_id || ""} onChange={e => setKat(i, "konto_id", e.target.value ? +e.target.value : null)} style={{ flex: "2 1 220px", minWidth: 0 }}>
            <option value="">– Konto wählen –</option>
            {konten.map(a => <option key={a.id} value={a.id}>{a.nr} {a.name}</option>)}
          </select>
          <button className="btn btn-sm btn-g" style={{ width: "auto" }} onClick={() => setCfg(c => ({ ...c, kategorien: c.kategorien.filter((_, j) => j !== i) }))}>✕</button>
        </div>
      ))}
      <button className="btn btn-sm btn-g" style={{ width: "auto", marginBottom: 14 }} onClick={() => setCfg(c => ({ ...c, kategorien: [...c.kategorien, { name: "", konto_id: null }] }))}>+ Kategorie</button>
      <div className="fl">Bezahlt via → bexio-Bankkonto</div>
      {cfg.zahlwege.map((z, i) => (
        <div key={i} style={zeile}>
          <input className="inp" value={z.name} onChange={e => setZw(i, "name", e.target.value)} style={{ flex: "1 1 160px", minWidth: 0 }} />
          <select className="inp" value={z.bank_id || ""} onChange={e => setZw(i, "bank_id", e.target.value ? +e.target.value : null)} style={{ flex: "2 1 220px", minWidth: 0 }}>
            <option value="">– Bankkonto wählen –</option>
            {banken.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <button className="btn btn-sm btn-g" style={{ width: "auto" }} onClick={() => setCfg(c => ({ ...c, zahlwege: c.zahlwege.filter((_, j) => j !== i) }))}>✕</button>
        </div>
      ))}
      <button className="btn btn-sm btn-g" style={{ width: "auto", marginBottom: 14 }} onClick={() => setCfg(c => ({ ...c, zahlwege: [...c.zahlwege, { name: "", bank_id: null }] }))}>+ Zahlweg</button>
      <div className="fl">MWST (Vorsteuer)</div>
      <select className="inp" value={cfg.tax_id || ""} onChange={e => setCfg(c => ({ ...c, tax_id: e.target.value ? +e.target.value : null }))} style={{ width: "100%", maxWidth: 420, marginBottom: 14 }}>
        <option value="">Standard: V00 · ohne MWST (nicht mehrwertsteuerpflichtig)</option>
        {steuern.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
      <div><button className="btn btn-sm btn-p" style={{ width: "auto" }} disabled={busy} onClick={speichern}>{busy ? "Speichert…" : "Zuordnung speichern"}</button></div>
    </div>
  );
}

function BexioBeleg({ b, kategorien, zahlwege, offen, setOffen, doppeltMit }) {
  const [f, setF] = React.useState(b);
  const [busy, setBusy] = React.useState("");
  const [bezAm, setBezAm] = React.useState((b.erkannt && b.erkannt.bezahlt_am) || bxHeute());
  const [via, setVia] = React.useState(b.bezahlt_via || (zahlwege[0] || ""));
  React.useEffect(() => { setF(b); }, [b.updated_at]);
  const heute = bxHeute();
  const ueberfaellig = b.zahlung_status === "offen" && b.faellig_am && b.faellig_am < heute;
  const badge = (t, bg, c) => <span style={{ fontSize: 10, fontWeight: 600, padding: "2px 7px", borderRadius: 4, background: bg, color: c, whiteSpace: "nowrap" }}>{t}</span>;
  async function speichern(felder) {
    const upd = felder || { lieferant: f.lieferant || null, titel: f.titel || null, rechnungsnummer: f.rechnungsnummer || null, rechnungsdatum: f.rechnungsdatum || null, faellig_am: f.faellig_am || null, betrag: f.betrag === "" || f.betrag == null ? null : Math.round(parseFloat(String(f.betrag).replace(/'/g, "").replace(",", ".")) * 100) / 100, kategorie: f.kategorie || null, notiz: f.notiz || null };
    const { error } = await supabase.from("belege").update(upd).eq("id", b.id);
    if (error) { toast("Speichern fehlgeschlagen: " + error.message, "error"); return false; }
    return true;
  }
  // Beleg direkt im aufgeklappten Eintrag anzeigen (signierter Link, 1 Std.)
  const [vorschau, setVorschau] = React.useState(null);
  React.useEffect(() => {
    if (!offen || vorschau) return;
    supabase.storage.from("documents").createSignedUrl(b.datei_pfad, 3600).then(({ data }) => { if (data && data.signedUrl) setVorschau(data.signedUrl); });
  }, [offen, b.datei_pfad]);
  const istPdfBeleg = /pdf/i.test(b.mime_type || "") || /\.pdf$/i.test(b.datei_pfad || "");
  async function ansehen() {
    const { data, error } = await supabase.storage.from("documents").createSignedUrl(b.datei_pfad, 300);
    if (error || !data) { toast("Datei nicht gefunden", "error"); return; }
    window.open(data.signedUrl, "_blank");
  }
  async function bezahlt() {
    if (!(await speichern())) return;
    setBusy("bez");
    const ok = await speichern({ zahlung_status: "bezahlt", bezahlt_am: bezAm, bezahlt_via: via || null });
    if (ok) await verbuchen();
    setBusy("");
  }
  async function verbuchen() {
    setBusy("bx");
    try { await bxFn({ aktion: "verbuchen", id: b.id }); toast("In bexio verbucht"); }
    catch (_) { /* Grund steht im Beleg (bexio_fehler), keine Fehlermeldung ans Monitoring */ }
    setBusy("");
  }
  async function keinBeleg() {
    const { error } = await supabase.from("belege").update({ ignoriert: true }).eq("id", b.id);
    if (error) toast("Fehlgeschlagen: " + error.message, "error"); else setOffen(null);
  }
  async function zurueck() { await speichern({ zahlung_status: "offen", bezahlt_am: null, bezahlt_via: null }); }
  async function erkennen() { setBusy("ki"); try { await bxFn({ aktion: "erkennen", id: b.id }); } catch (e) { toast(String(e.message || e), "error"); } setBusy(""); }
  async function loeschen() {
    if (!window.confirm("Beleg wirklich löschen?")) return;
    await supabase.storage.from("documents").remove([b.datei_pfad]);
    const { error } = await supabase.from("belege").delete().eq("id", b.id);
    if (error) toast("Löschen fehlgeschlagen: " + error.message, "error");
  }
  const inp = (k, typ = "text", ph = "") => <input className="inp" type={typ} value={f[k] ?? ""} placeholder={ph} onChange={e => setF(x => ({ ...x, [k]: e.target.value }))} onBlur={() => speichern()} style={{ width: "100%", boxSizing: "border-box" }} />;
  const feld = (label, el) => <div style={{ flex: "1 1 160px", minWidth: 0 }}><div className="fl">{label}</div>{el}</div>;
  const quittung = b.erkannt && b.erkannt.bereits_bezahlt && b.zahlung_status === "offen";
  return (
    <div style={{ border: "1px solid var(--line)", borderRadius: 10, background: "var(--surface)", marginBottom: 8, overflow: "hidden" }}>
      <div onClick={() => setOffen(offen ? null : b.id)} style={{ display: "flex", gap: 10, alignItems: "center", padding: "11px 14px", cursor: "pointer", flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 200px", minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: 13.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{b.lieferant || (b.erkennung_status === "fertig" ? "Unbekannter Lieferant" : b.datei_name || "Beleg")}</div>
          <div style={{ fontSize: 11.5, color: "var(--muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{[b.titel, b.kategorie].filter(Boolean).join(" · ") || " "}</div>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          {b.quelle === "mail" && badge("📧 Mail", "#e8eef5", "#3d5a7a")}
          {doppeltMit && badge("⚠ doppelt? gleiche Rechnungsnr. wie " + (doppeltMit.lieferant || "anderer Beleg") + (doppeltMit.betrag != null ? " (CHF " + doppeltMit.betrag + ")" : ""), "#fbeae6", "#9b4a3e")}
          {(b.erkennung_status === "offen" || b.erkennung_status === "laeuft") && badge("wird erkannt…", "#ece6d8", "#6b5d45")}
          {b.erkennung_status === "fehler" && badge("Erkennung fehlgeschlagen", "#fbeae6", "#9b4a3e")}
          {quittung && badge("Quittung, schon bezahlt?", "#f5ecd6", "#8a6a2e")}
          {b.zahlung_status === "offen" && b.faellig_am && badge((ueberfaellig ? "überfällig " : "fällig ") + bxDat(b.faellig_am), ueberfaellig ? "#fbeae6" : "#ece6d8", ueberfaellig ? "#9b4a3e" : "#6b5d45")}
          {b.zahlung_status === "bezahlt" && badge("bezahlt " + bxDat(b.bezahlt_am), "#e3efe3", "#3d6b4a")}
          {b.bexio_status === "verbucht" && badge("✓ in bexio", "#e3efe3", "#3d6b4a")}
          {b.bexio_status === "laeuft" && badge("bexio…", "#ece6d8", "#6b5d45")}
          {b.bexio_status === "fehler" && badge("bexio-Fehler", "#fbeae6", "#9b4a3e")}
        </div>
        <div style={{ fontWeight: 700, fontSize: 14, minWidth: 100, textAlign: "right" }}>{bxCHF(b.betrag)}</div>
      </div>
      {offen && (
        <div style={{ borderTop: "1px solid var(--line)", padding: "12px 14px", background: "var(--bg)" }}>
          {b.quelle === "mail" && <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 10 }}>📧 Aus Mail von {b.mail_absender || "-"}{b.mail_empfangen ? ` · ${bxDat(b.mail_empfangen)}` : ""}{b.mail_betreff ? <> · «{b.mail_betreff}»</> : null}{b.mail_weblink ? <> · <a href={b.mail_weblink} target="_blank" rel="noopener">in Outlook öffnen</a></> : null}</div>}
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
            {feld("Lieferant", inp("lieferant"))}
            {feld("Beschreibung", inp("titel"))}
            {feld("Betrag CHF", inp("betrag", "text", "0.00"))}
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
            {feld("Rechnungsdatum", inp("rechnungsdatum", "date"))}
            {feld("Fällig am", inp("faellig_am", "date"))}
            {feld("Rechnungsnummer", inp("rechnungsnummer"))}
            {feld("Kategorie", <select className="inp" value={f.kategorie || ""} onChange={e => { setF(x => ({ ...x, kategorie: e.target.value })); speichern({ kategorie: e.target.value || null }); }} style={{ width: "100%" }}>
              <option value="">–</option>{[...new Set([...kategorien, f.kategorie].filter(Boolean))].map(k => <option key={k} value={k}>{k}</option>)}
            </select>)}
          </div>
          <div style={{ marginBottom: 10 }}>{feld("Notiz", inp("notiz"))}</div>
          {b.erkennung_fehler && <div style={{ fontSize: 12, color: "#9b4a3e", marginBottom: 8 }}>{b.erkennung_fehler}</div>}
          {b.bexio_fehler && <div style={{ fontSize: 12, color: "#9b4a3e", marginBottom: 8 }}>{b.bexio_fehler}</div>}
          {b.zahlung_status === "offen" ? (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 10 }}>
              {feld("Bezahlt am", <input className="inp" type="date" value={bezAm} onChange={e => setBezAm(e.target.value)} style={{ width: "100%" }} />)}
              {feld("Bezahlt via", <select className="inp" value={via} onChange={e => setVia(e.target.value)} style={{ width: "100%" }}>{zahlwege.map(z => <option key={z} value={z}>{z}</option>)}</select>)}
              <button className="btn btn-sm btn-gr" style={{ width: "auto" }} disabled={!!busy || !(+String(f.betrag || "").replace(",", ".") > 0)} onClick={bezahlt}>{busy ? "…" : "✓ Bezahlt, in bexio verbuchen"}</button>
            </div>
          ) : (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
              {b.bexio_status !== "verbucht" && <button className="btn btn-sm btn-p" style={{ width: "auto" }} disabled={!!busy} onClick={() => verbuchen()}>{busy === "bx" ? "Wird verbucht…" : "In bexio verbuchen"}</button>}
              {b.bexio_status !== "verbucht" && <button className="btn btn-sm btn-g" style={{ width: "auto" }} onClick={zurueck}>Doch nicht bezahlt</button>}
            </div>
          )}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="btn btn-sm btn-g" style={{ width: "auto" }} onClick={ansehen}>↗ In neuem Fenster</button>
            {b.bexio_status !== "verbucht" && <button className="btn btn-sm btn-g" style={{ width: "auto" }} disabled={!!busy} onClick={erkennen}>{busy === "ki" ? "Erkennt…" : "↻ Neu erkennen"}</button>}
            {b.bexio_status !== "verbucht" && b.quelle === "mail" && <button className="btn btn-sm btn-g" style={{ width: "auto" }} onClick={keinBeleg}>Kein Beleg</button>}
            {b.bexio_status !== "verbucht" && <button className="btn btn-sm btn-g" style={{ width: "auto", color: "#9b4a3e" }} onClick={loeschen}>Löschen</button>}
          </div>
          <div style={{ marginTop: 12, border: "1px solid var(--line)", borderRadius: 8, overflow: "hidden", background: "#fff" }}>
            {!vorschau ? <div style={{ padding: 20, fontSize: 12.5, color: "var(--muted)" }}>Beleg wird geladen…</div>
              : istPdfBeleg ? <iframe src={vorschau + "#view=FitH"} title="Beleg" style={{ width: "100%", height: "75vh", minHeight: 420, border: 0, display: "block" }} />
              : <img src={vorschau} alt="Beleg" style={{ width: "100%", display: "block" }} />}
          </div>
        </div>
      )}
    </div>
  );
}

function BexioPage() {
  const [rows, setRows] = React.useState([]);
  const [tab, setTab] = React.useState("offen");
  const [offen, setOffen] = React.useState(null);
  const [upl, setUpl] = React.useState(0);
  const [einst, setEinst] = React.useState(false);
  const [ziehen, setZiehen] = React.useState(false);
  // Dateien irgendwo auf die Seite ziehen: nie den Browser die Datei öffnen lassen
  React.useEffect(() => {
    let tiefe = 0;
    const istDatei = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files");
    const rein = (e) => { if (!istDatei(e)) return; e.preventDefault(); tiefe++; setZiehen(true); };
    const ueber = (e) => { if (!istDatei(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = "copy"; };
    const raus = (e) => { if (!istDatei(e)) return; tiefe = Math.max(0, tiefe - 1); if (!tiefe) setZiehen(false); };
    const fallen = (e) => {
      if (!istDatei(e)) return;
      e.preventDefault(); tiefe = 0; setZiehen(false);
      const dt = e.dataTransfer; let files = Array.from(dt.files || []);
      if (!files.length && dt.items) files = Array.from(dt.items).filter(i => i.kind === "file").map(i => i.getAsFile()).filter(Boolean);
      if (files.length) hochladenRef.current(files); else toast("Keine Datei erkannt. Speichere den Anhang zuerst und ziehe dann die Datei hierher.", "error");
    };
    window.addEventListener("dragenter", rein); window.addEventListener("dragover", ueber);
    window.addEventListener("dragleave", raus); window.addEventListener("drop", fallen);
    return () => { window.removeEventListener("dragenter", rein); window.removeEventListener("dragover", ueber); window.removeEventListener("dragleave", raus); window.removeEventListener("drop", fallen); };
  }, []);
  const hochladenRef = React.useRef(null);
  const [cfg, setCfg] = React.useState(null);
  const dateiRef = React.useRef(null), kameraRef = React.useRef(null);
  const lade = () => supabase.from("belege").select("*").order("created_at", { ascending: false }).limit(500).then(({ data, error }) => { if (error) console.error(error); setRows(data || []); });
  React.useEffect(() => { lade(); const ch = supabase.channel("belege_page").on("postgres_changes", { event: "*", schema: "public", table: "belege" }, lade).subscribe(); return () => { supabase.removeChannel(ch); }; }, []);
  React.useEffect(() => { supabase.functions.invoke("belege", { body: { aktion: "konten" } }).then(({ data }) => { if (data && data.config) setCfg(data.config); else setCfg({}); }).catch(() => setCfg({})); }, []);
  const kategorien = ((cfg && cfg.kategorien) || []).map(k => k.name).filter(Boolean);
  const zahlwege = ((cfg && cfg.zahlwege) || []).map(z => z.name).filter(Boolean);
  const zw = zahlwege.length ? zahlwege : BX_ZAHLWEGE_STANDARD;
  const kats = kategorien.length ? kategorien : ["Möbel & Einrichtung", "Reinigung", "Reparaturen & Unterhalt", "Material & Verbrauch", "Miete Hauptmietverträge", "Nebenkosten & Energie", "Internet & Telefon", "Software & Abos", "Werbung & Inserate", "Versicherungen", "Gebühren & Verwaltung", "Transport & Umzug", "Sonstiges"];

  async function hochladen(files) {
    const liste = Array.from(files || []);
    if (!liste.length) return;
    setUpl(n => n + liste.length);
    for (const orig of liste) {
      try {
        if (!/^image\/|application\/pdf/.test(orig.type)) { toast(`${orig.name}: nur PDF oder Bilder`, "error"); continue; }
        const file = await bxBildVerkleinern(orig);
        if (file.size > 12 * 1024 * 1024) { toast(`${orig.name} ist zu gross (max. 12 MB)`, "error"); continue; }
        const ext = file.type === "application/pdf" ? "pdf" : (file.type.split("/")[1] || "jpg").replace("jpeg", "jpg");
        const jetzt = new Date();
        const pfad = `belege/${jetzt.getFullYear()}/${jetzt.getTime()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const { error: upErr } = await supabase.storage.from("documents").upload(pfad, file, { contentType: file.type, upsert: false });
        if (upErr) { toast("Upload fehlgeschlagen: " + upErr.message, "error"); continue; }
        const { data: u } = await supabase.auth.getUser();
        const { data: ins, error } = await supabase.from("belege").insert({ datei_pfad: pfad, datei_name: (orig.name || "beleg." + ext).slice(0, 150), mime_type: file.type, hochgeladen_von: (u && u.user && u.user.email) || null }).select("id").single();
        if (error) { toast("Speichern fehlgeschlagen: " + error.message, "error"); continue; }
        bxFn({ aktion: "erkennen", id: ins.id }).catch(e => toast(String(e.message || e), "error"));
      } finally { setUpl(n => n - 1); }
    }
    setTab("offen");
  }
  hochladenRef.current = hochladen;

  const heute = bxHeute();
  const sichtbar = rows.filter(r => !r.ignoriert);
  const liste = sichtbar.filter(r => tab === "alle" ? true : r.zahlung_status === tab)
    .sort((a, b) => tab === "offen" ? String(a.faellig_am || "9999").localeCompare(String(b.faellig_am || "9999")) : String(b.bezahlt_am || b.created_at).localeCompare(String(a.bezahlt_am || a.created_at)));
  const offeneRows = sichtbar.filter(r => r.zahlung_status === "offen");
  // Gleiche Rechnungsnummer vom gleichen Lieferanten mehrfach erfasst? (z.B. einmal als Anhang, einmal als Link)
  const bxNorm = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const doppeltVon = (b) => {
    if (!b.rechnungsnummer) return null;
    return sichtbar.find(r => r.id !== b.id && r.rechnungsnummer && bxNorm(r.rechnungsnummer) === bxNorm(b.rechnungsnummer) && (!b.lieferant || !r.lieferant || bxNorm(r.lieferant).slice(0, 6) === bxNorm(b.lieferant).slice(0, 6))) || null;
  };
  const sumOffen = offeneRows.reduce((s, r) => s + (+r.betrag || 0), 0);
  const sumUeber = offeneRows.filter(r => r.faellig_am && r.faellig_am < heute).reduce((s, r) => s + (+r.betrag || 0), 0);
  const nichtVerbucht = sichtbar.filter(r => r.zahlung_status === "bezahlt" && r.bexio_status !== "verbucht").length;
  const card = { border: "1px solid var(--line)", borderRadius: 10, padding: "12px 16px", background: "var(--surface)", flex: "1 1 150px" };

  return (
    <div>
      {ziehen && <div style={{ position: "fixed", inset: 0, zIndex: 9999, background: "rgba(26,24,20,.55)", display: "flex", alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
        <div style={{ background: "var(--surface)", border: "2px dashed var(--ink)", borderRadius: 16, padding: "36px 48px", fontSize: 18, fontWeight: 600, textAlign: "center" }}>📄 Rechnungen hier loslassen<div style={{ fontSize: 13, fontWeight: 400, color: "var(--muted)", marginTop: 6 }}>PDF oder Bilder, auch mehrere</div></div>
      </div>}
      <div className="ph"><div className="pt">bexio</div>
        <div style={{ fontSize: 12.5, color: "var(--muted)" }}>Rechnungen aus deinem Postfach erscheinen automatisch hier. Weitere Rechnungen und Quittungen hochladen oder fotografieren. Die KI liest sie aus, und sobald du bestätigst, dass sie bezahlt sind, werden sie in bexio verbucht.</div></div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "16px 0" }}>
        <button className="btn btn-p" style={{ width: "auto" }} onClick={() => kameraRef.current && kameraRef.current.click()}>📷 Foto aufnehmen</button>
        <button className="btn btn-g" style={{ width: "auto" }} onClick={() => dateiRef.current && dateiRef.current.click()}>📄 PDF oder Bild hochladen</button>
        <input ref={kameraRef} type="file" accept="image/*" capture="environment" style={{ display: "none" }} onChange={e => { hochladen(e.target.files); e.target.value = ""; }} />
        <input ref={dateiRef} type="file" accept="application/pdf,image/*" multiple style={{ display: "none" }} onChange={e => { hochladen(e.target.files); e.target.value = ""; }} />
        {upl > 0 && <span style={{ fontSize: 12.5, color: "var(--muted)", alignSelf: "center" }}>Lädt hoch…</span>}
      </div>
      <div onClick={() => dateiRef.current && dateiRef.current.click()} style={{ border: "2px dashed var(--line)", borderRadius: 12, padding: "18px 16px", textAlign: "center", color: "var(--muted)", fontSize: 13, marginBottom: 16, cursor: "pointer" }}>
        Rechnungen einfach hierher ziehen (PDF oder Bilder, auch mehrere auf einmal)
      </div>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 16 }}>
        <div style={card}><div className="fl">Offen</div><div style={{ fontSize: 20, fontWeight: 600 }}>{bxCHF(sumOffen)}</div><div style={{ fontSize: 11, color: "var(--muted)" }}>{offeneRows.length} {offeneRows.length === 1 ? "Beleg" : "Belege"}</div></div>
        <div style={card}><div className="fl">Überfällig</div><div style={{ fontSize: 20, fontWeight: 600, color: sumUeber > 0 ? "#9b4a3e" : "var(--ink)" }}>{bxCHF(sumUeber)}</div></div>
        {nichtVerbucht > 0 && <div style={card}><div className="fl">Bezahlt, nicht in bexio</div><div style={{ fontSize: 20, fontWeight: 600, color: "#8a6a2e" }}>{nichtVerbucht}</div></div>}
      </div>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
        {[["offen", "Offen"], ["bezahlt", "Bezahlt"], ["alle", "Alle"]].map(([k, l]) => <button key={k} className={`btn btn-sm ${tab === k ? "btn-p" : "btn-g"}`} style={{ width: "auto" }} onClick={() => setTab(k)}>{l}</button>)}
      </div>

      {liste.length === 0 && <div style={{ fontSize: 13, color: "var(--muted)", padding: "20px 0" }}>{tab === "offen" ? "Keine offenen Belege." : "Noch keine Belege."}</div>}
      {liste.map(b => <BexioBeleg key={b.id} b={b} kategorien={kats} zahlwege={zw} offen={offen === b.id} setOffen={setOffen} doppeltMit={doppeltVon(b)} />)}

      <div style={{ border: "1px solid var(--line)", borderRadius: 10, background: "var(--surface)", marginTop: 24 }}>
        <div onClick={() => setEinst(!einst)} style={{ padding: "12px 16px", cursor: "pointer", fontWeight: 600, fontSize: 13.5 }}>{einst ? "▾" : "▸"} Einstellungen (Verbindung, Konten)</div>
        {einst && <div style={{ padding: "0 16px 16px" }}>
          <BexioVerbindung />
          <div style={{ height: 18 }} />
          <BexioEinstellungen onConfig={setCfg} />
        </div>}
      </div>
    </div>
  );
}
