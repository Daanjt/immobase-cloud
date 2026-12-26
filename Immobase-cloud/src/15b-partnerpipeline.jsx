// ── Akquise-Team: Zuständig, Absender, Verlauf (für Wohnungs- und Partner-Pipeline) ──
// Jede Person sendet aus dem eigenen @dthomes.ch-Postfach (outlook-send nimmt den Login).
// Wer kein eigenes Postfach hat, sendet über das Standardpostfach (Daan).
const AKQ_STANDARD_POSTFACH = "daan.theijse@dthomes.ch";
function useAkquiseTeam(){
  const [team,setTeam]=useState([]);
  useEffect(()=>{ supabase.rpc("akquise_team").then(({data})=>setTeam(data||[])).catch(()=>{}); },[]);
  return team;
}
function akqName(team,email){ const e=String(email||"").toLowerCase(); const t=(team||[]).find(x=>x.email===e); return t?t.name:(e?e.split("@")[0]:""); }
function akqKuerzel(name){ return String(name||"?").split(/[\s.]+/).filter(Boolean).slice(0,2).map(s=>s[0].toUpperCase()).join("")||"?"; }
function akqEigenesPostfach(email){ return /^[a-z0-9._-]+@dthomes\.ch$/.test(String(email||"").toLowerCase()); }
function akqAbsender(email){ return akqEigenesPostfach(email)?String(email).toLowerCase():AKQ_STANDARD_POSTFACH; }
function akqAbsenderName(team,email){ const a=akqAbsender(email); if(a===AKQ_STANDARD_POSTFACH){ const n=akqName(team,a); return n&&n!=="daan.theijse"?n:"Daan Theijse"; } return akqName(team,a); }
function akqEsc(x){ return String(x||"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"); }
function akqSigHtml(name,sie){ const z=(t)=>'<div style="font-family:Aptos,Aptos_EmbeddedFont,Aptos_MSFontService,Calibri,Helvetica,sans-serif;font-size:12pt;color:rgb(0,0,0)">'+t+'</div>'; return '<div>'+z('<br>')+z(sie?'Freundliche Gr&uuml;sse':'Liebe Gr&uuml;sse')+z('<br>')+z(akqEsc(name))+z('<br>')+z('D&amp;T Homes')+z('<a href="http://www.dthomes.ch" style="color:rgb(0,0,0)">www.dthomes.ch</a>')+'</div>'; }
function akqMailHtml(text,name,sie){ return '<div style="font-family:Aptos,Aptos_EmbeddedFont,Aptos_MSFontService,Calibri,Helvetica,sans-serif;font-size:12pt;color:rgb(0,0,0)">'+akqEsc(text).replace(/\n/g,"<br>")+'</div>'+akqSigHtml(name,sie); }
// Outreach-Texte von der Du- in die Sie-Form umschreiben (unsere Vorlagen, aber auch von Hand ergaenzter Text)
const AKQ_SIE_SAETZE=[
  [/Ich hoffe, es geht dir gut und das direkte Du ist für dich in Ordnung\. 🙂/g,"Ich hoffe, es geht Ihnen gut."],
  [/Ich hoffe, es geht dir gut! 🙂/g,"Ich hoffe, es geht Ihnen gut."],
  [/Ich hoffe, es geht dir gut/g,"Ich hoffe, es geht Ihnen gut"],
  [/^Hoi /gm,"Guten Tag "],[/^Hallo,/gm,"Guten Tag,"],
  [/Lass mich gerne wissen/g,"Lassen Sie mich gerne wissen"],[/Lass mich/g,"Lassen Sie mich"],
  [/Danke dir/g,"Vielen Dank"],
  [/findest du/g,"finden Sie"],[/Findest du/g,"Finden Sie"],[/hast du/g,"haben Sie"],[/Hast du/g,"Haben Sie"],[/kannst du/g,"können Sie"],[/Kannst du/g,"Können Sie"],[/bist du/g,"sind Sie"],[/Bist du/g,"Sind Sie"],[/weisst du/g,"wissen Sie"],
  [/\bHabt ihr\b/g,"Haben Sie"],[/\bhabt ihr\b/g,"haben Sie"],[/\bIhr habt\b/g,"Sie haben"],[/\bihr habt\b/g,"Sie haben"],
  [/\bkönnt\b/g,"können"],[/\bseid ihr\b/g,"sind Sie"],[/\bSeid ihr\b/g,"Sind Sie"],
  [/\b([Ff])ür euch\b/g,"$1ür Sie"],[/\b([Aa])n euch\b/g,"$1n Sie"],[/\b([Uu])m euch\b/g,"$1m Sie"],
  [/\bdir\b/g,"Ihnen"],[/\bdich\b/g,"Sie"],[/\bDu\b/g,"Sie"],[/\bdu\b/g,"Sie"],
  [/\bdeine\b/g,"Ihre"],[/\bdeiner\b/g,"Ihrer"],[/\bdeinen\b/g,"Ihren"],[/\bdeinem\b/g,"Ihrem"],[/\bdein\b/g,"Ihr"],
  [/\beuch\b/g,"Ihnen"],[/\beure\b/g,"Ihre"],[/\beurer\b/g,"Ihrer"],[/\beuren\b/g,"Ihren"],[/\beurem\b/g,"Ihrem"],[/\beuer\b/g,"Ihr"],
];
function akqZuSie(text){ let t=String(text||""); AKQ_SIE_SAETZE.forEach(([re,neu])=>{ t=t.replace(re,neu); }); return t; }
// Anrede je Kontakt merken (kontakte.anrede = 'sie' | 'du')
function akqAnredeSpeichern(email,sie){ const em=String(email||"").trim().toLowerCase(); if(!em) return; supabase.from("kontakte").update({anrede:sie?"sie":"du"}).ilike("email",em).then(()=>{}).catch(()=>{}); }
function akqLog(row){ return supabase.from("akquise_log").insert(row).then(()=>{}).catch(()=>{}); }
function akqDatum(iso){ if(!iso) return ""; const d=new Date(iso); return isNaN(d.getTime())?"":d.toLocaleString("de-CH",{day:"2-digit",month:"2-digit",year:"2-digit",hour:"2-digit",minute:"2-digit"}); }


const AKQ_PHASEN={prospect:["Neu","#ece5d8","#6e6a62"],angeschrieben:["Angeschrieben","#eef1f6","#3a4a63"],gespraech:["Im Gespräch","#f2ecdb","#7c6a4e"],partner:["Partner","#e8efde","#3a5230"],kein_interesse:["Kein Interesse","#f6e3df","#a4442e"]};
function AkqPhaseTag({status}){ const f=AKQ_PHASEN[status||"prospect"]||AKQ_PHASEN.prospect; return <span style={{background:f[1],color:f[2],fontSize:10,padding:"1px 7px",borderRadius:8,fontWeight:600}}>{f[0]}</span>; }
const AKQ_TYP={verwaltung:["Verwaltung","#eef1f6","#3a4a63"],eigentuemer:["Eigentümer","#e8efde","#3a5230"],andere:["Andere","#f2ecdb","#7c6a4e"]};
function AkqTypTag({typ}){ const f=AKQ_TYP[typ||"verwaltung"]||AKQ_TYP.andere; return <span style={{background:f[1],color:f[2],fontSize:10,padding:"1px 7px",borderRadius:8,fontWeight:600}}>{f[0]}</span>; }
// Firmennamen vergleichen (Bilaya = Bilaya Wohnbau AG), gleiche Regeln wie firma_norm in der Datenbank
function akqFirmaNorm(t){ return String(t||"").toLowerCase().replace(/\b(ag|gmbh|sa|sàrl|ltd|immobilien|immo|verwaltung|verwaltungs|treuhand|und|real estate|wohnbau|management|bau|group|gruppe)\b/g," ").replace(/[^a-z0-9äöüé]+/g," ").trim(); }
function akqAehnlicheFirmen(name,liste){ const n=akqFirmaNorm(name); if(!n) return []; const erstes=n.split(" ")[0]; return (liste||[]).filter(o=>{ const m=akqFirmaNorm(o); return m===n||(erstes.length>=4&&m.split(" ")[0]===erstes); }); }


