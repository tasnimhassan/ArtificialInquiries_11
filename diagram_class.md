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
        +String type
        +String question
        +String texte
        +Date date
        +int version
    }
    class Exercice {
        +String titre
        +String numero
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
    Exercice --> Exercice : dcterms:relation
    Reflexion --> Observation : a pour observation
    Observation --> Dimension : a pour dimension
    Observation --> Exemple : a pour exemple
```

Observation, Dimension et Exemple ont des modèles Omeka S mais ne sont pas encore utilisés dans la page.
Les propriétés `dcterms:isPartOf`, `porteSur` et `dcterms:relation` suivent la convention de la classe ; la propriété réflexion → enquête reste à confirmer avec le professeur.
