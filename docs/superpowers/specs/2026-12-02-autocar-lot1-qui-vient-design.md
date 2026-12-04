# Autocar — Lot 1 « Vous savez exactement qui vient »

Décidé avec l'exploitant le 2026-12-02 (rapport « Innovations voyage de groupe en autocar »).
Ordre : lot 1 (ce document), puis lot 2 (carnet du groupe), puis lot 3 (prévu, non construit).

## Pourquoi

Les plaintes des organisateurs de groupes (FlixBus Location 1,8/5, avis de mariages, Route One)
portent sur quatre peurs : le car ne vient pas, on ne sait pas qui vient, le prix gonfle, on oublie
quelqu'un. Le lot 1 traite les trois premières SANS changer le modèle : Owise ne fixe aucun prix,
ne touche aucun argent, ne vend pas le transport.

## Ce qui est construit

### 1. Le détail du prix, ligne par ligne
- L'autocariste répartit SON prix TTC sur des lignes imposées :
  `transport` (car, conducteurs, carburant — obligatoire, > 0), `peages`, `stationnements`
  (parkings, accès aéroport), `frais_conducteurs` (repas, hébergement), `autres` (autres frais prévus au programme).
- Le prix de l'offre EST la somme des lignes : calculé côté serveur, jamais lu d'un champ caché.
- Exigé aux trois endroits où l'autocariste écrit lui-même (espace, lien de sollicitation,
  confirmation d'un prix donné au téléphone). L'exploitant qui saisit un prix au téléphone ne
  saisit pas de détail : l'autocariste le donne en confirmant.
- Colonne `autocar_offres.detail_prix jsonb` (null pour les offres antérieures).
- Le client voit les lignes non nulles et le total ; mention « Montants fixés par l'autocariste ».
- Règle pure : `erreursDetailPrix()` et `sommeDetail()` dans `plateforme.ts`.

### 2. Les équipements du car proposé
- Cases à cocher dans l'offre : toilettes, climatisation, Wi-Fi, prises, écrans, réfrigérateur,
  accès fauteuil roulant. Colonne `autocar_offres.equipements text[]`, liste fermée `EQUIPEMENTS`.
- Affichés au client comme des pastilles.

### 3. La veille du départ : conducteur, car, numéro du jour
- Après l'acceptation, l'autocariste reçoit un lien personnel `/autocar/voyage/[jeton]`
  (empreinte `autocar_offres.jeton_voyage_hash`) où il saisit : prénom du conducteur,
  immatriculation, modèle du car (facultatif), téléphone joignable le jour même, lieu précis de
  prise en charge (facultatif). Colonnes `voyage_*` sur `autocar_offres` + `voyage_donne_le`.
- Relances (règles pures dans `relances-plateforme.ts`) :
  - `veil:<offre>:demande` — J-3 : l'autocariste est invité (nouveau lien) s'il n'a rien saisi ;
  - `veil:<offre>:rappel` — J-2 : rappel s'il n'a toujours rien saisi ;
  - `veil:<offre>:alerte` — J-1 : alerte à l'exploitant s'il n'a toujours rien saisi ;
  - `veil:<offre>:client` — J-1 : le client reçoit conducteur, plaque, numéro (si saisis).
  - Saisie faite le jour J-1 ou J après l'envoi du cron : le client est prévenu immédiatement.
  - Modification après l'envoi au client : le client reçoit « mise à jour » immédiatement.
- Le client voit aussi ces informations sur sa page privée.
- Effacement : ces données personnelles (prénom, téléphone du jour) sont effacées 30 jours
  après le retour (`conservation.ts`).

### 4. Après le voyage : la page du client
- La page privée `/autocar/offres/[jeton]`, à partir du lendemain du retour, propose :
  le voyage a-t-il eu lieu ? le car était-il celui promis ? le prix payé était-il celui de
  l'offre ? note de l'autocariste (1-5), note du conducteur (1-5, facultatif), commentaire.
- Écrit `autocar_avis` (+ `car_conforme`, `prix_conforme`, `note_conducteur`) et
  `autocar_commissions.client_dit`. Une seule fois par offre.
- L'e-mail « votre voyage a-t-il eu lieu ? » du client renvoie vers cette page.
- Les offres affichent la VRAIE note moyenne et le nombre d'avis (le classement s'en sert déjà),
  et « car conforme N fois sur M ». Mention : « Avis déposés uniquement par des clients ayant
  choisi cet autocariste par Owise, après la date du voyage. Aucun avis n'est modéré pour sa note. »
  (art. L.111-7-2 et D.111-17 C. conso).

### 5. Le délai de réponse mesuré
- Pour chaque autocariste : médiane du temps entre la sollicitation (ou la mise en ligne de la
  demande) et son offre, sur ses offres réelles ; affichée seulement à partir de 3 réponses.
- Règle pure `delaiReponseMedianHeures()`. N'entre PAS dans le classement (critères annoncés inchangés).

### 6. Les photos des cars
- L'autocariste dépose jusqu'à 6 photos de SES cars (JPEG/PNG/WebP, 5 Mo) depuis son espace
  ou depuis le lien de sollicitation. Bucket privé existant `autocar-documents`, liens signés.
- Table `autocar_transporteur_photos` ; l'exploitant peut retirer une photo (`retiree_le`), jamais
  de suppression de ligne. Affichées (4 au plus) dans l'offre.

### 7. Les conditions
- Autocaristes : art. 1 (affichage des photos et équipements), art. 5 (détail du prix,
  équipements), nouvel engagement : informations du conducteur et du car au plus tard la veille,
  avec garantie que les photos sont celles de ses véhicules. Nouvelle version (aucun autocariste
  inscrit au 2026-12-02 : aucun préavis à servir).
- Clients : art. 5 (le détail du prix), article des avis (qui peut noter, comment).

## Ce qui n'est PAS construit (lot 3, prévu)
CO₂, car suivi en direct, badge, filtres, souvenir, vote, « qui doit combien », partie enfants.

## Contrôles
- `scripts/test-autocar-plateforme.mts` : détail du prix, équipements, délai médian (+ mutations).
- `scripts/test-autocar-relances-plateforme.mts` : relances de la veille (J-3, J-2, J-1, déjà parties, rien après le départ).
- `scripts/test-autocar-conservation.mts` : effacement des données du conducteur.
- Essai réel bout en bout sur serveur local, e-mails coupés, ménage de ce qui a été créé.
- `tsc` après le dernier fichier ; `node ../controle-prod-intacte.mjs` avant et après.
