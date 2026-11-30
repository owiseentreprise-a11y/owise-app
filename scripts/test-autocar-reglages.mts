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
const { normaliserReglages, problemesReglages, categoriePour, lieuPour, saisonPour, pourcentageAnnulation, echeancier, prixDepassementHeures } = await import('../src/modules/autocar/reglages')
const { compositionFlotte, repartirPassagers } = await import('../src/modules/autocar/flotte')

let ok = 0, ko = 0
const verifier = (c: boolean, m: string) => { if (c) ok++; else ko++; console.log(`${c ? '\x1b[32m✓' : '\x1b[31m✗'}\x1b[0m ${m}`) }

const { FIXE } = await import('./autocar-fixe.mjs')

console.log('\x1b[1m1. Contrôle de cohérence\x1b[0m')
verifier(problemesReglages(FIXE).length === 0, `réglages de départ cohérents${problemesReglages(FIXE).length ? ' : ' + problemesReglages(FIXE).join(' | ') : ''}`)
const copie = () => structuredClone(FIXE)
{ const r = copie(); r.categories[2].places_min = 37; verifier(problemesReglages(r).some(p => /tranches/.test(p)), 'un trou entre deux tranches de places est signalé (35 → 37)') }
{ const r = copie(); r.categories[1].places_max = 40; verifier(problemesReglages(r).some(p => /tranches/.test(p)), 'un chevauchement est signalé (midibus jusqu’à 40, autocar dès 36)') }
{ const r = copie(); r.categories[0].prix_km = -1; verifier(problemesReglages(r).some(p => /prix_km/.test(p)), 'un prix négatif est signalé') }
{ const r = copie(); r.categories[0].prix_km = NaN; verifier(problemesReglages(r).some(p => /prix_km/.test(p)), 'un prix vide est signalé') }
{ const r = copie(); r.lieux = r.lieux.filter(l => l.code !== 'defaut'); verifier(problemesReglages(r).some(p => /defaut/.test(p)), 'l’absence du lieu par défaut est signalée') }
{ const r = copie(); r.parametres.coef_temps_car = 0.9; verifier(problemesReglages(r).some(p => /coef_temps_car/.test(p)), 'un autocar plus rapide qu’une voiture est refusé') }
{ const r = copie(); r.saisons[0].debut = '13-01'; verifier(problemesReglages(r).some(p => /saison printemps/.test(p)), 'une saison au 13e mois est refusée') }
{ const r = copie(); r.saisons[0].majoration_pct = 500; verifier(problemesReglages(r).some(p => /majoration/.test(p)), 'une majoration de 500 % est refusée') }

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

console.log('\n\x1b[1m4. La saison du jour de départ\x1b[0m')
for (const [jour, attendu, pct] of [
  ['2027-03-31', null, 0], ['2027-04-01', 'printemps', 20], ['2027-06-30', 'printemps', 20], ['2027-07-01', 'ete', 10],
  ['2027-10-31', 'rentree', 10], ['2027-11-15', null, 0], ['2026-12-24', 'decembre', 20], ['2027-01-02', null, 0],
] as const) {
  const x = saisonPour(FIXE, jour)
  verifier((x?.code ?? null) === attendu && (x?.majoration_pct ?? 0) === pct, `départ le ${jour} → ${x?.nom ?? 'hors saison'} (+${x?.majoration_pct ?? 0} %)`)
}
{ const r = copie(); r.saisons.push({ code: 'fetes', nom: 'Fêtes', debut: '12-20', fin: '01-05', jours_semaine: [], majoration_pct: 30, actif: true, note: null })
  verifier(saisonPour(r, '2027-01-03')?.code === 'fetes', 'une période qui passe le 31 décembre couvre le 3 janvier')
  verifier(saisonPour(r, '2026-12-22')?.majoration_pct === 30, 'deux périodes le même jour : la plus forte (30 %), pas le cumul (50 %)') }
{ const r = copie(); r.saisons.push({ code: 'samedis', nom: 'Samedis de juin', debut: '06-01', fin: '06-30', jours_semaine: [6], majoration_pct: 35, actif: true, note: null })
  verifier(saisonPour(r, '2027-06-12')?.code === 'samedis', 'le samedi 12 juin 2027 prend la majoration des samedis')
  verifier(saisonPour(r, '2027-06-14')?.code === 'printemps', 'le lundi 14 juin 2027 reste au printemps') }
{ const r = copie(); r.saisons[0].actif = false; verifier(saisonPour(r, '2027-05-10') === null, 'une saison désactivée ne s’applique plus') }

