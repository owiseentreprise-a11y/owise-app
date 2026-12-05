/**
 * autocar-fixe.mts — les réglages de départ du module autocar, recopiés des
 * migrations. Partagés par les contrôles ; test-autocar-reglages --base vérifie
 * que la base dit la même chose.
 */
const { normaliserReglages } = await import('../src/modules/autocar/reglages')

/* Les réglages de départ, recopiés de la migration 20261130090000 — le test 4
   vérifie que la base dit la même chose. */
export const FIXE = normaliserReglages({
  categories: [
    { code: 'minibus', nom: 'Minibus', places_min: 9, places_max: 19, essieux: 2, prise_en_charge: '180', prix_km: '1.80', prix_heure: '45', minimum_journee: '750', minimum_court: '550', ordre: 1, actif: true },
    { code: 'midibus', nom: 'Midibus', places_min: 20, places_max: 35, essieux: 2, prise_en_charge: '220', prix_km: '2.20', prix_heure: '50', minimum_journee: '850', minimum_court: '600', ordre: 2, actif: true },
    { code: 'standard', nom: 'Autocar', places_min: 36, places_max: 55, essieux: 2, prise_en_charge: '280', prix_km: '2.50', prix_heure: '50', minimum_journee: '950', minimum_court: '650', ordre: 3, actif: true },
    { code: 'grand_tourisme', nom: 'Grand tourisme', places_min: 56, places_max: 63, essieux: 3, prise_en_charge: '300', prix_km: '2.60', prix_heure: '50', minimum_journee: '1100', minimum_court: '800', ordre: 4, actif: true },
  ],
  lieux: [
    { code: 'station_ski', nom: 'Station', nuit_conducteur: '180', pays: [], prefixes_postaux: [], communes: [], altitude_min: 1000, mois: [12, 1, 2, 3, 4], priorite: 10, actif: true },
    { code: 'paris', nom: 'Paris', nuit_conducteur: '150', pays: ['FR'], prefixes_postaux: ['75', '92', '93', '94'], communes: [], altitude_min: null, mois: [], priorite: 20, actif: true },
    { code: 'lourdes', nom: 'Lourdes', nuit_conducteur: '75', pays: ['FR'], prefixes_postaux: ['65100'], communes: ['Lourdes'], altitude_min: null, mois: [], priorite: 30, actif: true },
    { code: 'grande_ville', nom: 'Grande ville', nuit_conducteur: '110', pays: ['FR'], prefixes_postaux: [], communes: ['Lyon', 'Marseille', 'Bordeaux', 'Lille', 'Toulouse', 'Nice', 'Nantes', 'Strasbourg', 'Montpellier', 'Rennes'], altitude_min: null, mois: [], priorite: 40, actif: true },
    { code: 'etranger', nom: 'Étranger', nuit_conducteur: '110', pays: ['ES', 'IT', 'DE', 'BE', 'NL', 'CH', 'AT', 'PT', 'GB', 'LU'], prefixes_postaux: [], communes: [], altitude_min: null, mois: [], priorite: 50, actif: true },
    { code: 'defaut', nom: 'Province', nuit_conducteur: '90', pays: [], prefixes_postaux: [], communes: [], altitude_min: null, mois: [], priorite: 1000, actif: true },
  ],
  pays: [
    { code: 'FR', nom: 'France', mode_peage: 'coef_voiture', peage_classe3: '2.5', peage_classe4: '3.4', taxe_par_jour: '0', tva_pct: '10', note: null },
    { code: 'ES', nom: 'Espagne', mode_peage: 'par_km', peage_classe3: '0.1324', peage_classe4: '0.1891', taxe_par_jour: '0', tva_pct: null, note: null },
    { code: 'AT', nom: 'Autriche', mode_peage: 'par_km', peage_classe3: '0.2642', peage_classe4: '0.3680', taxe_par_jour: '0', tva_pct: null, note: null },
    { code: 'CH', nom: 'Suisse', mode_peage: 'aucun', peage_classe3: '0', peage_classe4: '0', taxe_par_jour: '0', tva_pct: null, note: null },
  ],
  saisons: [
    { code: 'printemps', nom: 'Printemps', debut: '04-01', fin: '06-30', jours_semaine: [], majoration_pct: '20', actif: true, note: null },
    { code: 'ete', nom: 'Été', debut: '07-01', fin: '08-31', jours_semaine: [], majoration_pct: '10', actif: true, note: null },
    { code: 'rentree', nom: 'Septembre-octobre', debut: '09-01', fin: '10-31', jours_semaine: [], majoration_pct: '10', actif: true, note: null },
    { code: 'decembre', nom: 'Décembre', debut: '12-01', fin: '12-31', jours_semaine: [], majoration_pct: '20', actif: true, note: null },
  ],
  annulation: [
    { jours_min: 31, jours_max: null, pourcentage: '0' }, { jours_min: 21, jours_max: 30, pourcentage: '30' },
    { jours_min: 8, jours_max: 20, pourcentage: '50' }, { jours_min: 3, jours_max: 7, pourcentage: '75' },
    { jours_min: 1, jours_max: 2, pourcentage: '90' }, { jours_min: 0, jours_max: 0, pourcentage: '100' },
  ],
  options: [
    { code: 'parking', nom: 'Stationnement payant', prix_ht: null, unite: 'au_reel', actif: true, ordre: 1, note: null },
    { code: 'ferry_tunnel', nom: 'Ferries, tunnels, ponts à péage', prix_ht: null, unite: 'au_reel', actif: true, ordre: 2, note: null },
    { code: 'vignettes', nom: 'Vignettes et taxes étrangères', prix_ht: null, unite: 'au_reel', actif: true, ordre: 3, note: null },
    { code: 'wifi', nom: 'Wi-Fi à bord', prix_ht: '14', unite: 'jour_vehicule', actif: true, ordre: 4, note: null },
    { code: 'pmr', nom: 'Autocar accessible (élévateur PMR)', prix_ht: '91', unite: 'jour_vehicule', actif: true, ordre: 5, note: null },
    { code: 'remorque', nom: 'Remorque à bagages', prix_ht: null, unite: 'sur_devis', actif: true, ordre: 6, note: null },
    { code: 'accompagnateur', nom: 'Accompagnateur / guide', prix_ht: null, unite: 'sur_devis', actif: true, ordre: 7, note: null },
    { code: 'siege_enfant', nom: 'Siège enfant / rehausseur', prix_ht: null, unite: 'sur_devis', actif: true, ordre: 8, note: null },
  ],
  /* Recopiés des migrations 20261130210000, 20261130230000, 20261201020000, 20261201030000 et 20261201040000 (sans les notes). */
  stationnements: [
    { code: 'mont_saint_michel', nom: 'Mont-Saint-Michel (parking autocars)', commune: 'Beauvoir', code_postal: '50170', mode: 'paliers', prix_ht: null, paliers: [{ heures: 1, prix_ht: '112.50' }, { heures: 24, prix_ht: '225.00' }], prix_haute_ht: null, mois_haute: [], plafond_jour_ht: null, reservation_obligatoire: true, source_url: 'https://fntv.fr/uploads/media/68ee54a5d0b1e_communique-dispositif-jours-rouges-2026-au-mont-saint-michel.pdf', verifie_le: '2026-11-30', actif: true, note: null },
    { code: 'versailles_place_armes', nom: 'Château de Versailles (place d’Armes)', commune: 'Versailles', code_postal: '78000', mode: 'forfait_passage', prix_ht: '60', paliers: [], prix_haute_ht: null, mois_haute: [], plafond_jour_ht: null, reservation_obligatoire: false, source_url: 'https://en.versailles-tourisme.com/where-to-park-in-versailles', verifie_le: '2026-11-30', actif: true, note: null },
    { code: 'bruges_bargeweg', nom: 'Bruges (parking autocars Bargeweg)', commune: 'Bruges', code_postal: '8000', mode: 'paliers', prix_ht: null, paliers: [{ heures: 1, prix_ht: '29' }, { heures: 5, prix_ht: '44' }, { heures: 12, prix_ht: '55' }, { heures: 24, prix_ht: '55' }], prix_haute_ht: null, mois_haute: [], plafond_jour_ht: null, reservation_obligatoire: false, source_url: 'https://www.interparking.be/en/parkings/bruges/busparking', verifie_le: '2026-11-30', actif: true, note: null },
    { code: 'parc_asterix', nom: 'Parc Astérix (P BUS)', commune: 'Plailly', code_postal: '60128', mode: 'gratuit', prix_ht: null, paliers: [], prix_haute_ht: null, mois_haute: [], plafond_jour_ht: null, reservation_obligatoire: false, source_url: 'https://www.parcasterix.fr/en/associations', verifie_le: '2026-11-30', actif: true, note: null },
    { code: 'giverny', nom: 'Giverny (parking de la Prairie)', commune: 'Giverny', code_postal: '27620', mode: 'gratuit', prix_ht: null, paliers: [], prix_haute_ht: null, mois_haute: [], plafond_jour_ht: null, reservation_obligatoire: false, source_url: 'https://claudemonetgiverny.fr/wp-content/uploads/2026/01/Monet-Tarifs-conditions-groupes-2026.pdf', verifie_le: '2026-11-30', actif: true, note: null },
    { code: 'honfleur', nom: 'Honfleur (parking autocars, bassin Carnot)', commune: 'Honfleur', code_postal: '14600', mode: 'gratuit', prix_ht: null, paliers: [], prix_haute_ht: null, mois_haute: [], plafond_jour_ht: null, reservation_obligatoire: false, source_url: 'https://www.ot-honfleur.fr/en/?p=551', verifie_le: '2026-11-30', actif: true, note: null },
    { code: 'paris_centre', nom: 'Paris, zone centrale (1er-11e, Étoile)', commune: 'Paris', code_postal: null, mode: 'paliers', prix_ht: null, paliers: [{ heures: 2, prix_ht: '124.5' }, { heures: 3, prix_ht: '186.5' }, { heures: 4, prix_ht: '241.5' }, { heures: 6, prix_ht: '304' }], prix_haute_ht: null, mois_haute: [], plafond_jour_ht: null, reservation_obligatoire: true, source_url: 'https://fntv.fr/uploads/media/677e46c1c259b_pass-autocar-tarifs-2025-occasionnels.pdf', verifie_le: '2026-11-30', actif: true, note: null },
    { code: 'paris_peripherie', nom: 'Paris, zone périphérique (12e-20e)', commune: 'Paris', code_postal: null, mode: 'paliers', prix_ht: null, paliers: [{ heures: 4, prix_ht: '124.5' }, { heures: 6, prix_ht: '152' }, { heures: 12, prix_ht: '179.5' }, { heures: 24, prix_ht: '304' }], prix_haute_ht: null, mois_haute: [], plafond_jour_ht: null, reservation_obligatoire: true, source_url: 'https://fntv.fr/uploads/media/677e46c1c259b_pass-autocar-tarifs-2025-occasionnels.pdf', verifie_le: '2026-11-30', actif: true, note: null },
    { code: 'cdg', nom: 'CDG', commune: 'Roissy-en-France', code_postal: '95700', mode: 'paliers', prix_ht: null, paliers: [{ heures: 0.1667, prix_ht: '0' }, { heures: 0.3334, prix_ht: '3' }, { heures: 0.5, prix_ht: '6' }, { heures: 0.6667, prix_ht: '10' }, { heures: 0.8334, prix_ht: '14' }, { heures: 1, prix_ht: '18' }, { heures: 1.5, prix_ht: '28' }, { heures: 2, prix_ht: '38' }, { heures: 2.5, prix_ht: '48' }, { heures: 3, prix_ht: '58' }, { heures: 24, prix_ht: '75' }], prix_haute_ht: null, mois_haute: [], plafond_jour_ht: null, minimum_ht: '60', reservation_obligatoire: false, source_url: 'https://parkingpro.groupe-adp.com/offres-et-tarifs', verifie_le: '2026-11-30', actif: true, note: null },
    { code: 'orly', nom: 'Orly', commune: 'Orly', code_postal: '94390', mode: 'paliers', prix_ht: null, paliers: [{ heures: 0.1667, prix_ht: '0' }, { heures: 0.3334, prix_ht: '3' }, { heures: 0.5, prix_ht: '6' }, { heures: 0.6667, prix_ht: '10' }, { heures: 0.8334, prix_ht: '14' }, { heures: 1, prix_ht: '18' }, { heures: 1.5, prix_ht: '28' }, { heures: 2, prix_ht: '38' }, { heures: 2.5, prix_ht: '48' }, { heures: 3, prix_ht: '58' }, { heures: 24, prix_ht: '75' }], prix_haute_ht: null, mois_haute: [], plafond_jour_ht: null, minimum_ht: '60', reservation_obligatoire: false, source_url: 'https://parkingpro.groupe-adp.com/offres-et-tarifs', verifie_le: '2026-11-30', actif: true, note: null },
    { code: 'beauvais_aeroport', nom: 'Beauvais', commune: 'Tillé', code_postal: '60000', mode: 'paliers', prix_ht: null, paliers: [{ heures: 4, prix_ht: '40' }, { heures: 24, prix_ht: '50' }, { heures: 48, prix_ht: '69' }, { heures: 72, prix_ht: '104' }, { heures: 96, prix_ht: '138' }, { heures: 120, prix_ht: '173' }], prix_haute_ht: null, mois_haute: [], plafond_jour_ht: null, minimum_ht: '40', reservation_obligatoire: false, source_url: 'https://www.aeroportparisbeauvais.com/fileadmin/user_upload/Regles_parking_bus_transport_prive.pdf', verifie_le: '2026-11-30', actif: true, note: null },
    { code: 'lyon_saint_exupery', nom: 'Lyon', commune: 'Colombier-Saugnieu', code_postal: '69124', mode: 'forfait_passage', prix_ht: '50', paliers: [], prix_haute_ht: null, mois_haute: [], plafond_jour_ht: null, minimum_ht: '60', reservation_obligatoire: true, source_url: 'https://transports.lyonaeroports.com/sites/default/files/2024-11/regles-acces-gare-routiere-2025.pdf', verifie_le: '2026-11-30', actif: true, note: null },
    { code: 'bruxelles_zaventem', nom: 'Bruxelles', commune: 'Zaventem', code_postal: '1930', mode: 'paliers', prix_ht: null, paliers: [{ heures: 2, prix_ht: '0' }, { heures: 3, prix_ht: '70' }, { heures: 4, prix_ht: '140' }, { heures: 5, prix_ht: '210' }, { heures: 6, prix_ht: '280' }, { heures: 8, prix_ht: '420' }, { heures: 12, prix_ht: '700' }], prix_haute_ht: null, mois_haute: [], plafond_jour_ht: null, minimum_ht: '60', reservation_obligatoire: false, source_url: 'https://www.brusselsairport.be/en/passenger/mobility/bus/', verifie_le: '2026-11-30', actif: true, note: null },
    { code: 'schiphol', nom: 'Schiphol', commune: 'Schiphol', code_postal: '1118', mode: 'forfait_passage', prix_ht: '33.30', paliers: [], prix_haute_ht: null, mois_haute: [], plafond_jour_ht: null, minimum_ht: '60', reservation_obligatoire: false, source_url: 'https://www.schiphol.nl/en/work-at-schiphol/coaches-at-schiphol', verifie_le: '2026-11-30', actif: true, note: null },
    { code: 'disneyland_paris', nom: 'Disneyland Paris (parking autocars)', commune: 'Chessy', code_postal: '77700', mode: 'forfait_24h', prix_ht: '60', paliers: [], prix_haute_ht: null, mois_haute: [], plafond_jour_ht: null, reservation_obligatoire: false, source_url: 'https://www.paristickets.com/disneyland-paris/parking/', verifie_le: '2026-11-30', actif: true, note: null },
    { code: 'chantilly_chateau', nom: 'Château de Chantilly', commune: 'Chantilly', code_postal: '60500', mode: 'gratuit', prix_ht: null, paliers: [], prix_haute_ht: null, mois_haute: [], plafond_jour_ht: null, reservation_obligatoire: false, source_url: 'https://chateaudechantilly.fr/en/frequently-asked-questions/', verifie_le: '2026-11-30', actif: true, note: null },
    { code: 'etretat', nom: 'Étretat (parking du Grand Val)', commune: 'Étretat', code_postal: '76790', mode: 'paliers', prix_ht: null, paliers: [{ heures: 0.5, prix_ht: '0' }, { heures: 5, prix_ht: '100' }, { heures: 10, prix_ht: '200' }, { heures: 10.5, prix_ht: '300' }], prix_haute_ht: null, mois_haute: [], plafond_jour_ht: null, reservation_obligatoire: false, source_url: 'https://etretat.fr/demarche/stationnement/', verifie_le: '2026-11-30', actif: true, note: null },
  ],
  /* Recopiés de la migration 20261201000000. */
  mentions: [
    { code: 'responsabilite', texte: 'Le transporteur signataire du présent devis est seul responsable envers le client de la bonne exécution de l\'ensemble du transport, y compris lorsqu\'il en confie tout ou partie à un autre transporteur inscrit au registre des transporteurs.', ordre: 1, actif: true },
    { code: 'carburant', texte: 'Le prix pourra être révisé, sur justification, en cas de variation significative des charges du transporteur entre la date du devis et celle du service, notamment du prix du carburant.', ordre: 2, actif: true },
    { code: 'retard_paiement', texte: 'Tout retard de paiement entraîne de plein droit des pénalités égales à trois fois le taux d\'intérêt légal et, pour un client professionnel, une indemnité forfaitaire de 40 € pour frais de recouvrement (Code de commerce, art. L441-10 et D441-5).', ordre: 3, actif: true },
  ],
  joursInterditsEnfants: [{ jour: '2026-08-01', source_url: 'https://www.bison-fute.gouv.fr/' }],
  /* Recopiés des migrations 20261201050000, 20261201060000 et 20261201070000. */
  liaisonsPeage: [
    { code: 'paris_bordeaux', nom: 'Paris ↔ Bordeaux (A10, La Folie-Bessin → Virsac)', passages: [{"barriere": "asf-paris-la-folie-bessin-bordeaux-virsac"}], actif: true, note: null },
    { code: 'paris_nantes', nom: 'Paris ↔ Nantes (A11, La Folie-Bessin → Nantes)', passages: [{"barriere": "asf-paris-la-folie-bessin-nantes"}], actif: true, note: null },
    { code: 'paris_tours', nom: 'Paris ↔ Tours (A10, La Folie-Bessin → Tours centre)', passages: [{"barriere": "asf-paris-la-folie-bessin-tours-centre"}], actif: true, note: null },
    { code: 'lyon_marseille', nom: 'Lyon ↔ Marseille (A7/A8)', passages: [{"barriere": "asf-lyon-marseille-aix"}], actif: true, note: null },
    { code: 'lyon_montpellier', nom: 'Lyon ↔ Montpellier (A7/A9)', passages: [{"barriere": "asf-lyon-montpellier"}], actif: true, note: null },
    { code: 'paris_lyon', nom: 'Paris ↔ Lyon (A6, partie APRR : Fleury-en-Bière → Villefranche-Limas)', passages: [{"entree": "aprr-fleury-en-biere", "sortie": "aprr-villefranche-limas"}], actif: true, note: null },
    { code: 'paris_dijon', nom: 'Paris ↔ Dijon (A6, Fleury-en-Bière → Dijon Sud)', passages: [{"entree": "aprr-fleury-en-biere", "sortie": "aprr-dijon-sud"}], actif: true, note: null },
    { code: 'senlis_paris', nom: 'Senlis ↔ Paris (A1)', passages: [{"entree": "sanef-senlis-n8", "sortie": "sanef-paris-roissy-peage-de-chamant"}], actif: true, note: null },
    { code: 'senlis_lille', nom: 'Senlis ↔ Lille (A1)', passages: [{"entree": "sanef-senlis-n8", "sortie": "sanef-lille-dourges-peage-de-fresnes"}], actif: true, note: null },
    { code: 'paris_lille', nom: 'Paris ↔ Lille (A1)', passages: [{"entree": "sanef-paris-roissy-peage-de-chamant", "sortie": "sanef-lille-dourges-peage-de-fresnes"}], actif: true, note: null },
    { code: 'compiegne_paris', nom: 'Compiègne ↔ Paris (A1)', passages: [{"entree": "sanef-compiegne-ouest-n10", "sortie": "sanef-paris-roissy-peage-de-chamant"}], actif: true, note: null },
    { code: 'compiegne_lille', nom: 'Compiègne ↔ Lille (A1)', passages: [{"entree": "sanef-compiegne-ouest-n10", "sortie": "sanef-lille-dourges-peage-de-fresnes"}], actif: true, note: null },
    { code: 'senlis_calais', nom: 'Senlis ↔ Calais (A1 puis A26)', passages: [{"entree": "sanef-senlis-n8", "sortie": "sanef-calais-peage-de-setques"}], actif: true, note: null },
    { code: 'beauvais_paris', nom: 'Beauvais ↔ Paris (A16)', passages: [{"entree": "sanef-beauvais-centre-n14", "sortie": "sanef-l-isle-adam-peage-d-amblainville"}], actif: true, note: null },
    { code: 'beauvais_amiens', nom: 'Beauvais ↔ Amiens (A16)', passages: [{"entree": "sanef-beauvais-centre-n14", "sortie": "sanef-amiens-sud-peage-de-dury"}], actif: true, note: null },
    { code: 'beauvais_boulogne', nom: 'Beauvais ↔ Boulogne-sur-Mer (A16)', passages: [{"entree": "sanef-beauvais-centre-n14", "sortie": "sanef-boulogne-est-peage-d-herquelingue"}], actif: true, note: null },
    { code: 'paris_reims', nom: 'Paris ↔ Reims (A4)', passages: [{"entree": "sanef-paris-noisy-le-grand-peage-de-coutevroult", "sortie": "sanef-reims-ouest-peage-de-thillois-n22"}], actif: true, note: null },
    { code: 'paris_metz', nom: 'Paris ↔ Metz (A4)', passages: [{"entree": "sanef-paris-noisy-le-grand-peage-de-coutevroult", "sortie": "sanef-metz-a31"}], actif: true, note: null },
    { code: 'paris_strasbourg', nom: 'Paris ↔ Strasbourg (A4)', passages: [{"entree": "sanef-paris-noisy-le-grand-peage-de-coutevroult", "sortie": "sanef-strasbourg-peage-de-schwindratzheim"}], actif: true, note: null },
    { code: 'paris_rouen', nom: 'Paris ↔ Rouen (A13)', passages: [{"entree": "sapn-poissy-orgeval-n7-a-mantes-sud-n12", "sortie": "sapn-criquebeuf-n20-a-maison-brulee-n24-rouen-les-essarts-a139"}], actif: true, note: null },
    { code: 'paris_caen', nom: 'Paris ↔ Caen, route du Mont-Saint-Michel (A13)', passages: [{"entree": "sapn-poissy-orgeval-n7-a-mantes-sud-n12", "sortie": "sapn-caen"}], actif: true, note: null },
    { code: 'paris_deauville', nom: 'Paris ↔ Deauville (A13)', passages: [{"entree": "sapn-poissy-orgeval-n7-a-mantes-sud-n12", "sortie": "sapn-pont-l-eveque-deauville-a132"}], actif: true, note: null },
  ],
  parametres: {
    repas_conducteur: '25', deuxieme_conducteur_minimum: '500', coef_temps_car: '1.150', stationnement_par_jour: '0',
    equipement_hiver_par_jour: '0', majoration_tardive_pct: '15',
    delai_tardif_jours: 28, marge_pct: '0', arrondi_euros: 10, acompte_pct: '30', acompte_total_si_moins_de_jours: 7, age_max_vehicule_ans: 6,
    solde_jours_avant_depart: 7, validite_devis_jours: 30, depassement_heure_jour: '55', depassement_heure_nuit: '82',
    depassement_pas_minutes: 30, nettoyage_exceptionnel_heure: '55', duree_max_court_minutes: 300,
    attente_arrivee_minutes: 60,
    mad_km_inclus_par_jour: 200,
  },
})
