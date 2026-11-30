-- Module AUTOCAR — plus de « au réel » pour Paris, Disneyland, Chantilly, Étretat (2026-11-30).
-- Demande de l'exploitant : « pas au justificatif : demi-journée ou journée directe,
-- selon ce que le client demande ». Le moteur choisit le premier palier qui couvre
-- la durée d'attente ; au-delà du dernier, il en reprend autant que nécessaire.

-- Paris : grille officielle « PASS Autocar Occasionnel » du 1er mai 2025, colonne
-- « sur place » (la plus haute). La grille du 1er mai 2026 n'a pas pu être lue ;
-- l'écart « sur place » / « Internet » 2025 (+10 %) dépasse la hausse 2024 → 2025
-- (+2,3 %) : le montant retenu couvre très probablement 2026. À remplacer dès la
-- grille 2026 en main.
update public.autocar_stationnements set
  mode = 'paliers', prix_ht = null,
  paliers = '[{"heures": 2, "prix_ht": 124.5}, {"heures": 3, "prix_ht": 186.5}, {"heures": 4, "prix_ht": 241.5}, {"heures": 6, "prix_ht": 304}]',
  source_url = 'https://fntv.fr/uploads/media/677e46c1c259b_pass-autocar-tarifs-2025-occasionnels.pdf', verifie_le = '2026-11-30',
  note = 'PASS Autocar Occasionnel, zone centrale, tarifs « sur place » du 1er mai 2025 (Ville de Paris). Demi-journée (4 h) 241,50 € ; 6 h 304 € ; au-delà, forfaits cumulés (2 × 6 h = 608 €). Grille du 1er mai 2026 non lue : à mettre à jour. Achat à l''avance obligatoire.',
  updated_at = now()
where code = 'paris_centre';

update public.autocar_stationnements set
  mode = 'paliers', prix_ht = null,
  paliers = '[{"heures": 4, "prix_ht": 124.5}, {"heures": 6, "prix_ht": 152}, {"heures": 12, "prix_ht": 179.5}, {"heures": 24, "prix_ht": 304}]',
  source_url = 'https://fntv.fr/uploads/media/677e46c1c259b_pass-autocar-tarifs-2025-occasionnels.pdf', verifie_le = '2026-11-30',
  note = 'PASS Autocar Occasionnel, zone périphérique, tarifs « sur place » du 1er mai 2025. Demi-journée (4 h) 124,50 € ; journée (12 h) 179,50 € ; 24 h 304 €. Grille 2026 non lue.',
  updated_at = now()
where code = 'paris_peripherie';

-- Disneyland : aucun tarif officiel lisible. Le plus haut relevé : « Bus/Coach €60+ »
-- par jour (paristickets.com, non daté, non officiel). Confiance faible.
update public.autocar_stationnements set
  mode = 'forfait_24h', prix_ht = 60, paliers = '[]',
  source_url = 'https://www.paristickets.com/disneyland-paris/parking/', verifie_le = '2026-11-30',
  note = 'NON OFFICIEL : « Bus/Coach €60+ » par jour (paristickets.com, non daté). parcsetloisirs.fr (14/09/2026) : 40 €/jour pour les véhicules de plus de 9 places, hors parking autocars. Le site officiel refuse la lecture. À confirmer auprès du service groupes.',
  updated_at = now()
where code = 'disneyland_paris';

-- Chantilly : gratuit, d'après le château lui-même.
update public.autocar_stationnements set
  mode = 'gratuit', prix_ht = null, paliers = '[]',
  source_url = 'https://chateaudechantilly.fr/en/frequently-asked-questions/', verifie_le = '2026-11-30',
  note = '« Coach parking is free » (FAQ du château) ; grand parking autocars gratuit à côté du P1. Page non datée.',
  updated_at = now()
where code = 'chantilly_chateau';

-- Étretat : tarifs de la mairie au 1er janvier 2025.
update public.autocar_stationnements set
  mode = 'paliers', prix_ht = null,
  paliers = '[{"heures": 0.5, "prix_ht": 0}, {"heures": 5, "prix_ht": 100}, {"heures": 10, "prix_ht": 200}, {"heures": 10.5, "prix_ht": 300}]',
  source_url = 'https://etretat.fr/demarche/stationnement/', verifie_le = '2026-11-30',
  note = 'Parking du Grand Val, obligatoire pour les autocars (mairie, à compter du 01/01/2025) : moins de 30 min gratuit ; demi-journée (5 h) 100 € ; journée (10 h) 200 € ; 10 h 30 : 300 € (tel qu''affiché). Dépose interdite place de la Mairie. Moins cher : Le Tilleul, à 3 km, 50 € / 100 € (FNTV, 15/06/2026).',
  updated_at = now()
where code = 'etretat';
