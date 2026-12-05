/**
 * test-autocar-estimation.mts — l'estimation montrée au client est-elle juste et prudente ?
 *
 *   npx tsx scripts/test-autocar-estimation.mts
 *
 * Lecture seule, réglages de départ (scripts/autocar-fixe.mts). Mesures d'itinéraire relevées
 * sur Google le 2026-12-01 (Directions, étapes marquées « Route à péage »).
 */
const { estimer, solutions } = await import('../src/modules/autocar/estimation')
const { calculerDevis } = await import('../src/modules/autocar/devis')
const { FIXE } = await import('./autocar-fixe.mjs')
const P = await import('../src/modules/autocar/plateforme')

let ok = 0, ko = 0
const verifier = (c: boolean, m: string) => { if (c) ok++; else ko++; console.log(`${c ? '\x1b[32m✓' : '\x1b[31m✗'}\x1b[0m ${m}`) }

const RP = P.normaliserPlateforme({ parametres: {
  commission_taux_defaut: 15, offres_max: 6, delai_reponse_heures: 24, confirmation_tacite_jours: 7, exclusion_note_min: 4, exclusion_avis_min: 3,
  registre_age_max_jours: 7, cgu_transporteur_version: '2026-12-01', documents_obligatoires: ['registre', 'licence', 'assurance_rc', 'urssaf', 'kbis'],
  estimation_ecart_bas_pourcent: 20, anti_contournement_mois: 12, mode: 'lancement', delai_reponse_circuit_heures: 48, carte_obligatoire: false,
  pieces_avant_signature: ['assurance_rc'], commission_delai_paiement_jours: 30, peage_voiture_km: 0.11,
}, taux: [] })
verifier(P.problemesPlateforme(RP).length === 0, 'réglages de la plateforme cohérents')

/* Mesures réelles (Google, 2026-12-01). */
const CREIL_LILLE = { km: 178, minutesVoiture: 116, kmPeage: 150, franceSeulement: true, codePostalArrivee: '59000', communeArrivee: 'Lille' }
const LILLE_CREIL = { ...CREIL_LILLE, codePostalArrivee: '60100', communeArrivee: 'Creil' }
const CREIL_BEAUVAIS = { km: 46, minutesVoiture: 39, kmPeage: 0, franceSeulement: true, codePostalArrivee: '60000', communeArrivee: 'Beauvais' }
const BEAUVAIS_CREIL = { ...CREIL_BEAUVAIS, codePostalArrivee: '60100', communeArrivee: 'Creil' }
const JOUR = '2026-12-01'
const H = (h: number, m = 0) => h * 60 + m
const lig = (d: any, code: string) => d.vehicules[0].lignes.find((l: any) => l.code === code)

console.log('\n— Aller simple Creil → Lille, 50 passagers')
const as = estimer(FIXE, RP, { type_prestation: 'aller_simple', passagers: 50, enfants: false, jour_aller: '2027-03-10', heure_aller: H(8) }, CREIL_LILLE, LILLE_CREIL, JOUR)
verifier(as.ok, `estimation obtenue${as.ok ? ` : ${(as.totalTtcCentimes / 100).toFixed(2)} € TTC` : ' : ' + (as as any).raison}`)
if (as.ok) {
  verifier(lig(as.devis, 'km')?.quantite === 356, `le retour du car à vide est compté : 356 km (obtenu ${lig(as.devis, 'km')?.quantite})`)
  const pe = lig(as.devis, 'peages')
  verifier(pe && Math.abs(pe.montant - 82.5) < 0.01, `péages : 2 × 150 km à péage × 0,11 € × 2,5 (car 2 essieux) = 82,50 € HT (obtenu ${pe?.montant}) — grille officielle Chamant → Lille : 2 × 39,80 € = 79,60 €`)
  const refait = calculerDevis(FIXE, { passagers: 50, enfants: false, jourDevis: JOUR, jours: solutions({ type_prestation: 'aller_simple', passagers: 50, enfants: false, jour_aller: '2027-03-10', heure_aller: H(8) }, CREIL_LILLE, LILLE_CREIL, FIXE.parametres, RP) as any[] && (solutions({ type_prestation: 'aller_simple', passagers: 50, enfants: false, jour_aller: '2027-03-10', heure_aller: H(8) }, CREIL_LILLE, LILLE_CREIL, FIXE.parametres, RP) as any[])[0].jours })
  verifier(refait.ok && refait.totalTtcCentimes === as.totalTtcCentimes, 'même montant que le devis détaillé du moteur : une seule règle de calcul')
}
const tr = estimer(FIXE, RP, { type_prestation: 'transfert', passagers: 50, enfants: false, jour_aller: '2027-03-10', heure_aller: H(8) }, CREIL_LILLE, LILLE_CREIL, JOUR)
verifier(tr.ok && as.ok && tr.totalTtcCentimes === as.totalTtcCentimes, 'un transfert se chiffre comme un aller simple')