// ── Pipeline-Board: Spalten auf dem Computer, Phasen-Reiter mit einer Liste auf dem Handy ──
function useAkqSchmal(){
  const [schmal,setSchmal]=useState(()=>typeof window!=="undefined"&&window.innerWidth<760);
  useEffect(()=>{ const f=()=>setSchmal(window.innerWidth<760); window.addEventListener("resize",f); return ()=>window.removeEventListener("resize",f); },[]);
  return schmal;
}
function AkqBoard({phasen,items,phaseVon,renderKarte,leerText}){
  const schmal=useAkqSchmal();
  const [aktiv,setAktiv]=useState(null);
  const [richtung,setRichtung]=useState(0);
  const touch=useRef(null);
  const chipLeiste=useRef(null);
  const gruppen=phasen.map(ph=>({...ph,liste:items.filter(x=>phaseVon(x)===ph.id)}));
  if(schmal){
    const erste=(gruppen.find(g=>g.liste.length&&!g.ende)||gruppen[0]).id;
    const cur=aktiv||erste;
    const g=gruppen.find(x=>x.id===cur)||gruppen[0];
    const idx=gruppen.findIndex(x=>x.id===g.id);
    const wechsle=(d)=>{ const n=idx+d; if(n<0||n>=gruppen.length) return; setRichtung(d); setAktiv(gruppen[n].id); setTimeout(()=>{ try{ const el=chipLeiste.current&&chipLeiste.current.querySelector('[data-ph="'+gruppen[n].id+'"]'); if(el) el.scrollIntoView({behavior:"smooth",inline:"center",block:"nearest"}); }catch(_){} },0); };
    const tStart=(e)=>{ const t=e.touches&&e.touches[0]; if(t) touch.current={x:t.clientX,y:t.clientY,zeit:Date.now()}; };
    const tEnde=(e)=>{ const a=touch.current; touch.current=null; const t=e.changedTouches&&e.changedTouches[0]; if(!a||!t) return; const dx=t.clientX-a.x, dy=t.clientY-a.y; if(Math.abs(dx)>60&&Math.abs(dx)>Math.abs(dy)*1.5&&Date.now()-a.zeit<800) wechsle(dx<0?1:-1); };
    return (
      <div>
        <div ref={chipLeiste} style={{display:"flex",gap:6,overflowX:"auto",padding:"2px 0 10px",margin:"0 -2px",scrollbarWidth:"none",WebkitOverflowScrolling:"touch"}}>
          {gruppen.map((x,xi)=>{ const an=x.id===g.id; return (
            <button key={x.id} data-ph={x.id} onClick={()=>{ setRichtung(xi>idx?1:-1); setAktiv(x.id); }} style={{flexShrink:0,display:"flex",alignItems:"center",gap:6,background:an?"var(--ink)":"var(--surface)",color:an?"var(--surface)":"var(--ink)",border:"1px solid "+(an?"var(--ink)":"var(--line)"),borderRadius:20,padding:"7px 12px",fontSize:13,fontWeight:an?700:500,fontFamily:"'Manrope',sans-serif"}}>
              <span style={{width:8,height:8,borderRadius:4,background:x.farbe}}/>{x.label}<span style={{opacity:0.65,fontWeight:500}}>{x.liste.length}</span>
            </button>); })}
        </div>
        <div onTouchStart={tStart} onTouchEnd={tEnde} style={{minHeight:"55vh",touchAction:"pan-y"}}>
        <div key={g.id} style={{display:"flex",flexDirection:"column",gap:10,animation:richtung?("akqWisch"+(richtung>0?"L":"R")+" .22s ease"):"none"}}>
          {g.liste.map(x=>renderKarte(x,g,true))}
          {g.liste.length===0&&<div style={{fontSize:13,color:"#a0968a",padding:"24px 8px",textAlign:"center"}}>{leerText||"Keine Einträge in dieser Phase"}</div>}
        </div>
        </div>
        <div style={{display:"flex",justifyContent:"center",gap:6,padding:"14px 0 4px"}}>{gruppen.map((x,xi)=><span key={x.id} style={{width:xi===idx?18:6,height:6,borderRadius:3,background:xi===idx?"var(--ink)":"#d8cfbe",transition:"width .2s"}}/>)}</div>
        <div style={{textAlign:"center",fontSize:11,color:"#b9b0a2"}}>Wischen für die nächste Phase</div>
        <style>{"@keyframes akqWischL{from{opacity:0;transform:translateX(28px)}to{opacity:1;transform:none}}@keyframes akqWischR{from{opacity:0;transform:translateX(-28px)}to{opacity:1;transform:none}}"}</style>
      </div>
    );
  }
  return (
    <div style={{display:"flex",gap:12,overflowX:"auto",paddingBottom:10,alignItems:"flex-start"}}>
      {gruppen.map(g=>(
        <div key={g.id} style={{minWidth:248,width:248,flexShrink:0,background:"#f3efe6",borderRadius:14,padding:"10px 8px 8px"}}>
          <div style={{display:"flex",alignItems:"center",gap:7,padding:"0 6px 10px"}}>
            <span style={{width:8,height:8,borderRadius:4,background:g.farbe}}/>
            <span style={{fontSize:12.5,fontWeight:700,color:"var(--ink)",letterSpacing:".01em"}}>{g.label}</span>
            <span style={{marginLeft:"auto",fontSize:11,fontWeight:600,color:"var(--muted)",background:"var(--surface)",border:"1px solid var(--line)",borderRadius:10,padding:"0 7px"}}>{g.liste.length}</span>
          </div>
          <div style={{display:"flex",flexDirection:"column",gap:8}}>
            {g.liste.map(x=>renderKarte(x,g,false))}
            {g.liste.length===0&&<div style={{fontSize:11.5,color:"#b9b0a2",padding:"10px 6px",textAlign:"center",border:"1px dashed #ddd4c3",borderRadius:10}}>leer</div>}
          </div>
        </div>
      ))}
    </div>
  );
}
// Einheitliche Karte: Titel, Untertitel, Schilder, Hinweise, unten Zuständig und Phase verschieben
function AkqKarte({farbe,titel,untertitel,schilder,hinweise,zustaendig,onOpen,zurueck,weiter,gross}){
  const knopf={background:"var(--surface)",border:"1px solid var(--line)",borderRadius:8,padding:gross?"6px 10px":"2px 8px",fontSize:gross?12:11,color:"var(--muted)",cursor:"pointer",fontFamily:"'Manrope',sans-serif",whiteSpace:"nowrap"};
  return (
    <div style={{background:"var(--surface)",border:"1px solid var(--line)",borderRadius:12,boxShadow:"0 1px 2px rgba(31,29,24,.05)",overflow:"hidden",display:"flex"}}>
      <div style={{width:3,flexShrink:0,background:farbe}}/>
      <div style={{flex:1,minWidth:0,padding:gross?"12px 13px 10px":"10px 11px 9px"}}>
        <div onClick={onOpen} style={{cursor:"pointer"}}>
          <div style={{fontSize:gross?14.5:13.5,fontWeight:700,color:"var(--ink)",lineHeight:1.3}}>{titel}</div>
          {untertitel&&<div style={{fontSize:gross?12.5:11.5,color:"var(--muted)",marginTop:2,lineHeight:1.35,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{untertitel}</div>}
          {schilder&&schilder.filter(Boolean).length>0&&<div style={{display:"flex",gap:4,flexWrap:"wrap",marginTop:7}}>{schilder.filter(Boolean)}</div>}
          {hinweise&&hinweise.filter(Boolean).length>0&&<div style={{display:"flex",flexDirection:"column",gap:3,marginTop:7}}>{hinweise.filter(Boolean).slice(0,3)}</div>}
        </div>
        <div style={{display:"flex",alignItems:"center",gap:6,marginTop:9,paddingTop:8,borderTop:"1px solid #f0ebe1"}}>
          {zustaendig}
          <span style={{flex:1}}/>
          {zurueck&&<button onClick={zurueck.onClick} title={"Zurück: "+zurueck.label} style={knopf}>← {gross?zurueck.label:""}</button>}
          {weiter&&<button onClick={weiter.onClick} title={"Weiter: "+weiter.label} style={{...knopf,color:"var(--ink)",fontWeight:600}}>{gross?weiter.label+" ":""}→</button>}
        </div>
      </div>
    </div>
  );
}
function AkqSchild({children,bg,fg}){ return <span style={{background:bg||"#f3efe6",color:fg||"#6e6a62",fontSize:10.5,padding:"2px 8px",borderRadius:10,fontWeight:600,whiteSpace:"nowrap"}}>{children}</span>; }
function AkqHinweis({children,farbe,fett}){ return <div style={{fontSize:11.5,color:farbe||"var(--muted)",fontWeight:fett?700:500,lineHeight:1.35}}>{children}</div>; }

function AkqChip({name,leer}){
  if(!name) return leer?<span title="Nicht zugewiesen" style={{fontSize:10,color:"#b9b0a2",border:"1px dashed #d8cfbe",borderRadius:10,padding:"0 7px"}}>offen</span>:null;
  return <span title={"Zuständig: "+name} style={{display:"inline-flex",alignItems:"center",justifyContent:"center",minWidth:22,height:22,borderRadius:11,background:"#e8e1d3",color:"#4a4439",fontSize:10,fontWeight:700,padding:"0 5px"}}>{akqKuerzel(name)}</span>;
}

function AkqZustaendig({value,team,onChange,ich}){
  const v=String(value||"").toLowerCase();
  const inTeam=(team||[]).some(t=>t.email===v);
  return (
    <div style={{display:"flex",gap:6,alignItems:"center",flexWrap:"wrap"}}>
      <select value={v} onChange={e=>onChange(e.target.value||null)} style={{border:"1px solid var(--line)",borderRadius:8,padding:"6px 8px",fontSize:12.5,fontFamily:"'Manrope',sans-serif",background:"var(--surface)",color:"var(--ink)",minWidth:170}}>
        <option value="">Nicht zugewiesen</option>
        {(team||[]).map(t=><option key={t.email} value={t.email}>{t.name}</option>)}
        {v&&!inTeam&&<option value={v}>{v}</option>}
      </select>
      {ich&&v!==String(ich).toLowerCase()&&<button onClick={()=>onChange(String(ich).toLowerCase())} style={{background:"none",border:"1px solid var(--line)",borderRadius:8,padding:"5px 10px",fontSize:11.5,color:"var(--muted)",cursor:"pointer",fontFamily:"'Manrope',sans-serif"}}>Mir zuweisen</button>}
    </div>
  );
}

function AkqPersonFilter({team,value,onChange,ich}){
  const opts=[["alle","Alle Personen"],["meine","Meine"],["offen","Nicht zugewiesen"]];
  return (
    <select value={value} onChange={e=>onChange(e.target.value)} style={{border:"1px solid var(--line)",borderRadius:8,padding:"7px 10px",fontSize:12.5,fontFamily:"'Manrope',sans-serif",background:"var(--surface)",color:"var(--ink)"}}>
      {opts.map(([v,l])=><option key={v} value={v} disabled={v==="meine"&&!ich}>{l}</option>)}
      {(team||[]).map(t=><option key={t.email} value={t.email}>{t.name}</option>)}
    </select>
  );
}
function akqPasstPerson(filter,zust,ich){
  const z=String(zust||"").toLowerCase();
  if(!filter||filter==="alle") return true;
  if(filter==="meine") return !!ich && z===String(ich).toLowerCase();
  if(filter==="offen") return !z;
  return z===filter;
}

// Verlauf: wer hat wann was gemacht, plus eigene Notizen
function AkqVerlauf({bereich,dealId,organisation,dealIds,deals,ich,team,neu}){
  const [rows,setRows]=useState(null);
  const [txt,setTxt]=useState("");
  const idsKey=(dealIds||[]).join(",");
  const laden=()=>{
    let q=supabase.from("akquise_log").select("*").eq("bereich",bereich).order("created_at",{ascending:false}).limit(60); q=dealId?q.eq("deal_id",dealId):q.eq("organisation",organisation);
    const zusatz=(!dealId&&dealIds&&dealIds.length)?supabase.from("akquise_log").select("*").eq("bereich","wohnung").in("deal_id",dealIds).order("created_at",{ascending:false}).limit(60):Promise.resolve({data:[]});
    Promise.all([q,zusatz]).then(([a,b])=>{ const alle=[...(a.data||[]),...(b.data||[])]; alle.sort((x,y)=>String(y.created_at).localeCompare(String(x.created_at))); setRows(alle.slice(0,80)); }).catch(()=>setRows([]));
  };
  useEffect(()=>{ laden(); },[dealId,organisation,neu,idsKey]);
  const dealName=(id)=>{ const d=(deals||[]).find(x=>x.id===id); return d?((d.strasse||"Wohnung")+": "):""; };
  const add=()=>{ const t=txt.trim(); if(!t) return; akqLog({bereich,deal_id:dealId||null,organisation:organisation||null,typ:"notiz",text:t,von:ich||null}).then(()=>{ setTxt(""); laden(); }); };
  const ICON={notiz:<Ico n="edit" s={13}/>,mail:<NavIcon n="kuendigungen"/>,phase:"→",zustaendig:<NavIcon n="mieter"/>,antwort:<Ico n="chat" s={13}/>,schritt:"→"};
  return (
    <div style={{marginTop:16,borderTop:"1px solid var(--line)",paddingTop:12}}>
      <div style={{fontSize:12,color:"var(--muted)",marginBottom:8,fontWeight:600}}>Verlauf</div>
      <div style={{display:"flex",gap:6,marginBottom:8}}>
        <input value={txt} onChange={e=>setTxt(e.target.value)} onKeyDown={e=>{ if(e.key==="Enter") add(); }} placeholder="Notiz hinzufügen, z.B. Telefonat mit …" style={{flex:1,border:"1px solid var(--line)",borderRadius:8,padding:"7px 9px",fontSize:12.5,fontFamily:"'Manrope',sans-serif",background:"var(--surface)",color:"var(--ink)"}}/>
        <button onClick={add} style={{background:"var(--ink)",color:"var(--surface)",border:"1px solid var(--ink)",borderRadius:8,padding:"6px 12px",fontSize:12,cursor:"pointer",fontFamily:"'Manrope',sans-serif"}}>Hinzufügen</button>
      </div>
      {rows===null&&<div style={{fontSize:12,color:"#8a8174"}}>Lädt …</div>}
      {rows&&rows.length===0&&<div style={{fontSize:12,color:"#8a8174"}}>Noch keine Einträge.</div>}
      {rows&&rows.map(r=>(
        <div key={r.id} style={{display:"flex",gap:8,padding:"5px 0",borderBottom:"1px solid #f0ebe1",fontSize:12.5,alignItems:"baseline"}}>
          <span style={{flexShrink:0,width:16,textAlign:"center"}}>{ICON[r.typ]||"•"}</span>
          <span style={{flex:1,color:"var(--ink)",lineHeight:1.45}}>{!dealId&&r.bereich==="wohnung"?dealName(r.deal_id):""}{r.text}</span>
          <span style={{flexShrink:0,fontSize:10.5,color:"#a0968a",whiteSpace:"nowrap"}}>{r.von&&r.von!=="system"?akqName(team,r.von)+" · ":""}{akqDatum(r.created_at)}</span>
        </div>
      ))}
    </div>
  );
}


// Vorschau vor dem Senden: zeigt die Mail genau so, wie sie rausgeht (mit Signatur und Anhang)
// Wurde diese Firma in den letzten 14 Tagen schon angeschrieben (von irgendwem im Team)?
function useAkqKuerzlichAngeschrieben(firma,aus){
  const [treffer,setTreffer]=useState(null);
  useEffect(()=>{
    if(aus||!firma){ setTreffer([]); return; }
    const n=akqFirmaNorm(firma); const seit=new Date(Date.now()-14*86400000).toISOString();
    supabase.from("pipeline").select("id,agency_name,strasse").then(({data})=>{
      const deals=(data||[]).filter(d=>d.agency_name&&(d.agency_name.toLowerCase().trim()===firma.toLowerCase().trim()||(n&&akqFirmaNorm(d.agency_name)===n)));
      const ids=deals.map(d=>d.id);
      const q1=supabase.from("akquise_log").select("*").eq("bereich","partner").eq("typ","mail").eq("organisation",firma).gte("created_at",seit);
      const q2=ids.length?supabase.from("akquise_log").select("*").eq("bereich","wohnung").eq("typ","mail").in("deal_id",ids).gte("created_at",seit):Promise.resolve({data:[]});
      const q3=supabase.from("scheduled_mails").select("id,deal_id,organisation,send_at,subject,absender,to_addr").eq("status","pending");
      Promise.all([q1,q2,q3]).then(([a,b,c])=>{
        const geplant=(c.data||[]).filter(m=>m.organisation===firma||(m.deal_id&&ids.includes(m.deal_id))).map(m=>({id:"s"+m.id,created_at:m.send_at,text:"Geplant: "+(m.subject||"")+" an "+(m.to_addr||""),von:m.absender,geplant:true}));
        const alle=[...(a.data||[]),...(b.data||[]).map(r=>{ const d=deals.find(x=>x.id===r.deal_id); return {...r,text:(d&&d.strasse?d.strasse+": ":"")+r.text}; }),...geplant];
        alle.sort((x,y)=>String(y.created_at).localeCompare(String(x.created_at)));
        setTreffer(alle);
      }).catch(()=>setTreffer([]));
    }).catch(()=>setTreffer([]));
  },[firma,aus]);
  return treffer;
}

function AkqMailVorschau({absender,an,betreff,html,anhang,geplant,nachfass,antwort,meldung,onZurueck,onSenden,firma,team}){
  const kuerzlich=useAkqKuerzlichAngeschrieben(firma,antwort);
  const [bestaetigt,setBestaetigt]=useState(false);
  const warnung=!!(kuerzlich&&kuerzlich.length);
  const sperre=warnung&&!bestaetigt;
  const zeile=(l,v)=>(<div style={{display:"flex",gap:8,fontSize:12.5,padding:"2px 0"}}><span style={{width:62,flexShrink:0,color:"var(--muted)"}}>{l}</span><span style={{color:"var(--ink)",wordBreak:"break-all"}}>{v}</span></div>);
  return (
    <div style={{marginTop:12,border:"2px solid var(--ink)",borderRadius:10,padding:12,background:"#fff"}}>
      <div style={{fontSize:12,fontWeight:700,color:"var(--ink)",marginBottom:8}}>Vorschau: so wird die Mail gesendet</div>
      {zeile("Von",absender)}{zeile("An",an||"(fehlt)")}{zeile("Betreff",betreff||"(kein Betreff)")}
      {antwort&&zeile("Art","↩ Antwort im bestehenden Mailverlauf, die bisherige Mail wird darunter zitiert")}
      {anhang&&zeile("Anhang","D&T Homes Pitch.pdf")}
      {geplant&&zeile("Versand",new Date(geplant).toLocaleString("de-CH",{weekday:"short",day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"}))}
      {nachfass&&zeile("Nachfass","nach 7 Tagen, falls keine Antwort kommt")}
      {warnung&&(<div style={{marginTop:8,background:"#fbf0df",border:"1px solid #e6cfa0",borderRadius:8,padding:"8px 10px",fontSize:12,color:"#8a5a1d"}}>
        <div style={{fontWeight:700,marginBottom:4}}>{firma} wurde in den letzten 14 Tagen schon angeschrieben</div>
        {kuerzlich.slice(0,5).map(r=>(<div key={r.id} style={{padding:"1px 0"}}>{akqDatum(r.created_at)} · {r.von&&r.von!=="system"?akqName(team,r.von)+": ":""}{r.text}</div>))}
        <label style={{display:"flex",alignItems:"center",gap:6,marginTop:6,cursor:"pointer",color:"var(--ink)"}}><input type="checkbox" checked={bestaetigt} onChange={e=>setBestaetigt(e.target.checked)}/> Ich habe das geprüft und will trotzdem senden</label>
      </div>)}
      <iframe title="vorschau" srcDoc={'<div style="padding:10px">'+html+'</div>'} sandbox="" style={{width:"100%",height:380,border:"1px solid var(--line)",borderRadius:8,marginTop:8,background:"#fff"}}/>
      <div style={{display:"flex",gap:8,alignItems:"center",marginTop:10}}>
        {meldung&&<span style={{fontSize:11.5,color:meldung==="Gesendet"?"#3a5230":"#a4442e"}}>{meldung}</span>}
        <button onClick={onZurueck} style={{marginLeft:"auto",background:"none",border:"1px solid var(--line)",borderRadius:8,padding:"6px 12px",fontSize:12,color:"var(--muted)",cursor:"pointer",fontFamily:"'Manrope',sans-serif"}}>Zurück bearbeiten</button>
        <button onClick={onSenden} disabled={!an||sperre||kuerzlich===null} style={{background:"var(--ink)",color:"var(--surface)",border:"1px solid var(--ink)",borderRadius:8,padding:"6px 14px",fontSize:12,cursor:(an&&!sperre)?"pointer":"default",opacity:(an&&!sperre&&kuerzlich!==null)?1:0.5,fontFamily:"'Manrope',sans-serif"}}>{geplant?"Jetzt planen":"Jetzt senden"}</button>
      </div>
    </div>
  );
}


// ── Zeitachse: Mails als Blasen (nur der neue Text, Zitat/Verlauf abgeschnitten) und Ereignisse dazwischen ──
function akqMailText(html,preview){
  try{
    if(!html) return String(preview||"");
    const doc=new DOMParser().parseFromString(String(html),"text/html");
    doc.querySelectorAll("style,script,head,title").forEach(n=>n.remove());
    const cut=doc.querySelector("#divRplyFwdMsg,#appendonsend,.gmail_quote,blockquote,#mail-editor-reference-message-container,#x_divRplyFwdMsg");
    if(cut){ let n=cut; while(n){ const nx=n.nextSibling; n.remove(); n=nx; } }
    doc.querySelectorAll("br").forEach(b=>b.replaceWith("\n"));
    doc.querySelectorAll("p,div,li,tr,h1,h2,h3").forEach(b=>b.append("\n"));
    let t=(doc.body&&doc.body.textContent)||"";
    const zeilen=t.replace(/\r/g,"").split("\n");
    const stopp=zeilen.findIndex(z=>/^\s*(_{6,}|-{3,}\s*Original|Von:\s|From:\s|Gesendet:\s|Sent:\s|Am .{5,80} schrieb|On .{5,80} wrote)/i.test(z));
    t=(stopp>0?zeilen.slice(0,stopp):zeilen).join("\n");
    return t.replace(/ /g," ").replace(/[ \t]+\n/g,"\n").replace(/\n{3,}/g,"\n\n").trim()||String(preview||"");
  }catch(_){ return String(preview||""); }
}
function AkqMailBlase({m,team,onAntworten}){
  const [offen,setOffen]=useState(false);
  const [ganz,setGanz]=useState(false);
  const raus=m.direction==="gesendet";
  const text=akqMailText(m.body,m.preview);
  const lang=text.length>520;
  const wer=raus?(m.fromName||"D&T"):(m.fromName||m.from||"Kontakt");
  return (
    <div style={{display:"flex",justifyContent:raus?"flex-end":"flex-start"}}>
      <div style={{maxWidth:"88%",minWidth:0,background:raus?"#efe8da":"#fff",border:"1px solid "+(raus?"#e2d7c2":"var(--line)"),borderRadius:raus?"14px 14px 4px 14px":"14px 14px 14px 4px",padding:"9px 12px"}}>
        <div style={{display:"flex",gap:8,alignItems:"baseline",fontSize:11,color:"var(--muted)",marginBottom:4}}>
          <b style={{color:"var(--ink)",fontWeight:600}}>{wer}</b><span>{akqDatum(m.date)}</span>
        </div>
        <div style={{fontSize:11.5,color:"var(--muted)",marginBottom:4,fontWeight:600}}>{m.subject}</div>
        <div style={{fontSize:13,color:"var(--ink)",whiteSpace:"pre-wrap",lineHeight:1.5,wordBreak:"break-word"}}>{lang&&!offen?text.slice(0,520).trimEnd()+" …":text}</div>
        <div style={{display:"flex",gap:10,marginTop:6,fontSize:11.5,flexWrap:"wrap"}}>
          {lang&&<a onClick={()=>setOffen(!offen)} style={{cursor:"pointer",color:"#3a5230"}}>{offen?"weniger":"mehr anzeigen"}</a>}
          {m.body&&<a onClick={()=>setGanz(!ganz)} style={{cursor:"pointer",color:"var(--muted)"}}>{ganz?"Original schliessen":"Original mit Zitat"}</a>}
          {!raus&&m.id&&onAntworten&&<a onClick={()=>onAntworten(m)} style={{cursor:"pointer",color:"var(--ink)",fontWeight:600,marginLeft:"auto"}}>↩ Antworten</a>}
        </div>
        {ganz&&<iframe title="mail" srcDoc={m.body} sandbox="" style={{width:"100%",height:320,border:"1px solid var(--line)",borderRadius:8,marginTop:6,background:"#fff"}}/>}
      </div>
    </div>
  );
}
function AkqZeitachse({thread,bereich,dealId,organisation,dealIds,deals,ich,team,neu,onAntworten,leerText}){
  const [logs,setLogs]=useState(null);
  const [txt,setTxt]=useState("");
  const [tick,setTick]=useState(0);
  const idsKey=(dealIds||[]).join(",");
  useEffect(()=>{
    let q=supabase.from("akquise_log").select("*").eq("bereich",bereich).order("created_at",{ascending:false}).limit(80); q=dealId?q.eq("deal_id",dealId):q.eq("organisation",organisation);
    const zusatz=(!dealId&&dealIds&&dealIds.length)?supabase.from("akquise_log").select("*").eq("bereich","wohnung").in("deal_id",dealIds).order("created_at",{ascending:false}).limit(80):Promise.resolve({data:[]});
    Promise.all([q,zusatz]).then(([a,b])=>setLogs([...(a.data||[]),...(b.data||[])])).catch(()=>setLogs([]));
  },[dealId,organisation,neu,idsKey,tick]);
  const add=()=>{ const t=txt.trim(); if(!t) return; akqLog({bereich,deal_id:dealId||null,organisation:dealId?null:(organisation||null),typ:"notiz",text:t,von:ich||null}).then(()=>{ setTxt(""); setTick(x=>x+1); }); };
  const mails=(thread&&thread.messages)||[];
  const hatMails=mails.length>0;
  const dealName=(id)=>{ const d=(deals||[]).find(x=>x.id===id); return d?((d.strasse||"Wohnung")+": "):""; };
  const eintraege=[
    ...mails.map(m=>({art:"mail",zeit:m.date,m})),
    ...((logs||[]).filter(r=>!(hatMails&&r.typ==="mail"&&!/geplant|Nachfass/i.test(r.text||""))).map(r=>({art:"log",zeit:r.created_at,r}))),
  ].sort((a,b)=>String(b.zeit||"").localeCompare(String(a.zeit||"")));
  const ICON={notiz:<Ico n="edit" s={13}/>,mail:<NavIcon n="kuendigungen"/>,phase:"→",zustaendig:<NavIcon n="mieter"/>,antwort:<Ico n="chat" s={13}/>,schritt:"→"};
  return (
    <div>
      <div style={{display:"flex",gap:6,marginBottom:12}}>
        <input value={txt} onChange={e=>setTxt(e.target.value)} onKeyDown={e=>{ if(e.key==="Enter") add(); }} placeholder="Notiz, z.B. Telefonat mit …" style={{flex:1,border:"1px solid var(--line)",borderRadius:8,padding:"8px 10px",fontFamily:"'Manrope',sans-serif",background:"var(--surface)",color:"var(--ink)"}}/>
        <button onClick={add} style={{background:"var(--surface)",color:"var(--ink)",border:"1px solid var(--line)",borderRadius:8,padding:"6px 12px",fontSize:12.5,cursor:"pointer",fontFamily:"'Manrope',sans-serif"}}>Notiz</button>
      </div>
      {thread&&thread.loading&&<div style={{fontSize:12,color:"#8a8174",marginBottom:8}}>Lädt Mails …</div>}
      {thread&&thread.error&&<div style={{fontSize:12,color:"#a4442e",marginBottom:8}}>Mails konnten nicht geladen werden.</div>}
      {logs!==null&&eintraege.length===0&&!(thread&&thread.loading)&&<div style={{fontSize:12.5,color:"#a0968a",padding:"18px 4px",textAlign:"center"}}>{leerText||"Noch keine Mails oder Einträge."}</div>}
      <div style={{display:"flex",flexDirection:"column",gap:10}}>
        {eintraege.map((e,i)=> e.art==="mail"
          ? <AkqMailBlase key={"m"+(e.m.id||i)} m={e.m} team={team} onAntworten={onAntworten}/>
          : <div key={"l"+e.r.id} style={{display:"flex",gap:6,justifyContent:"center",fontSize:11.5,color:"#9a9080",textAlign:"center",padding:"0 8px",lineHeight:1.4}}>
              <span>{ICON[e.r.typ]||"•"} {!dealId&&e.r.bereich==="wohnung"?dealName(e.r.deal_id):""}{e.r.text}<span style={{color:"#b9b0a2"}}> · {e.r.von&&e.r.von!=="system"?akqName(team,e.r.von)+", ":""}{akqDatum(e.r.created_at)}</span></span>
            </div>
        )}
      </div>
    </div>
  );
}
// Fenster für den Mail-Entwurf (auf dem Handy bildschirmfüllend)
function AkqMailFenster({titel,onClose,children}){
  return (
    <div className="ov-x" onClick={onClose} style={{position:"fixed",inset:0,display:"flex",alignItems:"flex-start",justifyContent:"center",padding:"24px 12px",zIndex:2100,overflow:"auto"}}>
      <div className="modal-x" onClick={e=>e.stopPropagation()} style={{maxWidth:640,width:"100%",padding:"18px 20px"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,marginBottom:10}}>
          <div style={{fontSize:16,fontWeight:600,color:"var(--ink)"}}>{titel}</div>
          <button onClick={onClose} style={{background:"none",border:"none",fontSize:22,color:"var(--muted)",cursor:"pointer",lineHeight:1}}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}
function AkqDetailTabs({tab,setTab,anzahl}){
  return <div className="seg voll" style={{margin:"14px 0 12px"}}><button className={tab==="verlauf"?"on":""} onClick={()=>setTab("verlauf")}>Verlauf{anzahl?<span style={{opacity:.55,marginLeft:5}}>{anzahl}</span>:null}</button><button className={tab==="details"?"on":""} onClick={()=>setTab("details")}>Details</button></div>;
}

// ── Partner-Pipeline: Verwaltungen und Eigentümer, die wir direkt anschreiben ──
function PartnerPipeline({benutzerMail,navTarget,navigateTo,istAdmin}){
  const STAGES=[["prospect","Neu"],["angeschrieben","Angeschrieben"],["gespraech","Im Gespräch"],["partner","Partner"],["kein_interesse","Kein Interesse"]];
  const LBL=Object.fromEntries(STAGES);
  const TYP={verwaltung:"Verwaltung",eigentuemer:"Eigentümer",partner:"Partner",andere:"Andere"};
  const TYPFARBE={verwaltung:["#eef1f6","#3a4a63"],eigentuemer:["#e8efde","#3a5230"],andere:["#f2ecdb","#7c6a4e"],partner:["#f2ecdb","#7c6a4e"]};
  const TypTag=({typ})=>{ const t=typ||"verwaltung"; const f=TYPFARBE[t]||TYPFARBE.andere; return <span style={{background:f[0],color:f[1],fontSize:10,padding:"1px 7px",borderRadius:8,fontWeight:600,marginRight:2}}>{TYP[t]||t}</span>; };
  const ich=String(benutzerMail||"").toLowerCase();
  const team=useAkquiseTeam();
  const [orgs,setOrgs]=useState([]);
  const [ks,setKs]=useState([]);
  const [deals,setDeals]=useState([]);
  const [scheduled,setScheduled]=useState([]);
  const [loading,setLoading]=useState(true);
  const [q,setQ]=useState("");
  const [typF,setTypF]=useState("alle");
  const [wer,setWer]=useState("alle");
  const [nurAntwort,setNurAntwort]=useState(false);
  const [selName,setSelName]=useState(null);
  const [neu,setNeu]=useState(null);
  const [compose,setCompose]=useState(null);
  const [sendMsg,setSendMsg]=useState("");
  const [thread,setThread]=useState(null);
  const [openMsg,setOpenMsg]=useState(null);
  const [logTick,setLogTick]=useState(0);
  const laden=()=>{
    supabase.from("org_status").select("*").then(({data})=>{ setOrgs(data||[]); setLoading(false); }).catch(()=>setLoading(false));
    supabase.from("kontakte").select("id,name,email,phone,rolle,organisation,kontaktiert_am,letzte_antwort_am,anrede").then(({data})=>setKs(data||[])).catch(()=>{});
    supabase.from("pipeline").select("id,agency_name,stage,strasse,ort,zimmer,preis,befristet,zustaendig").then(({data})=>setDeals(data||[])).catch(()=>{});
    supabase.from("scheduled_mails").select("id,organisation,send_at,subject,is_followup,status").eq("status","pending").not("organisation","is",null).then(({data})=>setScheduled(data||[])).catch(()=>{});
  };
  useEffect(()=>{ laden(); const ch=supabase.channel("partner_pipeline").on("postgres_changes",{event:"*",schema:"public",table:"org_status"},laden).subscribe(); return ()=>{supabase.removeChannel(ch);}; },[]);
  const sel=selName?orgs.find(o=>o.organisation===selName)||null:null;
  useEffect(()=>{ if(navTarget&&navTarget.type==="partnerpipeline"&&navTarget.id&&orgs.length){ const t=String(navTarget.id).toLowerCase().trim(); const f=orgs.find(x=>x.organisation.toLowerCase().trim()===t)||orgs.find(x=>akqFirmaNorm(x.organisation)===akqFirmaNorm(t)); if(f) setSelName(f.organisation); } },[navTarget,orgs.length]);
  const [wohnungen,setWohnungen]=useState([]);
  useEffect(()=>{ setWohnungen([]); if(selName) supabase.rpc("org_wohnungen",{p_org:selName}).then(({data})=>setWohnungen(data||[])).catch(()=>{}); },[selName]);
  const kontakteVon=(org)=>ks.filter(k=>(k.organisation||"").toLowerCase()===String(org||"").toLowerCase());
  const empfaengerVon=(o)=>{ const list=kontakteVon(o.organisation).filter(k=>k.email); if(o.email&&!list.some(k=>(k.email||"").toLowerCase()===o.email.toLowerCase())) list.push({id:"firma",name:"",email:o.email,rolle:"Firmen-Adresse"}); return list; };
  const dealsVon=(org)=>deals.filter(d=>(d.agency_name||"").toLowerCase()===String(org||"").toLowerCase());
  const heute=()=>new Date().toISOString().slice(0,10);
  const patch=(org,f,log)=>{ const upd={...f,updated_at:new Date().toISOString()}; setOrgs(os=>os.map(o=>o.organisation===org?{...o,...upd}:o)); return supabase.from("org_status").update(upd).eq("organisation",org).then(({error})=>{ if(error){ toast("Speichern fehlgeschlagen","error"); laden(); return; } if(log){ akqLog({bereich:"partner",organisation:org,von:ich||null,...log}).then(()=>setLogTick(t=>t+1)); } }); };
  const setStage=(o,v)=>{ if(o.status===v) return; const f={status:v}; if(v==="angeschrieben"&&!o.kontaktiert_am) f.kontaktiert_am=heute(); if(!o.zustaendig&&ich) f.zustaendig=ich; patch(o.organisation,f,{typ:"phase",text:"Phase: "+(LBL[o.status]||"Neu")+" → "+LBL[v]}); };
  const setZust=(o,v)=>patch(o.organisation,{zustaendig:v||null},{typ:"zustaendig",text:v?("Zuständig: "+akqName(team,v)):"Zuständigkeit entfernt"});
  const _q=q.toLowerCase().trim();
  const sichtbar=orgs.filter(o=>{
    if(typF!=="alle"&&(o.typ||"verwaltung")!==typF) return false;
    if(!akqPasstPerson(wer,o.zustaendig,ich)) return false;
    if(nurAntwort&&!o.reply_pending) return false;
    if(!_q) return true;
    const persons=kontakteVon(o.organisation).map(k=>(k.name||"")+" "+(k.email||"")).join(" ");
    return (o.organisation+" "+(o.email||"")+" "+(o.notizen||"")+" "+persons).toLowerCase().includes(_q);
  });
  const fmtD=(d)=>d?String(d).slice(0,10).split("-").reverse().join("."):"";
  const dTage=(iso)=>iso?Math.floor((Date.now()-new Date(iso).getTime())/86400000):null;
  const vorname=(k)=>{ const n=String((k&&k.name)||"").trim(); return n.split(/\s+/)[0]||""; };
  const tplKalt=(k,typ)=>{ const n=vorname(k); if(typ==="eigentuemer") return [n?("Guten Tag "+n+","):"Guten Tag,","","Ich hoffe, es geht dir gut und das direkte Du ist für dich in Ordnung. 🙂","","Mit D&T Homes sind wir auf die Zwischennutzung von Wohnliegenschaften spezialisiert, in Zürich und darüber hinaus. Steht eine Liegenschaft vor einer Sanierung, einem Ersatzneubau oder einem Verkauf, werden Wohnungen nach dem Auszug der bisherigen Mieter oft nicht mehr neu vermietet und stehen bis zum Baustart leer.","","Genau hier setzen wir an: Wir mieten diese Wohnungen befristet bis zum Projektstart an, einzeln oder die ganze Liegenschaft. Je nach Objekt finden wir das passende Konzept, von möblierten WG-Zimmern für Studierende und Young Professionals bis zu ganzen Wohnungen für Familien, Paare oder Expats. Den gesamten Aufwand, von der Vermarktung über die Betreuung der Bewohner bis zur Rückgabe, übernehmen wir.","","Für euch heisst das: Mieteinnahmen statt Leerstand, ein einziger Vertragspartner und eine belebte, gepflegte Liegenschaft bis zum Schluss. Die Verträge sind fest auf euren Projektstart befristet, und wir geben die Wohnungen termingerecht geräumt und sauber zurück.","","Habt ihr aktuell oder in den nächsten Jahren Wohnliegenschaften, die vor einer Sanierung oder einem Neubau stehen? Gerne stelle ich euch unser Modell in einem kurzen Gespräch vor.","","Im Anhang findest du unser kurzes Pitch-Deck mit den wichtigsten Informationen.","","Ich freue mich auf deine Rückmeldung!"].join("\n"); return [n?("Guten Tag "+n+","):"Guten Tag,","","Ich hoffe, es geht dir gut und das direkte Du ist für dich in Ordnung. 🙂","","Mit D&T Homes mieten wir in Zürich und darüber hinaus Wohnungen zu marktüblichen Konditionen an, befristet wie unbefristet. Je nach Objekt finden wir das passende Konzept, von möblierten WG-Zimmern für Studierende und Young Professionals bis zu ganzen Wohnungen für Familien, Paare oder Expats. Besonders gut passen wir bei Zwischennutzungen, zum Beispiel vor einer Sanierung oder einem Neubau.","","Für euch bedeutet das: ein Ansprechpartner, auch für mehrere Objekte, planbare Mieteinnahmen ohne Leerstand und kein Aufwand, Inserate, Besichtigungen und Betreuung der Bewohner übernehmen wir vollständig.","","Vor allem habt ihr die Sicherheit, dass euer Projekt wie geplant starten kann: Wir geben die Wohnungen termingerecht zum Vertragsende geräumt und sauber zurück.","","Habt ihr aktuell oder in nächster Zeit Wohnungen oder Liegenschaften, bei denen eine Zusammenarbeit für euch interessant wäre? Gerne stelle ich euch unser Modell auch in einem kurzen Gespräch vor.","","Im Anhang findest du unser kurzes Pitch-Deck mit den wichtigsten Informationen.","","Ich freue mich auf deine Rückmeldung!"].join("\n"); };
  const tplNachfass=(k)=>{ const n=vorname(k); return [n?("Guten Tag "+n+","):"Guten Tag,","","ich wollte kurz nachfragen, ob meine Nachricht bei dir angekommen ist. Gerne stelle ich euch unser Modell auch in einem kurzen Gespräch vor.","","Ich freue mich auf deine Rückmeldung!"].join("\n"); };
  const tplWarm=(k)=>{ const n=vorname(k); return [n?("Hoi "+n+","):"Hallo,","","Ich hoffe, es geht dir gut! 🙂","","Ich wollte mich kurz melden: Habt ihr aktuell oder demnächst Wohnungen, die frei werden oder befristet vermietet werden? Wir hätten weiterhin grosses Interesse, weitere Objekte von euch anzumieten.","","Lass mich gerne wissen, falls etwas passt.","","Danke dir!"].join("\n"); };
  // Wohnungen aus der Wohnungs-Pipeline dieser Verwaltung im Mail erwaehnen ("wir haben diese Wohnung(en) gesehen")
  const wohnungTxt=(d)=>{ const z=d.zimmer?(String(d.zimmer).replace(/\.0$/,"")+"-Zimmer-Wohnung"):"Wohnung"; return `${z} an der ${d.strasse||"?"}${d.ort?", "+d.ort:""}${d.befristet?" (befristet)":""}`; };
  const ZAHL=["null","eine","zwei","drei","vier","fünf","sechs","sieben","acht","neun","zehn"];
  const wohnungsBlock=(liste,warm)=>{ if(!liste.length) return ""; const vor=warm?"Ich wollte mich kurz melden: ":""; if(liste.length===1) return `${vor}Uns ist aufgefallen, dass ihr aktuell die ${wohnungTxt(liste[0])} ausgeschrieben habt. Diese würden wir gerne direkt übernehmen.`; return [`${vor}Uns sind aktuell ${ZAHL[liste.length]||liste.length} Wohnungen von euch aufgefallen, die wir gerne direkt übernehmen würden:`,...liste.map(d=>"• "+wohnungTxt(d))].join("\n"); };
  // Mit erwaehnten Wohnungen wird die allgemeine Frage zu "darueber hinaus weitere"
  const FRAGE={kalt:["Habt ihr aktuell oder in nächster Zeit Wohnungen","Habt ihr darüber hinaus weitere Wohnungen"],warm:["Ich wollte mich kurz melden: Habt ihr aktuell oder demnächst Wohnungen","Habt ihr darüber hinaus weitere Wohnungen"]};
  const mitWohnungen=(c,ids)=>{ let body=String(c.body||""); const warm=c.tpl==="warm"; const fr=warm?FRAGE.warm:FRAGE.kalt;
    if(c._wblock && body.includes(c._wblock)){ body=body.replace("\n\n"+c._wblock,"").replace(c._wblock+"\n\n","").replace(c._wblock,""); body=body.replace(fr[1],fr[0]); }
    const liste=dealsVon(c.org).filter(d=>ids.includes(d.id)); const blk=wohnungsBlock(liste,warm);
    if(blk){ body=body.replace(fr[0],fr[1]); const anker=["\n\nHabt ihr","\n\nIch freue mich","\n\nLass mich"].find(a=>body.includes(a)); body=anker?body.replace(anker,"\n\n"+blk+anker):body.replace(/\s*$/,"")+"\n\n"+blk; }
    return {...c,body,wohnungen:ids,_wblock:blk}; };
  const openCompose=(o,k)=>{ const emp=empfaengerVon(o); const kk=k||emp[0]||null; const warm=o.status==="partner"; setSendMsg(""); const sie=!!(kk&&kk.anrede==="sie"); const b0=warm?tplWarm(kk):tplKalt(kk,o.typ); setCompose({org:o.organisation,kontakt:kk,to:(kk&&kk.email)||"",subject:warm?"Freie Wohnungen":"Zusammenarbeit mit D&T Homes",tpl:warm?"warm":"kalt",sie,_duBody:b0,body:sie?akqZuSie(b0):b0,attach:!warm,catchup:!warm,schedAt:""}); };
  const setSie=(sie)=>setCompose(c=>{ if(!c||!!c.sie===sie) return c; return sie?{...c,sie:true,_duBody:c.body,body:akqZuSie(c.body)}:{...c,sie:false,body:c._duBody||c.body}; });
  const setTpl=(tpl)=>setCompose(c=>{ if(!c) return c; const c0=mitWohnungen({...c,sie:false,_wblock:"",tpl,body:tpl==="warm"?tplWarm(c.kontakt):tpl==="nachfass"?tplNachfass(c.kontakt):tplKalt(c.kontakt,(orgs.find(x=>x.organisation===c.org)||{}).typ),attach:tpl==="kalt",catchup:tpl==="kalt",subject:tpl==="warm"?"Freie Wohnungen":tpl==="nachfass"?("AW: "+(c.subject||"Zusammenarbeit mit D&T Homes").replace(/^AW:\s*/,"")):"Zusammenarbeit mit D&T Homes"},c.wohnungen||[]); return c.sie?{...c0,sie:true,_duBody:c0.body,body:akqZuSie(c0.body)}:c0; });
  const absMail=akqAbsender(ich), absName=akqAbsenderName(team,ich);
  const nachfassPlanen=(c,baseMs)=>{ const txt=c.sie?akqZuSie(tplNachfass(c.kontakt)):tplNachfass(c.kontakt); const gs=new Date(baseMs).toLocaleString("de-CH",{weekday:"long",day:"2-digit",month:"long",year:"numeric",hour:"2-digit",minute:"2-digit"}); const html=akqMailHtml(txt,absName,c.sie)+'<div style="font-family:Aptos,Calibri,sans-serif;font-size:11pt;color:#000000;border-top:1px solid #ccc;padding-top:10px;margin-top:14px"><b>Von:</b> '+akqEsc(absName)+' &lt;'+akqEsc(absMail)+'&gt;<br><b>Gesendet:</b> '+gs+'<br><b>An:</b> '+akqEsc(c.to)+'<br><b>Betreff:</b> '+akqEsc(c.subject)+'</div>'+akqMailHtml(c.body,absName,c.sie); return supabase.from("scheduled_mails").insert({organisation:c.org,to_addr:c.to,subject:"AW: "+c.subject,body:txt,html,attachments:null,send_at:new Date(baseMs+7*86400000).toISOString(),status:"pending",is_followup:true,reply_check_after:new Date(baseMs).toISOString(),absender:absMail}); };
  // Pro Person festhalten, wann wir sie angeschrieben haben (mehrere Personen pro Firma moeglich)
  const kontaktMarkieren=(email,geplant)=>{ const em=String(email||"").trim().toLowerCase(); if(!em||geplant) return; const d=heute(); setKs(xs=>xs.map(k=>(k.email||"").toLowerCase()===em&&!k.kontaktiert_am?{...k,kontaktiert_am:d}:k)); supabase.from("kontakte").update({kontaktiert_am:d}).ilike("email",em).is("kontaktiert_am",null).then(()=>{}); };
  const nachSenden=(c,geplant)=>{ kontaktMarkieren(c.to,geplant); const o=orgs.find(x=>x.organisation===c.org)||{}; const f={reply_pending:false}; if(!geplant&&(o.status==="prospect"||!o.status)){ f.status="angeschrieben"; f.kontaktiert_am=heute(); } if(!o.zustaendig&&ich) f.zustaendig=ich; patch(c.org,f,null); };
  const doSend=()=>{ const c=compose; if(!c) return; if(!c.to){ setSendMsg("Bitte Empfänger angeben"); return; } akqAnredeSpeichern(c.to,!!c.sie); setKs(xs=>xs.map(k=>(k.email||"").toLowerCase()===String(c.to).trim().toLowerCase()?{...k,anrede:c.sie?"sie":"du"}:k)); const html=akqMailHtml(c.body,absName,c.sie); const att=c.attach?[{name:"D&T Homes Pitch.pdf",url:"https://admin.dthomes.ch/DT_Homes_Pitch.pdf",contentType:"application/pdf"}]:null;
    if(c.schedAt){ const when=new Date(c.schedAt); if(isNaN(when.getTime())||when<=new Date()){ setSendMsg("Sendezeit muss in der Zukunft liegen"); return; } setSendMsg("plane …"); supabase.from("scheduled_mails").insert({organisation:c.org,to_addr:c.to,subject:c.subject,body:c.body,html,attachments:att,send_at:when.toISOString(),status:"pending",absender:absMail}).then(({error})=>{ if(error){ setSendMsg("Planen fehlgeschlagen: "+error.message); return; } if(c.catchup) nachfassPlanen(c,when.getTime()); akqLog({bereich:"partner",organisation:c.org,typ:"mail",text:"Mail geplant für "+when.toLocaleString("de-CH",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})+" an "+c.to+": "+c.subject,von:ich||null}).then(()=>setLogTick(t=>t+1)); nachSenden(c,true); setCompose(null); laden(); }); return; }
    setSendMsg("sende …"); const payload={to:c.to,subject:c.subject,body:c.body,html}; if(att) payload.attachments=att; if(c.replyTo){ payload.replyTo=c.replyTo; payload.postfach=c.postfach; }
    supabase.functions.invoke("outlook-send",{body:payload}).then(({data,error})=>{ if(error||!data||data.error){ setSendMsg((data&&data.error==="not_configured")?"Outlook noch nicht verbunden":"Senden fehlgeschlagen"); return; } akqLog({bereich:"partner",organisation:c.org,typ:"mail",text:"Mail gesendet an "+c.to+": "+c.subject+(data.absender&&data.absender!==ich?" (über "+data.absender+")":"")+((c.wohnungen||[]).length?" · erwähnte Wohnungen: "+dealsVon(c.org).filter(d=>(c.wohnungen||[]).includes(d.id)).map(d=>d.strasse).join(", "):""),von:ich||null}).then(()=>setLogTick(t=>t+1)); if(c.catchup) nachfassPlanen(c,Date.now()).then(()=>laden()); nachSenden(c,false); setCompose(null); if(sel) ladeAlleThreads(sel); }).catch(()=>setSendMsg("Senden fehlgeschlagen")); };
  const [drafting,setDrafting]=useState(false);
  const [detTab,setDetTab]=useState("verlauf");
  const ladeAlleThreads=(o)=>{ const mails=Array.from(new Set(empfaengerVon(o).map(k=>(k.email||"").toLowerCase()).filter(Boolean))); if(!mails.length){ setThread({messages:[]}); return; } setThread({loading:true}); Promise.all(mails.map(em=>supabase.functions.invoke("outlook-thread",{body:{email:em,postfach:o.zustaendig||undefined}}).then(({data})=>data||{}).catch(()=>({})))).then(res=>{ const seen=new Set(); const all=[]; let pf; res.forEach(r=>{ if(r.postfach) pf=r.postfach; (r.messages||[]).forEach(m=>{ if(m.id&&seen.has(m.id)) return; seen.add(m.id); all.push(m); }); }); all.sort((a,b)=>String(b.date||"").localeCompare(String(a.date||""))); setThread({messages:all,postfach:pf}); }); };
  const antworten=(m)=>{ if(!sel) return; setSendMsg(""); const kk=kontakteVon(sel.organisation).find(k=>(k.email||"").toLowerCase()===(m.from||"").toLowerCase())||{name:m.fromName||"",email:m.from}; setCompose({org:sel.organisation,kontakt:kk,to:m.from||"",subject:/^(aw|re|wg|fw):/i.test(m.subject||"")?m.subject:"AW: "+(m.subject||""),tpl:"antwort",body:"",attach:false,catchup:false,schedAt:"",replyTo:m.id,postfach:(thread&&thread.postfach)||undefined,_bezug:m}); };
  const kiAntwort=()=>{ if(!compose||!compose.replyTo) return; setDrafting(true); setSendMsg(""); supabase.functions.invoke("draft-reply",{body:{organisation:compose.org,message_id:compose.replyTo,postfach:compose.postfach}}).then(({data,error})=>{ setDrafting(false); if(error||!data||data.error){ setSendMsg(data&&data.error==="not_configured"?"KI-Antwort nicht aktiv (API-Schlüssel fehlt)":"KI-Entwurf fehlgeschlagen"); return; } setCompose(c=>c?{...c,body:data.draft||""}:c); }).catch(()=>{ setDrafting(false); setSendMsg("KI-Entwurf fehlgeschlagen"); }); };
  const ladeThread=(email)=>{ setOpenMsg(null); if(!email){ setThread({messages:[]}); return; } setThread({loading:true,email}); const o=sel||{}; supabase.functions.invoke("outlook-thread",{body:{email,postfach:o.zustaendig||undefined}}).then(({data,error})=>setThread((error||!data||data.error)?{error:"x",email}:{messages:data.messages||[],email,postfach:data.postfach})).catch(()=>setThread({error:"x",email})); };
  useEffect(()=>{ setCompose(null); setThread(null); setDetTab("verlauf"); if(sel) ladeAlleThreads(sel); },[selName]);
  const neuSpeichern=()=>{ const n=neu; const name=(n.organisation||"").trim(); if(!name){ alert("Bitte Firmennamen angeben."); return; } if(orgs.some(o=>o.organisation.toLowerCase()===name.toLowerCase())){ alert("Diese Firma gibt es schon."); return; } const aehnlich=akqAehnlicheFirmen(name,orgs.map(o=>o.organisation)); if(aehnlich.length&&!confirm("Ähnliche Firma schon erfasst: "+aehnlich.join(", ")+".\n\nTrotzdem als neue Firma anlegen?")) return; if(n.kemail&&ks.some(k=>(k.email||"").toLowerCase()===n.kemail.trim().toLowerCase())){ const k=ks.find(k=>(k.email||"").toLowerCase()===n.kemail.trim().toLowerCase()); alert("Die E-Mail "+n.kemail+" gehört schon zu "+(k.name||"einem Kontakt")+(k.organisation?" bei "+k.organisation:"")+"."); return; } const row={organisation:name,typ:n.typ||"verwaltung",status:"prospect",email:n.email||null,telefon:n.telefon||null,website:n.website||null,zustaendig:ich||null,updated_at:new Date().toISOString()}; supabase.from("org_status").insert(row).then(({error})=>{ if(error){ toast("Speichern fehlgeschlagen","error"); return; } const fertig=()=>{ akqLog({bereich:"partner",organisation:name,typ:"phase",text:"Firma erfasst",von:ich||null}); setNeu(null); laden(); setSelName(name); }; if(n.kname||n.kemail){ supabase.from("kontakte").insert({name:n.kname||null,email:n.kemail?n.kemail.toLowerCase():null,organisation:name,org_type:n.typ||"verwaltung",rolle:n.krolle||null}).then(fertig); } else fertig(); }); };
  const kontaktNeu=(o)=>{ const name=prompt("Name der Ansprechperson:"); if(name===null) return; const email=prompt("E-Mail:"); if(email===null) return; if(!name.trim()&&!email.trim()) return; const dup=email.trim()&&ks.find(k=>(k.email||"").toLowerCase()===email.trim().toLowerCase()); if(dup){ alert("Die E-Mail gehört schon zu "+(dup.name||"einem Kontakt")+(dup.organisation?" bei "+dup.organisation:"")+"."); return; } supabase.from("kontakte").insert({name:name.trim()||null,email:email.trim().toLowerCase()||null,organisation:o.organisation,org_type:o.typ||"verwaltung"}).then(({error})=>{ if(error){ toast("Speichern fehlgeschlagen","error"); return; } akqLog({bereich:"partner",organisation:o.organisation,typ:"notiz",text:"Ansprechperson erfasst: "+(name.trim()||email.trim()),von:ich||null}).then(()=>setLogTick(t=>t+1)); laden(); }); };
  const inp={border:"1px solid var(--line)",borderRadius:8,padding:"7px 9px",fontSize:12.5,fontFamily:"'Manrope',sans-serif",background:"var(--surface)",color:"var(--ink)",width:"100%",boxSizing:"border-box"};
  const LBL2={fontSize:10,color:"var(--muted)",fontWeight:700,letterSpacing:"0.4px",textTransform:"uppercase",display:"block",marginBottom:3};
  const knopf={background:"var(--ink)",color:"var(--surface)",border:"1px solid var(--ink)",borderRadius:8,padding:"7px 14px",fontSize:12.5,cursor:"pointer",fontFamily:"'Manrope',sans-serif",whiteSpace:"nowrap"};
  const knopf2={background:"none",border:"1px solid var(--line)",borderRadius:8,padding:"6px 12px",fontSize:12,color:"var(--muted)",cursor:"pointer",fontFamily:"'Manrope',sans-serif"};
  const o=sel;
  return (
    <div style={{padding:"8px",maxWidth:1300}}>
      <div style={{marginBottom:16,display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:12,flexWrap:"wrap"}}>
        <div>
          <div style={{fontFamily:"Georgia,'Times New Roman',serif",fontSize:24,color:"var(--ink)"}}>Partner-Pipeline</div>
          <div style={{fontSize:13,color:"var(--muted)",marginTop:4}}>Verwaltungen und Eigentümer, die wir für eine Zusammenarbeit anschreiben.</div>
        </div>
        <button onClick={()=>setNeu({typ:"verwaltung"})} style={knopf}>+ Neue Firma</button>
      </div>
      <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap",marginBottom:14}}>
        <input value={q} onChange={e=>setQ(e.target.value)} placeholder="Suche: Firma, Person, E-Mail …" style={{...inp,flex:1,minWidth:"min(200px,100%)",width:"auto",padding:"8px 12px",fontSize:13}}/>
        <AkqPersonFilter team={team} value={wer} onChange={setWer} ich={ich}/>
        <div className="seg">{[["alle","Alle"],["verwaltung","Verwaltungen"],["eigentuemer","Eigentümer"]].map(([v,l])=>{ const n=v==="alle"?orgs.length:orgs.filter(x=>(x.typ||"verwaltung")===v).length; return <button key={v} className={typF===v?"on":""} onClick={()=>setTypF(v)}>{l}<span style={{opacity:.55,marginLeft:5}}>{n}</span></button>; })}</div>
        <div className="seg"><button className={!nurAntwort?"on":""} onClick={()=>setNurAntwort(false)}>Alle Firmen</button><button className={nurAntwort?"on":""} onClick={()=>setNurAntwort(true)}>Antwort offen</button></div>
      </div>
      {loading&&<div style={{padding:"30px 8px",color:"#8a8174",fontSize:13}}>Lädt …</div>}
      {!loading&&<AkqBoard phasen={STAGES.map(([id,label])=>({id,label,farbe:(AKQ_PHASEN[id]||[])[2]||"#999",ende:id==="kein_interesse"}))} items={[...sichtbar].sort((a,b)=>(b.reply_pending?1:0)-(a.reply_pending?1:0)||String(b.updated_at||"").localeCompare(String(a.updated_at||"")))} phaseVon={x=>x.status||"prospect"} leerText="Keine Firmen in dieser Phase" renderKarte={(x,g,gross)=>{ const si=STAGES.findIndex(z=>z[0]===g.id); const kz=kontakteVon(x.organisation).length; const dz=dealsVon(x.organisation).length; const idle=["angeschrieben","gespraech"].includes(g.id)?dTage(x.updated_at):null; const geplant=scheduled.some(s=>s.organisation===x.organisation); const wv=x.wiedervorlage; return (
        <AkqKarte key={x.organisation} gross={gross} farbe={g.farbe} onOpen={()=>setSelName(x.organisation)}
          titel={x.organisation}
          untertitel={kz?(()=>{ const kl=kontakteVon(x.organisation); const an=kl.filter(k=>k.kontaktiert_am).length; return kl.map(k=>k.name||k.email).filter(Boolean).slice(0,2).join(", ")+(kz>2?" +"+(kz-2):"")+(kz>1?" · "+an+"/"+kz+" angeschrieben":""); })():"Noch keine Ansprechperson"}
          schilder={[<AkqTypTag key="t" typ={x.typ}/>, x.kontaktiert_am?<AkqSchild key="k">{fmtD(x.kontaktiert_am)}</AkqSchild>:null]}
          hinweise={[x.reply_pending?<AkqHinweis key="r" farbe="#b5651d" fett>Antwort offen</AkqHinweis>:null, geplant?<AkqHinweis key="g">Mail geplant</AkqHinweis>:null, x.naechster_schritt?<AkqHinweis key="n">⏭ {x.naechster_schritt}</AkqHinweis>:null, idle!=null&&idle>=14&&!x.reply_pending?<AkqHinweis key="i">seit {idle} Tagen ruhig</AkqHinweis>:null]}
          zustaendig={x.zustaendig?<span style={{display:"flex",alignItems:"center",gap:5}}><AkqChip name={akqName(team,x.zustaendig)}/>{gross&&<span style={{fontSize:12,color:"var(--muted)"}}>{akqName(team,x.zustaendig)}</span>}</span>:<AkqChip leer/>}
          zurueck={si>0?{label:STAGES[si-1][1],onClick:()=>setStage(x,STAGES[si-1][0])}:null}
          weiter={si<STAGES.length-1?{label:STAGES[si+1][1],onClick:()=>setStage(x,STAGES[si+1][0])}:null}/>
      ); }}/>}

      {neu&&(
        <div className="ov-x" onClick={()=>setNeu(null)} style={{position:"fixed",inset:0,background:"rgba(26,24,20,.45)",display:"flex",alignItems:"center",justifyContent:"center",padding:16,zIndex:2000}}>
          <div className="modal-x" onClick={e=>e.stopPropagation()} style={{background:"var(--surface)",borderRadius:14,maxWidth:520,width:"100%",padding:20,display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
            <div style={{gridColumn:"1 / -1",fontFamily:"Georgia,'Times New Roman',serif",fontSize:19,color:"var(--ink)"}}>Neue Firma</div>
            <div style={{gridColumn:"1 / -1"}}><label style={LBL2}>Firma</label><input value={neu.organisation||""} onChange={e=>setNeu({...neu,organisation:e.target.value})} style={inp}/></div>
            <div><label style={LBL2}>Typ</label><select value={neu.typ} onChange={e=>setNeu({...neu,typ:e.target.value})} style={inp}><option value="verwaltung">Verwaltung</option><option value="eigentuemer">Eigentümer</option><option value="andere">Andere</option></select></div>
            <div><label style={LBL2}>Website</label><input value={neu.website||""} onChange={e=>setNeu({...neu,website:e.target.value})} style={inp}/></div>
            <div><label style={LBL2}>Firmen-E-Mail</label><input value={neu.email||""} onChange={e=>setNeu({...neu,email:e.target.value})} style={inp}/></div>
            <div><label style={LBL2}>Telefon</label><input value={neu.telefon||""} onChange={e=>setNeu({...neu,telefon:e.target.value})} style={inp}/></div>
            <div style={{gridColumn:"1 / -1",fontSize:11.5,color:"var(--muted)",marginTop:4}}>Ansprechperson (optional)</div>
            <div><label style={LBL2}>Name</label><input value={neu.kname||""} onChange={e=>setNeu({...neu,kname:e.target.value})} style={inp}/></div>
            <div><label style={LBL2}>E-Mail</label><input value={neu.kemail||""} onChange={e=>setNeu({...neu,kemail:e.target.value})} style={inp}/></div>
            <div style={{gridColumn:"1 / -1"}}><label style={LBL2}>Funktion</label><input value={neu.krolle||""} onChange={e=>setNeu({...neu,krolle:e.target.value})} placeholder="z.B. Leiterin Bewirtschaftung" style={inp}/></div>
            <div style={{gridColumn:"1 / -1",display:"flex",justifyContent:"flex-end",gap:8,marginTop:6}}>
              <button onClick={()=>setNeu(null)} style={knopf2}>Abbrechen</button>
              <button onClick={neuSpeichern} style={knopf}>Erfassen</button>
            </div>
          </div>
        </div>
      )}

      {o&&(
        <div className="ov-x" onClick={()=>setSelName(null)} style={{position:"fixed",inset:0,background:"rgba(40,36,30,0.45)",display:"flex",alignItems:"flex-start",justifyContent:"center",padding:"24px 12px",zIndex:1000,overflow:"auto"}}>
          <div className="modal-x" onClick={e=>e.stopPropagation()} style={{background:"var(--surface)",border:"1px solid var(--line)",borderRadius:14,maxWidth:600,width:"100%",padding:"20px",boxShadow:"0 12px 40px rgba(0,0,0,0.18)"}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:12}}>
              <div style={{minWidth:0}}>
                <div style={{fontFamily:"Georgia,'Times New Roman',serif",fontSize:19,color:"var(--ink)"}}>{o.organisation}</div>
                <div style={{fontSize:12.5,color:"var(--muted)",marginTop:4,display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}><select value={o.typ||"verwaltung"} onChange={e=>patch(o.organisation,{typ:e.target.value},{typ:"notiz",text:"Typ: "+TYP[e.target.value]})} style={{border:"1px solid var(--line)",borderRadius:8,padding:"3px 6px",fontSize:12,fontFamily:"'Manrope',sans-serif",background:(TYPFARBE[o.typ||"verwaltung"]||TYPFARBE.andere)[0],color:(TYPFARBE[o.typ||"verwaltung"]||TYPFARBE.andere)[1],fontWeight:600}}><option value="verwaltung">Verwaltung</option><option value="eigentuemer">Eigentümer</option><option value="andere">Andere</option></select>{o.website?<> · <a href={/^https?:/.test(o.website)?o.website:"https://"+o.website} target="_blank" rel="noreferrer" style={{color:"#3a5230"}}>Website ↗</a></>:null}{o.telefon?" · "+o.telefon:""}</div>
              </div>
              <button onClick={()=>setSelName(null)} style={{background:"none",border:"none",fontSize:22,color:"var(--muted)",cursor:"pointer",lineHeight:1}}>×</button>
            </div>
            <div style={{display:"flex",gap:2,margin:"14px 0 4px"}}>
              {STAGES.map(([sid,slbl],i)=>{ const idx=STAGES.findIndex(z=>z[0]===(o.status||"prospect")); const cur=i===idx; const passed=i<idx&&sid!=="kein_interesse"; const bg=cur?(sid==="partner"?"#3a5230":sid==="kein_interesse"?"#a4442e":"var(--ink)"):passed?"#d8cfbe":"#ece5d8"; return <button key={sid} onClick={()=>setStage(o,sid)} style={{flex:1,background:bg,color:cur?"#fff":"#6e6a62",border:"none",padding:"6px 2px",fontSize:11,cursor:"pointer",fontFamily:"'Manrope',sans-serif",borderRadius:i===0?"8px 0 0 8px":i===STAGES.length-1?"0 8px 8px 0":0}}>{slbl}</button>; })}
            </div>
            <div style={{display:"flex",gap:8,alignItems:"flex-end",marginTop:12,flexWrap:"wrap"}}>
              <div style={{flex:"1 1 200px"}}><label style={LBL2}>Zuständig</label><AkqZustaendig value={o.zustaendig} team={team} ich={ich} onChange={v=>setZust(o,v)}/></div>
              <button onClick={()=>{ if(!empfaengerVon(o).length){ kontaktNeu(o); return; } openCompose(o); }} style={{...knopf,padding:"9px 18px",fontSize:13}}>E-Mail schreiben</button>
            </div>
            {o.reply_pending&&(
              <div style={{marginTop:10,fontSize:12,color:"#8a5a1d",background:"#fbf0df",border:"1px solid #e6cfa0",borderRadius:8,padding:"8px 11px",display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
                <span><strong>Antwort erhalten</strong>{o.last_reply_at?" am "+akqDatum(o.last_reply_at):""}</span>
                <button onClick={()=>patch(o.organisation,{reply_pending:false},null)} style={{marginLeft:"auto",...knopf2,padding:"3px 10px",fontSize:11}}>erledigt</button>
              </div>
            )}
            <AkqDetailTabs tab={detTab} setTab={setDetTab}/>
            {detTab==="verlauf"?(<div>
            {scheduled.filter(s=>s.organisation===o.organisation).map(s=>(
              <div key={s.id} style={{marginTop:10,background:"#eef5e8",border:"1px solid #cfe0c4",borderRadius:8,padding:"8px 11px",fontSize:12,color:"#2f5a2a",display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
                <span><strong>{s.is_followup?"Nachfass geplant":"Geplant"}</strong> für {new Date(s.send_at).toLocaleString("de-CH",{weekday:"short",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})} · {s.subject}</span>
                <button onClick={()=>{ if(!confirm("Geplante Mail abbrechen?")) return; supabase.from("scheduled_mails").delete().eq("id",s.id).then(()=>laden()); }} style={{marginLeft:"auto",...knopf2,padding:"2px 8px",fontSize:11}}>abbrechen</button>
              </div>
            ))}
              <div style={{marginTop:scheduled.some(x=>x.organisation===o.organisation)?10:0}}><AkqZeitachse thread={thread} bereich="partner" organisation={o.organisation} dealIds={dealsVon(o.organisation).map(x=>x.id)} deals={dealsVon(o.organisation)} ich={ich} team={team} neu={logTick} onAntworten={antworten} leerText={empfaengerVon(o).length?"Noch keine Mails oder Einträge.":"Noch keine Ansprechperson mit E-Mail. Unter Details erfassen."}/></div>
            </div>):(<div>
            <div style={{marginTop:14}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline"}}><label style={LBL2}>Ansprechpersonen</label><button onClick={()=>kontaktNeu(o)} style={{background:"none",border:"none",color:"#3a5230",fontSize:11.5,cursor:"pointer"}}>+ Person</button></div>
              {empfaengerVon(o).length===0&&<div style={{fontSize:12,color:"#a4442e"}}>Noch keine E-Mail-Adresse. Erfasse zuerst eine Ansprechperson.</div>}
              {empfaengerVon(o).map(k=>(
                <div key={k.id+(k.email||"")} style={{display:"flex",alignItems:"center",gap:8,padding:"5px 0",borderBottom:"1px solid #f0ebe1",fontSize:12.5}}>
                  <div style={{flex:1,minWidth:0}}><span style={{color:"var(--ink)",fontWeight:600}}>{k.name||k.rolle||"Firmen-Adresse"}</span><span style={{color:"var(--muted)"}}>{k.name&&k.rolle?" · "+k.rolle:""} · {k.email}</span></div>
                  {k.letzte_antwort_am?<span style={{fontSize:10.5,padding:"1px 7px",borderRadius:8,background:"#e8f6e4",color:"#3a5230",whiteSpace:"nowrap"}}>Antwort {fmtD(k.letzte_antwort_am)}</span>:k.kontaktiert_am?<span style={{fontSize:10.5,padding:"1px 7px",borderRadius:8,background:"#eef1f6",color:"#3a4a63",whiteSpace:"nowrap"}}>angeschrieben {fmtD(k.kontaktiert_am)}</span>:<span style={{fontSize:10.5,padding:"1px 7px",borderRadius:8,background:"#f2ecdb",color:"#8a6d1e",whiteSpace:"nowrap"}}>noch offen</span>}
                  
                  <button onClick={()=>openCompose(o,k)} style={{...knopf,padding:"4px 10px",fontSize:11.5}}>E-Mail</button>
                </div>
              ))}
              {kontakteVon(o.organisation).filter(k=>!k.email).map(k=>(
                <div key={"ohne"+k.id} style={{display:"flex",alignItems:"center",gap:8,padding:"5px 0",borderBottom:"1px solid #f0ebe1",fontSize:12.5}}>
                  <div style={{flex:1,minWidth:0}}><span style={{color:"var(--ink)",fontWeight:600}}>{k.name||"Ohne Namen"}</span><span style={{color:"var(--muted)"}}>{k.rolle?" · "+k.rolle:""}</span></div>
                  <span style={{fontSize:10.5,padding:"1px 7px",borderRadius:8,background:"#f6e3df",color:"#a4442e",whiteSpace:"nowrap"}}>E-Mail fehlt</span>
                  <button onClick={()=>{ const em=prompt("E-Mail-Adresse von "+(k.name||"dieser Person")+":"); if(!em||!em.trim()) return; const e=em.trim(); supabase.from("kontakte").update({email:e,updated_at:new Date().toISOString()}).eq("id",k.id).then(({error})=>{ if(error){ alert("Speichern fehlgeschlagen: "+error.message); return; } setKs(xs=>xs.map(x=>x.id===k.id?{...x,email:e}:x)); }); }} style={{...knopf2,padding:"4px 10px",fontSize:11.5}}>E-Mail ergänzen</button>
                </div>
              ))}
              {dealsVon(o.organisation).length>0&&(<div style={{marginTop:12}}>
                <label style={LBL2}>Wohnungs-Pipeline ({dealsVon(o.organisation).length})</label>
                {dealsVon(o.organisation).map(dd=>(<div key={dd.id} onClick={()=>navigateTo&&navigateTo("pipeline",dd.id)} style={{display:"flex",gap:8,alignItems:"center",padding:"5px 0",borderBottom:"1px solid #f0ebe1",fontSize:12.5,cursor:navigateTo?"pointer":"default"}}><span style={{flex:1,color:"var(--ink)"}}>{dd.strasse||"Adresse"}{dd.ort?", "+dd.ort:""}</span><span style={{fontSize:10.5,color:"var(--muted)"}}>{({neu:"Neu",kontaktiert:"Kontaktiert",antwort:"Antwort",gewonnen:"Zusage",verloren:"Absage"})[dd.stage]||dd.stage}</span><AkqChip name={dd.zustaendig?akqName(team,dd.zustaendig):""}/>{navigateTo&&<span style={{color:"#3a5230",fontSize:11}}>→</span>}</div>))}
              </div>)}
              {wohnungen.length>0&&(<div style={{marginTop:12}}>
                <label style={LBL2}>Bestehende Wohnungen mit {o.organisation} ({wohnungen.length})</label>
                {wohnungen.map(w=>(<div key={w.id} onClick={()=>istAdmin&&navigateTo&&navigateTo("wohnungen",w.id)} style={{display:"flex",gap:8,alignItems:"center",padding:"5px 0",borderBottom:"1px solid #f0ebe1",fontSize:12.5,cursor:istAdmin?"pointer":"default"}}><span style={{flex:1,color:"var(--ink)"}}>{w.id} · {w.adresse||""}{w.ort?", "+w.ort:""}</span><span style={{fontSize:10.5,color:"var(--muted)"}}>{w.rolle}{w.mietende?" · bis "+w.mietende:""}</span>{istAdmin&&navigateTo&&<span style={{color:"#3a5230",fontSize:11}}>→</span>}</div>))}
              </div>)}
            </div>
            <div style={{display:"grid",gridTemplateColumns:"1fr",gap:10,marginTop:14}}>
              <div><label style={LBL2}>Nächster Schritt</label><input key={"ns"+o.organisation} defaultValue={o.naechster_schritt||""} onBlur={e=>{ const v=e.target.value.trim(); if(v!==(o.naechster_schritt||"")) patch(o.organisation,{naechster_schritt:v||null},v?{typ:"schritt",text:"Nächster Schritt: "+v}:null); }} placeholder="z.B. Anrufen und Termin vereinbaren" style={inp}/></div>
            </div>
            {o.status==="kein_interesse"&&<div style={{marginTop:10}}><label style={LBL2}>Grund</label><input key={"gr"+o.organisation} defaultValue={o.grund||""} onBlur={e=>{ if(e.target.value!==(o.grund||"")) patch(o.organisation,{grund:e.target.value||null},{typ:"notiz",text:"Grund: "+e.target.value}); }} placeholder="z.B. Untervermietung nicht erlaubt" style={inp}/></div>}
            <textarea key={"no"+o.organisation} defaultValue={o.notizen||""} onBlur={e=>{ if(e.target.value!==(o.notizen||"")) patch(o.organisation,{notizen:e.target.value||null},null); }} placeholder="Notizen zur Firma …" style={{...inp,marginTop:12,minHeight:54,resize:"vertical"}}/>
            </div>)}
            {compose&&compose.org===o.organisation&&(<AkqMailFenster titel={compose.vorschau?"Vorschau":compose.replyTo?"Antwort":"E-Mail an "+o.organisation} onClose={()=>{ setCompose(null); setSendMsg(""); }}>
            {compose.vorschau&&(
              <AkqMailVorschau absender={absName+" <"+absMail+">"} an={compose.to} betreff={compose.subject} html={akqMailHtml(compose.body,absName,compose.sie)} anhang={compose.attach} geplant={compose.schedAt||""} nachfass={!compose.replyTo&&compose.catchup} antwort={!!compose.replyTo} firma={compose.org} team={team} meldung={sendMsg} onZurueck={()=>{ setSendMsg(""); setCompose({...compose,vorschau:false}); }} onSenden={doSend}/>
            )}
            {!compose.vorschau&&(
              <div>
                {compose.replyTo&&(<div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap",marginBottom:6,fontSize:12,color:"var(--ink)",background:"#eef1f6",padding:"6px 8px",borderRadius:6}}><span>↩ Antwort auf «{compose._bezug&&compose._bezug.subject}»</span><button onClick={kiAntwort} disabled={drafting} style={{marginLeft:"auto",...knopf2,padding:"3px 10px",fontSize:11.5}}>{drafting?"KI schreibt …":"KI-Entwurf"}</button></div>)}
                {!compose.replyTo&&<select value={compose.tpl} onChange={e=>setTpl(e.target.value)} style={{...inp,marginBottom:6,fontWeight:600}}><option value="kalt">Vorlage: Erstkontakt {(o.typ||"verwaltung")==="eigentuemer"?"Eigentümer":"Verwaltung"} (mit Pitch-Deck)</option><option value="warm">Vorlage: Bestehender Partner</option><option value="nachfass">Vorlage: Nachfassen</option></select>}
                <div style={{display:"flex",gap:6,alignItems:"center",marginBottom:6,fontSize:12}}><span style={{color:"var(--muted)"}}>Anrede:</span>{[[false,"Du"],[true,"Sie"]].map(([v,l])=>(<button key={l} type="button" onClick={()=>setSie(v)} style={{background:!!compose.sie===v?"var(--ink)":"var(--surface)",color:!!compose.sie===v?"var(--surface)":"var(--ink)",border:"1px solid var(--line)",borderRadius:6,padding:"3px 12px",fontSize:12,cursor:"pointer",fontFamily:"'Manrope',sans-serif"}}>{l}</button>))}</div>
                <input value={compose.to} onChange={e=>setCompose({...compose,to:e.target.value})} placeholder="An" style={{...inp,marginBottom:6}}/>
                <input value={compose.subject} onChange={e=>setCompose({...compose,subject:e.target.value})} placeholder="Betreff" style={{...inp,marginBottom:6}}/>
                <textarea value={compose.body} onChange={e=>setCompose({...compose,body:e.target.value})} style={{...inp,minHeight:280,resize:"vertical",marginBottom:6}}/>
                {!compose.replyTo&&dealsVon(o.organisation).length>0&&(<div style={{background:"#f4f7ee",border:"1px solid #d9e3c8",borderRadius:6,padding:"8px 10px",marginBottom:8,fontSize:12}}>
                  <div style={{fontWeight:600,color:"#3a5230",marginBottom:4}}>Wohnungen dieser Verwaltung aus der Pipeline im Mail erwähnen</div>
                  {dealsVon(o.organisation).map(d=>{ const an=(compose.wohnungen||[]).includes(d.id); return (<label key={d.id} style={{display:"flex",alignItems:"center",gap:6,cursor:"pointer",padding:"2px 0"}}><input type="checkbox" checked={an} onChange={()=>{ const ids=an?(compose.wohnungen||[]).filter(x=>x!==d.id):[...(compose.wohnungen||[]),d.id]; setCompose(compose.sie?(()=>{ const c0=mitWohnungen({...compose,body:compose._duBody||compose.body},ids); return {...c0,_duBody:c0.body,body:akqZuSie(c0.body)}; })():mitWohnungen(compose,ids)); }}/><span>{d.strasse||"?"}{d.ort?", "+d.ort:""}{d.zimmer?" · "+d.zimmer+" Zi.":""}{d.preis?" · CHF "+d.preis:""}{d.befristet?" · befristet":""}</span></label>); })}
                  <div style={{fontSize:11,color:"var(--muted)",marginTop:4}}>Der Absatz wird automatisch in den Text eingefügt und kann danach noch angepasst werden.</div>
                </div>)}
                <label style={{display:"flex",alignItems:"center",gap:6,fontSize:12,color:"var(--muted)",marginBottom:6,cursor:"pointer"}}><input type="checkbox" checked={!!compose.attach} onChange={e=>setCompose({...compose,attach:e.target.checked})}/> Pitch-Deck anhängen</label>
                <div style={{marginBottom:6,fontSize:11,color:"var(--muted)"}}>Gesendet von {absMail} mit deiner Signatur ({absName}, D&T Homes, www.dthomes.ch).{absMail!==ich&&ich?" Du hast kein eigenes D&T-Postfach, deshalb geht die Mail über das Standardpostfach.":""}</div>
                {!compose.replyTo&&<div style={{display:"flex",gap:6,alignItems:"center",flexWrap:"wrap",marginBottom:8,fontSize:12,color:"var(--muted)"}}>
                  <span>Später senden:</span>
                  <input type="datetime-local" value={compose.schedAt||""} onChange={e=>setCompose({...compose,schedAt:e.target.value})} style={{...inp,width:"auto",padding:"5px 8px",fontSize:12}}/>
                  {compose.schedAt&&<button onClick={()=>setCompose({...compose,schedAt:""})} style={{background:"none",border:"none",color:"var(--muted)",fontSize:11,cursor:"pointer",textDecoration:"underline"}}>sofort senden</button>}
                </div>}
                {!compose.replyTo&&<label style={{display:"flex",alignItems:"center",gap:6,fontSize:12,color:"var(--muted)",marginBottom:8,cursor:"pointer"}}><input type="checkbox" checked={!!compose.catchup} onChange={e=>setCompose({...compose,catchup:e.target.checked})}/> Nach 7 Tagen automatisch nachfassen, falls keine Antwort kommt</label>}
                <div style={{display:"flex",gap:8,alignItems:"center"}}>
                  {sendMsg&&<span style={{fontSize:11.5,color:"#a4442e"}}>{sendMsg}</span>}
                  <button onClick={()=>setCompose(null)} style={{marginLeft:"auto",...knopf2}}>Abbrechen</button>
                  <button onClick={()=>{ if(!compose.to){ setSendMsg("Bitte Empfänger angeben"); return; } setSendMsg(""); setCompose({...compose,vorschau:true}); }} style={knopf}>Vorschau</button>
                </div>
              </div>
            )}
            </AkqMailFenster>)}
          </div>
        </div>
      )}
    </div>
  );
}
