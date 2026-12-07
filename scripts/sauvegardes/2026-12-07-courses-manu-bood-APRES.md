# Manu Bood — état final après corrections du 2026-12-07

Deux courses, un aller-retour. Chauffeur affecté : Hassan H.

| | Aller | Retour |
|---|---|---|
| id | `efc27c00-f29e-4b09-9adc-74f72dec90c1` | `0826e975-aaa9-40c5-900f-e6c6ab5e72e7` |
| quand (Paris) | mardi 15 décembre 2026, 18:45 | mardi 12 janvier 2027, 19:45 |
| départ | 6 Allée de Bruxelles, 60180 Nogent-sur-Oise | CDG Terminal 2E Gates K |
| arrivée | CDG Terminal 2E Gates K | 6 Allée de Bruxelles, 60180 Nogent-sur-Oise |
| vol | `af473` (valeur **antérieure**, non écrite aujourd'hui) | `AF 473` (posée le 2026-12-07) |
| client | Manu Bood — 0617688546 — manubood1@hotmail.fr | idem |

## Ce qui a été corrigé

1. **L'adresse e-mail** était `manuboob1@hotmail.fr`. C'est la cause unique du
   « je n'ai pas reçu ma confirmation » : toutes les confirmations partaient
   vers une boîte qui n'existe pas.
2. **L'adresse de départ** : le client avait écrit « 6 Allée **des** Bruxelles ».
   Remplacée par la forme officielle vérifiée auprès de
   `api-adresse.data.gouv.fr` : « 6 Allée de Bruxelles, 60180 Nogent-sur-Oise ».
3. **Nom et téléphone** manquaient sur l'aller. Ajoutés.
4. **Les dates**, dites par le client puis corrigées par lui : 15/12 et 12/01.
   Les heures (18:45 / 19:45) n'ont jamais changé.
5. **Le numéro de vol du retour** : `AF 473`.

## Ce qui est parti, et une seule fois chacun

- Copie de relecture → `owise.entreprise@gmail.com`
- Confirmation (aller + retour dans un seul message) → `manubood1@hotmail.fr`
- Avis de modification des deux courses → `shuttleliberty@gmail.com` (Hassan)

Tous rédigés par le système (`envoyerConfirmationClient`,
`envoyerInfosCourseEmail`), aucun mot écrit à la main.

## Reste à décider

Le même vol figure sur les deux trajets, en deux orthographes. `af473` sur
l'aller est antérieur au 2026-12-07 et n'a pas été touché. À trancher :
l'aller n'a probablement pas de vol — c'est un départ du domicile.

## Deux manques du logiciel, révélés par ce cas

- Aucun bouton « renvoyer la confirmation » pour une course déjà acceptée.
  Comblé par `scripts/renvoyer-confirmation.mts`.
- Aucun moyen de prévenir le chauffeur d'une **modification** (le seul envoi
  existant s'intitule « Nouvelle course assignée »).
  Comblé par `scripts/prevenir-chauffeur.mts`.

Les deux restent des outils en ligne de commande. Un vrai bouton dans
l'écran d'administration reste à faire.

État avant corrections : `2026-12-07-courses-manu-bood-AVANT.json` et
`2026-12-07-courses-manu-bood-AVANT-dates.json`.