console.log('\n— Aller-retour dans la journée Creil → Beauvais')
const ar = estimer(FIXE, RP, { type_prestation: 'aller_retour', passagers: 40, enfants: true, jour_aller: '2027-03-10', heure_aller: H(9), jour_retour: '2027-03-10', heure_retour: H(17) }, CREIL_BEAUVAIS, BEAUVAIS_CREIL, JOUR)
verifier(ar.ok && ar.solution === 'le car attend sur place', `le car attend sur place (${ar.ok ? (ar.totalTtcCentimes / 100).toFixed(2) + ' € TTC' : (ar as any).raison})`)
if (ar.ok) verifier(!lig(ar.devis, 'peages'), 'aucune route à péage entre Creil et Beauvais : aucun péage compté')
const arTot = estimer(FIXE, RP, { type_prestation: 'aller_retour', passagers: 40, enfants: false, jour_aller: '2027-03-10', heure_aller: H(9), jour_retour: '2027-03-10', heure_retour: H(9, 20) }, CREIL_BEAUVAIS, BEAUVAIS_CREIL, JOUR)
verifier(!arTot.ok && arTot.raison.includes('avant l\'arrivée'), 'retour prévu avant que le car soit arrivé : refusé, avec la raison')

console.log('\n— Aller-retour sur deux jours Creil → Lille')
const s2 = solutions({ type_prestation: 'aller_retour', passagers: 50, enfants: false, jour_aller: '2027-03-10', heure_aller: H(8), jour_retour: '2027-03-11', heure_retour: H(16) }, CREIL_LILLE, LILLE_CREIL, FIXE.parametres, RP)
verifier(Array.isArray(s2) && s2.length === 2, 'deux façons de faire comparées : le car rentre à vide, ou il reste sur place')
const d2 = estimer(FIXE, RP, { type_prestation: 'aller_retour', passagers: 50, enfants: false, jour_aller: '2027-03-10', heure_aller: H(8), jour_retour: '2027-03-11', heure_retour: H(16) }, CREIL_LILLE, LILLE_CREIL, JOUR)
if (d2.ok && Array.isArray(s2)) {
  const prix = s2.map(x => { const c = calculerDevis(FIXE, { passagers: 50, enfants: false, jourDevis: JOUR, jours: x.jours }); return c.ok ? c.totalTtcCentimes : Infinity })
  verifier(d2.totalTtcCentimes === Math.min(...prix), `la moins chère est retenue : « ${d2.solution} » (${prix.map(p => (p / 100).toFixed(2)).join(' € / ')} €)`)
  const resteSurPlace = calculerDevis(FIXE, { passagers: 50, enfants: false, jourDevis: JOUR, jours: s2[1].jours })
  verifier(resteSurPlace.ok && resteSurPlace.vehicules[0].lignes.some(l => l.code === 'nuit'), 'quand le car reste sur place, la nuit du conducteur est comptée')
} else verifier(false, 'estimation sur deux jours : ' + (d2 as any).raison)
const s4 = solutions({ type_prestation: 'aller_retour', passagers: 50, enfants: false, jour_aller: '2027-03-10', heure_aller: H(8), jour_retour: '2027-03-14', heure_retour: H(16) }, CREIL_LILLE, LILLE_CREIL, FIXE.parametres, RP)
/* Avant le 2026-12-05, « le car reste sur place » n'était proposé QUE pour un retour le
   lendemain, et ce contrôle exigeait une seule solution au-delà. L'intention était juste :
   ne pas facturer des journées d'immobilisation là où le car peut rentrer au dépôt. Mais
   le verrou traitait mal cette crainte — il faisait refuser TOUT séjour lointain. Mesuré
   le 2026-12-05 : Lourdes sur 4 jours et une semaine au ski ne recevaient AUCUN PRIX,
   parce que la seule solution restante oblige à faire deux fois la distance dans la même
   journée (1 860 km pour Lourdes), ce que la loi refuse.

   La COMPARAISON suffit à protéger l'intention d'origine. Mesuré le même jour sur
   Creil → Lille : le car rentre à vide dès 4 jours (5 478 € contre 5 819 €), et à 7 jours
   (8 613 € contre 9 317 €). L'immobilisation n'est donc jamais facturée pour rien. */
