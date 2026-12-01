# ArtificialInquiries_11 — Tracking Shifts

Outil numérique issu de l'**exercice 11 « Tracking Shifts »** du vademecum
*Artificial Inquiries* (Alcaras, Ricci, Prinetti & de Vries, Éditions Annexes, 2025 — <https://hal.science/hal-05327878>),
bloc « Prompting » (pp. 81-83).

- Page en ligne : <https://tasnimhassan.github.io/ArtificialInquiries_11/response.html>
- Base de données : l'Omeka S commun de la classe (`humanum-p8.fr/omk_artificialinquiries`)

## 1. L'exercice

Après avoir fait les exercices, on relit l'historique de ses conversations avec un LLM et on répond à deux questions :

1. *How has your practice evolved?* — Comment ma pratique a-t-elle évolué ?
2. *What aspects of your practice have remained consistent?* — Quels aspects sont restés constants ?

Consignes : couvrir tous les aspects (technique, professionnel, émotionnel, éthique) et s'appuyer sur des exemples précis.
Sur papier c'est une page blanche : l'outil apporte de la structure et de la traçabilité.

## 2. Architecture

```
Page web (GitHub Pages)  →  Worker Cloudflare  →  Omeka S commun (API REST)
 response.html               worker.js              humanum-p8.fr
```

- **response.html** : HTML, CSS, JavaScript. CRUD des réflexions, participant, enquête, exercices faits / à faire, français et anglais, dictée vocale.
- **worker.js** : relais Cloudflare. Il ajoute l'autorisation CORS, vérifie les tickets du CAS Paris 8 et limite l'écriture aux réflexions, aux participants et aux enquêtes.
- **Omeka S** : stockage (vocabulaire `artinq`, resource templates, items).

### Connexions

| Méthode | Fonctionnement |
|---|---|
| Omeka S | clés API personnelles (`key_identity`, `key_credential`) envoyées au Worker |
| GitHub, Google | Firebase Authentication ; le Worker vérifie le jeton avant d'écrire |
| CAS Paris 8 | redirection vers `cas.univ-paris8.fr` ; le Worker vérifie le ticket (`serviceValidate`). L'université doit enregistrer la page comme service |

## 3. Données (voir `diagram_class.md`)

Classes : Participant, Enquête, Réflexion (et Observation, Dimension, Exemple, Exercice).
Convention de la classe adoptée pour relier les exercices :

- Participant : titre « compte - service », `foaf:account`, `foaf:accountServiceHomepage` (GitHub, Google, CAS paris 8) ;
- Enquête : `artinq:hasParticipant` → participant ;
- Réflexion : `dcterms:isPartOf` → enquête, `artinq:porteSur` → exercice 11 ;
- exercices liés entre eux : `dcterms:relation` ;
- adresse d'un exercice : `?enquete=<id>&lang=<fr|en>`.

À confirmer avec le professeur : la propriété qui relie un résultat à son enquête (issue : `docs/issue_prof.md`).

## 4. Contenu du dépôt

```
README.md
diagram_class.md                  diagramme de classes (Mermaid)
artificial_inquiries.ttl          vocabulaire artinq (base locale)
resource-template/                7 modèles de la base locale
resource-template-commun/         6 modèles importés dans la base commune
response.html                     page CRUD (GitHub Pages)
worker.js                         relais Cloudflare (sans aucune clé)
docs/                             issue et messages de coordination
omk.sql                           export de la base locale (à ajouter après les tests)
```

## 5. Mise en place

1. **GitHub Pages** : Settings → Pages → Deploy from a branch → `main` / root.
2. **Worker Cloudflare** : coller `worker.js` dans l'éditeur, puis ajouter les secrets `OMEKA_KEY_IDENTITY` et `OMEKA_KEY_CREDENTIAL` (Settings → Variables and Secrets).
3. **Firebase** : activer Google et GitHub, ajouter `tasnimhassan.github.io` aux domaines autorisés.
4. **Omeka S** : clés API dans Utilisateurs → ton compte → Clés API.

## 6. Sécurité

Aucune clé API ni aucun mot de passe ne doit être publié dans ce dépôt. Les clés du projet sont des **secrets Cloudflare**.
Les constantes `KEY_IDENTITY` et `KEY_CREDENTIAL` de `worker.js` doivent rester vides.

## 7. État d'avancement

- Testé : connexion à la base commune par clés API, lecture, CRUD sur la base locale, connexion Google.
- À vérifier : création, modification, suppression sur la base commune ; GitHub ; CAS ; tableau « Fait / À faire » ; relations avec les autres exercices.
- Limite : la dictée enregistre la transcription, pas l'audio.
