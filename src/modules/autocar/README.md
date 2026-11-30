# Module autocar

Location d'autocar avec conducteur : devis détaillé instantané, règles de conduite, prix réglables.
Charte, règles vérifiées et décisions : `C:\websitebuilding\AUTOCAR.md` (à relire avant toute modification).

## Règle n° 1 : ce module est DÉTACHABLE

L'activité pourra devenir un site ou un domaine à part. Donc :

- **Imports.** Aucun fichier de ce dossier n'importe le reste du projet (`@/lib`, `@/components`, `@/app`, `../../lib`…). Seules les bibliothèques externes sont permises (par exemple `@supabase/supabase-js`) ; tout le reste se branche par les `adaptateurs/`.
- **Base.** Les tables portent le préfixe `autocar_` et ne référencent aucune table du reste du site.
- **Marque.** Le nom et les couleurs sont un réglage : aucun nom de marque n'est écrit dans ce dossier.
- **Contrôle.** `npx tsx scripts/test-autocar-isolement.mts` échoue si l'une de ces règles est violée.

## Règle n° 2 : aucun prix dans le code

- **Les montants** vivent dans les tables `autocar_*`, modifiables par l'administrateur.
- **Les limites légales** (conduite, repos, amplitude) sont dans `reglementation.ts`, avec la source de chacune ; ce ne sont pas des prix.

## Fichiers

- `reglages.ts` : forme des réglages, contrôle de cohérence, choix de la catégorie et du lieu.
- `adaptateurs/supabase.ts` : lecture des réglages dans une base Supabase.
- `devis.ts` : le calcul du devis — chronotachygraphe jour par jour, prestation, minimums, saison, frais du conducteur, péages, options, flotte la moins chère, TVA par pays, échéancier. Refuse plutôt que deviner.
- `flotte.ts` : combinaison de véhicules la moins chère pour un groupe.
- `reglementation.ts` : temps de conduite, pauses, repos, amplitude (sources dans le fichier).