console.log('\n— Mise à disposition (chiffrée depuis le 2026-12-05 ; elle ne l’était pas)')
{
  const mad = (jourFin: string, hFin: number) => estimer(FIXE, RP, { type_prestation: 'mise_a_disposition', passagers: 50, enfants: false, jour_aller: '2027-03-10', heure_aller: H(8), jour_retour: jourFin, heure_retour: hFin }, CREIL_LILLE as never, CREIL_LILLE as never, JOUR)

  const jour1 = mad('2027-03-10', H(18))
  verifier(jour1.ok, 'mise à disposition d’une journée : un prix sort' + (jour1.ok ? ` (${(jour1.totalTtcCentimes / 100).toFixed(0)} €)` : ` — ${(jour1 as { raison: string }).raison}`))
  verifier(jour1.ok && jour1.solution.includes(`${FIXE.parametres.mad_km_inclus_par_jour} km`), 'le forfait de kilomètres annoncé est celui du réglage, pas un chiffre écrit en dur')

  /* Les kilomètres facturés sont bien ceux du forfait : on les relit sur la ligne du devis. */
  if (jour1.ok) {
    const ligneKm = jour1.devis.vehicules.flatMap(v => v.lignes).find(l => l.code === 'km')
    verifier(!!ligneKm && Math.round(ligneKm.quantite) === FIXE.parametres.mad_km_inclus_par_jour, `une journée facture ${FIXE.parametres.mad_km_inclus_par_jour} km (obtenu ${ligneKm ? Math.round(ligneKm.quantite) : 'aucune ligne'})`)
  }

  /* Trois jours : le conducteur dort sur place les deux premières nuits, pas la dernière. */
  const jour3 = mad('2027-03-12', H(18))
  verifier(jour3.ok, 'mise à disposition de trois jours : un prix sort' + (jour3.ok ? ` (${(jour3.totalTtcCentimes / 100).toFixed(0)} €)` : ` — ${(jour3 as { raison: string }).raison}`))
  if (jour3.ok) {
    const nuitees = jour3.devis.vehicules.flatMap(v => v.lignes).filter(l => l.code === 'nuit').length
    verifier(nuitees === 2, `trois jours sur place : 2 nuits d’hôtel, pas 3 (obtenu ${nuitees})`)
    verifier(jour1.ok && jour3.totalTtcCentimes > jour1.totalTtcCentimes, 'trois jours coûtent plus cher qu’un seul')
  }

  /* Ce qu'on refuse, et en le DISANT : une fin avant le début, et une journée trop courte
     pour les kilomètres annoncés. Mieux vaut « sur offres » qu'un chiffre faux. */
  const enversee = mad('2027-03-10', H(7))
  verifier(!enversee.ok && enversee.raison.includes('fin'), 'heure de fin avant le début : refusée, et la raison le dit')
  const tropCourte = mad('2027-03-10', H(9))
  verifier(!tropCourte.ok && tropCourte.raison.includes('ne tiennent pas'), 'une heure pour 200 km : refusée, estimation sur offres')
}
verifier(Array.isArray(s4) && s4.length === 2, 'retour 4 jours plus tard : les DEUX façons de faire sont proposées')
if (Array.isArray(s4) && s4.length === 2) {
  const p4 = s4.map(x => { const c = calculerDevis(FIXE, { passagers: 50, enfants: false, jourDevis: JOUR, jours: x.jours }); return c.ok ? c.totalTtcCentimes : Infinity })
  const gagnante = s4[p4.indexOf(Math.min(...p4))]
  verifier(gagnante.nom.includes('rentre à vide'), `destination PROCHE sur 4 jours : le car rentre à vide, l'immobilisation n'est pas facturée (${p4.map(p => (p / 100).toFixed(0)).join(' € / ')} €)`)
}

