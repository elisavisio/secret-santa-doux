# Secret Santa Doux

Application web de Secret Santa conçue pour un groupe de **10 personnes** (extensible de 3 à 25), **sans création de compte**, **100 % conforme RGPD** et accompagnée de **rappels sympas et bienveillants**.

## Fonctionnalités

- **Prêt pour 10 participants** : prénoms/surnoms, indices cadeaux optionnels et gestion des exclusions (ex. couples).
- **Tirage secret cryptographique** : personne ne se tire soi-même, les exclusions sont respectées et les paires réciproques sont évitées lorsque possible.
- **Enveloppes secrètes chiffrées (`#s=...`)** : chiffrement côté client (AES-GCM via Web Crypto API). L'organisateur peut partager les 10 liens sans jamais se spoiler.
- **100 % RGPD dès la conception (Art. 25)** :
  - Aucun compte, aucun serveur, aucune base de données.
  - 0 cookie, 0 traceur, 0 requête vers un service tiers (même les polices sont hébergées localement).
  - Les données d'enveloppe voyagent dans le fragment `#` de l'URL, jamais transmis au serveur.
  - Suppression complète des données locales en 1 clic.
- **Rappels sympas et bienveillants** :
  - Côté organisateur : 5 jalons clés (Lancement, J-14, J-7, J-2, Jour J) avec 3 tons doux au choix, partage WhatsApp / e-mail / copie et export calendrier `.ics`.
  - Côté participant : compagnon de compte à rebours bienveillant, idées cadeaux sans pression, carnet privé local et export `.ics` de 4 rappels discrets (sans révéler le prénom tiré dans le titre).

## Déploiement

Site statique pur (HTML, CSS, JS natif, polices locales) prêt pour **GitHub Pages** sans aucune étape de build.