console.log('\n\x1b[1m5. Plusieurs véhicules pour un grand groupe\x1b[0m')
/* Prix d'un véhicule pour un voyage donné : ici une journée de 200 km / 9 h
   avec les réglages de départ (le vrai calcul viendra du moteur de devis). */
const prixJour = (c: typeof FIXE.categories[number]) => Math.max(c.minimum_journee, c.prise_en_charge + 200 * c.prix_km + 9 * c.prix_heure)
const desc = (comp: ReturnType<typeof compositionFlotte>) => comp ? comp.vehicules.map(v => `${v.categorie.code}(${v.passagers})`).join(' + ') + ` = ${Math.round(comp.total)} €` : 'aucune'
for (const [pax, nbAttendu] of [[45, 1], [63, 1], [64, 2], [100, 2], [126, 2], [127, 3], [200, 4]] as const) {
  const comp = compositionFlotte(pax, FIXE.categories, prixJour)
  const places = comp ? comp.vehicules.reduce((a, v) => a + v.categorie.places_max, 0) : 0
  const tous = comp ? comp.vehicules.reduce((a, v) => a + v.passagers, 0) : 0
  const depasse = comp ? comp.vehicules.some(v => v.passagers > v.categorie.places_max) : true
  verifier(!!comp && comp.vehicules.length === nbAttendu && tous === pax && places >= pax && !depasse, `${pax} personnes → ${desc(comp)} (attendu ${nbAttendu} véhicule(s), tout le monde assis)`)
}
{ /* La combinaison retenue est vraiment la moins chère : comparaison avec TOUTES les combinaisons de 1 à 4 véhicules. */
  const cats = FIXE.categories
  let pire = 0
  for (let pax = 1; pax <= 200; pax++) {
    let mini = Infinity
    const essayer = (reste: number, depuis: number, cout: number, nb: number) => {
      if (reste <= 0) { mini = Math.min(mini, cout); return }
      if (nb === 4) return
      for (let i = depuis; i < cats.length; i++) essayer(reste - cats[i].places_max, i, cout + prixJour(cats[i]), nb + 1)
    }
    essayer(pax, 0, 0, 0)
    const comp = compositionFlotte(pax, cats, prixJour)
    if (mini < Infinity && comp && comp.total > mini + 1e-6) pire++
  }
  verifier(pire === 0, `de 1 à 200 personnes, la combinaison retenue n’est jamais plus chère que la meilleure trouvée à la main (${pire} écart)`)
}
verifier(JSON.stringify(repartirPassagers(100, [55, 55])) === '[50,50]', '100 personnes dans 2 cars de 55 places → 50 + 50')
verifier(JSON.stringify(repartirPassagers(100, [63, 55])) === '[53,47]', '100 personnes dans 63 + 55 places → 53 + 47 (au prorata)')
verifier(repartirPassagers(118, [63, 55]).join('+') === '63+55', '118 personnes dans 63 + 55 places → complets')
verifier(compositionFlotte(501, FIXE.categories, prixJour) === null, 'au-delà de 500 personnes : pas de prix automatique')
verifier(compositionFlotte(40, FIXE.categories, () => null) === null, 'sans prix de véhicule : pas de composition inventée')