/* Et l'inverse : une destination LOINTAINE doit recevoir un prix, au lieu d'un refus.
   Creil → Lourdes, mesuré sur Google le 2026-12-05 : 930 km, 9 h, 850 km à péage. */
const CREIL_LOURDES = { km: 930, minutesVoiture: 540, kmPeage: 850, franceSeulement: true, codePostalArrivee: '65100', communeArrivee: 'Lourdes' }
const sejourLoin = estimer(FIXE, RP, { type_prestation: 'aller_retour', passagers: 50, enfants: false, jour_aller: '2027-03-10', heure_aller: H(6), jour_retour: '2027-03-14', heure_retour: H(14) }, CREIL_LOURDES as never, CREIL_LOURDES as never, JOUR)
verifier(sejourLoin.ok, 'Lourdes sur 4 jours : un prix sort, au lieu d\'un refus' + (sejourLoin.ok ? ` (${(sejourLoin.totalTtcCentimes / 100).toFixed(0)} €)` : ` — ${(sejourLoin as { raison: string }).raison}`))
verifier(sejourLoin.ok && sejourLoin.solution.includes('restent sur place'), 'Lourdes : le car reste sur place — rentrer à vide y est illégal (1 860 km dans la journée)')
verifier(sejourLoin.ok && sejourLoin.devis.vehicules.some(v => v.lignes.some(l => l.code === 'nuit')), 'Lourdes : les nuits d\'hôtel du conducteur sont comptées')

console.log('\n— Circuit de plusieurs jours (chiffré depuis le 2026-12-05 ; il ne l’était pas)')
{
  const circuit = (dernier: string) => estimer(FIXE, RP, { type_prestation: 'circuit', passagers: 50, enfants: false, jour_aller: '2027-03-10', heure_aller: H(8), jour_retour: dernier, heure_retour: null }, CREIL_LILLE as never, LILLE_CREIL as never, JOUR)

  const c4 = circuit('2027-03-13')
  verifier(c4.ok, 'circuit de 4 jours : un prix sort' + (c4.ok ? ` (${(c4.totalTtcCentimes / 100).toFixed(0)} €)` : ` — ${(c4 as { raison: string }).raison}`))
  /* Le nom de la solution est montré au client : il doit DIRE sur quoi le chiffre repose. */
  verifier(c4.ok && c4.solution.includes(`${FIXE.parametres.mad_km_inclus_par_jour} km d’étapes`), 'le client lit sur quoi l’estimation repose : « N km d’étapes par jour »')
  if (c4.ok) {
    const lignes = c4.devis.vehicules.flatMap(v => v.lignes)
    /* Aller + retour + 2 journées d'étapes : les kilomètres doivent tous y être. */
    const km = Math.round(lignes.find(l => l.code === 'km')?.quantite ?? 0)
    const attendu = CREIL_LILLE.km + LILLE_CREIL.km + 2 * FIXE.parametres.mad_km_inclus_par_jour
    verifier(km === attendu, `kilomètres du circuit : aller + retour + 2 jours d’étapes = ${attendu} km (obtenu ${km})`)
    verifier(lignes.filter(l => l.code === 'nuit').length === 3, `4 jours de circuit : 3 nuits d’hôtel (obtenu ${lignes.filter(l => l.code === 'nuit').length})`)
  }

  /* Un circuit d'un seul jour n'est pas un circuit : on le refuse en le disant. */
  const c1 = circuit('2027-03-10')
  verifier(!c1.ok && c1.raison.includes('au moins deux jours'), 'circuit d’un seul jour : refusé, et la raison le dit')
}

