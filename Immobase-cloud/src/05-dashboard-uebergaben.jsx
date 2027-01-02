const chfRund=n=>chf(Math.round(Number(n)||0));
// Mietkosten an Eigentümer im laufenden Monat: 0, solange die Wohnung mietfrei ist (Feld "Mietfrei bis", DD.MM.YYYY)
function aKosten(a, rooms, tenants){ const m=/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(String((a&&a.mietfrei_bis)||"").trim()); if(m){ const f=new Date(+m[3],+m[2]-1,+m[1]); const h=new Date(); h.setHours(0,0,0,0); if(h<=f) return 0; } return hauptmieteAktuell(a, rooms, tenants); }
// ─── DASHBOARD ───────────────────────────────────────────────────────────────
// ─── ÜBERGABEN (Einzug + Auszug Tab) ─────────────────────────────────────────
// Einzugs-Status: Kaution und erste Miete eingegangen? Dann Einzugsinfo (Schlüsselbox, Hausinfos) senden.
// Erste Miete bezahlt? Einzugsmonat; bei Einzug nach dem 16. zusaetzlich der Folgemonat (beides vor der Schluesseluebergabe faellig).
function ersteMieteStatus(t, zahlungen){
  const ez = parseD(t.einzug);
  if (!ez) return { ok: false, info: "Kein Einzugsdatum" };
  const finde = (j, m) => (zahlungen||[]).find(z => z.tenant_id === t.id && z.jahr === j && z.monat === m);
  const m1 = finde(ez.getFullYear(), ez.getMonth()+1);
  const mitFolge = ez.getDate() > 16;
  const fd = new Date(ez.getFullYear(), ez.getMonth()+1, 1);
  const m2 = mitFolge ? finde(fd.getFullYear(), fd.getMonth()+1) : null;
  // Fehlt nur ein kleiner Rest (z.B. Bankgebuehren, max. CHF 50 bzw. 5 %), gilt die Miete fuer die Uebergabe als bezahlt; der Rest laeuft in den Zahlungen weiter
  const rest = (x) => (x && x.betrag_ist != null && x.betrag_soll != null) ? Math.round((+x.betrag_soll - +x.betrag_ist) * 100) / 100 : null;
  const gut = (x) => !!x && (x.status === "bezahlt" || (x.status !== "erlassen" && +x.betrag_ist > 0 && rest(x) != null && rest(x) <= Math.max(50, 0.05 * +x.betrag_soll)));
  const ok = gut(m1) && (!mitFolge || gut(m2));
  const z = (x, j, m) => x ? (`${x.monat}/${x.jahr}: ${x.status}` + (x.status !== "bezahlt" && gut(x) && rest(x) > 0 ? ` (bis auf CHF ${rest(x)} bezahlt, Rest folgt)` : "")) : `${m}/${j}: nicht erfasst`;
  const info = (m1 || m2 || mitFolge) ? z(m1, ez.getFullYear(), ez.getMonth()+1) + (mitFolge ? ` · ${z(m2, fd.getFullYear(), fd.getMonth()+1)} (Einzug nach dem 16.: Folgemonat auch vorab)` : "") : "Noch keine Zahlung für den Einzugsmonat erfasst";
  return { ok, info, mitFolge };
}
function EinzugBereit({t, zahlungen, updateTenant, navigateTo}){
  const _ems = ersteMieteStatus(t, zahlungen);
  const mieteOk = _ems.ok;
  const keineKaution = Number(t.kautionMonate) === 0;
  const kautionOk = keineKaution || !!t.kautionEingegangenAm;
  const gesendet = t.einzugsinfoGesendetAt ? new Date(t.einzugsinfoGesendetAt) : null;
  const chip = (ok, txt, titel, onClick) => (
    <span title={titel} onClick={onClick} style={{display:"inline-flex",alignItems:"center",gap:6,fontSize:12,fontWeight:500,color: ok ? "#4f6b45" : "#8a8174", cursor: onClick ? "pointer" : "default"}}>
      <span style={{width:8,height:8,borderRadius:"50%",background: ok ? "#7a9a6c" : "#fff",border: ok ? "none" : "1.5px solid #d8cfbf",boxSizing:"border-box",display:"inline-block"}}/>{txt}
    </span>
  );
  const kautionKlick = (!keineKaution && !t.kautionEingegangenAm) ? (e) => { e.stopPropagation(); if (window.confirm("Kaution als eingegangen markieren?")) updateTenant(t.id, { kautionEingegangenAm: new Date().toISOString().slice(0,10) }); } : undefined;
  const senden = (e) => {
    e.stopPropagation();
    if (!(kautionOk && mieteOk) && !window.confirm("Kaution oder erste Miete (bei Einzug nach dem 16. inkl. Folgemonat) sind noch nicht als eingegangen erfasst. Einzugsinfo trotzdem vorbereiten?")) return;
    window.__kommVorlage = { tenantId: t.id, name: "Einzug: Schlüsselbox" };
    navigateTo && navigateTo("mieter", t.id);
  };
  return (
    <div style={{marginBottom:8}}>
      <div style={{display:"flex",gap:14,flexWrap:"wrap",marginBottom:8}}>
        {chip(kautionOk, keineKaution ? "Keine Kaution" : "Kaution", t.kautionEingegangenAm ? `Eingegangen am ${new Date(t.kautionEingegangenAm).toLocaleDateString("de-CH")}` : (keineKaution ? "" : "Wird über die Evorest-Mail automatisch erkannt. Klick = von Hand als eingegangen markieren."), kautionKlick)}
        {chip(mieteOk, "1. Miete", _ems.info)}
        {chip(!!gesendet, gesendet ? `Infos gesendet ${gesendet.toLocaleDateString("de-CH",{day:"2-digit",month:"2-digit"})}` : "Einzugsinfo", gesendet ? "Einzugsinfo mit Schlüsselbox wurde verschickt" : "")}
      </div>
      {!gesendet && (
        <button onClick={senden} style={{width:"100%",background: (kautionOk && mieteOk) ? "#2a2620" : "transparent", color: (kautionOk && mieteOk) ? "#fefcf7" : "var(--muted)", border: (kautionOk && mieteOk) ? "none" : "1px solid #e6dfd1", borderRadius:8,height:32,fontSize:12,fontWeight:600,cursor:"pointer",fontFamily:"inherit"}}>
          Einzugsinfo senden{(kautionOk && mieteOk) ? "" : " (noch nicht alles bezahlt)"}
        </button>
      )}
    </div>
  );
}

// Vor der Vorschau: fehlende Angaben fuer die Einzugsmail direkt hier ergaenzen
function EinzugsDatenCheck({apt, room, updateApt, updateRoom, speichernRef, sichtbar, onStatus}){
  const istWG = aptKat(apt)==="WG" && room && room.id;
  const [boxen,setBoxen]=useState(null);
  const [lg,setLg]=useState(undefined);
  const [weg,setWeg]=useState(apt?.weg_mieter||"");
  const [lage,setLage]=useState(room?.lage_mieter||"");
  const [haus,setHaus]=useState("");
  const [standorte,setStandorte]=useState({});
  const [neuBox,setNeuBox]=useState({code:"",standort:""});
  const [raum,setRaum]=useState(room||null);
  const [anfang]=useState(()=>({weg:!(apt?.weg_mieter||"").trim(), lage:!(room?.lage_mieter||"").trim(), grundriss:!room?.grundriss_markiert}));
  useEffect(()=>{ if(!apt) return;
    supabase.from("keyboxes").select("*").eq("apartment_id",apt.id).order("sort").then(({data})=>setBoxen(data||[]));
    supabase.from("liegenschaften").select("adresse,hausinfos").eq("adresse",apt.adresse||"").maybeSingle().then(({data})=>setLg(data||null));
  },[apt&&apt.id]);
  const boxenOhneStandort=(boxen||[]).filter(b=>(b.code||"").trim()&&!(b.standort||"").trim());
  const keineBox=boxen&&!(boxen||[]).some(b=>(b.code||"").trim());
  const hausFehlt=lg!==undefined && !((lg&&lg.hausinfos)||"").trim();
  speichernRef.current = async ()=>{
    if(anfang.weg && weg.trim()) await updateApt(apt.id,{weg_mieter:weg.trim()});
    if(istWG && anfang.lage && lage.trim()) await updateRoom(room.id,{lage_mieter:lage.trim()});
    for(const b of boxenOhneStandort){ const v=(standorte[b.id]||"").trim(); if(v){ const {error}=await supabase.from("keyboxes").update({standort:v,updated_at:new Date().toISOString()}).eq("id",b.id); if(error) throw error; } }
    if(keineBox && neuBox.code.trim()){ const {error}=await supabase.from("keyboxes").insert({apartment_id:apt.id,bezeichnung:"Keybox",code:neuBox.code.trim(),standort:neuBox.standort.trim()||null,sort:1}); if(error) throw error; }
    if(hausFehlt && haus.trim() && apt.adresse){ const {error}=await supabase.from("liegenschaften").upsert({adresse:apt.adresse,hausinfos:haus.trim(),updated_at:new Date().toISOString()},{onConflict:"adresse"}); if(error) throw error; }
  };
  const geladen = !!apt && boxen!==null && lg!==undefined;
  const fehlt = !!(anfang.weg || boxenOhneStandort.length || keineBox || hausFehlt || (istWG && (anfang.lage || anfang.grundriss)));
  useEffect(()=>{ if(onStatus) onStatus(!apt ? false : geladen ? fehlt : null); }, [geladen, fehlt]);
  if(!sichtbar || !geladen || !fehlt) return null;
  const lab={display:"block",fontSize:10,textTransform:"uppercase",letterSpacing:".18em",color:"var(--muted)",margin:"10px 0 4px"};
  const inp={width:"100%",padding:"7px 10px",border:"1px solid var(--line)",borderRadius:6,fontSize:13,fontFamily:"inherit",background:"#fff"};
  return <div style={{margin:"0 0 14px"}}>
    <div style={{fontSize:12.5,color:"var(--muted)",lineHeight:1.5,marginBottom:4}}>Diese Angaben fehlen noch für die Einzugsmail. Sie werden bei der Wohnung, beim Zimmer bzw. bei der Liegenschaft gespeichert. Was leer bleibt, lässt die Mail weg.</div>
    {boxenOhneStandort.map(b=><div key={b.id}><label style={lab}>Standort {b.bezeichnung||"Keybox"}</label><input style={inp} value={standorte[b.id]||""} onChange={e=>setStandorte(p=>({...p,[b.id]:e.target.value}))} placeholder="z.B. links neben dem Hauseingang"/></div>)}
    {keineBox && <><label style={lab}>Schlüsselbox: Code und Standort</label><div style={{display:"flex",gap:8}}>
      <input style={{...inp,flex:"0 0 90px",fontFamily:"monospace"}} value={neuBox.code} onChange={e=>setNeuBox(p=>({...p,code:e.target.value}))} placeholder="Code" autoComplete="off"/>
      <input style={inp} value={neuBox.standort} onChange={e=>setNeuBox(p=>({...p,standort:e.target.value}))} placeholder="z.B. links neben dem Hauseingang"/></div></>}
    {anfang.weg && <><label style={lab}>So findest du die Wohnung</label><textarea rows={2} style={{...inp,resize:"vertical"}} value={weg} onChange={e=>setWeg(e.target.value)} placeholder="z.B. Eingang im Hinterhof, Lift bis 2. OG, Tür rechts. An der Klingel steht D&T Homes"/></>}
    {istWG && anfang.lage && <><label style={lab}>Lage des Zimmers</label><input style={inp} value={lage} onChange={e=>setLage(e.target.value)} placeholder="z.B. 2. Tür links im Gang"/></>}
    {istWG && anfang.grundriss && <div style={{marginTop:10}}><GrundrissMarker apt={apt} room={raum} onSaved={async f=>{ await updateRoom(room.id,f); setRaum(r=>({...r,...f})); }}/></div>}
    {hausFehlt && <><label style={lab}>Hausinfos für {apt.adresse}</label><textarea rows={3} style={{...inp,resize:"vertical"}} value={haus} onChange={e=>setHaus(e.target.value)} placeholder="z.B. Abfall, Waschküche, Velokeller"/></>}
  </div>;
}

