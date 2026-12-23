import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { istTeamOderServer, verweigert } from "../_shared/auth.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function j(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

const PROMPTS: Record<string, string> = {
  // Moebel entfernen und aufraeumen -> leerer, ordentlicher Raum
  leeren:
    "Remove ONLY the movable furniture from this interior real estate photo (e.g. sofa, chairs, tables, beds, shelves, wardrobes, rugs) together with the objects standing or lying on that furniture. Change NOTHING else: keep the walls, wall colour, floor, ceiling, windows, curtains and blinds, doors, radiators, built-in kitchen and bathroom fixtures, built-in cabinets, ceiling lamps, lighting, colours, brightness, image framing and camera perspective exactly as in the original. Do not clean, tidy, retouch, repaint, relight or improve anything. Only fill the areas where furniture was removed with the matching existing floor and wall. Do not add any new objects, text or watermarks. Fully photorealistic.",
  // Automatisch: Moebel entfernen, falls vorhanden, und dunkle Aufnahmen aufhellen
  auto:
    "Edit this interior real estate photo in two steps. STEP 1 - furniture: if the room contains movable furniture (e.g. sofa, chairs, tables, beds, shelves, wardrobes, rugs), remove it together with the objects standing or lying on it, and fill those areas with the matching existing floor and wall. If there is no movable furniture, do not remove anything. STEP 2 - light: if the photo looks dark, dim or underexposed, brighten it so the room looks bright, airy and naturally lit by daylight: raise the exposure, lift the shadows, make the walls and ceiling look clean white and set a neutral, slightly warm white balance, without blowing out the windows or the view outside. If the photo is already bright, keep its brightness. Change NOTHING else: keep the walls, wall colour, floor, ceiling, windows, curtains and blinds, doors, radiators, sockets and switches, built-in kitchen and bathroom fixtures, built-in cabinets, ceiling lamps, image framing and camera perspective exactly as in the original. Do not add any new objects, furniture, text or watermarks. Fully photorealistic, like a professional real estate photo.",
  // Nur aufhellen -> Belichtung verbessern, sonst nichts
  aufhellen:
    "Brighten this interior real estate photo so the room looks bright, airy and naturally lit by daylight: raise the exposure, lift the shadows, make the walls and ceiling look clean white and set a neutral, slightly warm white balance, without blowing out the windows or the view outside. Change NOTHING else: do not remove, add or move any object or furniture, and keep the architecture, walls, floor, windows, doors, fixtures, image framing and camera perspective exactly as in the original. Do not add any text or watermarks. Fully photorealistic.",
  // Nur aufraeumen -> Unordnung weg, Moebel bleiben
  aufraeumen:
    "Declutter and tidy this interior real estate photo: remove mess, clutter, personal items, cables and small objects so the room looks clean and neat. Keep all furniture, the room's architecture, walls, floor, windows, fixtures, lighting and camera perspective exactly the same and fully photorealistic. Do not add any new objects, text or watermarks.",
};

function extToType(path: string): string {
  const e = (path.split(".").pop() || "").toLowerCase();
  if (e === "png") return "image/png";
  if (e === "webp") return "image/webp";
  return "image/jpeg";
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (!(await istTeamOderServer(req))) return verweigert(cors);
  try {
    const p = await req.json();
    const path = (p.path || "").toString();
    const apartmentId = (p.apartment_id || "").toString();
    const mode = (p.mode || "leeren").toString();
    if (!path || !apartmentId) return j({ error: "path und apartment_id sind erforderlich." }, 200);

    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    let key = Deno.env.get("OPENAI_API_KEY") || "";
    let model = Deno.env.get("OPENAI_IMAGE_MODEL") || "";
    if (!key || !model) {
      const { data: cfg } = await sb.from("app_config").select("key,value").in("key", ["openai_api_key", "openai_image_model"]);
      const c: Record<string, string> = {};
      (cfg || []).forEach((r: any) => (c[r.key] = r.value));
      if (!key) key = c.openai_api_key || "";
      if (!model) model = c.openai_image_model || "";
    }
    if (!key) return j({ error: "Kein OpenAI-Schluessel hinterlegt (Edge-Function-Secret OPENAI_API_KEY oder app_config.openai_api_key)." }, 200);
    if (!model) model = "gpt-image-1.5";

    // Nachbessern: freie Anweisung aus der Vorschau, angewendet auf die bereits bearbeitete Version
    const anweisung = (p.anweisung || "").toString().trim().slice(0, 600);
    if (mode === "anpassen" && !anweisung) return j({ error: "Bitte beschreibe, was angepasst werden soll." }, 200);
    const prompt = mode === "anpassen"
      ? `Edit this interior real estate photo according to this instruction (may be in German): "${anweisung}". Change only what the instruction asks for. Keep everything else, including the room's architecture, walls, floor, ceiling, windows, doors, fixtures, lighting and camera perspective, exactly the same and fully photorealistic. Do not add any text or watermarks.`
      : (PROMPTS[mode] || PROMPTS["leeren"]);

    // Originalbild aus dem assets-Bucket holen
    const { data: pub } = sb.storage.from("assets").getPublicUrl(path);
    const srcUrl = pub?.publicUrl;
    if (!srcUrl) return j({ error: "Bild-URL konnte nicht bestimmt werden." }, 200);
    const imgRes = await fetch(srcUrl);
    if (!imgRes.ok) return j({ error: "Originalbild konnte nicht geladen werden." }, 200);
    const imgBuf = new Uint8Array(await imgRes.arrayBuffer());
    const imgType = extToType(path);

    // OpenAI Image Edit aufrufen (multipart)
    const form = new FormData();
    form.append("model", model);
    form.append("image", new File([imgBuf], "photo." + (imgType.split("/")[1] || "jpg"), { type: imgType }));
    form.append("prompt", prompt);
    form.append("size", "auto");
    form.append("quality", "medium");
    form.append("n", "1");
    // moeglichst nah am Original bleiben (nur von gpt-image-1 Modellen unterstuetzt)
    if (/^gpt-image-1/.test(model)) form.append("input_fidelity", "high");

    const oa = await fetch("https://api.openai.com/v1/images/edits", {
      method: "POST",
      headers: { Authorization: "Bearer " + key },
      body: form,
    });
    const oaJson = await oa.json();
    if (!oa.ok) return j({ error: oaJson?.error?.message || "OpenAI-Fehler" }, 200);

    const b64 = oaJson?.data?.[0]?.b64_json;
    if (!b64) return j({ error: "Leere Antwort vom Bildmodell." }, 200);

    // Base64 -> Bytes
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);

    const newPath = `apartments/${apartmentId}/ki_${mode === "anpassen" ? "leeren" : (PROMPTS[mode] ? mode : "leeren")}_${Date.now()}.png`;
    const { error: upErr } = await sb.storage.from("assets").upload(newPath, bytes, { contentType: "image/png", upsert: false });
    if (upErr) return j({ error: "Speichern fehlgeschlagen: " + upErr.message }, 200);

    return j({ path: newPath });
  } catch (e) {
    return j({ error: String(e) }, 200);
  }
});