console.log('\n\x1b[1m6. Conditions de vente\x1b[0m')
for (const [jours, pct] of [[60, 0], [31, 0], [30, 30], [21, 30], [20, 50], [8, 50], [7, 75], [3, 75], [2, 90], [1, 90], [0, 100], [-1, 100]] as const) {
  verifier(pourcentageAnnulation(FIXE, jours) === pct, `annulation à ${jours} jour(s) du départ → ${pourcentageAnnulation(FIXE, jours)} % (attendu ${pct} %, contrat type art. 11)`)
}
{ const r = copie(); r.annulation = r.annulation.filter(x => x.jours_min !== 8); verifier(problemesReglages(r).some(p => /trou/.test(p)), 'un palier manquant (8-20 jours) est signalé') }
{ const r = copie(); r.annulation.find(x => x.jours_min === 21)!.pourcentage = 60; verifier(problemesReglages(r).some(p => /plus cher/.test(p)), 'annuler plus tôt ne peut pas coûter plus cher que plus tard') }
{ const r = copie(); r.annulation = r.annulation.filter(x => x.jours_min !== 8); verifier(pourcentageAnnulation(r, 10) === 100, 'barème troué : on facture 100 %, jamais 0 % par erreur') }
{ const e = echeancier(FIXE, 135300, '2027-03-01', '2027-05-10')
  verifier(e.acompteCentimes === 40590 && e.soldeCentimes === 94710 && e.jourSolde === '2027-05-03' && !e.toutALaReservation,
    `1 353,00 € réservé le 1er mars pour le 10 mai → acompte ${e.acompteCentimes / 100} €, solde ${e.soldeCentimes / 100} € le ${e.jourSolde}`) }
{ const e = echeancier(FIXE, 135300, '2027-05-05', '2027-05-10')
  verifier(e.toutALaReservation && e.acompteCentimes === 135300 && e.soldeCentimes === 0, 'réservé 5 jours avant le départ → tout à la réservation') }
{ const e = echeancier(FIXE, 100001, '2027-01-01', '2027-06-01'); verifier(e.acompteCentimes + e.soldeCentimes === 100001, 'acompte + solde = total, au centime près') }
{ const r = copie(); r.parametres.acompte_total_si_moins_de_jours = 3; verifier(problemesReglages(r).some(p => /déjà en retard/.test(p)), 'paiement total à moins de 3 jours mais solde à J-7 : incohérence signalée') }
verifier(prixDepassementHeures(FIXE, 45, 18 * 60) === 55, `45 min de dépassement à 18 h → 2 demi-heures × 27,50 € = ${prixDepassementHeures(FIXE, 45, 18 * 60)} € HT`)
verifier(prixDepassementHeures(FIXE, 10, 22 * 60) === 41, `10 min à 22 h → une demi-heure de nuit = ${prixDepassementHeures(FIXE, 10, 22 * 60)} € HT`)
verifier(prixDepassementHeures(FIXE, 0, 12 * 60) === 0, 'aucun dépassement → 0 €')
{ const r = copie(); r.options[0].prix_ht = 12; verifier(problemesReglages(r).some(p => /option parking/.test(p)), 'une option « au réel » avec un prix fixe est signalée') }

if (process.argv.includes('--base')) {
  console.log('\n\x1b[1m7. Réglages réels, lus en base\x1b[0m')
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
  /* Ce qui fait le prix : dates, jours, majoration, activation — pas le libellé. */
  const sansNote = (x: { code: string; debut: string; fin: string; jours_semaine: number[]; majoration_pct: number; actif: boolean }[]) =>
    JSON.stringify([...x].map(y => [y.code, y.debut, y.fin, y.jours_semaine, y.majoration_pct, y.actif]).sort())
  verifier(sansNote(reel.saisons) === sansNote(FIXE.saisons), 'les saisons en base sont celles de départ')
  verifier(JSON.stringify(reel.annulation) === JSON.stringify(FIXE.annulation), 'le barème d’annulation en base est celui du contrat type')
  verifier(JSON.stringify(reel.parametres) === JSON.stringify(FIXE.parametres), 'les réglages généraux en base sont ceux de départ')
  verifier(JSON.stringify(reel.options.map(o => [o.code, o.prix_ht, o.unite])) === JSON.stringify(FIXE.options.map(o => [o.code, o.prix_ht, o.unite])), 'les options en base sont celles de départ')
  const sansTexte = (x: typeof FIXE.stationnements) => JSON.stringify(x.map(({ note, nom, ...reste }) => reste))
  verifier(sansTexte(reel.stationnements) === sansTexte(FIXE.stationnements), `les lieux de stationnement en base sont ceux de départ (${reel.stationnements.length} lieux)`)
  verifier(JSON.stringify(reel.mentions) === JSON.stringify(FIXE.mentions), `les mentions du devis en base sont celles de départ (${reel.mentions.length})`)
  verifier(JSON.stringify(reel.joursInterditsEnfants) === JSON.stringify(FIXE.joursInterditsEnfants), 'les jours interdits aux enfants en base sont ceux de départ')
  verifier(JSON.stringify(reel.liaisonsPeage) === JSON.stringify(FIXE.liaisonsPeage), `les trajets d’autoroute en base sont ceux de départ (${reel.liaisonsPeage.length})`)
}

console.log(`\n${ko === 0 ? '\x1b[32m' : '\x1b[31m'}\x1b[1m${ok} contrôle(s) réussi(s), ${ko} échec(s)\x1b[0m`)
process.exit(ko === 0 ? 0 : 1)
