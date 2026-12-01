// Relais (Cloudflare Worker) entre la page GitHub Pages et l’Omeka S commun.
// - ajoute l’autorisation CORS que le serveur de l’université ne donne pas ;
// - transmet les clés API personnelles reçues dans les en-têtes ;
// - vérifie les tickets du CAS Paris 8 ;
// - permet d’écrire (créer, modifier, supprimer des réflexions) après une connexion
//   CAS, Google ou GitHub, avec les clés du projet (secrets OMEKA_KEY_IDENTITY et OMEKA_KEY_CREDENTIAL).
const OMEKA = "https://humanum-p8.fr/omk_artificialinquiries/api";
const CAS = "https://cas.univ-paris8.fr/cas";
const ORIGIN = "https://tasnimhassan.github.io";
const FIREBASE_PROJECT = "artinq-ex11";
const TEMPLATE_LABEL = "Artificial Inquiries – Réflexion";
// Clés API Omeka du projet. Méthode recommandée : secrets Cloudflare (OMEKA_KEY_IDENTITY / OMEKA_KEY_CREDENTIAL).
// Méthode de secours : les écrire ici entre guillemets. NE PAS publier ce fichier avec les clés sur GitHub.
const KEY_IDENTITY = "";
const KEY_CREDENTIAL = "";
// Classes Omeka dont la création est autorisée en plus des réflexions : Participant et Enquête
const PARTICIPANT_CLASS = 133, ENQUETE_CLASS = 173;
const ALLOWED = ["/items", "/properties", "/resource_classes", "/resource_templates", "/users"];

const cors = {
  "Access-Control-Allow-Origin": ORIGIN,
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Omeka-Key-Identity, X-Omeka-Key-Credential",
  "Vary": "Origin"
};
const json = (o, status = 200) => new Response(JSON.stringify(o), {status, headers: {...cors, "Content-Type": "application/json"}});

// ---------- utilitaires de signature ----------
const enc = new TextEncoder();
const b64uEnc = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64uDec = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), c => c.charCodeAt(0));
const hmacKey = env => crypto.subtle.importKey("raw", enc.encode("artinq-session:" + env.OMEKA_KEY_CREDENTIAL), {name: "HMAC", hash: "SHA-256"}, false, ["sign", "verify"]);

// Session CAS : jeton signé, valable 1 heure
async function signSession(env, user) {
  const body = b64uEnc(enc.encode(JSON.stringify({u: user, exp: Date.now() + 3600 * 1000})));
  const sig = b64uEnc(await crypto.subtle.sign("HMAC", await hmacKey(env), enc.encode(body)));
  return "cas." + body + "." + sig;
}
async function verifySession(env, token) {
  const [, body, sig] = token.split(".");
  if (!body || !sig) return null;
  const ok = await crypto.subtle.verify("HMAC", await hmacKey(env), b64uDec(sig), enc.encode(body));
  if (!ok) return null;
  const d = JSON.parse(new TextDecoder().decode(b64uDec(body)));
  return d.exp > Date.now() ? d.u : null;
}

