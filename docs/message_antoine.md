Bonjour Antoine,

Merci, ta convention me va, je m'aligne. Pour l'Ex 11 (Tracking Shifts), ma page :
- lit ?enquete=<id> et ?lang=<fr|en> dans l'adresse (conservés pendant la connexion CAS) ;
- cherche le participant par foaf:account + foaf:accountServiceHomepage et ne le crée que s'il n'existe pas (GitHub, Google, CAS paris 8) ;
- lie chaque réflexion à l'enquête (dcterms:isPartOf) et à mon item « Exercice 11 » (item 30) par artinq:porteSur ;
- ouvre les autres exercices avec ?enquete=<id>&lang=<langue>.

J'ajoute aussi dcterms:relation → ton item « Exercice 1 » (item 18) sur mon item « Exercice 11 ».
Le prof n'a pas encore confirmé la propriété réflexion → enquête : si sa réponse diffère de dcterms:isPartOf, on change ensemble.

Tasnim
