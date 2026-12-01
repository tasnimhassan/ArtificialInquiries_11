# Réponses aux issues (à poster une par une)

## Remarque 1 : message de succès et CAS
Merci. Le message de succès distingue maintenant la validation des clés API (« Clés API validées ») de l'identité du compte, qu'Omeka ne communique pas à la page.
L'onglet CAS Paris 8 redirige vers l'authentification de l'université ; le Worker vérifie le ticket (serviceValidate). Si l'université n'a pas enregistré la page comme service, le CAS refuse la connexion.

## Remarque 2 : formulaire actif sans clés
Merci pour le test. Sans clés, le formulaire est désactivé avec un message explicite, et Modifier / Supprimer ne s'affichent plus en lecture seule. La liste s'appelle « Réflexions de la base commune ». Un bouton « Voir sans clés (lecture seule) » permet de consulter.

## Remarque 3 : erreur 403 et liste vide
Le 403 venait de clés absentes ou invalides. La page vérifie désormais les clés avant de s'ouvrir et affiche des messages en français au lieu des codes. Pourrais-tu retester avec la nouvelle version ?

## Remarque « interface et erreurs »
Les messages d'erreur sont reformulés (plus de codes 403 / 404 seuls) et l'interface est réorganisée : encadré de message, cartes pour les réflexions, boutons grisés quand l'action est impossible.