// Connexion Google / GitHub : jeton d’identité Firebase, vérifié avec les clés publiques de Google
async function verifyFirebase(token) {
  const [h64, p64, s64] = token.split(".");
  if (!h64 || !p64 || !s64) return null;
  const header = JSON.parse(new TextDecoder().decode(b64uDec(h64)));
  const p = JSON.parse(new TextDecoder().decode(b64uDec(p64)));
  if (p.aud !== FIREBASE_PROJECT || p.iss !== "https://securetoken.google.com/" + FIREBASE_PROJECT || p.exp * 1000 < Date.now()) return null;
  const jwks = await (await fetch("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com")).json();
  const jwk = jwks.keys.find(k => k.kid === header.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey("jwk", jwk, {name: "RSASSA-PKCS1-v1_5", hash: "SHA-256"}, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64uDec(s64), enc.encode(h64 + "." + p64));
  return ok ? (p.email || p.user_id || "firebase") : null;
}

async function who(request, env) {
  const a = request.headers.get("Authorization") || "";
  if (!a.startsWith("Bearer ")) return null;
  const t = a.slice(7);
  try { return t.startsWith("cas.") ? await verifySession(env, t) : await verifyFirebase(t); }
  catch (e) { return null; }
}

// ---------- garde-fous d’écriture : uniquement les réflexions ----------
async function templateId() {
  const list = await (await fetch(OMEKA + "/resource_templates?per_page=100")).json();
  const t = list.find(x => x["o:label"] === TEMPLATE_LABEL);
  return t ? t["o:id"] : null;
}
async function checkWrite(method, path, bodyText) {
  const m = path.match(/^\/items(?:\/(\d+))?$/);
  if (!m) return "Écriture non autorisée sur cette ressource.";
  if (method === "POST" && m[1]) return "Demande invalide.";
  if (method !== "POST" && !m[1]) return "Demande invalide.";
  const tpl = await templateId();
  if (!tpl) return "Le modèle Réflexion est introuvable.";
  if (method === "POST" || method === "PUT") {
    let b; try { b = JSON.parse(bodyText); } catch (e) { return "Données invalides."; }
    const cls = b["o:resource_class"] && b["o:resource_class"]["o:id"];
    const isReflexion = b["o:resource_template"] && b["o:resource_template"]["o:id"] === tpl;
    const isParticipantOuEnquete = method === "POST" && !b["o:resource_template"] && (cls === PARTICIPANT_CLASS || cls === ENQUETE_CLASS);
    if (!isReflexion && !isParticipantOuEnquete) return "Seules les réflexions, les participants et les enquêtes peuvent être créés.";
  }
  if (m[1]) {
    const r = await fetch(OMEKA + "/items/" + m[1]);
    if (!r.ok) return "Réflexion introuvable.";
    const it = await r.json();
    if (!it["o:resource_template"] || it["o:resource_template"]["o:id"] !== tpl) return "Seules les réflexions peuvent être modifiées ou supprimées.";
  }
  return null;
}

export default {
  async fetch(request, env) {
    env = {...env, OMEKA_KEY_IDENTITY: env.OMEKA_KEY_IDENTITY || KEY_IDENTITY, OMEKA_KEY_CREDENTIAL: env.OMEKA_KEY_CREDENTIAL || KEY_CREDENTIAL};
    if (request.method === "OPTIONS") return new Response(null, {status: 204, headers: cors});

    const url = new URL(request.url);

    // Vérification d’un ticket CAS Paris 8 (réservée à la page GitHub Pages)
    if (url.pathname === "/cas/validate") {
      const ticket = url.searchParams.get("ticket");
      const service = url.searchParams.get("service") || "";
      if (!ticket || !service.startsWith(ORIGIN + "/")) return json({ok: false, message: "Demande CAS invalide."}, 400);
      const v = new URL(CAS + "/serviceValidate");
      v.searchParams.set("ticket", ticket);
      v.searchParams.set("service", service);
      const xml = await (await fetch(v)).text();
      const user = xml.match(/<cas:user>([^<]+)<\/cas:user>/);
      if (user) return json({ok: true, user: user[1].trim(), token: await signSession(env, user[1].trim())});
      const err = xml.match(/<cas:authenticationFailure[^>]*code="([^"]+)"/);
      return json({ok: false, message: "Le CAS Paris 8 a refusé le ticket" + (err ? " (" + err[1] + ")" : "") + "."}, 401);
    }

    const ok = ALLOWED.some(p => url.pathname === p || url.pathname.startsWith(p + "/"));
    if (!ok) return json({message: "Chemin non autorisé."}, 404);
    if (url.pathname.startsWith("/users") && request.method !== "GET") return json({message: "Méthode non autorisée."}, 405);

    const isWrite = !["GET", "HEAD"].includes(request.method);
    const bodyText = isWrite ? await request.text() : null;

    const target = new URL(OMEKA + url.pathname);
    url.searchParams.forEach((v, k) => { if (!k.startsWith("key_")) target.searchParams.set(k, v); });

    const id = request.headers.get("X-Omeka-Key-Identity");
    const cred = request.headers.get("X-Omeka-Key-Credential");
    if (id && cred) {
      // clés API personnelles de la personne connectée
      target.searchParams.set("key_identity", id);
      target.searchParams.set("key_credential", cred);
    } else if (isWrite) {
      // écriture après connexion CAS, Google ou GitHub : clés du projet, limitées aux réflexions
      if (!(await who(request, env))) return json({message: "Connexion requise."}, 401);
      if (!env.OMEKA_KEY_IDENTITY || !env.OMEKA_KEY_CREDENTIAL) return json({message: "Le serveur n’est pas configuré pour l’écriture."}, 500);
      const denied = await checkWrite(request.method, url.pathname, bodyText);
      if (denied) return json({message: denied}, 403);
      target.searchParams.set("key_identity", env.OMEKA_KEY_IDENTITY);
      target.searchParams.set("key_credential", env.OMEKA_KEY_CREDENTIAL);
    }

    const init = {method: request.method, headers: {"Accept": "application/json"}};
    if (isWrite) { init.body = bodyText; init.headers["Content-Type"] = "application/json"; }

    const res = await fetch(target, init);
    const headers = new Headers(cors);
    headers.set("Content-Type", res.headers.get("Content-Type") || "application/json");
    return new Response(res.body, {status: res.status, headers});
  }
};
