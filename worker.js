// Relais (Cloudflare Worker) entre la page GitHub Pages et l’Omeka S commun.
// - ajoute l’autorisation CORS que le serveur de l’université ne donne pas ;
// - transmet les clés API personnelles reçues dans les en-têtes ;
// - vérifie les tickets du CAS Paris 8 ;
// - permet d’écrire (créer, modifier, supprimer des réflexions) après une connexion
//   CAS, Google ou GitHub, avec les clés du projet (secrets OMEKA_KEY_IDENTITY et OMEKA_KEY_CREDENTIAL) ;
// - ne laisse modifier ou supprimer que SES réflexions (celles dont l’enquête appartient au participant connecté).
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
// Concepts communs créables par autocomplétion : seulement sous ces concepts parents (skos:broader)
const CONCEPT_PARENTS = ["LLM utilisé", "LLM utilise", "LLM"];
const ALLOWED = ["/items", "/properties", "/resource_classes", "/resource_templates", "/users"];

const cors = {
  "Access-Control-Allow-Origin": ORIGIN,
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Omeka-Key-Identity, X-Omeka-Key-Credential, X-Participant-Account",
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

// Connexion Google / GitHub : jeton d’identité Firebase, vérifié avec les clés publiques de Google.
// Retourne l’identité : comptes possibles (en minuscules) et fournisseur GitHub ou non.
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
  if (!ok) return null;
  return {accts: [p.email, p.user_id].filter(Boolean).map(s => s.toLowerCase()), github: !!(p.firebase && p.firebase.sign_in_provider === "github.com")};
}

async function who(request, env) {
  const a = request.headers.get("Authorization") || "";
  if (!a.startsWith("Bearer ")) return null;
  const t = a.slice(7);
  try {
    if (t.startsWith("cas.")) { const u = await verifySession(env, t); return u ? {accts: [u.toLowerCase()], github: false} : null; }
    return await verifyFirebase(t);
  } catch (e) { return null; }
}

// ---------- garde-fous d’écriture ----------
async function templateId() {
  const list = await (await fetch(OMEKA + "/resource_templates?per_page=100")).json();
  const t = list.find(x => x["o:label"] === TEMPLATE_LABEL);
  return t ? t["o:id"] : null;
}
async function conceptClassId() {
  const list = await (await fetch(OMEKA + "/resource_classes?term=skos:Concept")).json();
  const c = (Array.isArray(list) ? list : []).find(x => x["o:term"] === "skos:Concept");
  return c ? c["o:id"] : null;
}
async function getItem(id) {
  if (!id) return null;
  const r = await fetch(OMEKA + "/items/" + id);
  return r.ok ? r.json() : null;
}
const rid = (it, term) => { const v = it && it[term] && it[term][0]; return v && v.value_resource_id ? Number(v.value_resource_id) : null; };
const txt = (it, term) => ((it && it[term] && it[term][0] && it[term][0]["@value"]) || "").toLowerCase();

// Compte (foaf:account) du participant qui possède une enquête
async function accountOfEnquete(eid) {
  const e = await getItem(eid);
  if (!e) return null;
  const p = await getItem(rid(e, "artinq:hasParticipant"));
  return p ? txt(p, "foaf:account") : null;
}
async function accountOfParticipant(pid) {
  const p = await getItem(pid);
  return p ? txt(p, "foaf:account") : null;
}

async function checkWrite(method, path, bodyText, ident, hdrAccount) {
  const m = path.match(/^\/items(?:\/(\d+))?$/);
  if (!m) return "Écriture non autorisée sur cette ressource.";
  if (method === "POST" && m[1]) return "Demande invalide.";
  if (method !== "POST" && !m[1]) return "Demande invalide.";
  const tpl = await templateId();
  if (!tpl) return "Le modèle Réflexion est introuvable.";
  // « à moi » : le compte du participant est celui du jeton (CAS, Google), ou, pour GitHub,
  // celui annoncé par la page (le jeton Firebase GitHub ne contient pas le nom d’utilisateur).
  const mine = acct => !!acct && (ident.accts.includes(acct) || (ident.github && hdrAccount === acct));
  const notMine = "Tu ne peux écrire, modifier ou supprimer que tes propres éléments.";

  if (method === "POST" || method === "PUT") {
    let b; try { b = JSON.parse(bodyText); } catch (e) { return "Données invalides."; }
    const cls = b["o:resource_class"] && b["o:resource_class"]["o:id"];
    const isReflexion = b["o:resource_template"] && b["o:resource_template"]["o:id"] === tpl;
    if (isReflexion) {
      const eid = rid(b, "dcterms:isPartOf");
      if (!eid || !mine(await accountOfEnquete(eid))) return "Une réflexion doit être rattachée à l’une de tes enquêtes.";
    } else if (method === "POST" && !b["o:resource_template"]) {
      if (cls === PARTICIPANT_CLASS) {
        if (!mine(txt(b, "foaf:account"))) return "Tu ne peux créer que ton propre participant.";
      } else if (cls === ENQUETE_CLASS) {
        if (!mine(await accountOfParticipant(rid(b, "artinq:hasParticipant")))) return "Tu ne peux créer d’enquête que pour toi.";
      } else if (cls && cls === await conceptClassId()) {
        const par = await getItem(rid(b, "skos:broader"));
        if (!par || !CONCEPT_PARENTS.map(s => s.toLowerCase()).includes((par["o:title"] || "").toLowerCase())) return "Concept parent non autorisé.";
      } else return "Seuls les réflexions, participants, enquêtes et concepts de liste peuvent être créés.";
    } else return "Seuls les réflexions, participants, enquêtes et concepts de liste peuvent être créés.";
  }
  if (m[1]) {
    const it = await getItem(m[1]);
    if (!it) return "Réflexion introuvable.";
    if (!it["o:resource_template"] || it["o:resource_template"]["o:id"] !== tpl) return "Seules les réflexions peuvent être modifiées ou supprimées.";
    if (!mine(await accountOfEnquete(rid(it, "dcterms:isPartOf")))) return notMine;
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
      // clés API personnelles de la personne connectée (les droits sont gérés par Omeka S)
      target.searchParams.set("key_identity", id);
      target.searchParams.set("key_credential", cred);
    } else if (isWrite) {
      // écriture après connexion CAS, Google ou GitHub : clés du projet, limitées aux éléments de la personne connectée
      const ident = await who(request, env);
      if (!ident) return json({message: "Connexion requise."}, 401);
      if (!env.OMEKA_KEY_IDENTITY || !env.OMEKA_KEY_CREDENTIAL) return json({message: "Le serveur n’est pas configuré pour l’écriture."}, 500);
      const hdr = (request.headers.get("X-Participant-Account") || "").toLowerCase();
      const denied = await checkWrite(request.method, url.pathname, bodyText, ident, hdr);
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
