# Diagramme de classes — Ex11 « Tracking Shifts »

```mermaid
classDiagram
    class Participant {
        +String account
        +String accountServiceHomepage
    }
    class Enquete {
        +String titre
        +Date date
    }
    class Reflexion {
        +String titre  (nom de l'utilisateur)
        +String type
        +String question
        +String texte
        +String llmUtilise
        +Date date
        +int version
    }
    class Exercice {
        +String titre
        +String numero
    }
    class Concept {
        +String titre
        +String description
    }
    class Observation {
        +String resume
        +String moment
    }
    class Dimension {
        +String libelle
    }
    class Exemple {
        +String texte
        +String url
    }

    Enquete --> Participant : a comme participant
    Reflexion --> Enquete : dcterms:isPartOf
    Reflexion --> Exercice : porteSur
    Reflexion --> Reflexion : dcterms:isVersionOf
    Exercice --> Exercice : dcterms:relation
    Concept --> Concept : skos:broader
    Reflexion ..> Concept : type (valeur issue de « Type de réflexion »)
    Reflexion --> Observation : a pour observation
    Observation --> Dimension : a pour dimension
    Observation --> Exemple : a pour exemple
```

## Concepts (listes communes à tous les exercices)

Les menus déroulants et l'autocomplétion sont construits par une requête : on cherche le concept-parent
(par exemple « Type de réflexion » ou « LLM utilisé »), puis les items dont `skos:broader` pointe vers ce parent.

- `Type de réflexion` ← enfants : Évolution, Constance (menu « Type »).
- `LLM utilisé` ← enfants : liste partagée ; une valeur saisie qui n'existe pas est créée automatiquement comme nouvel enfant.

Requête API : `GET /items?property[0][property]=<id skos:broader>&property[0][type]=res&property[0][text]=<id du parent>`.

## Règles

- Titre de la réflexion = nom de l'utilisateur (non saisi).
- Une réflexion appartient à l'utilisateur via son enquête (`dcterms:isPartOf` → Enquête → `a comme participant`) : lui seul peut la modifier ou la supprimer.
- « Nouvelle version » crée une nouvelle réflexion avec `version + 1` reliée à la précédente par `dcterms:isVersionOf`.

Observation, Dimension et Exemple ont des modèles Omeka S mais ne sont pas encore utilisés dans la page.
Les propriétés `dcterms:isPartOf`, `porteSur` et `dcterms:relation` suivent la convention de la classe ; la propriété réflexion → enquête reste à confirmer avec le professeur.