function Uebergaben({apts,rooms,tenants,bewerber,protokolle,navigateTo,updateTenant,updateRoom,updateApt,handoverProtocols,documents,startHandoverProtocol,deleteHandoverProtocol,loadHandoverProtocols}){
  const [tab, setTab] = useState("einzug"); // 'einzug' | 'auszug'
  const [mobil, setMobil] = useState(() => typeof window !== "undefined" && window.innerWidth < 720);
  useEffect(() => { const f = () => setMobil(window.innerWidth < 720); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  const [kautionTenant,setKautionTenant]=React.useState(null);
  const [dismissed,setDismissed]=React.useState([]);
  const heute = new Date();
  heute.setHours(0,0,0,0);
  
  // ─── EINZUG: Uebernahmeprotokolle nach Status ─────────────────────
  // Kategorien: 
  //   "todo" = kein Protokoll gestartet
  //   "waiting" = Protokoll laeuft (sent/in_progress)
  //   "review" = Protokoll eingereicht (submitted, wartet auf Admin-Akzeptanz)
  //   "done" = accepted / auto_accepted
  const vmRechte = useVmRechte([tenants]);
  const einzuegeMitStatus = tenants
    .filter(t => (t.status||"aktiv") === "aktiv")
    // Vermietung: nur die eigenen neuen Mieter (bis die Rechte geladen sind: keine)
    .filter(t => !istVermietung() || (vmRechte && vmRechte.neu.has(t.id)))
    .map(t => {
      const room = rooms.find(r => r.tenantId === t.id) || (t.roomId ? rooms.find(r => r.id === t.roomId) : null);
      if (!room) return null;
      const apt = apts.find(a => a.id === room.aptId);
      const myHandovers = (handoverProtocols || []).filter(h => h.tenantId === t.id);
      // Sortiere absteigend nach start um neuestes zuerst zu haben
      const sorted = [...myHandovers].sort((a,b) => new Date(b.startedAt) - new Date(a.startedAt));
      const latest = sorted[0];
      let kategorie;
      // Angelegt, aber die Mail ging nie raus (z.B. Vorschau geschlossen): gilt als nicht gestartet
      const unversendet = latest && latest.status === "sent" && !latest.inviteSentAt ? latest : null;
      if (!latest || unversendet) kategorie = "todo";
      else if (["sent","in_progress"].includes(latest.status)) kategorie = "waiting";
      else if (latest.status === "submitted") kategorie = "review";
      else if (["accepted","auto_accepted"].includes(latest.status)) kategorie = "done";
      else kategorie = "todo"; // cancelled -> zurueck auf todo
      // Altbestand: manuell als erledigt markiert oder altes Protokoll als Dokument hinterlegt
      const hatAltesProtokoll = (documents||[]).some(d => d.entity_type==="tenant" && d.entity_id===t.id && (d.category||"").toLowerCase().includes("übergabeprotokoll"));
      const istLaufend = latest && ["sent","in_progress","submitted"].includes(latest.status);
      if (!istLaufend && ((t.uebergabeStatus||"offen")==="erledigt" || hatAltesProtokoll)) kategorie = "done";
      const einzugDate = parseD(t.einzug);
      const daysTilEinzug = einzugDate ? Math.ceil((einzugDate - heute) / (1000*60*60*24)) : null;
      return { tenant: t, room, apt, einzugDate, daysTilEinzug, kategorie, latest, unversendet };
    })
    .filter(Boolean)
    .sort((a, b) => {
      // Prioritaet: review > waiting > todo > done
      const prio = {review:0, waiting:1, todo:2, done:3};
      if (prio[a.kategorie] !== prio[b.kategorie]) return prio[a.kategorie] - prio[b.kategorie];
      if (a.daysTilEinzug == null && b.daysTilEinzug == null) return 0;
      if (a.daysTilEinzug == null) return 1;
      if (b.daysTilEinzug == null) return -1;
      return a.daysTilEinzug - b.daysTilEinzug;
    });
  
  const offene = einzuegeMitStatus.filter(e => e.kategorie !== "done");
  // Zahlungen der Einzugsmonate (fuer "erste Miete bezahlt")
  const [zahlungen, setZahlungen] = useState([]);
  const einzugIds = einzuegeMitStatus.filter(e => e.daysTilEinzug == null || e.daysTilEinzug > -45).map(e => e.tenant.id).join(",");
  useEffect(() => {
    const ids = einzugIds ? einzugIds.split(",") : [];
    if (!ids.length) { setZahlungen([]); return; }
    supabase.from("payments").select("tenant_id,jahr,monat,status,betrag_soll,betrag_ist").in("tenant_id", ids).then(({ data }) => setZahlungen(data || []));
  }, [einzugIds]);
  // nur rund um den Einzug zeigen: ab Vertrag bis 7 Tage nach Einzug (danach ist der Mieter laengst drin)
  const zeigeEinzugBereit = (s) => s.daysTilEinzug != null && s.daysTilEinzug >= -7;
  const erledigt = einzuegeMitStatus.filter(e => e.kategorie === "done");
  const [startFor, setStartFor] = useState(null);
  const [startSchritt, setStartSchritt] = useState(1);
  const [datenFehlt, setDatenFehlt] = useState(null);
  useEffect(()=>{ setStartSchritt(1); setDatenFehlt(null); }, [startFor]);
  const [refKeyInfo, setRefKeyInfo] = useState(null);
  useEffect(()=>{
    if(!startFor||!startFor.apt||!startFor.apt.id){ setRefKeyInfo(null); return; }
    (async()=>{
      const {data:a} = await supabase.from(aptQuelle()).select("schluessel_anzahl,extra_schluessel").eq("id",startFor.apt.id).single();
      const byTyp={};
      setRefKeyInfo({ erhNormal:a?a.schluessel_anzahl:null, erhExtra:a?a.extra_schluessel:null, byTyp });
    })();
  },[startFor]);
  const [sNr, setSNr] = useState("");
  const [sExtra, setSExtra] = useState("");
  const [normalCount, setNormalCount] = useState(1);
  const [extraText, setExtraText] = useState("");
  const [wgText, setWgText] = useState("");
  const [starting, setStarting] = useState(false);
  const [mitEinzugsinfo, setMitEinzugsinfo] = useState(false);
  const einzugsDatenRef = useRef(null);
  // Vorschau der Einladungsmail vor dem Versand: {protocolId, tenantId, betreff, html, to, busy, err}
  const [vorschau, setVorschau] = useState(null);
  const vorschauFrame = React.useRef(null);
  async function einladenAufruf(body){
    const { data, error } = await supabase.functions.invoke("handover-einladen", { body });
    if (error) { let m = error.message; try { const j = await error.context.json(); if (j && j.error) m = j.error; } catch(_){} throw new Error(m); }
    if (data && data.error) throw new Error(data.error);
    return data;
  }
  async function vorschauAbbrechen(){
    const v = vorschau; setVorschau(null);
    if (v && v.protocolId && deleteHandoverProtocol) { try { await deleteHandoverProtocol(v.protocolId); } catch(_){} }
  }
  async function vorschauSenden(){
    const v = vorschau; if (!v) return;
    setVorschau({...v, busy:true, err:null});
    try {
      const doc = vorschauFrame.current && vorschauFrame.current.contentDocument;
      const html = doc ? "<!DOCTYPE html>" + doc.documentElement.outerHTML : v.html;
      await einladenAufruf({ protocolId: v.protocolId, einzugsinfo: v.einzugsinfo, html_override: html, betreff_override: v.betreff });
      if (v.einzugsinfo) await updateTenant(v.tenantId, { einzugsinfoGesendetAt: new Date().toISOString() });
      if (loadHandoverProtocols) loadHandoverProtocols();
      setVorschau(null);
    } catch(e) { setVorschau({...v, busy:false, err: e.message || String(e)}); }
  }
  const oeffneStart = (eintrag, mitInfos) => {
    const t = eintrag.tenant;
    setMitEinzugsinfo(true); // Standard: Infos und Protokoll zusammen; im Dialog abwählbar (nur Protokoll)
    setSNr(((t.schluesselNr||"").trim() || (t.schluesselAnzahl||"").toString().trim()));
    setSExtra((t.extraSchluessel||"").trim());
    setNormalCount(+(t.schluesselAnzahl)||1);
    // WG: nicht die Schlüssel vorschlagen, die wir für die ganze Wohnung erhalten haben, nur die des Mieters
    if (aptKat(eintrag.apt)==="WG") { setWgText(""); setExtraText((t.extraSchluessel||"").trim()); }
    else { setExtraText((eintrag.apt&&eintrag.apt.extraSchluessel)||""); setWgText(""); }
    setStartFor(eintrag);
  };
  const schluesselText = (t) => {
    const nr = (t.schluesselNr||"").trim() || (t.schluesselAnzahl||"").toString().trim();
    const extra = (t.extraSchluessel||"").trim();
    if (!nr && !extra) return null;
    return [nr && ("Schlüssel " + nr), extra && ("Zusatz: " + extra)].filter(Boolean).join(" · ");
  };
  const offeneSchluesselUebergaben = offene; // legacy alias fuer Tab-Badge
  
  function schluesselCat(daysTilEinzug) {
    if (daysTilEinzug == null) return { color:"#5a5a5a", bg:"#ececec", border:"#c5c5c5", label:"Kein Einzug gesetzt", icon:"❓" };
    if (daysTilEinzug < 0) return { color:"#9b4a3e", bg:"#fdebe5", border:"#e0bcb0", label:`${Math.abs(daysTilEinzug)} T. überfällig`, icon:"⚠️" };
    if (daysTilEinzug === 0) return { color:"#b8843e", bg:"#f9efdb", border:"#e8d2a8", label:"Einzug heute", icon:"🔴" };
    if (daysTilEinzug <= 7) return { color:"#b8843e", bg:"#f9efdb", border:"#e8d2a8", label:`Einzug in ${daysTilEinzug} T.`, icon:"🟠" };
    if (daysTilEinzug <= 30) return { color:"#5a6e4a", bg:"#e8eadb", border:"#c5cda8", label:`Einzug in ${daysTilEinzug} T.`, icon:"🟢" };
    return { color:"#5a6e4a", bg:"#e8eadb", border:"#c5cda8", label:`Einzug ${daysTilEinzug > 60 ? "in 2+ Mt." : "in 1 Mt."}`, icon:"📅" };
  }
  
  // ─── AUSZUG: Anstehende Auszüge ────────────────────────────────
  const reminders = tenants
    .filter(t => t.auszug && t.auszug.trim())
    .filter(t => { const a=(t.status||"aktiv")==="aktiv"; const arch=t.status==="archiviert"; const kDone=!!(t.kautionAbrechnung&&(t.kautionAbrechnung.gesendet_am||t.kautionAbrechnung.erledigt_am)); return !kDone && (a || arch); })
    .map(t => {
      const dt = parseD(t.auszug);
      if (!dt) return null;
      const daysLeft = Math.ceil((dt - heute) / (1000*60*60*24));
      const room = rooms.find(r => r.id === t.roomId);
      const apt = room ? apts.find(a => a.id === room.aptId) : null;
      let aptEndsToo = false;
      if (apt && apt.mietende) {
        const aptEnd = parseD(apt.mietende);
        if (aptEnd) {
          const diff = Math.abs((aptEnd - dt) / (1000*60*60*24));
          aptEndsToo = diff <= 14;
        }
      }
      const kautionOffen = t.status==="archiviert" && !(t.kautionAbrechnung&&(t.kautionAbrechnung.gesendet_am||t.kautionAbrechnung.erledigt_am));
      return { tenant: t, room, apt, dt, daysLeft, aptEndsToo, kautionOffen };
    })
    .filter(x => x && ((x.daysLeft >= -7 && x.daysLeft <= 90) || (x.kautionOffen && x.daysLeft >= -180)))
    .filter(x => !dismissed.includes(x.tenant.id))
    .sort((a,b) => a.daysLeft - b.daysLeft);
  
  function reminderCat(daysLeft, aptEndsToo) {
    if (aptEndsToo) {
      if (daysLeft < 0) return { color:"#5a5a5a", bg:"#ececec", border:"#c5c5c5", label:"Wohnung geräumt", icon:"📦", action:"Übergabe an Eigentümer · Schlüssel zurück" };
      if (daysLeft <= 7) return { color:"#5a5a5a", bg:"#ececec", border:"#c5c5c5", label:"Räumung diese Woche", icon:"📦", action:"Wohnung räumen · Übergabe an Eigentümer/Verwaltung" };
      if (daysLeft <= 30) return { color:"#5a5a5a", bg:"#ececec", border:"#c5c5c5", label:"Räumung in 1 Monat", icon:"📦", action:"Räumungstermin koordinieren · Hauptmieter-Übergabe planen" };
      return { color:"#5a5a5a", bg:"#ececec", border:"#c5c5c5", label:"Wohnung läuft aus", icon:"📦", action:"Wohnung wird abgegeben - kein Nachmieter nötig" };
    }
    if (daysLeft < 0) return { color:"#9b4a3e", bg:"#fdebe5", border:"#e0bcb0", label:"Auszug überfällig", icon:"⚠️", action:"Übergabe + Schlüsselübergabe!" };
    if (daysLeft <= 7) return { color:"#9b4a3e", bg:"#fdebe5", border:"#e0bcb0", label:"Auszug diese Woche", icon:"🔴", action:"Übergabeprotokoll vorbereiten · Schlüssel-Termin" };
    if (daysLeft <= 30) return { color:"#b8843e", bg:"#f9efdb", border:"#e8d2a8", label:"Auszug in 1 Monat", icon:"🟠", action:"Nachmieter zuteilen · Übergabetermin vereinbaren" };
    if (daysLeft <= 60) return { color:"#b8843e", bg:"#f9efdb", border:"#e8d2a8", label:"Auszug in 2 Monaten", icon:"🟡", action:"Inserat schalten · Bewerber suchen" };
    return { color:"#5a6e4a", bg:"#e8eadb", border:"#c5cda8", label:"Auszug in ~3 Monaten", icon:"🟢", action:"Verlängerung anbieten oder Nachmieter suchen" };
  }
  
  async function archiveAndDismiss(tenant) {
    if (!tenant || !updateTenant) return;
    const ok = window.confirm(
      `${tenant.vorname} ${tenant.nachname} archivieren?\n\n` +
      `→ Mieter wird ins Archiv verschoben\n→ Zimmer wird freigegeben\n\n` +
      `Daten + Dokumente bleiben erhalten. Du findest den Mieter unter "Alte Mieter".`
    );
    if (!ok) return;
    try {
      const myRoom = rooms.find(r => r.tenantId === tenant.id);
      if (myRoom && updateRoom) await updateRoom(myRoom.id, {tenantId: null, occupied: false});
      await updateTenant(tenant.id, {
        status: "archiviert",
        archivedAt: new Date().toISOString(),
        auszug: tenant.auszug || new Date().toLocaleDateString("de-CH"),
      });
    } catch (e) {
      console.error("Archivieren fehlgeschlagen:", e);
      alert("Archivieren fehlgeschlagen. Bitte erneut versuchen.");
    }
  }
  
  // ─── RENDER ──────────────────────────────────────────────────────
  const TAB_STYLE_BASE = {
    flex:1, padding:"10px 16px", border:"none", background:"transparent",
    fontSize:13, fontWeight:600, cursor:"pointer", letterSpacing:".02em",
    color:"#8a8174", transition:"all .15s", borderBottom:"2px solid transparent"
  };
  const TAB_STYLE_ACTIVE = {
    ...TAB_STYLE_BASE, color:"#1a1814", borderBottom:"2px solid #1a1814"
  };
  
  return (
    <div className="ph">
      <div className="pt">Übergaben</div>
      
      {/* Tab Header */}
      <div style={{display:"flex",borderBottom:"1px solid #e1d8c5",marginBottom:24}}>
        <button 
          onClick={()=>setTab("einzug")} 
          style={tab==="einzug" ? TAB_STYLE_ACTIVE : TAB_STYLE_BASE}
        >Einzug {offeneSchluesselUebergaben.length > 0 && <span style={{marginLeft:6,padding:"2px 8px",background:tab==="einzug"?"#1a1814":"#c5cda8",color:"#fefcf7",borderRadius:10,fontSize:10,fontWeight:700}}>{offeneSchluesselUebergaben.length}</span>}</button>
        {!istVermietung() && <button 
          onClick={()=>setTab("auszug")} 
          style={tab==="auszug" ? TAB_STYLE_ACTIVE : TAB_STYLE_BASE}
        >Auszug {reminders.length > 0 && <span style={{marginLeft:6,padding:"2px 8px",background:tab==="auszug"?"#1a1814":"#c5cda8",color:"#fefcf7",borderRadius:10,fontSize:10,fontWeight:700}}>{reminders.length}</span>}</button>}
      </div>
      
      {/* EINZUG: eine Zeile pro Einzug, alle Schritte nebeneinander */}
      {tab === "einzug" && (()=>{
        const st = (t) => {
          const ez = parseD(t.einzug);
          const em = ez ? zahlungen.find(z => z.tenant_id === t.id && z.jahr === ez.getFullYear() && z.monat === ez.getMonth()+1) : null;
          const keineKaution = Number(t.kautionMonate) === 0;
          // Garantie (z.B. AOZ) oder Kautionsbestaetigung als Dokument hinterlegt -> Kaution gilt als erledigt
          const garantie = (documents||[]).some(d => d.entity_type==="tenant" && d.entity_id===t.id && /kautionsbest|garantie|aoz/i.test(`${d.category||""} ${d.filename||""}`));
          return { kaution: keineKaution || garantie || !!t.kautionEingegangenAm, keineKaution, garantie, miete: ersteMieteStatus(t, zahlungen).ok, mieteInfo: ersteMieteStatus(t, zahlungen).info, infos: !!t.einzugsinfoGesendetAt };
        };
        const aktuell = einzuegeMitStatus.filter(e => e.kategorie !== "done" || (e.daysTilEinzug != null && e.daysTilEinzug >= -7))
          .sort((a,b) => ((a.kategorie==="review"?0:1) - (b.kategorie==="review"?0:1)) || ((a.einzugDate ? a.einzugDate.getTime() : 9e15) - (b.einzugDate ? b.einzugDate.getTime() : 9e15)));
        const zurPruefung = aktuell.filter(e => e.kategorie === "review").length;
        const fertig = einzuegeMitStatus.filter(e => !aktuell.includes(e));
        const Punkt = ({ok, titel, onClick, txt}) => (
          <span title={titel} onClick={onClick} style={{display:"inline-flex",alignItems:"center",justifyContent:"center",gap:6,height:22,fontSize:12,fontWeight:500,color: ok ? "#4f6b45" : "#a39b8c", cursor: onClick ? "pointer" : "default", whiteSpace:"nowrap"}}>
            <span style={{width:8,height:8,borderRadius:"50%",background: ok ? "#7a9a6c" : "#fff",border: ok ? "none" : "1.5px solid #d8cfbf",boxSizing:"border-box",display:"inline-block"}}/>{txt || null}
          </span>
        );
        const th = {textAlign:"left",fontSize:10,fontWeight:600,color:"#8a8478",textTransform:"uppercase",letterSpacing:".12em",padding:"0 10px 8px",whiteSpace:"nowrap"};
        const td = {padding:"11px 10px",borderTop:"1px solid #ece5d8",verticalAlign:"middle",fontSize:12.5};
        const wann = (d) => d == null ? "" : d === 0 ? "heute" : d > 0 ? `in ${d} T.` : `vor ${-d} T.`;
        const einzugEintrag = (s) => {
                const t = s.tenant, x = st(t);
                const prot = s.kategorie === "review" ? {txt:"eingereicht · bitte prüfen", ok:false, farbe:"#2f4a63"}
                  : s.kategorie === "waiting" ? {txt: s.latest && s.latest.deadline ? `läuft bis ${new Date(s.latest.deadline).toLocaleDateString("de-CH",{day:"2-digit",month:"2-digit"})}` : "läuft", ok:false, farbe:"#7a5c3c"}
                  : s.kategorie === "done" ? {txt:"erledigt", ok:true, farbe:"#3a5230"} : s.unversendet ? {txt:"Mail noch nicht verschickt", ok:false, farbe:"#9b4a3e"} : {txt:"nicht gestartet", ok:false, farbe:"#a39a8a"};
                const einzugsinfo = (e) => { e.stopPropagation(); if (!(x.kaution && x.miete) && !window.confirm("Kaution oder erste Miete (bei Einzug nach dem 16. inkl. Folgemonat) sind noch nicht als eingegangen erfasst. Einzugsinfo trotzdem vorbereiten?")) return; window.__kommVorlage = { tenantId: t.id, name: "Einzug: Schlüsselbox" }; navigateTo && navigateTo("mieter", t.id); };
                let aktion;
                if (s.kategorie === "review") aktion = {txt:"Prüfen & abschicken", fn:(e)=>{e.stopPropagation(); navigateTo&&navigateTo("mieter",t.id);}, primaer:true};
                else if (s.kategorie === "todo") aktion = {txt:"Infos & Protokoll senden", fn:(e)=>{e.stopPropagation(); oeffneStart({...s, zahlung:x}, true);}, primaer:(x.kaution && x.miete) || !!s.unversendet || (s.daysTilEinzug != null && s.daysTilEinzug <= 0)};
                else aktion = {txt:"Öffnen", fn:(e)=>{e.stopPropagation(); navigateTo&&navigateTo("mieter",t.id);}, primaer:false};
                const ueberfaellig = s.daysTilEinzug != null && s.daysTilEinzug < 0 && s.kategorie === "todo";
                // Status-Text verlinkt auf das Übergabeprotokoll, sobald eines verschickt wurde
                const protUrl = s.latest && s.latest.signUrl;
                const protTxt = protUrl ? <a href={protUrl} target="_blank" rel="noopener" onClick={e=>e.stopPropagation()} title="Übergabeprotokoll öffnen" style={{color:"inherit",textDecoration:"underline",textUnderlineOffset:2}}>{prot.txt}</a> : prot.txt;
                // Protokoll lief bewusst ohne Infos: Infos bleiben moeglich, aber nur als kleiner Zusatzknopf
                const infosNachsenden = s.kategorie === "waiting" && !x.infos && !(s.daysTilEinzug != null && s.daysTilEinzug < -7);
                const infosKnopf = (stil) => infosNachsenden ? <button title="Einzugsinfo (Adresse, Schlüsselbox, Hinweise) nachträglich senden" onClick={einzugsinfo} style={{background:"transparent",border:"none",color:"#8a8174",fontSize:12,cursor:"pointer",textDecoration:"underline",textUnderlineOffset:2,fontFamily:"inherit",...stil}}>Infos senden</button> : null;
                if (mobil) return (
                  <div key={t.id} style={{background:"#fff", border:"1px solid " + (s.kategorie === "review" ? "#c9d6e3" : "#efe9de"), borderRadius:14, padding:"14px 16px", marginBottom:10, boxShadow:"0 1px 2px rgba(42,38,32,.04), 0 6px 24px rgba(42,38,32,.05)"}}>
                    <div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",gap:10}}>
                      <div style={{fontWeight:600,fontSize:14.5,minWidth:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}><MieterLink id={t.id}>{t.vorname} {t.nachname}</MieterLink></div>
                      <div style={{textAlign:"right",flexShrink:0,fontSize:12}}><b>{t.einzug || "–"}</b><div style={{fontSize:11,color: ueberfaellig ? "#9b4a3e" : "#8a8478"}}>{wann(s.daysTilEinzug)}</div></div>
                    </div>
                    <div style={{fontSize:12,color:"#8a8478",marginTop:2}}><WohnungLink id={s.apt?.id}>{s.apt?.adresse||"–"}</WohnungLink>{s.room?.id ? ` · ${s.room.id}` : ""}</div>
                    <div style={{display:"flex",flexWrap:"wrap",gap:"6px 12px",alignItems:"center",margin:"10px 0",fontSize:11.5,color:"#6e6656"}}>
                      <span style={{display:"inline-flex",alignItems:"center",gap:5}}>Kaution <Punkt ok={x.kaution} txt={x.keineKaution ? "keine" : (x.garantie && !t.kautionEingegangenAm) ? "Garantie" : ""} onClick={(!x.kaution || (x.garantie && !t.kautionEingegangenAm)) ? (e)=>{e.stopPropagation(); if(window.confirm(x.garantie ? `Ist die Kaution für ${t.vorname} (Garantie) inzwischen effektiv eingegangen?` : `Kaution von ${t.vorname} als eingegangen markieren?`)) updateTenant(t.id,{kautionEingegangenAm:new Date().toISOString().slice(0,10)});} : undefined}/></span>
                      <span style={{display:"inline-flex",alignItems:"center",gap:5}}>1. Miete <Punkt ok={x.miete}/></span>
                      <span style={{display:"inline-flex",alignItems:"center",gap:5}}>Infos {(!x.infos && s.daysTilEinzug != null && s.daysTilEinzug < -7) ? <span style={{color:"#c9c0b0"}}>eingezogen</span> : <Punkt ok={x.infos}/>}</span>
                    </div>
                    <div style={{fontSize:12,color:prot.farbe,marginBottom:10}}>Protokoll: {protTxt}</div>
                    <div style={{display:"flex",alignItems:"center",gap:10}}>
                      <button onClick={aktion.fn} style={{flex:1,background: s.kategorie === "review" ? "#2c4a6e" : aktion.primaer ? "#2a2620" : "transparent", color: (s.kategorie === "review" || aktion.primaer) ? "#fefcf7" : "#4a4439", border: (s.kategorie === "review" || aktion.primaer) ? "none" : "1px solid #e6dfd1", borderRadius:8, padding:"10px 14px", fontSize:13, fontWeight:600, fontFamily:"inherit", cursor:"pointer"}}>{aktion.txt}</button>
                      {infosKnopf({padding:"8px 4px"})}
                      {s.kategorie !== "done" && <button onClick={(e)=>{e.stopPropagation(); if(window.confirm("Übergabe ohne digitales Protokoll als erledigt markieren?")) updateTenant(t.id,{uebergabeStatus:"erledigt", uebergabeNotiz:"Manuell als erledigt markiert"});}} style={{background:"transparent",border:"none",color:"#a39a8a",fontSize:12,cursor:"pointer",padding:"8px 4px"}}>erledigt</button>}
                    </div>
                  </div>
                );
                return (
                  <tr key={t.id} style={s.kategorie === "review" ? {background:"#f6f9fc", boxShadow:"inset 2px 0 0 #2c4a6e"} : undefined}>
                    <td style={{...td,whiteSpace:"nowrap"}}><div style={{fontWeight:600}}>{t.einzug || "–"}</div><div style={{fontSize:11,color: ueberfaellig ? "#9b4a3e" : "#8a8478"}}>{wann(s.daysTilEinzug)}</div></td>
                    <td style={td}><div style={{fontWeight:600}}><MieterLink id={t.id}>{t.vorname} {t.nachname}</MieterLink></div><div style={{fontSize:11,color:"#8a8478"}}><WohnungLink id={s.apt?.id}>{s.apt?.adresse||"–"}</WohnungLink>{s.room?.id ? ` · ${s.room.id}` : ""}</div></td>
                    <td style={{...td,textAlign:"center"}}><Punkt ok={x.kaution} txt={x.keineKaution ? "keine" : (x.garantie && !t.kautionEingegangenAm) ? "Garantie" : ""} titel={x.garantie && !t.kautionEingegangenAm ? "Kautionsbestätigung bzw. Garantie (z.B. AOZ) ist in den Dokumenten hinterlegt. Klick = Kaution effektiv eingegangen." : t.kautionEingegangenAm ? `Eingegangen am ${new Date(t.kautionEingegangenAm).toLocaleDateString("de-CH")}` : x.keineKaution ? "Keine Kaution vereinbart" : "Noch nicht eingegangen (wird über die Evorest-Mail erkannt). Klick = von Hand als eingegangen markieren."}
                      onClick={(!x.kaution || (x.garantie && !t.kautionEingegangenAm)) ? (e)=>{e.stopPropagation(); if(window.confirm(x.garantie ? `Ist die Kaution für ${t.vorname} (Garantie) inzwischen effektiv eingegangen?` : `Kaution von ${t.vorname} als eingegangen markieren?`)) updateTenant(t.id,{kautionEingegangenAm:new Date().toISOString().slice(0,10)});} : undefined}/></td>
                    <td style={{...td,textAlign:"center"}}><Punkt ok={x.miete} titel={x.mieteInfo}/></td>
                    <td style={{...td,textAlign:"center"}}>{(!x.infos && s.daysTilEinzug != null && s.daysTilEinzug < -7) ? <span title="Schon eingezogen" style={{color:"#c9c0b0",fontSize:11}}>eingezogen</span> : <Punkt ok={x.infos} titel={x.infos ? `Gesendet am ${new Date(t.einzugsinfoGesendetAt).toLocaleDateString("de-CH")}` : "Noch nicht gesendet"} onClick={!x.infos ? einzugsinfo : undefined}/>}</td>
                    <td style={{...td,whiteSpace:"nowrap",color:prot.farbe,fontSize:12}}>{protTxt}</td>
                    <td style={{...td,textAlign:"right",whiteSpace:"nowrap"}}>
                      <button onClick={aktion.fn} style={{background: s.kategorie === "review" ? "#2c4a6e" : aktion.primaer ? "#2a2620" : "transparent", color: (s.kategorie === "review" || aktion.primaer) ? "#fefcf7" : "#4a4439", border: (s.kategorie === "review" || aktion.primaer) ? "none" : "1px solid #e6dfd1", borderRadius:8, padding:"0 14px", height:30, fontSize:12, fontWeight:600, fontFamily:"inherit", cursor:"pointer"}}>{aktion.txt}</button>
                      {infosKnopf({marginLeft:8,padding:0})}
                      {s.kategorie !== "done" && <button title="Übergabe ohne digitales Protokoll als erledigt markieren" onClick={(e)=>{e.stopPropagation(); if(window.confirm("Übergabe ohne digitales Protokoll als erledigt markieren?")) updateTenant(t.id,{uebergabeStatus:"erledigt", uebergabeNotiz:"Manuell als erledigt markiert"});}} style={{marginLeft:6,background:"transparent",border:"none",color:"#a39a8a",fontSize:11,cursor:"pointer"}}>erledigt</button>}
                    </td>
                  </tr>
                );
        };
        return (
        <div>
          {zurPruefung > 0 && (
            <div style={{display:"flex",alignItems:"center",gap:10,background:"#fff",border:"1px solid #efe9de",borderRadius:14,padding:"12px 16px",marginBottom:12,fontSize:13,color:"#3a352d",boxShadow:"0 1px 2px rgba(42,38,32,.04), 0 6px 24px rgba(42,38,32,.05)"}}>
              <span style={{width:8,height:8,borderRadius:"50%",background:"#2c4a6e",flexShrink:0}}/>
              <span><b>{zurPruefung === 1 ? "1 Übernahmeprotokoll wartet" : `${zurPruefung} Übernahmeprotokolle warten`} auf deine Prüfung.</b> Erst nach dem Bestätigen bekommt der Mieter die PDF-Kopie und das Protokoll ist abgeschlossen.</span>
            </div>
          )}
          {aktuell.length === 0 ? (
            <div style={{padding:"32px 20px",textAlign:"center",background:"#fff",border:"1px solid #efe9de",borderRadius:14,color:"#8a8174",fontSize:13}}>Keine anstehenden Einzüge.</div>
          ) : (
          mobil ? <div>{aktuell.map(einzugEintrag)}</div> :
          <div style={{background:"#fff",border:"1px solid #efe9de",borderRadius:14,padding:"14px 8px 4px",overflowX:"auto",boxShadow:"0 1px 2px rgba(42,38,32,.04), 0 6px 24px rgba(42,38,32,.05)"}}>
            <table style={{width:"100%",borderCollapse:"collapse",minWidth:780}}>
              <thead><tr>
                <th style={th}>Einzug</th><th style={th}>Mieter</th>
                <th style={{...th,textAlign:"center"}}>Kaution</th><th style={{...th,textAlign:"center"}}>1. Miete</th><th style={{...th,textAlign:"center"}}>Einzugsinfo</th>
                <th style={th}>Protokoll</th><th style={th}></th>
              </tr></thead>
              <tbody>
              {aktuell.map(einzugEintrag)}
              </tbody>
            </table>
          </div>
          )}
          <div style={{fontSize:11,color:"#8a8478",margin:"8px 4px 18px",lineHeight:1.5}}>= erledigt · – = offen. Kaution und Einzugsinfo lassen sich per Klick setzen bzw. vorbereiten.</div>

          {fertig.length > 0 && (
            <details>
              <summary style={{fontSize:11,color:"#8a8478",textTransform:"uppercase",letterSpacing:".2em",fontWeight:700,cursor:"pointer",padding:"6px 0"}}>Frühere Einzüge ({fertig.length})</summary>
              <div style={{background:"#fff",border:"1px solid #efe9de",borderRadius:14,padding:"4px 16px",marginTop:8,boxShadow:"0 1px 2px rgba(42,38,32,.04), 0 6px 24px rgba(42,38,32,.05)"}}>
                {fertig.sort((a,b)=>(b.einzugDate?b.einzugDate.getTime():0)-(a.einzugDate?a.einzugDate.getTime():0)).map(s => (
                  <div key={s.tenant.id} style={{display:"flex",gap:12,alignItems:"center",padding:"9px 0",borderTop:"1px solid #f0eadd",fontSize:12.5,flexWrap:"wrap"}}>
                    <span style={{width:84,color:"#8a8478"}}>{s.tenant.einzug||"–"}</span>
                    <span style={{flex:"1 1 180px",fontWeight:600}}><MieterLink id={s.tenant.id}>{s.tenant.vorname} {s.tenant.nachname}</MieterLink></span>
                    <span style={{flex:"1 1 180px",color:"#8a8478"}}><WohnungLink id={s.apt?.id}>{s.apt?.adresse||"–"}</WohnungLink></span>
                    {(s.tenant.uebergabeStatus||"offen")==="erledigt" && <button onClick={(e)=>{e.stopPropagation(); if(window.confirm("Wieder als offen markieren?")) updateTenant(s.tenant.id,{uebergabeStatus:"offen", uebergabeNotiz:""});}} style={{background:"transparent",border:"none",color:"#8a6d4a",fontSize:11,cursor:"pointer"}}>Wieder öffnen</button>}
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
        );
      })()}
      
      {/* AUSZUG */}
      {tab === "auszug" && (
        <div>
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:16}}>
            <div style={{fontSize:13,color:"#4a4439",lineHeight:1.5}}>
              Anstehende Auszüge in den nächsten 3 Monaten (sortiert nach Datum).
            </div>
          </div>
          {reminders.length === 0 ? (
            <div style={{padding:"40px 20px",textAlign:"center",background:"#fefcf7",border:"1px solid #e1d8c5",borderRadius:8,color:"#8a8174"}}>
              <div style={{marginBottom:8,color:"#c9bfae",display:"flex",justifyContent:"center"}}><NavIcon n="todos"/></div>
              <div style={{fontSize:14,fontWeight:600,color:"#5a6e4a",marginBottom:4}}>Keine Auszüge in den nächsten 3 Monaten</div>
              <div style={{fontSize:11}}>Mieter mit Auszugsdatum erscheinen hier ab 90 Tagen vorher.</div>
            </div>
          ) : (
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill, minmax(min(300px, 100%), 1fr))",gap:12}}>
              {kautionTenant && <div className="ov-x" onClick={()=>setKautionTenant(null)} style={{position:"fixed",inset:0,background:"rgba(0,0,0,.45)",zIndex:2000,display:"flex",alignItems:"flex-start",justifyContent:"center",padding:"36px 14px",overflowY:"auto"}}>
                <div className="modal-x" onClick={e=>e.stopPropagation()} style={{background:"#f7f3eb",borderRadius:16,maxWidth:560,width:"100%"}}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"14px 18px 4px"}}>
                    <div style={{fontSize:15,fontWeight:700}}><MieterLink id={kautionTenant.id}>{kautionTenant.vorname} {kautionTenant.nachname}</MieterLink></div>
                    <button onClick={()=>setKautionTenant(null)} style={{border:"none",background:"none",fontSize:24,cursor:"pointer",color:"var(--muted)",lineHeight:1}}>×</button>
                  </div>
                  <div style={{padding:"0 18px 18px"}}><KautionsAbrechnung tenant={kautionTenant} updateTenant={updateTenant} onDone={()=>{setDismissed(d=>[...d,kautionTenant.id]); setKautionTenant(null);}}/></div>
                </div>
              </div>}
              {reminders.map(r => {
                const cat = reminderCat(r.daysLeft, r.aptEndsToo);
                return (
                  <div key={r.tenant.id} onClick={()=>setKautionTenant(r.tenant)} style={{background:"#fff",border:"1px solid #efe9de",borderRadius:14,padding:"16px 18px",cursor:"pointer",display:"flex",flexDirection:"column",boxShadow: "0 1px 2px rgba(42,38,32,.04), 0 6px 24px rgba(42,38,32,.05)" + (r.kautionOffen ? ", inset 3px 0 0 #9b4a3e" : r.daysLeft <= 7 ? ", inset 3px 0 0 #b8843e" : "")}}>
                    <div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",gap:10}}>
                      <div style={{fontWeight:600,fontSize:14.5,minWidth:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}><MieterLink id={r.tenant.id}>{r.tenant.vorname} {r.tenant.nachname}</MieterLink></div>
                      <div style={{textAlign:"right",flexShrink:0,fontSize:12}}><b>{r.tenant.auszug || "–"}</b><div style={{fontSize:11,color: (r.kautionOffen || r.daysLeft < 0) ? "#9b4a3e" : "#8a8478"}}>{r.kautionOffen ? "ausgezogen" : (r.daysLeft < 0 ? `${Math.abs(r.daysLeft)} T. überfällig` : `in ${r.daysLeft} T.`)}</div></div>
                    </div>
                    <div style={{fontSize:12,color:"#8a8478",marginTop:2}}><WohnungLink id={r.apt?.id}>{r.apt?.adresse||"–"}</WohnungLink>{r.room?.id ? <> · <ZimmerLink id={r.room.id}>{r.room.id}</ZimmerLink></> : ""}</div>
                    <div style={{display:"flex",flexWrap:"wrap",gap:6,margin:"10px 0 12px"}}>
                      <PillPunkt c={r.kautionOffen ? "#9b4a3e" : cat.color}>{r.kautionOffen ? "Kautionsabrechnung offen" : cat.label}</PillPunkt>
                      {r.aptEndsToo && <span style={{fontSize:11,fontWeight:600,padding:"3px 10px",borderRadius:999,background:"#efeae0",color:"#6e6656"}}>Hauptmietvertrag endet {r.apt?.mietende}</span>}
                    </div>
                    <div style={{display:"flex",alignItems:"center",gap:10,marginTop:"auto"}}>
                      <button onClick={(e)=>{e.stopPropagation(); setKautionTenant(r.tenant);}} style={{flex:1,background: r.kautionOffen ? "#1a1814" : "transparent",color: r.kautionOffen ? "#fefcf7" : "#4a4439",border: r.kautionOffen ? "none" : "1px solid #ddd3c2",borderRadius:999,padding:"8px 14px",fontSize:12,fontWeight:600,cursor:"pointer"}}>Kaution abrechnen</button>
                      <button onClick={(e)=>{e.stopPropagation(); navigateTo&&navigateTo("mieter",r.tenant.id);}} style={{background:"transparent",border:"none",color:"#8a8478",fontSize:12,cursor:"pointer",padding:"8px 4px"}}>Details</button>
                    </div>
                    {false && <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
                      {!r.aptEndsToo && (
                        <button 
                          onClick={(e)=>{e.stopPropagation();navigateTo&&navigateTo("bewerber",{nachmieterFor:r.room?.id});}}
                          style={{flex:1,minWidth:0,background:"#1a1814",color:"#fefcf7",border:"none",borderRadius:6,padding:"7px 10px",fontSize:11,fontWeight:600,cursor:"pointer",letterSpacing:".02em",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}
                          title={`Nachmieter für ${r.room?.id} suchen/zuteilen`}
                        >Nachmieter zuteilen</button>
                      )}
                      <button
                        onClick={(e)=>{e.stopPropagation();archiveAndDismiss(r.tenant);}}
                        style={{background:"#5a6e4a",color:"#fefcf7",border:"none",borderRadius:6,padding:"7px 10px",fontSize:11,fontWeight:600,cursor:"pointer",letterSpacing:".02em",whiteSpace:"nowrap"}}
                        title={r.aptEndsToo ? "Wohnung abgegeben - Mieter archivieren" : "Übergabe erfolgt - Mieter archivieren"}
                      >Erledigt</button>
                      <button
                        onClick={(e)=>{e.stopPropagation();navigateTo&&navigateTo("mieter",r.tenant.id);}}
                        style={{flex: r.aptEndsToo ? 1 : 0,background:"transparent",color:cat.color,border:`1px solid ${cat.border}`,borderRadius:6,padding:"7px 10px",fontSize:11,fontWeight:600,cursor:"pointer",letterSpacing:".02em"}}
                        title="Mieter-Details öffnen"
                      >Details</button>
                    </div>}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {startFor && (
        <div className="ov-x" onClick={()=>!starting&&setStartFor(null)} style={{position:"fixed",inset:0,background:"rgba(26,24,20,.45)",display:"flex",alignItems:"center",justifyContent:"center",padding:16,zIndex:1000}}>
          <div className="modal-x klein" onClick={e=>e.stopPropagation()} style={{background:"var(--surface)",borderRadius:12,padding:"20px 20px 0",maxWidth:420,width:"100%",maxHeight:"calc(100vh - 32px)",overflowY:"auto",boxShadow:"0 10px 40px rgba(0,0,0,.2)"}}>
            <div style={{fontFamily:"Georgia,'Times New Roman',serif",fontSize:18,color:"var(--ink)",marginBottom:4}}>{startSchritt===2 ? "Angaben für die Einzugsmail" : "Protokoll starten"}</div>
            <div style={{fontSize:12,color:"var(--muted)",marginBottom:16,lineHeight:1.5}}>
              <MieterLink id={startFor.tenant.id}>{startFor.tenant.vorname} {startFor.tenant.nachname}</MieterLink> · <ZimmerLink id={startFor.room?.id}>{startFor.room?.id||"-"}</ZimmerLink> · <WohnungLink id={startFor.apt?.id}>{startFor.apt?.adresse||"-"}</WohnungLink><br/>
              Der Mieter erhält einen Link und hat 14 Tage Zeit, das Protokoll auszufüllen.
            </div>
            {startSchritt===1 && <>
            {refKeyInfo && (refKeyInfo.erhNormal!=null || refKeyInfo.erhExtra!=null) && (
              <div style={{background:"#f3f6f0",border:"1px solid #d9e2d2",borderRadius:6,padding:"8px 10px",marginBottom:12,fontSize:12,color:"#3a5230"}}>
                <div style={{fontWeight:600,marginBottom:2}}>Für diese Wohnung erhalten</div>
                {(refKeyInfo.erhNormal!=null || refKeyInfo.erhExtra!=null) && <div>{refKeyInfo.erhNormal||0} normale · {refKeyInfo.erhExtra||0} extra</div>}
              </div>
            )}
            <label style={{display:"block",fontSize:10,textTransform:"uppercase",letterSpacing:".18em",color:"var(--muted)",marginBottom:5}}>Anzahl Wohnungsschlüssel</label>
            <input type="number" min="0" value={normalCount} onChange={e=>setNormalCount(e.target.value)}
              style={{width:"100%",padding:"8px 10px",border:"1px solid var(--line)",borderRadius:6,fontSize:13,marginBottom:14,fontFamily:"inherit"}}/>
            <label style={{display:"block",fontSize:10,textTransform:"uppercase",letterSpacing:".18em",color:"var(--muted)",marginBottom:aptKat(startFor.apt)==="WG"?2:5}}>{aptKat(startFor.apt)==="WG"?"Persönliche Extraschlüssel":"Extraschlüssel"}</label>
            {aptKat(startFor.apt)==="WG" && <div style={{fontSize:11,color:"var(--muted)",marginBottom:5}}>Nur was diese Person persönlich bekommt.</div>}
            <textarea value={extraText} onChange={e=>setExtraText(e.target.value)} rows={2} placeholder="z.B. 1x eigener Briefkastenschlüssel"
              style={{width:"100%",padding:"8px 10px",border:"1px solid var(--line)",borderRadius:6,fontSize:13,marginBottom:aptKat(startFor.apt)==="WG"?12:16,fontFamily:"inherit",resize:"vertical"}}/>
            {aptKat(startFor.apt)==="WG" && (<>
              <label style={{display:"block",fontSize:10,textTransform:"uppercase",letterSpacing:".18em",color:"var(--muted)",marginBottom:2}}>Gemeinsame WG-Schlüssel</label>
              <div style={{fontSize:11,color:"var(--muted)",marginBottom:5}}>Allen Bewohnern gemeinsam anvertraut, bei Verlust anteilige Haftung.</div>
              <textarea value={wgText} onChange={e=>setWgText(e.target.value)} rows={2} placeholder="z.B. 1x Keller, 1x Waschküche"
                style={{width:"100%",padding:"8px 10px",border:"1px solid var(--line)",borderRadius:6,fontSize:13,marginBottom:16,fontFamily:"inherit",resize:"vertical"}}/>
            </>)}
            <label style={{display:"flex",gap:10,alignItems:"flex-start",cursor:"pointer",margin:"0 0 16px",padding:"12px 14px",background:"#fff",border:"1px solid #efe9de",borderRadius:12,fontSize:13,lineHeight:1.45,color:"#2a2620"}}>
              <input type="checkbox" checked={mitEinzugsinfo} onChange={e=>{ setMitEinzugsinfo(e.target.checked); setStartSchritt(1); }} style={{marginTop:3,accentColor:"#2a2620"}}/>
              <span><span style={{fontWeight:600}}>Einzugsinfos mitsenden</span><br/><span style={{color:"#7a7062",fontSize:12}}>Adresse, Schlüsselbox-Code und Hinweise zum Einzug. Ohne Haken geht nur das Übernahmeprotokoll raus.</span></span>
            </label>
            {mitEinzugsinfo && startFor.zahlung && (!startFor.zahlung.kaution || !startFor.zahlung.miete) && (
              <div style={{fontSize:12.5,lineHeight:1.45,margin:"0 0 16px",background:"#fdf1e8",border:"1px solid #ecc9b0",color:"#8a4a2a",borderRadius:8,padding:"10px 12px"}}>
                {[!startFor.zahlung.kaution && "Kaution", !startFor.zahlung.miete && "1. Miete"].filter(Boolean).join(" und ")} noch nicht als eingegangen erfasst. Die Mail enthält den Code der Schlüsselbox.
              </div>
            )}
            </>}
            {mitEinzugsinfo && <EinzugsDatenCheck key={startFor.tenant?.id} apt={startFor.apt} room={startFor.room} updateApt={updateApt} updateRoom={updateRoom} speichernRef={einzugsDatenRef} sichtbar={startSchritt===2} onStatus={setDatenFehlt}/>}
            <div style={{display:"flex",gap:8,justifyContent:"flex-end",position:"sticky",bottom:0,background:"var(--surface)",padding:"10px 0 16px",borderTop:"1px solid var(--line)"}}>
              {startSchritt===2
                ? <button className="btn btn-g btn-sm" disabled={starting} onClick={()=>setStartSchritt(1)}>Zurück</button>
                : <button className="btn btn-g btn-sm" disabled={starting} onClick={()=>setStartFor(null)}>Abbrechen</button>}
              {startSchritt===1 && mitEinzugsinfo && datenFehlt!==false
                ? <button className="btn btn-sm" disabled={datenFehlt===null} onClick={()=>setStartSchritt(2)}>{datenFehlt===null ? "Prüfe…" : "Weiter"}</button>
                : <button className="btn btn-sm" disabled={starting}
                onClick={async ()=>{
                  setStarting(true);
                  try {
                    if (mitEinzugsinfo && einzugsDatenRef.current) await einzugsDatenRef.current();
                    if (startFor.unversendet && deleteHandoverProtocol) { try { await deleteHandoverProtocol(startFor.unversendet.id); } catch(_){} }
                    const nCount = Math.max(0, parseInt(normalCount)||0);
                    const t = startFor.tenant;
                    const extraTrim = (extraText||"").trim();
                    const wgTrim = aptKat(startFor.apt)==="WG" ? (wgText||"").trim() : "";
                    const schluesselData = { normal: Array.from({length:nCount},()=>({nr:""})), extraText: extraTrim, wgText: wgTrim };
                    await updateTenant(t.id, { extraSchluessel: extraTrim, schluesselUebergeben: false });
                    const snapshot = [
                      nCount>0 && `${nCount}x Wohnungsschlüssel`,
                      extraTrim && `Extra: ${extraTrim}`,
                      wgTrim && `Gemeinsam (WG): ${wgTrim}`
                    ].filter(Boolean).join("\n");
                    const neu = await startHandoverProtocol({
                      tenantId: t.id,
                      aptId: startFor.apt?.id,
                      roomId: startFor.room?.id,
                      mieterEmail: t.email,
                      mieterVorname: t.vorname,
                      mieterNachname: t.nachname,
                      mieterGeburtsdatum: t.geburt || null,
                      mieterNationalitaet: t.nat || null,
                      mieterTelefon: t.phone || null,
                      aptAdresse: startFor.apt?.adresse || null,
                      aptPlz: startFor.apt?.plz || null,
                      aptOrt: startFor.apt?.ort || null,
                      roomLabel: startFor.room?.id || null,
                      einzugDatum: t.einzug || null,
                      schluesselInfo: snapshot || null,
                      schluesselData,
                      einzugsinfo: mitEinzugsinfo,
                      ohneEinladung: true,
                    });
                    // Protokoll ist angelegt, die Mail geht erst nach der Vorschau raus
                    const vs = await einladenAufruf({ protocolId: neu.id, einzugsinfo: mitEinzugsinfo, vorschau: true });
                    setVorschau({ protocolId: neu.id, tenantId: t.id, einzugsinfo: mitEinzugsinfo, betreff: vs.subject, html: vs.html, to: vs.to, busy:false, err:null });
                    setStartFor(null);
                  } catch(e) {
                    alert("Fehler: " + (e.message || e));
                  }
                  setStarting(false);
                }}>{starting ? "Bereite vor..." : "Weiter zur Vorschau"}</button>}
            </div>
          </div>
        </div>
      )}
      {vorschau && (
        <div style={{position:"fixed",inset:0,background:"rgba(26,24,20,.45)",zIndex:1000,display:"flex",alignItems:"center",justifyContent:"center",padding:16}} onClick={()=>!vorschau.busy && vorschauAbbrechen()}>
          <div onClick={e=>e.stopPropagation()} style={{background:"#fefcf7",borderRadius:12,width:"min(760px,100%)",maxHeight:"92vh",display:"flex",flexDirection:"column",overflow:"hidden",boxShadow:"0 20px 60px rgba(0,0,0,.25)"}}>
            <div style={{padding:"16px 20px 10px"}}>
              <div style={{fontFamily:"Georgia,'Times New Roman',serif",fontSize:19,marginBottom:4}}>Vorschau der Mail</div>
              <div style={{fontSize:12,color:"var(--muted)",marginBottom:10}}>An {vorschau.to}. Du kannst den Text unten direkt anklicken und ändern, erst mit «Senden» geht die Mail raus.</div>
              <input className="fi" value={vorschau.betreff||""} onChange={e=>setVorschau({...vorschau, betreff:e.target.value})} style={{width:"100%",fontSize:13}} aria-label="Betreff"/>
            </div>
            <iframe ref={vorschauFrame} title="Vorschau" srcDoc={vorschau.html} onLoad={e=>{ try{ e.target.contentDocument.designMode="on"; }catch(_){} }}
              style={{flex:1,minHeight:420,border:"none",borderTop:"1px solid var(--line)",borderBottom:"1px solid var(--line)",background:"#fbfaf6"}}/>
            {vorschau.err && <div style={{padding:"8px 20px",fontSize:12.5,color:"#9b4a3e"}}>Konnte nicht gesendet werden: {vorschau.err}</div>}
            <div style={{display:"flex",gap:8,justifyContent:"flex-end",padding:"12px 20px"}}>
              <button className="btn btn-g btn-sm" disabled={vorschau.busy} onClick={vorschauAbbrechen}>Abbrechen</button>
              <button className="btn btn-sm" disabled={vorschau.busy} onClick={vorschauSenden} style={{background:"#1a1814",color:"#fefcf7"}}>{vorschau.busy ? "Sende..." : "Senden"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Strom-Einnahmen pro Zimmer: WG-Zimmer CHF 25 pauschal, Wohnung pro Person
// (Vertragswert des Mieters, sonst Ansatz der Wohnung x Personen; ohne Mieter 1 Person).
function stromVonZimmer(r, t, apts){
  const a = (apts||[]).find(x => x.id === (r && r.aptId));
  if (a && a.vermietungsart === "wohnung") {
    if (t && t.strom != null && t.strom !== "") return +t.strom || 0;
    return stromWohnung(t && t.personen);
  }
  return 25;
}
function Dashboard({istAdmin=true,parkVertraege=[],loadParkVertraege,parkplaetze:parkplaetzeAlle=[],apts,rooms,tenants,bewerber,navigateTo,updateTenant,updateRoom,contracts,handoverProtocols,loadContracts,loadHandoverProtocols}){
  // Nur Plaetze, die wir tatsaechlich schon mieten (noch nicht uebernommene Plaetze zaehlen nicht)
  const parkplaetze = (parkplaetzeAlle||[]).filter(ppUebernommen);
  const heute=new Date();
  heute.setHours(0,0,0,0);

  // Eine Wohnung zaehlt nur, wenn die Miete bereits begonnen hat (Mietbeginn
  // heute oder in der Vergangenheit). Kuenftige Objekte wie A13 (Start 1.11.)
  // fallen komplett aus den oberen Zahlen (Ausgaben, Einnahmen, Marge), bis
  // ihre Miete laeuft. Ohne Datum wird die Wohnung als aktiv behandelt.
  const istInMiete = (a) => {
    const start = parseDMY(a.mietbeginn);
    if (!start || isNaN(start.getTime())) return true;
    start.setHours(0,0,0,0);
    return start <= heute;
  };
  
  // ─── SEPARATE WG vs AIRBNB ─────────────────────────────────────
  const wgApts = apts.filter(a=>a.type==="WG" && !a.pipeline && istInMiete(a)).sort((a,b)=>natSort(a.id, b.id));
  const airbnbApts = apts.filter(a=>a.type==="Airbnb" && !a.pipeline && istInMiete(a)).sort((a,b)=>natSort(a.id, b.id));
  // WG-Wohnungen mit Mietbeginn in der Zukunft: nicht in den oberen Zahlen, aber
  // in der Finanzuebersicht separat sichtbar (mit Mietbeginn/Mietende).
  const wgAptsZukunft = apts.filter(a=>a.type==="WG" && !a.pipeline && !istInMiete(a)).sort((a,b)=>natSort(a.id, b.id));
  const zTot = wgAptsZukunft.reduce((acc,a)=>{
    const rs=rooms.filter(r=>r.aptId===a.id);
    const aOcc=rs.filter(r=>r.occupied).length;
    const aIst=rs.filter(r=>r.occupied).reduce((s,r)=>{const _t=tenants.find(x=>x.id===r.tenantId);return s+((_t&&_t.mietzins!=null&&_t.mietzins!=="")?+_t.mietzins:(+r.miete||0));},0)+rs.filter(r=>r.occupied).reduce((s,r)=>s+stromVonZimmer(r,(tenants||[]).find(x=>x.id===r.tenantId),apts),0);
    const aMax=rs.reduce((s,r)=>s+(+r.miete||0),0)+rs.reduce((s,r)=>s+stromVonZimmer(r,r.occupied?(tenants||[]).find(x=>x.id===r.tenantId):null,apts),0);
    const aAufschlag=tenants.filter(t=>(t.status||"aktiv")==="aktiv").filter(t=>{ if(t.aptId===a.id)return true; if(t.roomId){const tRoom=rooms.find(r=>r.id===t.roomId); if(tRoom&&tRoom.aptId===a.id)return true;} const myRoom=rooms.find(r=>r.tenantId===t.id); if(myRoom&&myRoom.aptId===a.id)return true; return false;}).reduce((s,t)=>s+feeVon(t),0);
    acc.ausgabe+=aKosten(a,rooms,tenants); acc.ist+=aIst; acc.max+=aMax;
    acc.margeIst+=(aIst-aKosten(a,rooms,tenants)); acc.margeMax+=(aMax-aKosten(a,rooms,tenants));
    acc.aufschlag+=aAufschlag; acc.margeTotal+=((aMax-aKosten(a,rooms,tenants))+aAufschlag);
    acc.occ+=aOcc; acc.rooms+=rs.length;
    return acc;
  }, {ausgabe:0,ist:0,max:0,margeIst:0,margeMax:0,aufschlag:0,margeTotal:0,occ:0,rooms:0});
  const wgIds = wgApts.map(a=>a.id);
  const airbnbIds = airbnbApts.map(a=>a.id);
  const wgRooms = rooms.filter(r=>wgIds.includes(r.aptId));
  
  // ─── KAUTIONS-AUFSCHLÄGE ───────────────────────────────────────
  // Mieter, die einen monatlichen Servicegebühr wegen reduzierter Kaution zahlen
  // (archivierte Mieter ausschliessen - sie zahlen nicht mehr)
  const _heuteMid = new Date(); _heuteMid.setHours(0,0,0,0);
  const istAktuellerMieter = (t) => {
    const ein = parseDMY(t.einzug);
    if (ein && ein > _heuteMid) return false;   // Einzug liegt noch in der Zukunft
    const aus = parseDMY(t.auszug);
    if (aus && aus < _heuteMid) return false;    // bereits ausgezogen
    return true;
  };
  const aufschlagMieter = tenants
    .filter(t => (t.status||"aktiv") === "aktiv")
    .filter(istAktuellerMieter)
    .map(t => {
      // Mehrere Wege um das Zimmer zu finden
      let room = rooms.find(r => r.id === t.roomId);
      if (!room) room = rooms.find(r => r.tenantId === t.id);
      let apt = room ? apts.find(a => a.id === room.aptId) : null;
      if (!apt && t.aptId) apt = apts.find(a => a.id === t.aptId);
      const aufschlag = feeVon(t);
      return { tenant: t, room, apt, aufschlag };
    })
    .filter(x => x.aufschlag > 0);
  const totalAufschlagMonat = aufschlagMieter.reduce((s,x) => s + x.aufschlag, 0);
  
  // WG calculations - IMMER inkl. Strom (CHF 25/belegtem Zimmer) und Kautions-Servicegebühr
  const wgAusgaben = wgApts.reduce((s,a)=>s+aKosten(a,rooms,tenants),0);
  
  // Strom: CHF 25 pro belegtem Zimmer (Pauschale)
  const wgOcc = wgRooms.filter(r=>r.occupied).length;
  const wgStromIst = wgRooms.filter(r=>r.occupied).reduce((s,r)=>s+stromVonZimmer(r,(tenants||[]).find(x=>x.id===r.tenantId),apts),0);
  const wgStromMax = wgRooms.reduce((s,r)=>s+stromVonZimmer(r,r.occupied?(tenants||[]).find(x=>x.id===r.tenantId):null,apts),0); // bei Vollbelegung
  
  // Servicegebühr: Summe aller monatlichen Kautions-Aufschläge der aktiven Mieter in den WGs
  const wgTenantIds = new Set(wgRooms.filter(r=>r.tenantId).map(r=>r.tenantId));
  // Servicegebuehr-Total = exakt die Summe der Wohnungs-Zeilen: gleiche Zuordnung
  // wie pro Wohnung (aptId / roomId / room.tenantId) UND gleicher Fee inkl.
  // kautionOpt-Fallback (0x=150, 1x=100, 2x=50), nur aktuelle Mieter.
  const _feeVon = feeVon;
  const _gehoertZuApt = (t,a) => { if (t.aptId===a.id) return true; if (t.roomId){const tr=rooms.find(r=>r.id===t.roomId); if(tr&&tr.aptId===a.id)return true;} const mr=rooms.find(r=>r.tenantId===t.id); if(mr&&mr.aptId===a.id)return true; return false; };
  const wgAufschlag = wgApts.reduce((sum,a) => sum + tenants
    .filter(t => (t.status||"aktiv") === "aktiv")
    .filter(istAktuellerMieter)
    .filter(t => _gehoertZuApt(t,a))
    .reduce((s,t) => s + _feeVon(t), 0), 0);
  
  // Moeblierung: Summe der monatlichen Moeblierungsgebuehren der aktiven WG-Mieter (nur Modus monatlich)
  const wgMoeblierung = tenants
    .filter(t => (t.status||"aktiv") === "aktiv")
    .filter(t => wgTenantIds.has(t.id))
    .filter(t => (t.moebliert===true||t.moebliert==="ja") && t.moeblierungModus==="monatlich")
    .reduce((s,t) => s + moeblVon(t), 0);
  
  // Einnahmen = Zimmer-Miete + Strom + Servicegebühr + monatliche Moeblierung (alles inkl.)
  // Belegte Zimmer: effektiver Mietzins des Mieters (kann vom Inseratspreis abweichen). Freie Zimmer: Inseratspreis.
  const _zimmerMiete = (r) => { const _t = r.occupied ? tenants.find(x=>x.id===r.tenantId) : null; return (_t&&_t.mietzins!=null&&_t.mietzins!=="") ? +_t.mietzins : (+r.miete||0); };
  const wgEinnahmenIst = wgRooms.filter(r=>r.occupied).reduce((s,r)=>s+_zimmerMiete(r),0) + wgStromIst + wgAufschlag + wgMoeblierung;
  // Max = Ist + was die freien Zimmer bringen wuerden. Ein tieferer Vertragspreis bei einem belegten Zimmer ist kein Leerstand.
  const wgEinnahmenMax = wgRooms.reduce((s,r)=>s+_zimmerMiete(r),0) + wgStromMax + wgAufschlag + wgMoeblierung;
  
  const wgMargeIst = wgEinnahmenIst - wgAusgaben;
  const wgMargeMax = wgEinnahmenMax - wgAusgaben;
  const wgLeerstand = wgEinnahmenMax - wgEinnahmenIst;
  const wgFree = wgRooms.filter(r=>!r.occupied);
  const wgAuslastung = wgRooms.length ? Math.round(wgOcc/wgRooms.length*100) : 0;
  
  // Airbnb calculations (whole apt = 1 unit, no rooms)
  const abAusgaben = airbnbApts.reduce((s,a)=>s+aKosten(a,rooms,tenants),0);
  // For Airbnb income we assume the apt rent IS the cost; income comes from bookings (data not in system yet)
  // For now: Airbnb is shown as cost only - income tracking future feature
  
  // ─── PIPELINE calculations (gleiche Logik wie WG, separate Anzeige) ──────
  const pipelineApts = apts.filter(a=>!!a.pipeline).sort((a,b)=>natSort(a.id, b.id));
  const pipelineIds = pipelineApts.map(a=>a.id);
  const pipelineRooms = rooms.filter(r=>pipelineIds.includes(r.aptId));
  const pipelineAusgaben = pipelineApts.reduce((s,a)=>s+aKosten(a,rooms,tenants),0);
  const pipelineOcc = pipelineRooms.filter(r=>r.occupied).length;
  const pipelineStromIst = pipelineRooms.filter(r=>r.occupied).reduce((s,r)=>s+stromVonZimmer(r,(tenants||[]).find(x=>x.id===r.tenantId),apts),0);
  const pipelineStromMax = pipelineRooms.reduce((s,r)=>s+stromVonZimmer(r,r.occupied?(tenants||[]).find(x=>x.id===r.tenantId):null,apts),0);
  const pipelineTenantIds = new Set(pipelineRooms.filter(r=>r.tenantId).map(r=>r.tenantId));
  const pipelineAufschlag = tenants
    .filter(t => (t.status||"aktiv") === "aktiv")
    .filter(t => pipelineTenantIds.has(t.id))
    .reduce((s,t) => s + feeVon(t), 0);
  const pipelineEinnahmenIst = pipelineRooms.filter(r=>r.occupied).reduce((s,r)=>s+(+r.miete||0),0) + pipelineStromIst + pipelineAufschlag;
  const pipelineEinnahmenMax = pipelineRooms.reduce((s,r)=>s+(+r.miete||0),0) + pipelineStromMax + pipelineAufschlag;
  const pipelineMargeIst = pipelineEinnahmenIst - pipelineAusgaben;
  const pipelineMargeMax = pipelineEinnahmenMax - pipelineAusgaben;
  const pipelineAuslastung = pipelineRooms.length ? Math.round(pipelineOcc/pipelineRooms.length*100) : 0;
  
  // Total
  const pk = parkFinHeute(parkplaetze);
  // Parkplaetze wie Wohnungen: pro Platz Ausgabe/Einnahme im laufenden Monat (tagesgenau anteilig)
  const _pn=new Date(), _ps=new Date(_pn.getFullYear(),_pn.getMonth(),1), _pe=new Date(_pn.getFullYear(),_pn.getMonth()+1,0,23,59,59,999);
  const ppZeile = (p, zukunft) => {
    const ak = zukunft ? 1 : ppAnteil(p.einkauf_ab, p.einkauf_bis, _ps, _pe);
    const vermietet = ppVermietet(p);
    const av = vermietet ? (zukunft ? 1 : ppAnteil(p.vermietet_ab, p.vermietet_bis, _ps, _pe)) : 0;
    const ausgabe = Math.round((+p.miete_einkauf||0)*ak), ist = Math.round((+p.miete_verkauf||0)*av), max = Math.round((+p.miete_verkauf||0)*ak);
    const kurz = `${PP_ART_NAME[p.art]||"Parkplatz"}${p.nummer!=null?` Nr. ${p.nummer}`:""}`;
    return { p, vermietet, ausgabe, ist, max, kurz, mieter: ppMieterName(p, tenants) };
  };
  const ppSort = (a,b)=>String(a.adresse||"").localeCompare(String(b.adresse||""))||String(a.art||"").localeCompare(String(b.art||""))||((a.nummer??999)-(b.nummer??999));
  const ppHeute = (parkplaetze||[]).filter(p=>ppAnteil(p.einkauf_ab, p.einkauf_bis, _ps, _pe)>0).sort(ppSort);
  const ppZeilen = ppHeute.map(p=>ppZeile(p,false));
  const ppZukunft = (parkplaetze||[]).filter(p=>{ const a=parseDMY(p.einkauf_ab); return a && !isNaN(a) && a>_pe; }).sort(ppSort).map(p=>ppZeile(p,true));
  const ppTot = ppZeilen.reduce((t,z)=>({ausgabe:t.ausgabe+z.ausgabe, ist:t.ist+z.ist, max:t.max+z.max, leer:t.leer+(z.vermietet?0:z.max)}), {ausgabe:0,ist:0,max:0,leer:0});
  const ppAuslastung = ppZeilen.length ? Math.round(ppZeilen.filter(z=>z.vermietet).length/ppZeilen.length*100) : 0;
  const pkMax = Math.round((parkplaetze||[]).reduce((s,p)=>{ const n=new Date(); return s+(+p.miete_verkauf||0)*ppAnteil(p.einkauf_ab, p.einkauf_bis, new Date(n.getFullYear(),n.getMonth(),1), new Date(n.getFullYear(),n.getMonth()+1,0,23,59,59,999)); },0)) - pk.kosten;
  const margeHeute = wgMargeIst + pk.marge, margeMax = wgMargeMax + pkMax;
  const totalAusgaben = wgAusgaben + abAusgaben + pk.kosten;
  const totalEinnahmenIst = wgEinnahmenIst; // Airbnb income not tracked
  const totalMargeIst = totalEinnahmenIst - totalAusgaben;

  const incomplete=tenants.filter(t=>(t.status||"aktiv")==="aktiv" && (!t.email||!t.phone||!t.geburt));
  const neueBewerber=bewerber.filter(b=>b.status==="Neu"||b.status==="In Prüfung");
  const baldEnde=apts.filter(a=>!a.pipeline && (()=>{const d=parseDMY(a.mietende);return d&&(d-heute)/86400000<60;})());

  return(
    <div>
      <div className="pt">Dashboard</div>
      <div className="ps">D&T Homes · {new Date().toLocaleDateString("de-CH")}</div>

      {/* GEGENZEICHNUNG-BANNER: gleich wie im Bewerber-Tab */}
      {istAdmin && <GegenzeichnungBanner wartend={[...(contracts||[]), ...(parkVertraege||[])].filter(c => c.status === "mieter_signiert")} onDone={(c) => (c && c.contractType === "parkplatz" ? loadParkVertraege() : loadContracts())} />}

      {(() => {
        const pPendList = (handoverProtocols||[]).filter(h=>h.status==="submitted");
        if (!pPendList.length) return null;
        const row = {display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,flexWrap:"wrap",background:"#fff",border:"1px solid #ecd7ab",borderRadius:8,padding:"9px 12px"};
        const nm = (v,n)=>`${(v||"").trim()} ${(n||"").trim()}`.trim();
        return (
          <div style={{background:"#fdf6e3",border:"1px solid #e8d2a8",borderRadius:10,padding:"14px 18px",margin:"16px 0 22px"}}>
            <div style={{fontSize:9,color:"#8a6a2e",textTransform:"uppercase",letterSpacing:".28em",fontWeight:700,marginBottom:10}}>Zu bestätigen</div>
            <div style={{display:"flex",flexDirection:"column",gap:8}}>
              {pPendList.map(hp => (
                <div key={"h"+hp.id} style={row}>
                  <div style={{fontSize:12.5,color:"#3a352d",minWidth:0}}><strong>Übernahmeprotokoll</strong>{nm(hp.mieterVorname,hp.mieterNachname)?` · ${nm(hp.mieterVorname,hp.mieterNachname)}`:""}{hp.submittedAt?<span style={{color:"#8a8478"}}> · eingereicht {new Date(hp.submittedAt).toLocaleDateString("de-CH")}</span>:null}</div>
                  <HandoverConfirmButton protocol={hp} onDone={loadHandoverProtocols} />
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {istAdmin && (<>
      {/* TOTAL OVERVIEW - 3-column hero */}
      <div className="dash-hero" style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:16,marginBottom:24}}>
        <div onClick={()=>navigateTo&&navigateTo("wohnungen",null)} style={{background:"#fff",border:"1px solid #efe9de",boxShadow:"0 1px 2px rgba(42,38,32,.04), 0 6px 24px rgba(42,38,32,.05)",borderRadius:14,padding:"24px 26px",cursor:"pointer",transition:"all .15s"}} onMouseEnter={e=>{e.currentTarget.style.transform="translateY(-2px)";e.currentTarget.style.boxShadow="0 4px 16px rgba(160,136,100,.12)";}} onMouseLeave={e=>{e.currentTarget.style.transform="none";e.currentTarget.style.boxShadow="none";}}>
          <div style={{fontSize:9,color:"#8a8174",textTransform:"uppercase",letterSpacing:".14em",fontWeight:600,marginBottom:12}}>Total Ausgaben / Mt.</div>
          <div style={{fontFamily:"'Manrope',sans-serif",fontSize:32,fontWeight:300,color:"#1a1814",lineHeight:1,marginBottom:6}}>{chfRund(totalAusgaben)}</div>
          <div style={{fontSize:11,color:"#8a8174",letterSpacing:".05em"}}>{wgApts.filter(a=>aptKat(a)==="WG").length} WG · {wgApts.filter(a=>aptKat(a)==="Wohnung").length} Wohnungen · {airbnbApts.length} Airbnb{pk.anzahl>0?` · ${pk.anzahl} Parkpl.`:""}</div>
        </div>
        <div onClick={()=>navigateTo&&navigateTo("wohnungen",null)} style={{background:"#fff",border:"1px solid #efe9de",boxShadow:"0 1px 2px rgba(42,38,32,.04), 0 6px 24px rgba(42,38,32,.05)",borderRadius:14,padding:"24px 26px",cursor:"pointer",transition:"all .15s"}} onMouseEnter={e=>{e.currentTarget.style.transform="translateY(-2px)";e.currentTarget.style.boxShadow="0 4px 16px rgba(0,0,0,.08)";}} onMouseLeave={e=>{e.currentTarget.style.transform="none";e.currentTarget.style.boxShadow="none";}}>
          <div style={{fontSize:9,color:"#8a8174",textTransform:"uppercase",letterSpacing:".14em",fontWeight:600,marginBottom:12}}>Marge aktuell / Mt.</div>
          <div style={{fontFamily:"'Manrope',sans-serif",fontSize:32,fontWeight:400,color:margeHeute>=0?"#3d4f2f":"#9b4a3e",lineHeight:1,marginBottom:6}}>{margeHeute>=0?"+":""}{chfRund(margeHeute)}</div>
          <div style={{fontSize:11,color:"#8a8174",letterSpacing:".05em"}}>WGs + Wohnungen{pk.anzahl>0?" + Parkplätze":""}, ohne Airbnb</div>
        </div>
        <div onClick={()=>navigateTo&&navigateTo("zimmer",null)} style={{background:"#1a1814",borderRadius:14,padding:"24px 26px",color:"#fefcf7",cursor:"pointer",transition:"all .15s"}} onMouseEnter={e=>{e.currentTarget.style.transform="translateY(-2px)";e.currentTarget.style.boxShadow="0 4px 16px rgba(0,0,0,.2)";}} onMouseLeave={e=>{e.currentTarget.style.transform="none";e.currentTarget.style.boxShadow="none";}}>
          <div style={{fontSize:9,color:"#b8af9f",textTransform:"uppercase",letterSpacing:".14em",fontWeight:600,marginBottom:12}}>Marge maximal / Mt.</div>
          <div style={{fontFamily:"'Manrope',sans-serif",fontSize:32,fontWeight:400,color:"#fefcf7",lineHeight:1,marginBottom:6}}>+{chfRund(margeMax)}</div>
          <div style={{fontSize:11,color:"#b8af9f",letterSpacing:".05em"}}>Bei 100% Belegung</div>
        </div>
      </div>


      </>)}
      <div style={{fontFamily:"'Manrope',sans-serif",fontSize:18,fontWeight:600,color:"#1a1814",marginBottom:14,marginTop:8,letterSpacing:".01em"}}>WGs und Wohnungen</div>
      <div className="sg" style={{marginBottom:18}}>
        <div className="sc"><div className="sl">Auslastung</div><div className="sv">{wgAuslastung}%</div><div className="sn" style={{color:wgAuslastung>=80?"#5a6e4a":wgAuslastung>=50?"#b8843e":"#9b4a3e"}}>{(()=>{const _wr=wgRooms.filter(r=>aptKat(apts.find(a=>a.id===r.aptId))==="WG");const _gr=wgRooms.filter(r=>aptKat(apts.find(a=>a.id===r.aptId))==="Wohnung");return `${_wr.filter(r=>r.occupied).length}/${_wr.length} WG-Zimmer · ${_gr.filter(r=>r.occupied).length}/${_gr.length} Wohnungen`;})()}</div></div>
        {istAdmin ? (<>
        <div className="sc"><div className="sl">Ausgaben</div><div className="sv" style={{fontSize:24}}>{chfRund(wgAusgaben).replace("CHF ","")}</div><div className="sn" style={{color:"#8a8174"}}>CHF / Mt.</div></div>
        <div className="sc"><div className="sl">Einnahmen Ist</div><div className="sv" style={{fontSize:24,color:"#5a6e4a"}}>{chfRund(wgEinnahmenIst).replace("CHF ","")}</div><div className="sn" style={{color:"#8a8174"}}>von max. {chfRund(wgEinnahmenMax)}</div></div>
        <div className="sc"><div className="sl">Leerstand</div><div className="sv" style={{fontSize:24,color:wgLeerstand>0?"#9b4a3e":"#5a6e4a"}}>{wgLeerstand>0?"−":""}{chfRund(wgLeerstand).replace("CHF ","")}</div><div className="sn" style={{color:"#8a8174"}}>{wgFree.length} frei</div></div>
        </>) : <div className="sc"><div className="sl">Frei</div><div className="sv" style={{fontSize:24,color:wgFree.length>0?"#9b4a3e":"#5a6e4a"}}>{wgFree.length}</div><div className="sn" style={{color:"#8a8174"}}>Zimmer und Wohnungen</div></div>}
        {!istAdmin && <><div className="sc"><div className="sl">Objekte</div><div className="sv" style={{fontSize:24}}>{wgApts.length}</div><div className="sn" style={{color:"#8a8174"}}>{wgAptsZukunft.length>0?`+ ${wgAptsZukunft.length} ab später`:"aktiv"}</div></div><div className="sc"><div className="sl">Mietende &lt; 60 Tage</div><div className="sv" style={{fontSize:24,color:baldEnde.length>0?"#9b4a3e":"#5a6e4a"}}>{baldEnde.length}</div><div className="sn" style={{color:"#8a8174"}}>Objekte</div></div></>}
      </div>
      {(()=>{const _fz=wgFree.filter(r=>aptKat(apts.find(a=>a.id===r.aptId))==="WG");const _fw=wgFree.filter(r=>aptKat(apts.find(a=>a.id===r.aptId))==="Wohnung");return(<>{_fz.length>0&&<div className="warn klickbar" onClick={()=>navigateTo&&navigateTo("zimmer")}><strong>{_fz.length} WG-Zimmer frei:</strong> {_fz.map(r=>`${r.id} (${chf(r.miete)}/Mt.${r.balkon?", Balkon":""})`).join(" · ")}</div>}{_fw.length>0&&<div className="warn"><strong>{_fw.length} {_fw.length===1?"Wohnung":"Wohnungen"} frei:</strong> {_fw.map(r=>{const _a=apts.find(a=>a.id===r.aptId);return `${_a.id} ${_a.adresse} (${chf(r.miete)}/Mt.)`;}).join(" · ")}</div>}</>);})()}

      {ppHeute.length>0 && (<>
        <div style={{fontFamily:"'Manrope',sans-serif",fontSize:18,fontWeight:600,color:"#1a1814",marginBottom:14,marginTop:8,letterSpacing:".01em"}}>Parkplätze</div>
        <div className="sg" style={{marginBottom:18}}>
          <div className="sc" onClick={()=>navigateTo&&navigateTo("parkplaetze",null)} style={{cursor:"pointer"}}><div className="sl">Auslastung</div><div className="sv">{ppAuslastung}%</div><div className="sn" style={{color:ppAuslastung>=80?"#5a6e4a":ppAuslastung>=50?"#b8843e":"#9b4a3e"}}>{ppZeilen.filter(z=>z.vermietet).length}/{ppZeilen.length} Plätze</div></div>
          {istAdmin ? (<>
          <div className="sc"><div className="sl">Ausgaben</div><div className="sv" style={{fontSize:24}}>{chfRund(pk.kosten).replace("CHF ","")}</div><div className="sn" style={{color:"#8a8174"}}>CHF / Mt.</div></div>
          <div className="sc"><div className="sl">Einnahmen Ist</div><div className="sv" style={{fontSize:24,color:"#5a6e4a"}}>{chfRund(pk.einnahmen).replace("CHF ","")}</div><div className="sn" style={{color:"#8a8174"}}>von max. {chf(ppTot.max)}</div></div>
          <div className="sc"><div className="sl">Leerstand</div><div className="sv" style={{fontSize:24,color:ppTot.leer>0?"#9b4a3e":"#5a6e4a"}}>{ppTot.leer>0?"−":""}{chf(ppTot.leer).replace("CHF ","")}</div><div className="sn" style={{color:"#8a8174"}}>{ppZeilen.filter(z=>!z.vermietet).length} frei</div></div>
          </>) : <div className="sc"><div className="sl">Frei</div><div className="sv" style={{fontSize:24}}>{ppZeilen.filter(z=>!z.vermietet).length}</div><div className="sn" style={{color:"#8a8174"}}>Parkplätze</div></div>}
          {!istAdmin && <><div className="sc"><div className="sl">Plätze</div><div className="sv" style={{fontSize:24}}>{ppZeilen.length}</div><div className="sn" style={{color:"#8a8174"}}>aktiv</div></div><div className="sc"><div className="sl">Ab später</div><div className="sv" style={{fontSize:24}}>{ppZukunft.length}</div><div className="sn" style={{color:"#8a8174"}}>Parkplätze</div></div></>}
        </div>
        {ppZeilen.filter(z=>!z.vermietet).length>0 && <div className="warn"><strong>{ppZeilen.filter(z=>!z.vermietet).length} {ppZeilen.filter(z=>!z.vermietet).length===1?"Parkplatz":"Parkplätze"} frei:</strong> {ppZeilen.filter(z=>!z.vermietet).map(z=>`${z.kurz} (${chf(+z.p.miete_verkauf||0)}/Mt.)`).join(" · ")}</div>}
      </>)}

      {neueBewerber.length>0&&<div className="warn klickbar" onClick={()=>navigateTo&&navigateTo("bewerber")}><strong>{neueBewerber.length} Bewerber</strong> warten auf Bearbeitung<span className="pfeil">Öffnen →</span></div>}
      {baldEnde.length>0&&<div className="warn-r"><strong>Mietende &lt;60 Tage:</strong> {baldEnde.map(a=>{const d=parseDMY(a.mietende);return `${a.id} → ${a.mietende} (${Math.ceil((d-heute)/86400000)}d)`;}).join(" · ")}</div>}

      {!istAdmin && <BelegungOps wgApts={wgApts} wgAptsZukunft={wgAptsZukunft} rooms={rooms} ppZeilen={ppZeilen} ppZukunft={ppZukunft} navigateTo={navigateTo}/>}
      {istAdmin && (<>
      {/* PER-APARTMENT FINANCE BREAKDOWN - separated WG / Airbnb */}
      <div className="card finance-card-compact" style={{marginBottom:24}}>
        <div className="ct">Finanzübersicht - WGs und Wohnungen</div>
        <div className="finance-scroll-table-wrap">
        <div className="finance-scroll-table">
        <table>
          <thead>
            <tr>
              <th>ID</th><th>Adresse</th>
              <th>Zimmer</th>
              <th>Stock</th>
              <th>Mietbeginn</th>
              <th>Mietende</th>
              <th style={{textAlign:"right"}}>Ausgabe</th>
              <th style={{textAlign:"right"}}>Einnahme Ist</th>
              <th style={{textAlign:"right"}}>Einnahme Max</th>
              <th style={{textAlign:"right"}}>Marge Ist</th>
              <th style={{textAlign:"right"}}>Marge Max</th>
              <th style={{textAlign:"right"}}>Servicegebühr</th>
              <th style={{textAlign:"right"}}>Marge Total</th>
              <th>Belegung</th>
            </tr>
          </thead>
          <tbody>
            {[["WG","WGs"],["Wohnung","Wohnungen"]].filter(([k])=>wgApts.some(a=>aptKat(a)===k)).map(([kat,katLabel])=>(<React.Fragment key={"kat-"+kat}>
            <tr><td colSpan={14} style={{background:"#f5f2ea",fontSize:9,color:"#8a8174",textTransform:"uppercase",letterSpacing:".28em",fontWeight:700,padding:"8px 10px"}}>{katLabel}</td></tr>
            {wgApts.filter(a=>aptKat(a)===kat).map(a=>{
              const rs=rooms.filter(r=>r.aptId===a.id);
              const aOcc=rs.filter(r=>r.occupied).length;
              // Strom: CHF 25 pro Zimmer (Pauschale)
              const aStromIst = rs.filter(r=>r.occupied).reduce((s,r)=>s+stromVonZimmer(r,(tenants||[]).find(x=>x.id===r.tenantId),apts),0);  // bei aktueller Belegung
              const aStromMax = rs.reduce((s,r)=>s+stromVonZimmer(r,r.occupied?(tenants||[]).find(x=>x.id===r.tenantId):null,apts),0);  // bei Vollbelegung
              // Einnahmen IMMER inkl. Strom
              // Mieter dieser Wohnung ermitteln (fuer Servicegebühr und monatliche Moeblierung)
              const aptTenants = tenants
                .filter(t => (t.status||"aktiv") === "aktiv")
                .filter(t => {
                  if (t.aptId === a.id) return true;
                  if (t.roomId) { const tRoom = rooms.find(r => r.id === t.roomId); if (tRoom && tRoom.aptId === a.id) return true; }
                  const myRoom = rooms.find(r => r.tenantId === t.id);
                  if (myRoom && myRoom.aptId === a.id) return true;
                  return false;
                });
              const aMoeblierung = aptTenants
                .filter(t => (t.moebliert===true||t.moebliert==="ja") && t.moeblierungModus==="monatlich")
                .reduce((s,t) => s + moeblVon(t), 0);
              const aIst = rs.filter(r=>r.occupied).reduce((s,r)=>{const _t=tenants.find(x=>x.id===r.tenantId);return s+((_t&&_t.mietzins!=null&&_t.mietzins!=="")?+_t.mietzins:(+r.miete||0));},0) + aStromIst + aMoeblierung;
              const aMax = rs.reduce((s,r)=>s+(+r.miete||0),0) + aStromMax + aMoeblierung;
              // Kautionsaufschläge pro Wohnung
              const aAufschlag = aptTenants
                .filter(istAktuellerMieter)
                .reduce((s, t) => {
                  let auf = feeVon(t);
                  return s + auf;
                }, 0);
              // Marge IST/MAX: Einnahmen (inkl. Strom) - Ausgaben, OHNE Servicegebühr (bleibt separat)
              const aMargeIst = aIst - aKosten(a,rooms,tenants);
              const aMargeMax = aMax - aKosten(a,rooms,tenants);
              // Marge Total: Marge MAX + Servicegebühr = "alles inklusive bei Vollbelegung"
              const aMargeTotal = aMargeMax + aAufschlag;
              return (
                <tr key={a.id} onClick={()=>navigateTo&&navigateTo("wohnungen",a.id)} style={{cursor:"pointer"}}>
                  <td style={{fontWeight:600}}>{a.id}</td>
                  <td style={{fontSize:11.5,color:"#8a8174"}}>{a.adresse}</td>
                  <td data-label="Zimmer" style={{fontSize:11.5,color:"#4a4439"}}>{a.zimmer?`${a.zimmer} Zi.`:"-"}</td>
                  <td data-label="Stock" style={{fontSize:11.5,color:"#4a4439"}}>{a.stockwerk||"-"}</td>
                  <td data-label="Mietbeginn" style={{fontSize:11.5,color:"#4a4439"}}>{a.mietbeginn||"-"}</td>
                  <td data-label="Mietende" style={{fontSize:11.5,color:"#4a4439"}}>{a.mietende||"-"}</td>
                  <td data-label="Kosten" style={{textAlign:"right"}}>{chf(aKosten(a,rooms,tenants))}{a.mietfrei_bis&&aKosten(a,rooms,tenants)===0&&+a.miete?<span style={{fontSize:10.5,color:"var(--muted)"}}> mietfrei</span>:null}</td>
                  <td data-label="Einnahmen IST" style={{textAlign:"right",color:"#5a6e4a"}}>{chf(aIst)}</td>
                  <td data-label="Einnahmen MAX" style={{textAlign:"right",color:"#8a8174"}}>{chf(aMax)}</td>
                  <td data-label="Marge IST" style={{textAlign:"right",fontWeight:500,color:aMargeIst>=0?"#5a6e4a":"#9b4a3e"}}>{(aMargeIst>=0?"+":"")+chf(aMargeIst)}</td>
                  <td data-label="Marge MAX" style={{textAlign:"right",fontWeight:500,color:"#1a1814"}}>+{chf(aMargeMax)}</td>
                  <td data-label="Servicegebühr" style={{textAlign:"right",color:aAufschlag>0?"#5a6e4a":"#bab2a0"}}>{aAufschlag>0?"+"+chf(aAufschlag):"-"}</td>
                  <td data-label="Marge Total" style={{textAlign:"right",fontWeight:600,color:aMargeTotal>=0?"#5a6e4a":"#9b4a3e"}}>{(aMargeTotal>=0?"+":"")+chf(aMargeTotal)}</td>
                  <td data-label="Belegung" style={{width:170,minWidth:130,maxWidth:200}}>
                    <div style={{display:"flex",alignItems:"center",gap:8}}>
                      <div style={{flex:"1 1 0",minWidth:0}}><Prog val={aOcc} max={rs.length}/></div>
                      <span style={{fontSize:10.5,color:"#8a8174"}}>{aOcc}/{rs.length}</span>
                    </div>
                  </td>
                </tr>
              );
            })}
            </React.Fragment>))}
            {ppZeilen.length>0 && <tr><td colSpan={14} style={{background:"#f5f2ea",fontSize:9,color:"#8a8174",textTransform:"uppercase",letterSpacing:".28em",fontWeight:700,padding:"8px 10px"}}>Parkplätze</td></tr>}
            {ppZeilen.map(z=><PPFinZeile key={z.p.id} z={z} navigateTo={navigateTo}/>)}
            {ppZeilen.length>0 && <tr style={{borderTop:"1px solid #d8d0c0"}}>
              <td colSpan={6} style={{fontWeight:600}}>Total Parkplätze</td>
              <td style={{textAlign:"right",fontWeight:600}}>{chf(ppTot.ausgabe)}</td>
              <td style={{textAlign:"right",fontWeight:600,color:"#5a6e4a"}}>{chf(ppTot.ist)}</td>
              <td style={{textAlign:"right",fontWeight:600,color:"#8a8174"}}>{chf(ppTot.max)}</td>
              <td style={{textAlign:"right",fontWeight:600,color:ppTot.ist-ppTot.ausgabe>=0?"#5a6e4a":"#9b4a3e"}}>{(ppTot.ist-ppTot.ausgabe>=0?"+":"")+chf(ppTot.ist-ppTot.ausgabe)}</td>
              <td style={{textAlign:"right",fontWeight:600}}>{(ppTot.max-ppTot.ausgabe>=0?"+":"")+chf(ppTot.max-ppTot.ausgabe)}</td>
              <td style={{textAlign:"right",color:"#bab2a0"}}>-</td>
              <td style={{textAlign:"right",fontWeight:600,color:ppTot.max-ppTot.ausgabe>=0?"#5a6e4a":"#9b4a3e"}}>{(ppTot.max-ppTot.ausgabe>=0?"+":"")+chf(ppTot.max-ppTot.ausgabe)}</td>
              <td><span style={{fontSize:11,color:"#8a8174"}}>{ppAuslastung}%</span></td>
            </tr>}
          </tbody>
          <tfoot>
            <tr style={{borderTop:"2px solid #1a1814"}}>
              <td colSpan={6} style={{fontWeight:700,paddingTop:14}}>Total WGs + Wohnungen</td>
              <td style={{textAlign:"right",fontWeight:700,paddingTop:14}}>{chfRund(wgAusgaben)}</td>
              {/* Einnahmen IST/MAX: inkl. Strom, ohne Servicegebühr (Servicegebühr steht separat) */}
              <td style={{textAlign:"right",fontWeight:700,color:"#5a6e4a",paddingTop:14}}>{chf(wgEinnahmenIst - wgAufschlag)}</td>
              <td style={{textAlign:"right",fontWeight:700,color:"#8a8174",paddingTop:14}}>{chf(wgEinnahmenMax - wgAufschlag)}</td>
              {/* Marge IST/MAX: ohne Servicegebühr, mit Strom */}
              <td style={{textAlign:"right",fontWeight:700,color:(wgMargeIst-wgAufschlag)>=0?"#5a6e4a":"#9b4a3e",paddingTop:14}}>{(wgMargeIst-wgAufschlag)>=0?"+":""}{chf(wgMargeIst - wgAufschlag)}</td>
              <td style={{textAlign:"right",fontWeight:700,color:"#1a1814",paddingTop:14}}>+{chf(wgMargeMax - wgAufschlag)}</td>
              {/* Servicegebühr: separat */}
              <td style={{textAlign:"right",fontWeight:700,color:"#5a6e4a",paddingTop:14}}>+{chfRund(wgAufschlag)}</td>
              {/* Marge Total: Marge MAX + Servicegebühr = alles inklusive bei Vollbelegung */}
              <td style={{textAlign:"right",fontWeight:700,color:wgMargeMax>=0?"#5a6e4a":"#9b4a3e",paddingTop:14}}>{wgMargeMax>=0?"+":""}{chfRund(wgMargeMax)}</td>
              <td style={{paddingTop:14}}><span style={{fontSize:11,color:"#8a8174"}}>{wgAuslastung}%</span></td>
            </tr>
          </tfoot>
        </table>
        </div>
        </div>
        {ppZukunft.length > 0 && (
          <div style={{marginTop:22}}>
            <div style={{fontSize:9,color:"#8a8174",textTransform:"uppercase",letterSpacing:".3em",fontWeight:600,marginBottom:4}}>Parkplätze in der Zukunft</div>
            <div style={{fontSize:11.5,color:"#8a8174",marginBottom:12,fontStyle:"italic"}}>Anmietung beginnt erst später, deshalb nicht in den oberen Zahlen enthalten.</div>
            <div className="finance-scroll-table-wrap"><div className="finance-scroll-table">
            <table>
              <thead><tr><th>ID</th><th>Adresse</th><th>Art</th><th>Mieter</th><th>Mietbeginn</th><th>Mietende</th><th style={{textAlign:"right"}}>Ausgabe</th><th style={{textAlign:"right"}}>Einnahme Ist</th><th style={{textAlign:"right"}}>Einnahme Max</th><th style={{textAlign:"right"}}>Marge Ist</th><th style={{textAlign:"right"}}>Marge Max</th><th style={{textAlign:"right"}}>Servicegebühr</th><th style={{textAlign:"right"}}>Marge Total</th><th>Belegung</th></tr></thead>
              <tbody>{ppZukunft.map(z=><PPFinZeile key={z.p.id} z={z} navigateTo={navigateTo} zukunft/>)}</tbody>
            </table>
            </div></div>
          </div>
        )}
        {wgAptsZukunft.length > 0 && (
          <div style={{marginTop:22}}>
            <div style={{fontSize:9,color:"#8a8174",textTransform:"uppercase",letterSpacing:".3em",fontWeight:600,marginBottom:4}}>Wohnungen in der Zukunft</div>
            <div style={{fontSize:11.5,color:"#8a8174",marginBottom:12,fontStyle:"italic"}}>Mietbeginn liegt noch bevor, deshalb nicht in den oberen Zahlen enthalten.</div>
            <div className="finance-scroll-table-wrap">
            <div className="finance-scroll-table">
            <table>
              <thead>
                <tr>
                  <th>ID</th><th>Adresse</th>
                  <th>Zimmer</th>
                  <th>Stock</th>
                  <th>Mietbeginn</th>
                  <th>Mietende</th>
                  <th style={{textAlign:"right"}}>Ausgabe</th>
                  <th style={{textAlign:"right"}}>Einnahme Ist</th>
                  <th style={{textAlign:"right"}}>Einnahme Max</th>
                  <th style={{textAlign:"right"}}>Marge Ist</th>
                  <th style={{textAlign:"right"}}>Marge Max</th>
                  <th style={{textAlign:"right"}}>Servicegebühr</th>
                  <th style={{textAlign:"right"}}>Marge Total</th>
                  <th>Belegung</th>
                </tr>
              </thead>
              <tbody>
                {wgAptsZukunft.map(a=>{
                  const rs=rooms.filter(r=>r.aptId===a.id);
                  const aOcc=rs.filter(r=>r.occupied).length;
                  const aStromIst = rs.filter(r=>r.occupied).reduce((s,r)=>s+stromVonZimmer(r,(tenants||[]).find(x=>x.id===r.tenantId),apts),0);
                  const aStromMax = rs.reduce((s,r)=>s+stromVonZimmer(r,r.occupied?(tenants||[]).find(x=>x.id===r.tenantId):null,apts),0);
                  const aIst = rs.filter(r=>r.occupied).reduce((s,r)=>{const _t=tenants.find(x=>x.id===r.tenantId);return s+((_t&&_t.mietzins!=null&&_t.mietzins!=="")?+_t.mietzins:(+r.miete||0));},0) + aStromIst;
                  const aMax = rs.reduce((s,r)=>s+(+r.miete||0),0) + aStromMax;
                  const aAufschlag = tenants
                    .filter(t => (t.status||"aktiv") === "aktiv")
                    .filter(t => {
                      if (t.aptId === a.id) return true;
                      if (t.roomId) { const tRoom = rooms.find(r => r.id === t.roomId); if (tRoom && tRoom.aptId === a.id) return true; }
                      const myRoom = rooms.find(r => r.tenantId === t.id);
                      if (myRoom && myRoom.aptId === a.id) return true;
                      return false;
                    })
                    .reduce((s, t) => {
                      let auf = feeVon(t);
                      return s + auf;
                    }, 0);
                  const aMargeIst = aIst - aKosten(a,rooms,tenants);
                  const aMargeMax = aMax - aKosten(a,rooms,tenants);
                  const aMargeTotal = aMargeMax + aAufschlag;
                  return (
                    <tr key={a.id} onClick={()=>navigateTo&&navigateTo("wohnungen",a.id)} style={{cursor:"pointer",opacity:.85}}>
                      <td style={{fontWeight:600,whiteSpace:"nowrap"}}>{a.id} <TypeBadge type={aptKat(a)}/></td>
                      <td style={{fontSize:11.5,color:"#8a8174"}}>{a.adresse}</td>
                      <td data-label="Zimmer" style={{fontSize:11.5,color:"#4a4439"}}>{a.zimmer?`${a.zimmer} Zi.`:"-"}</td>
                      <td data-label="Stock" style={{fontSize:11.5,color:"#4a4439"}}>{a.stockwerk||"-"}</td>
                      <td data-label="Mietbeginn" style={{fontSize:11.5,color:"#3d4f2f",fontWeight:500}}>{a.mietbeginn||"-"}</td>
                      <td data-label="Mietende" style={{fontSize:11.5,color:"#4a4439"}}>{a.mietende||"-"}</td>
                      <td data-label="Ausgabe" style={{textAlign:"right"}}>{chf(aKosten(a,rooms,tenants))}{a.mietfrei_bis&&aKosten(a,rooms,tenants)===0&&+a.miete?<span style={{fontSize:10.5,color:"var(--muted)"}}> mietfrei</span>:null}</td>
                      <td data-label="Einnahmen IST" style={{textAlign:"right",color:"#5a6e4a"}}>{chf(aIst)}</td>
                      <td data-label="Einnahmen MAX" style={{textAlign:"right",color:"#8a8174"}}>{chf(aMax)}</td>
                      <td data-label="Marge IST" style={{textAlign:"right",fontWeight:500,color:aMargeIst>=0?"#5a6e4a":"#9b4a3e"}}>{(aMargeIst>=0?"+":"")+chf(aMargeIst)}</td>
                      <td data-label="Marge MAX" style={{textAlign:"right",fontWeight:500,color:"#1a1814"}}>+{chf(aMargeMax)}</td>
                      <td data-label="Servicegebühr" style={{textAlign:"right",color:aAufschlag>0?"#5a6e4a":"#bab2a0"}}>{aAufschlag>0?"+"+chf(aAufschlag):"-"}</td>
                      <td data-label="Marge Total" style={{textAlign:"right",fontWeight:600,color:aMargeTotal>=0?"#5a6e4a":"#9b4a3e"}}>{(aMargeTotal>=0?"+":"")+chf(aMargeTotal)}</td>
                      <td data-label="Belegung" style={{width:170,minWidth:130,maxWidth:200}}>
                        <div style={{display:"flex",alignItems:"center",gap:8}}>
                          <div style={{flex:"1 1 0",minWidth:0}}><Prog val={aOcc} max={rs.length}/></div>
                          <span style={{fontSize:10.5,color:"#8a8174"}}>{aOcc}/{rs.length}</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr style={{borderTop:"2px solid #1a1814"}}>
                  <td colSpan={6} style={{fontWeight:700,paddingTop:14}}>Total Zukunft</td>
                  <td style={{textAlign:"right",fontWeight:700,paddingTop:14}}>{chf(zTot.ausgabe)}</td>
                  <td style={{textAlign:"right",fontWeight:700,paddingTop:14,color:"#5a6e4a"}}>{chf(zTot.ist)}</td>
                  <td style={{textAlign:"right",fontWeight:700,paddingTop:14,color:"#8a8174"}}>{chf(zTot.max)}</td>
                  <td style={{textAlign:"right",fontWeight:700,paddingTop:14,color:zTot.margeIst>=0?"#5a6e4a":"#9b4a3e"}}>{(zTot.margeIst>=0?"+":"")+chf(zTot.margeIst)}</td>
                  <td style={{textAlign:"right",fontWeight:700,paddingTop:14,color:"#1a1814"}}>+{chf(zTot.margeMax)}</td>
                  <td style={{textAlign:"right",fontWeight:700,paddingTop:14,color:zTot.aufschlag>0?"#5a6e4a":"#bab2a0"}}>{zTot.aufschlag>0?"+"+chf(zTot.aufschlag):"-"}</td>
                  <td style={{textAlign:"right",fontWeight:700,paddingTop:14,color:zTot.margeTotal>=0?"#5a6e4a":"#9b4a3e"}}>{(zTot.margeTotal>=0?"+":"")+chf(zTot.margeTotal)}</td>
                  <td style={{textAlign:"right",fontWeight:700,paddingTop:14,color:"#8a8174"}}>{zTot.occ}/{zTot.rooms}</td>
                </tr>
              </tfoot>
            </table>
            </div>
            </div>
          </div>
        )}
      </div>

      <div className="card finance-card-compact" style={{marginBottom:24}}>
        <div className="ct">Finanzübersicht - Airbnb-Wohnungen</div>
        <div style={{fontSize:11.5,color:"#8a8174",marginBottom:14,fontStyle:"italic"}}>Einnahmen aus Buchungen werden nicht im System getrackt - nur Kosten zur Eigentümerin.</div>
        <div className="finance-scroll-table-wrap">
        <div className="finance-scroll-table">
        <table>
          <thead>
            <tr>
              <th>ID</th><th>Adresse</th><th>Zimmer</th>
              <th style={{textAlign:"right"}}>Ausgabe / Mt.</th>
              <th>Mietende</th>
            </tr>
          </thead>
          <tbody>
            {airbnbApts.map(a=>(
              <tr key={a.id} onClick={()=>navigateTo&&navigateTo("wohnungen",a.id)} style={{cursor:"pointer"}}>
                <td style={{fontWeight:600}}>{a.id}</td>
                <td style={{fontSize:11.5,color:"#8a8174"}}>{a.adresse}</td>
                <td data-label="Zimmer">{a.zimmer} Zi.</td>
                <td data-label="Miete" style={{textAlign:"right"}}>{chf(aKosten(a,rooms,tenants))}{a.mietfrei_bis&&aKosten(a,rooms,tenants)===0&&+a.miete?<span style={{fontSize:10.5,color:"var(--muted)"}}> mietfrei</span>:null}</td>
                <td data-label="Mietende" style={{fontSize:11.5,color:"#8a8174"}}>{a.mietende||"unbefristet"}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr style={{borderTop:"2px solid #1a1814"}}>
              <td colSpan={3} style={{fontWeight:700,paddingTop:14}}>Total Airbnb</td>
              <td style={{textAlign:"right",fontWeight:700,paddingTop:14}}>{chf(abAusgaben)}</td>
              <td></td>
            </tr>
          </tfoot>
        </table>
        </div>
        </div>
      </div>

      {/* PIPELINE-WOHNUNGEN FINANCE TABLE - hypothetisch, in Verhandlung */}
      {pipelineApts.length > 0 && (
      <div className="card finance-card-compact" style={{marginBottom:24}}>
        <div className="ct">Finanzübersicht - Pipeline-Wohnungen</div>
        <div style={{fontSize:11.5,color:"#8a8174",marginBottom:14,fontStyle:"italic"}}>In Verhandlung - Zahlen fliessen nicht in das Gesamt-Dashboard ein.</div>
        <div className="finance-scroll-table-wrap">
        <div className="finance-scroll-table">
        <table>
          <thead>
            <tr>
              <th>ID</th><th>Adresse</th>
              <th>Zimmer</th>
              <th>Stock</th>
              <th style={{textAlign:"right"}}>Ausgabe</th>
              <th style={{textAlign:"right"}}>Einnahme Ist</th>
              <th style={{textAlign:"right"}}>Einnahme Max</th>
              <th style={{textAlign:"right"}}>Marge Ist</th>
              <th style={{textAlign:"right"}}>Marge Max</th>
              <th style={{textAlign:"right"}}>Servicegebühr</th>
              <th style={{textAlign:"right"}}>Marge Total</th>
              <th>Belegung</th>
            </tr>
          </thead>
          <tbody>
            {pipelineApts.map(a=>{
              const rs=rooms.filter(r=>r.aptId===a.id);
              const aOcc=rs.filter(r=>r.occupied).length;
              const aStromIst = rs.filter(r=>r.occupied).reduce((s,r)=>s+stromVonZimmer(r,(tenants||[]).find(x=>x.id===r.tenantId),apts),0);
              const aStromMax = rs.reduce((s,r)=>s+stromVonZimmer(r,r.occupied?(tenants||[]).find(x=>x.id===r.tenantId):null,apts),0);
              const aIst = rs.filter(r=>r.occupied).reduce((s,r)=>{const _t=tenants.find(x=>x.id===r.tenantId);return s+((_t&&_t.mietzins!=null&&_t.mietzins!=="")?+_t.mietzins:(+r.miete||0));},0) + aStromIst;
              const aMax = rs.reduce((s,r)=>s+(+r.miete||0),0) + aStromMax;
              const aAufschlag = tenants
                .filter(t => (t.status||"aktiv") === "aktiv")
                .filter(t => {
                  if (t.aptId === a.id) return true;
                  if (t.roomId) {
                    const tRoom = rooms.find(r => r.id === t.roomId);
                    if (tRoom && tRoom.aptId === a.id) return true;
                  }
                  const myRoom = rooms.find(r => r.tenantId === t.id);
                  if (myRoom && myRoom.aptId === a.id) return true;
                  return false;
                })
                .reduce((s, t) => {
                  let auf = feeVon(t);
                  return s + auf;
                }, 0);
              const aMargeIst = aIst - aKosten(a,rooms,tenants);
              const aMargeMax = aMax - aKosten(a,rooms,tenants);
              const aMargeTotal = aMargeMax + aAufschlag;
              return (
                <tr key={a.id} onClick={()=>navigateTo&&navigateTo("wohnungen",a.id)} style={{cursor:"pointer"}}>
                  <td style={{fontWeight:600}}>{a.id}</td>
                  <td style={{fontSize:11.5,color:"#8a8174"}}>{a.adresse}</td>
                  <td data-label="Zimmer" style={{fontSize:11.5,color:"#4a4439"}}>{a.zimmer?`${a.zimmer} Zi.`:"-"}</td>
                  <td data-label="Stock" style={{fontSize:11.5,color:"#4a4439"}}>{a.stockwerk||"-"}</td>
                  <td data-label="Kosten" style={{textAlign:"right"}}>{chf(aKosten(a,rooms,tenants))}{a.mietfrei_bis&&aKosten(a,rooms,tenants)===0&&+a.miete?<span style={{fontSize:10.5,color:"var(--muted)"}}> mietfrei</span>:null}</td>
                  <td data-label="Einnahmen IST" style={{textAlign:"right",color:"#5a6e4a"}}>{chf(aIst)}</td>
                  <td data-label="Einnahmen MAX" style={{textAlign:"right",color:"#8a8174"}}>{chf(aMax)}</td>
                  <td data-label="Marge IST" style={{textAlign:"right",fontWeight:500,color:aMargeIst>=0?"#5a6e4a":"#9b4a3e"}}>{(aMargeIst>=0?"+":"")+chf(aMargeIst)}</td>
                  <td data-label="Marge MAX" style={{textAlign:"right",fontWeight:500,color:"#1a1814"}}>+{chf(aMargeMax)}</td>
                  <td data-label="Servicegebühr" style={{textAlign:"right",color:aAufschlag>0?"#5a6e4a":"#bab2a0"}}>{aAufschlag>0?"+"+chf(aAufschlag):"-"}</td>
                  <td data-label="Marge Total" style={{textAlign:"right",fontWeight:600,color:aMargeTotal>=0?"#5a6e4a":"#9b4a3e"}}>{(aMargeTotal>=0?"+":"")+chf(aMargeTotal)}</td>
                  <td data-label="Belegung" style={{width:170,minWidth:130,maxWidth:200}}>
                    <div style={{display:"flex",alignItems:"center",gap:8}}>
                      <div style={{flex:"1 1 0",minWidth:0}}><Prog val={aOcc} max={rs.length}/></div>
                      <span style={{fontSize:10.5,color:"#8a8174"}}>{aOcc}/{rs.length}</span>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr style={{borderTop:"2px solid #1a1814"}}>
              <td colSpan={4} style={{fontWeight:700,paddingTop:14}}>Total Pipeline</td>
              <td style={{textAlign:"right",fontWeight:700,paddingTop:14}}>{chf(pipelineAusgaben)}</td>
              <td style={{textAlign:"right",fontWeight:700,color:"#5a6e4a",paddingTop:14}}>{chf(pipelineEinnahmenIst - pipelineAufschlag)}</td>
              <td style={{textAlign:"right",fontWeight:700,color:"#8a8174",paddingTop:14}}>{chf(pipelineEinnahmenMax - pipelineAufschlag)}</td>
              <td style={{textAlign:"right",fontWeight:700,color:(pipelineMargeIst-pipelineAufschlag)>=0?"#5a6e4a":"#9b4a3e",paddingTop:14}}>{(pipelineMargeIst-pipelineAufschlag)>=0?"+":""}{chf(pipelineMargeIst - pipelineAufschlag)}</td>
              <td style={{textAlign:"right",fontWeight:700,color:"#1a1814",paddingTop:14}}>+{chf(pipelineMargeMax - pipelineAufschlag)}</td>
              <td style={{textAlign:"right",fontWeight:700,color:pipelineAufschlag>0?"#5a6e4a":"#bab2a0",paddingTop:14}}>{pipelineAufschlag>0?"+"+chf(pipelineAufschlag):"-"}</td>
              <td style={{textAlign:"right",fontWeight:700,color:pipelineMargeMax>=0?"#5a6e4a":"#9b4a3e",paddingTop:14}}>{pipelineMargeMax>=0?"+":""}{chf(pipelineMargeMax)}</td>
              <td style={{paddingTop:14}}><span style={{fontSize:11,color:"#8a8174"}}>{pipelineAuslastung}%</span></td>
            </tr>
          </tfoot>
        </table>
        </div>
        </div>
      </div>
      )}

      </>)}

      <div className="card" style={{marginBottom:16}}>
          <div className="ct" style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
            <span>Neueste Bewerber</span>
            {bewerber.length>0&&<button className="btn btn-g btn-sm" onClick={()=>navigateTo&&navigateTo("bewerber",null)} style={{fontSize:9}}>Alle ansehen →</button>}
          </div>
          {bewerber.length===0?<div className="empty">Noch keine Bewerbungen</div>:bewerber.slice(0,5).map(b=>(
            <div key={b.id} onClick={()=>navigateTo&&navigateTo("bewerber",b.id)} style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:10,cursor:"pointer",padding:"6px 8px",margin:"-6px -8px 5px",borderRadius:6,transition:"background .15s"}} onMouseEnter={e=>e.currentTarget.style.background="#f5efe4"} onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
              <div style={{display:"flex",alignItems:"center",gap:8}}><Av name={b.vorname} size={26}/><div><div style={{fontSize:12.5,fontWeight:500}}>{b.vorname} {b.nachname}</div><div style={{fontSize:10.5,color:"#8a8478"}}>{fmtDatum(b.eingereichtAm)} · {b.type||"-"}</div></div></div>
              <StatusBdg status={b.status}/>
            </div>
          ))}
      </div>

      {/* KAUTIONS-AUFSCHLÄGE */}
      {istAdmin && aufschlagMieter.length > 0 && (
        <div style={{background:"#fefcf7",border:"1px solid #e1d8c5",borderRadius:8,padding:"22px 24px",marginBottom:24}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-end",marginBottom:16,paddingBottom:14,borderBottom:"1px solid #e1d8c5"}}>
            <div>
              <div style={{fontSize:9,color:"#8a8174",textTransform:"uppercase",letterSpacing:".3em",fontWeight:500,marginBottom:6}}>Kautions-Aufschläge / Mt.</div>
              <div style={{fontFamily:"'Manrope',sans-serif",fontSize:28,fontWeight:300,color:"#1a1814",lineHeight:1}}>+{chf(totalAufschlagMonat)}</div>
              <div style={{fontSize:10.5,color:"#8a8174",marginTop:4}}>von {aufschlagMieter.length} Mieter{aufschlagMieter.length!==1?"n":""}</div>
            </div>
            <div style={{fontSize:10.5,color:"#8a8174",fontStyle:"italic",textAlign:"right",maxWidth:260,lineHeight:1.5}}>Zusatzeinnahmen durch Mieter mit reduzierter Kautionssumme (Variante 0×/1×/2×)</div>
          </div>
          <div className="finance-card-compact">
          <div className="finance-scroll-table-wrap">
          <div className="finance-scroll-table">
          <table style={{width:"100%",fontSize:12}}>
            <thead>
              <tr style={{textAlign:"left",fontSize:10,color:"#8a8174",textTransform:"uppercase",letterSpacing:".15em",fontWeight:500}}>
                <th style={{padding:"6px 8px"}}>Mieter</th>
                <th style={{padding:"6px 8px"}}>Wohnung</th>
                <th style={{padding:"6px 8px"}}>Zimmer</th>
                <th style={{padding:"6px 8px"}}>Variante</th>
                <th style={{padding:"6px 8px",textAlign:"right"}}>Servicegebühr / Mt.</th>
              </tr>
            </thead>
            <tbody>
              {aufschlagMieter.map(({tenant:t,room,apt,aufschlag}) => (
                <tr key={t.id} onClick={()=>navigateTo&&navigateTo("mieter",t.id)} style={{borderTop:"1px solid #f0e9d8",cursor:"pointer"}}>
                  <td style={{padding:"8px",fontWeight:600,color:"#1a1814"}}><MieterLink id={t.id}>{t.vorname} {t.nachname}</MieterLink></td>
                  <td style={{padding:"8px",color:"#4a4439"}}>{apt?<WohnungLink id={apt.id}>{apt.id+" - "+apt.adresse}</WohnungLink>:"-"}</td>
                  <td style={{padding:"8px",color:"#4a4439"}}><ZimmerLink id={room?.id}>{room?.id||"-"}</ZimmerLink></td>
                  <td style={{padding:"8px"}}>
                    <span style={{display:"inline-block",padding:"2px 8px",background:"#f5efe4",borderRadius:4,fontSize:11,fontWeight:500,whiteSpace:"nowrap"}}>
                      {t.kautionOpt==="0x"?"Keine Kaution":t.kautionOpt==="1x"?"1× Miete":t.kautionOpt==="2x"?"2× Miete":t.kautionMonate!=null?`${t.kautionMonate}× Miete`:"-"}
                    </span>
                  </td>
                  <td style={{padding:"8px",textAlign:"right",fontWeight:600,color:"#5a6e4a"}}>+{chf(aufschlag)}</td>
                </tr>
              ))}
              <tr style={{borderTop:"2px solid #1a1814",background:"#f5efe4"}}>
                <td colSpan={4} style={{padding:"10px 8px",fontWeight:700,textTransform:"uppercase",fontSize:10.5,letterSpacing:".15em",color:"#1a1814"}}>Total Aufschläge</td>
                <td style={{padding:"10px 8px",textAlign:"right",fontWeight:700,color:"#5a6e4a",fontSize:13}}>+{chf(totalAufschlagMonat)}</td>
              </tr>
            </tbody>
          </table>
          </div>
          </div>
          </div>
          
          {/* SUMMARY PRO WOHNUNG */}
          {(() => {
            // Gruppiere Aufschläge pro Wohnung
            const byApt = {};
            aufschlagMieter.forEach(({apt, aufschlag}) => {
              const key = apt?.id || "noapt";
              if (!byApt[key]) byApt[key] = {apt, total: 0, count: 0};
              byApt[key].total += aufschlag;
              byApt[key].count += 1;
            });
            const aptArr = Object.values(byApt).sort((a,b) => b.total - a.total);
            return (
              <div style={{marginTop:18,paddingTop:14,borderTop:"1px dashed #d4c7a8"}}>
                <div style={{fontSize:10,color:"#8a8174",textTransform:"uppercase",letterSpacing:".15em",fontWeight:500,marginBottom:10}}>Aufschläge pro Wohnung</div>
                <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill, minmax(min(220px, 100%), 1fr))",gap:8}}>
                  {aptArr.map(({apt, total, count}) => (
                    <div key={apt?.id || "noapt"} onClick={()=>apt && navigateTo && navigateTo("wohnungen", apt.id)} style={{background:"#f9f6ef",border:"1px solid #e1d8c5",borderRadius:6,padding:"10px 12px",cursor:apt?"pointer":"default"}}>
                      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8}}>
                        <div style={{minWidth:0,flex:1}}>
                          <div style={{fontSize:12,fontWeight:600,color:"#1a1814"}}>{apt?.id || "Ohne Wohnung"}</div>
                          <div style={{fontSize:10.5,color:"#8a8174",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{apt?.adresse || "-"}</div>
                          <div style={{fontSize:10,color:"#bab2a0",marginTop:2}}>{count} Mieter</div>
                        </div>
                        <div style={{fontSize:14,fontWeight:600,color:"#5a6e4a",whiteSpace:"nowrap"}}>+{chf(total)}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
}



// Eine Parkplatz-Zeile in der Finanzuebersicht, gleiche Spalten wie bei den Wohnungen
function PPFinZeile({z, navigateTo, zukunft}){
  const p=z.p, mIst=z.ist-z.ausgabe, mMax=z.max-z.ausgabe;
  return (
    <tr onClick={()=>navigateTo&&navigateTo("parkplaetze",null)} style={{cursor:"pointer",...(zukunft?{opacity:.85}:{})}}>
      <td style={{fontWeight:600,whiteSpace:"nowrap"}}>{p.nummer!=null?`Nr. ${p.nummer}`:"-"}</td>
      <td style={{fontSize:11.5,color:"#8a8174"}}>{p.adresse||"-"}</td>
      <td data-label="Art" style={{fontSize:11.5,color:"#4a4439"}}>{PP_ART_NAME[p.art]||"Parkplatz"}</td>
      <td data-label="Mieter" style={{fontSize:11.5,color:z.vermietet?"#4a4439":"#b8843e"}}>{z.vermietet?<MieterLink id={p.tenant_id}>{z.mieter||"vermietet"}</MieterLink>:"frei"}</td>
      <td data-label="Mietbeginn" style={{fontSize:11.5,color:zukunft?"#3d4f2f":"#4a4439",fontWeight:zukunft?500:400}}>{p.einkauf_ab||"-"}</td>
      <td data-label="Mietende" style={{fontSize:11.5,color:"#4a4439"}}>{p.einkauf_bis||"-"}</td>
      <td data-label="Ausgabe" style={{textAlign:"right"}}>{chf(z.ausgabe)}</td>
      <td data-label="Einnahmen IST" style={{textAlign:"right",color:"#5a6e4a"}}>{chf(z.ist)}</td>
      <td data-label="Einnahmen MAX" style={{textAlign:"right",color:"#8a8174"}}>{chf(z.max)}</td>
      <td data-label="Marge IST" style={{textAlign:"right",fontWeight:500,color:mIst>=0?"#5a6e4a":"#9b4a3e"}}>{(mIst>=0?"+":"")+chf(mIst)}</td>
      <td data-label="Marge MAX" style={{textAlign:"right",fontWeight:500,color:"#1a1814"}}>{(mMax>=0?"+":"")+chf(mMax)}</td>
      <td data-label="Servicegebühr" style={{textAlign:"right",color:"#bab2a0"}}>-</td>
      <td data-label="Marge Total" style={{textAlign:"right",fontWeight:600,color:mMax>=0?"#5a6e4a":"#9b4a3e"}}>{(mMax>=0?"+":"")+chf(mMax)}</td>
      <td data-label="Belegung" style={{width:170,minWidth:130,maxWidth:200}}>
        <div style={{display:"flex",alignItems:"center",gap:8}}>
          <div style={{flex:"1 1 0",minWidth:0}}><Prog val={z.vermietet?1:0} max={1}/></div>
          <span style={{fontSize:10.5,color:"#8a8174"}}>{z.vermietet?1:0}/1</span>
        </div>
      </td>
    </tr>
  );
}


// Belegungs-Uebersicht fuer Operations: gleiche Tabelle wie die Finanzuebersicht, aber ohne Betraege
function BelegungOps({wgApts, wgAptsZukunft, rooms, ppZeilen, ppZukunft, navigateTo}){
  const zeile = (a, zukunft) => { const rs=(rooms||[]).filter(r=>r.aptId===a.id); const occ=rs.filter(r=>r.occupied).length; return (
    <tr key={a.id} onClick={()=>navigateTo&&navigateTo("wohnungen",a.id)} style={{cursor:"pointer",...(zukunft?{opacity:.85}:{})}}>
      <td style={{fontWeight:600,whiteSpace:"nowrap"}}>{a.id} <TypeBadge type={aptKat(a)}/></td>
      <td style={{fontSize:11.5,color:"#8a8174"}}>{a.adresse}</td>
      <td data-label="Zimmer" style={{fontSize:11.5}}>{a.zimmer?`${a.zimmer} Zi.`:"-"}</td>
      <td data-label="Stock" style={{fontSize:11.5}}>{a.stockwerk||"-"}</td>
      <td data-label="Mietbeginn" style={{fontSize:11.5,color:zukunft?"#3d4f2f":"#4a4439",fontWeight:zukunft?500:400}}>{a.mietbeginn||"-"}</td>
      <td data-label="Mietende" style={{fontSize:11.5}}>{a.mietende||"-"}</td>
      <td data-label="Belegung" style={{width:170,minWidth:130,maxWidth:200}}><div style={{display:"flex",alignItems:"center",gap:8}}><div style={{flex:"1 1 0",minWidth:0}}><Prog val={occ} max={rs.length}/></div><span style={{fontSize:10.5,color:occ<rs.length?"#b8843e":"#8a8174"}}>{occ}/{rs.length}{occ<rs.length?` · ${rs.length-occ} frei`:""}</span></div></td>
    </tr>); };
  const ppZ = (z) => (
    <tr key={z.p.id} onClick={()=>navigateTo&&navigateTo("parkplaetze",null)} style={{cursor:"pointer"}}>
      <td style={{fontWeight:600}}>{z.p.nummer!=null?`Nr. ${z.p.nummer}`:"-"}</td>
      <td style={{fontSize:11.5,color:"#8a8174"}}>{z.p.adresse||"-"}</td>
      <td data-label="Art" style={{fontSize:11.5}}>{PP_ART_NAME[z.p.art]||"Parkplatz"}</td>
      <td data-label="Mieter" style={{fontSize:11.5,color:z.vermietet?"#4a4439":"#b8843e"}}>{z.vermietet?<>{z.mieter||"vermietet"}{z.p.vermietet_ab&&<div style={{fontSize:10.5,color:"#8a8174"}}>ab {z.p.vermietet_ab}{z.p.vermietet_bis?` bis ${z.p.vermietet_bis}`:""}</div>}</>:<>frei{(z.p.frei_ab||z.p.einkauf_ab)&&<div style={{fontSize:10.5,color:"#8a8174"}}>ab {z.p.frei_ab||z.p.einkauf_ab}</div>}</>}</td>
      <td data-label="Mietbeginn" style={{fontSize:11.5}}>{z.p.einkauf_ab||"-"}</td>
      <td data-label="Mietende" style={{fontSize:11.5}}>{z.p.einkauf_bis||"-"}</td>
      <td data-label="Belegung"><span style={{fontSize:10.5,color:z.vermietet?"#8a8174":"#b8843e"}}>{z.vermietet?"1/1":"0/1 · frei"}</span></td>
    </tr>);
  const kopf = <thead><tr><th>ID</th><th>Adresse</th><th>Zimmer / Art</th><th>Stock / Mieter</th><th>Mietbeginn</th><th>Mietende</th><th>Belegung</th></tr></thead>;
  const kat = (k,l)=>{ const l2=wgApts.filter(a=>aptKat(a)===k); return l2.length ? (<React.Fragment key={k}><tr><td colSpan={7} style={{background:"#f5f2ea",fontSize:9,color:"#8a8174",textTransform:"uppercase",letterSpacing:".28em",fontWeight:700,padding:"8px 10px"}}>{l}</td></tr>{l2.map(a=>zeile(a,false))}</React.Fragment>) : null; };
  return (
    <div className="card finance-card-compact" style={{marginBottom:24}}>
      <div className="ct">Übersicht Wohnungen und Belegung</div>
      <div className="finance-scroll-table-wrap"><div className="finance-scroll-table">
      <table>{kopf}<tbody>
        {kat("WG","WGs")}{kat("Wohnung","Wohnungen")}
        {ppZeilen.length>0 && <tr><td colSpan={7} style={{background:"#f5f2ea",fontSize:9,color:"#8a8174",textTransform:"uppercase",letterSpacing:".28em",fontWeight:700,padding:"8px 10px"}}>Parkplätze</td></tr>}
        {ppZeilen.map(ppZ)}
      </tbody></table>
      </div></div>
      {(wgAptsZukunft.length>0 || ppZukunft.length>0) && (<div style={{marginTop:22}}>
        <div style={{fontSize:9,color:"#8a8174",textTransform:"uppercase",letterSpacing:".3em",fontWeight:600,marginBottom:12}}>In der Zukunft</div>
        <div className="finance-scroll-table-wrap"><div className="finance-scroll-table">
        <table>{kopf}<tbody>{wgAptsZukunft.map(a=>zeile(a,true))}{ppZukunft.map(ppZ)}</tbody></table>
        </div></div>
      </div>)}
    </div>
  );
}

// Dashboard für die Vermietung: Wohnungen mit Mietdauer und Belegung, ohne Beträge
function VermietungDashboard({apts, rooms, tenants, navigateTo}){
  const heute = new Date(); heute.setHours(0,0,0,0);
  const liste = (apts||[]).filter(a => a.type !== "Airbnb" && !a.pipeline).sort((a,b) => natSort(a.id, b.id));
  const mieterVon = (r) => (tenants||[]).find(t => t.id === r.tenantId) || null;
  const zeile = (a) => {
    const rs = (rooms||[]).filter(r => r.aptId === a.id);
    const frei = rs.filter(r => !r.occupied || !r.tenantId);
    const bald = rs.map(r => ({ r, t: mieterVon(r) })).filter(x => x.r.occupied && x.t && parseD(x.t.auszug) && parseD(x.t.auszug) >= heute && (parseD(x.t.auszug) - heute) <= 45*86400000);
    const belegt = rs.length - frei.length;
    const beginn = parseD(a.mietbeginn); const zukunft = beginn && beginn > heute;
    return (
      <tr key={a.id} onClick={() => navigateTo && navigateTo("wohnungen", a.id)} style={{cursor:"pointer"}}>
        <td style={{fontWeight:600,whiteSpace:"nowrap"}}>{a.id} <TypeBadge type={aptKat(a)}/></td>
        <td style={{fontSize:11.5,color:"#8a8174"}}>{a.adresse}{a.stockwerk ? ` · ${a.stockwerk}` : ""}{a.zimmer ? ` · ${a.zimmer} Zi.` : ""}</td>
        <td data-label="Ab" style={{fontSize:11.5,color:zukunft?"#3d4f2f":"#4a4439",fontWeight:zukunft?600:400}}>{a.mietbeginn || "-"}</td>
        <td data-label="Bis" style={{fontSize:11.5}}>{a.mietende ? a.mietende : <span style={{color:"#5a6e4a"}}>unbefristet</span>}</td>
        <td data-label="Belegung" style={{minWidth:150}}>
          <div style={{display:"flex",alignItems:"center",gap:8}}><div style={{flex:"1 1 0",minWidth:60}}><Prog val={belegt} max={rs.length}/></div><span style={{fontSize:10.5,color:frei.length?"#b8843e":"#8a8174",whiteSpace:"nowrap"}}>{belegt}/{rs.length}{frei.length ? ` · ${frei.length} frei` : ""}</span></div>
          {bald.map(x => <div key={x.r.id} style={{fontSize:10.5,color:"#8a8174",marginTop:3}}>{x.r.name || x.r.id} frei ab {(() => { const d = parseD(x.t.auszug); d.setDate(d.getDate()+1); return d.toLocaleDateString("de-CH"); })()}</div>)}
        </td>
      </tr>);
  };
  const kopf = <thead><tr><th>Wohnung</th><th>Adresse</th><th>Ab</th><th>Bis</th><th>Belegung</th></tr></thead>;
  return (
    <div>
      <div className="pt">Dashboard</div><div className="ps" style={{marginBottom:16}}>Wohnungen mit freien oder frei werdenden Zimmern</div>
      <div className="card finance-card-compact" style={{marginBottom:24}}>
        <div className="ct">Wohnungen und Belegung</div>
        {liste.length === 0 ? <div style={{fontSize:12,color:"#8a8174",padding:"10px 0"}}>Aktuell keine freien Zimmer.</div> :
        <div className="finance-scroll-table-wrap"><div className="finance-scroll-table"><table>{kopf}<tbody>{liste.map(zeile)}</tbody></table></div></div>}
      </div>
    </div>
  );
}
