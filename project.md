Petit projet composé de deux sous projets :

* Une infrastructure Swarm avec des workers ;
* Un caller qui appellera cette infrastructure.


(prévoir des sous dossiers si vous faites un slave vous-même)


Votre infrastructure devra pouvoir répondre à des résolutions de hash MD5.
Si la charge de travail (monitorer) devient trop importante, des containers devront être créés. Et inversement.

Il y aura donc des serveurs en écoute (scalabilité), un container capable de changer la scalabilité, et éventuellement une base de données capable de stocker les hash réussis (Redis ?).



Une petite appli (web) capable d'envoyer des requêtes (HTTP ou WebSocket) vers cette infra.
Une petite interface utilisateur permettant de choisir des modes gentils, normals, agressifs
(change l’envoi d’un hash aléatoire auto toutes les X secondes) est requise.

Le plus serait d’avoir le monitoring plus ou moins (5–10 secondes) de l’infrastructure
(idem par HTTP ou WebSocket par exemple).

Comment accède-t-on à Docker dans un container ?
Avec l’image `docker:dind` ou se connecter à la socket.

L’esclave pour gagner du temps : Docker hub – hash_extractor.

L’ensemble des caractères est :
*a → z, A → Z, 0 → 9*


L’appli doit permettre :

* Envoyer des MD5 à la main pour le bruteforcer
* Envoyer des MD5 automatiquement (délais entre chaque envoi personnalisable – stepper)
* Visualiser le résultat d’un bruteforce
* Visualiser l’état du cluster Docker Swarm
* Optionnel : Table de connaissance des hashs déjà brisés

* Pas de langages de programmation / technos obligatoires ;
* Forcément du Docker Linux (pour faciliter la correction 😄) ;
* Des projets Git lisibles, complets (README, licence, …), propres, avec MR/PR
* Git : Issues et MR/PR
* L’appli front : un peu travaillée si possible


* Intégration continue pour build le ou les images Docker
  (si possible pousser vers un registry)
* Un exemple d’au moins un test unitaire en CI
  (mettre le badge de % dans le README)
* CI : Ajouter un linter (facultatif)

