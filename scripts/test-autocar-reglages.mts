/**
 * test-autocar-reglages.mts — les réglages du module autocar sont-ils sûrs ?
 *
 *   npx tsx scripts/test-autocar-reglages.mts            (cas fixes seulement)
 *   npx tsx scripts/test-autocar-reglages.mts --base     (+ les réglages RÉELS lus en base)
 *
 * 1. Le contrôle de cohérence repère un trou, un chevauchement, un prix
 *    négatif, l'absence du lieu par défaut.
 * 2. Le bon véhicule pour 1 à 64 passagers.
 * 3. Le bon prix de nuit selon le lieu et la saison (Paris, Lourdes, ski en
 *    hiver et en été, grande ville, étranger, province).
 * 4. Avec --base : les réglages en base passent ce contrôle, et toute la plage
 *    9 → 63 passagers a un véhicule.
 * Lecture seule.
 */
import { readFileSync } from 'fs'
const { normaliserReglages, problemesReglages, categoriePour, lieuPour } = await import('../src/modules/autocar/reglages')

let ok = 0, ko = 0
const verifier = (c: boolean, m: string) => { if (c) ok++; else ko++; console.log(`${c ? '\x1b[32m✓' : '\x1b[31m✗'}\x1b[0m ${m}`) }

/* Les réglages de départ, recopiés de la migration 20261130090000 — le test 4
   vérifie que la base dit la même chose. */
const FIXE = normaliserReglages({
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
  parametres: {
    repas_conducteur: '25', deuxieme_conducteur_minimum: '500', coef_temps_car: '1.150', stationnement_par_jour: '0',
    equipement_hiver_par_jour: '0', majoration_haute_saison_pct: '20', mois_haute_saison: [], majoration_tardive_pct: '15',
    delai_tardif_jours: 28, marge_pct: '0', arrondi_euros: 10, acompte_pct: '30', acompte_total_si_moins_de_jours: 30, age_max_vehicule_ans: 6,
  },
})

console.log('\x1b[1m1. Contrôle de cohérence\x1b[0m')
verifier(problemesReglages(FIXE).length === 0, `réglages de départ cohérents${problemesReglages(FIXE).length ? ' : ' + problemesReglages(FIXE).join(' | ') : ''}`)
const copie = () => structuredClone(FIXE)
{ const r = copie(); r.categories[2].places_min = 37; verifier(problemesReglages(r).some(p => /tranches/.test(p)), 'un trou entre deux tranches de places est signalé (35 → 37)') }
{ const r = copie(); r.categories[1].places_max = 40; verifier(problemesReglages(r).some(p => /tranches/.test(p)), 'un chevauchement est signalé (midibus jusqu’à 40, autocar dès 36)') }
{ const r = copie(); r.categories[0].prix_km = -1; verifier(problemesReglages(r).some(p => /prix_km/.test(p)), 'un prix négatif est signalé') }
{ const r = copie(); r.categories[0].prix_km = NaN; verifier(problemesReglages(r).some(p => /prix_km/.test(p)), 'un prix vide est signalé') }
{ const r = copie(); r.lieux = r.lieux.filter(l => l.code !== 'defaut'); verifier(problemesReglages(r).some(p => /defaut/.test(p)), 'l’absence du lieu par défaut est signalée') }
{ const r = copie(); r.parametres.coef_temps_car = 0.9; verifier(problemesReglages(r).some(p => /coef_temps_car/.test(p)), 'un autocar plus rapide qu’une voiture est refusé') }
{ const r = copie(); r.parametres.mois_haute_saison = [13]; verifier(problemesReglages(r).some(p => /mois/.test(p)), 'un mois 13 est refusé') }

console.log('\n\x1b[1m2. Le bon véhicule\x1b[0m')
for (const [pax, attendu] of [[8, null], [9, 'minibus'], [19, 'minibus'], [20, 'midibus'], [35, 'midibus'], [36, 'standard'], [55, 'standard'], [56, 'grand_tourisme'], [63, 'grand_tourisme'], [64, null]] as const) {
  const c = categoriePour(FIXE, pax)?.code ?? null
  verifier(c === attendu, `${pax} passagers → ${c ?? 'aucun véhicule seul'} (attendu ${attendu ?? 'aucun'})`)
}
{ const r = copie(); r.categories[0].actif = false; verifier(categoriePour(r, 12) === null, 'une catégorie désactivée n’est plus proposée') }