console.log('\n— Ce qu\'on ne chiffre pas (estimation sur offres)')
const etr = estimer(FIXE, RP, { type_prestation: 'aller_simple', passagers: 50, enfants: false, jour_aller: '2027-03-10', heure_aller: H(8) }, { ...CREIL_LILLE, franceSeulement: false }, LILLE_CREIL, JOUR)
/* Avant le 2026-12-05, un voyage hors de France ne recevait AUCUN PRIX : les taux de TVA
   n’étant vérifiés que pour la France, le moteur refusait plutôt que d’en inventer un.
   Or ce n’est pas Owise qui facture le transport : la TVA est celle de l’autocariste.
   L’estimation s’arrête donc au HORS TAXES, et le dit. */
verifier(etr.ok, 'voyage hors de France : un prix sort' + (etr.ok ? ` (${(etr.totalTtcCentimes / 100).toFixed(0)} € HT)` : ` — ${(etr as { raison: string }).raison}`))
verifier(etr.ok && etr.horsTaxes, 'et il est marqué HORS TAXES : l’écran écrira « HT », pas « TTC »')
verifier(etr.ok && etr.devis.tvaCentimes === 0, 'aucune TVA n’est inventée sur un voyage étranger')

/* En France, rien ne change : la TVA reste calculée et le prix reste TTC. */
const enFrance = estimer(FIXE, RP, { type_prestation: 'aller_simple', passagers: 50, enfants: false, jour_aller: '2027-03-10', heure_aller: H(8) }, CREIL_LILLE, LILLE_CREIL, JOUR)
verifier(enFrance.ok && !enFrance.horsTaxes && enFrance.devis.tvaCentimes > 0, 'un voyage en France reste TTC, TVA comprise')

/* Un pays absent des réglages reste refusé, et la raison le nomme : ses péages sont inconnus. */
const BELGIQUE = { km: 300, minutesVoiture: 200, kmPeage: 250, franceSeulement: false, kmParPays: { FR: 180, BE: 120 }, paysArrivee: 'BE', codePostalArrivee: null, communeArrivee: 'Bruxelles' }
const be = estimer(FIXE, RP, { type_prestation: 'aller_simple', passagers: 50, enfants: false, jour_aller: '2027-03-10', heure_aller: H(8) }, BELGIQUE as never, BELGIQUE as never, JOUR)
verifier(!be.ok && be.raison.includes('BE'), 'pays absent des réglages : refusé, et la raison le nomme')
const tot = estimer(FIXE, RP, { type_prestation: 'aller_simple', passagers: 50, enfants: false, jour_aller: '2027-03-10', heure_aller: H(0, 10) }, CREIL_LILLE, LILLE_CREIL, JOUR)
verifier(!tot.ok, 'prise en charge à 0 h 10 : refusée (pas de prise de service la veille)')
const gros = estimer(FIXE, RP, { type_prestation: 'aller_simple', passagers: 120, enfants: false, jour_aller: '2027-03-10', heure_aller: H(8) }, CREIL_LILLE, LILLE_CREIL, JOUR)
verifier(gros.ok && gros.devis.vehicules.length >= 2, `120 passagers : plusieurs cars (${gros.ok ? gros.devis.vehicules.length : 0})`)

console.log(`\n${ok} contrôles au vert, ${ko} au rouge`)
process.exit(ko ? 1 : 0)
