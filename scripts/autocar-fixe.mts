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
  parametres: {
    repas_conducteur: '25', deuxieme_conducteur_minimum: '500', coef_temps_car: '1.150', stationnement_par_jour: '0',
    equipement_hiver_par_jour: '0', majoration_tardive_pct: '15',
    delai_tardif_jours: 28, marge_pct: '0', arrondi_euros: 10, acompte_pct: '30', acompte_total_si_moins_de_jours: 7, age_max_vehicule_ans: 6,
    solde_jours_avant_depart: 7, validite_devis_jours: 30, depassement_heure_jour: '55', depassement_heure_nuit: '82',
    depassement_pas_minutes: 30, nettoyage_exceptionnel_heure: '55', duree_max_court_minutes: 300,
  },
})