console.log('\n\x1b[1m3. Le bon prix de nuit\x1b[0m')
const cas: [string, Parameters<typeof lieuPour>[1], string][] = [
  ['Paris 8e', { pays: 'FR', codePostal: '75008', commune: 'Paris', mois: 5 }, 'paris'],
  ['Saint-Denis (93)', { pays: 'FR', codePostal: '93200', commune: 'Saint-Denis', mois: 5 }, 'paris'],
  ['Lourdes par le code postal', { pays: 'FR', codePostal: '65100', commune: 'Lourdes', mois: 4 }, 'lourdes'],
  ['Lourdes par le nom seul', { pays: 'FR', codePostal: null, commune: 'Lourdes', mois: 4 }, 'lourdes'],
  ['Val Thorens en février (2 300 m)', { pays: 'FR', codePostal: '73440', commune: 'Les Belleville', altitude: 2300, mois: 2 }, 'station_ski'],
  ['Val Thorens en juillet', { pays: 'FR', codePostal: '73440', commune: 'Les Belleville', altitude: 2300, mois: 7 }, 'defaut'],
  ['Zermatt en janvier (Suisse, 1 600 m)', { pays: 'CH', codePostal: '3920', commune: 'Zermatt', altitude: 1600, mois: 1 }, 'station_ski'],
  ['Lyon', { pays: 'FR', codePostal: '69002', commune: 'Lyon', mois: 9 }, 'grande_ville'],
  ['Saint-Étienne (pas dans la liste)', { pays: 'FR', codePostal: '42000', commune: 'Saint-Étienne', mois: 9 }, 'defaut'],
  ['Madrid', { pays: 'ES', codePostal: '28013', commune: 'Madrid', mois: 9 }, 'etranger'],
  ['Creil', { pays: 'FR', codePostal: '60100', commune: 'Creil', mois: 9 }, 'defaut'],
  ['Lourdes écrit « LOURDES »', { pays: 'FR', codePostal: null, commune: 'LOURDES', mois: 4 }, 'lourdes'],
]
for (const [nom, ou, attendu] of cas) {
  const l = lieuPour(FIXE, ou)
  verifier(l?.code === attendu, `${nom} → ${l?.code ?? 'aucun'} (${l ? l.nuit_conducteur + ' €' : '—'}), attendu ${attendu}`)
}

if (process.argv.includes('--base')) {
  console.log('\n\x1b[1m4. Réglages réels, lus en base\x1b[0m')
  for (const l of readFileSync('.env.local', 'utf8').split('\n')) { const i = l.indexOf('='); if (i > 0 && !process.env[l.slice(0, i).trim()]) process.env[l.slice(0, i).trim()] = l.slice(i + 1).trim().replace(/^["'](.*)["']$/, '$1') }
  const { createClient } = await import('@supabase/supabase-js')
  const { lireReglagesAutocar } = await import('../src/modules/autocar/adaptateurs/supabase')
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
  const reel = await lireReglagesAutocar(sb as never)
  const pb = problemesReglages(reel)
  verifier(pb.length === 0, `réglages en base cohérents${pb.length ? ' : ' + pb.join(' | ') : ''}`)
  const sansVehicule = Array.from({ length: 55 }, (_, i) => i + 9).filter(p => !categoriePour(reel, p))
  verifier(sansVehicule.length === 0, `de 9 à 63 passagers, chaque groupe a un véhicule${sansVehicule.length ? ' — sans : ' + sansVehicule.join(', ') : ''}`)
  verifier(JSON.stringify(reel.categories) === JSON.stringify(FIXE.categories), 'les catégories en base sont celles validées le 2026-11-30')
}

console.log(`\n${ko === 0 ? '\x1b[32m' : '\x1b[31m'}\x1b[1m${ok} contrôle(s) réussi(s), ${ko} échec(s)\x1b[0m`)
process.exit(ko === 0 ? 0 : 1)
