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
  const refait = calculerDevis(FIXE, { passagers: 50, enfants: false, jourDevis: JOUR, jours: solutions({ type_prestation: 'aller_simple', passagers: 50, enfants: false, jour_aller: '2027-03-10', heure_aller: H(8) }, CREIL_LILLE, LILLE_CREIL, FIXE.parametres.coef_temps_car, RP) as any[] && (solutions({ type_prestation: 'aller_simple', passagers: 50, enfants: false, jour_aller: '2027-03-10', heure_aller: H(8) }, CREIL_LILLE, LILLE_CREIL, FIXE.parametres.coef_temps_car, RP) as any[])[0].jours })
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
const s2 = solutions({ type_prestation: 'aller_retour', passagers: 50, enfants: false, jour_aller: '2027-03-10', heure_aller: H(8), jour_retour: '2027-03-11', heure_retour: H(16) }, CREIL_LILLE, LILLE_CREIL, FIXE.parametres.coef_temps_car, RP)
verifier(Array.isArray(s2) && s2.length === 2, 'deux façons de faire comparées : le car rentre à vide, ou il reste sur place')
const d2 = estimer(FIXE, RP, { type_prestation: 'aller_retour', passagers: 50, enfants: false, jour_aller: '2027-03-10', heure_aller: H(8), jour_retour: '2027-03-11', heure_retour: H(16) }, CREIL_LILLE, LILLE_CREIL, JOUR)
if (d2.ok && Array.isArray(s2)) {
  const prix = s2.map(x => { const c = calculerDevis(FIXE, { passagers: 50, enfants: false, jourDevis: JOUR, jours: x.jours }); return c.ok ? c.totalTtcCentimes : Infinity })
  verifier(d2.totalTtcCentimes === Math.min(...prix), `la moins chère est retenue : « ${d2.solution} » (${prix.map(p => (p / 100).toFixed(2)).join(' € / ')} €)`)
  const resteSurPlace = calculerDevis(FIXE, { passagers: 50, enfants: false, jourDevis: JOUR, jours: s2[1].jours })
  verifier(resteSurPlace.ok && resteSurPlace.vehicules[0].lignes.some(l => l.code === 'nuit'), 'quand le car reste sur place, la nuit du conducteur est comptée')
} else verifier(false, 'estimation sur deux jours : ' + (d2 as any).raison)
const s4 = solutions({ type_prestation: 'aller_retour', passagers: 50, enfants: false, jour_aller: '2027-03-10', heure_aller: H(8), jour_retour: '2027-03-14', heure_retour: H(16) }, CREIL_LILLE, LILLE_CREIL, FIXE.parametres.coef_temps_car, RP)
verifier(Array.isArray(s4) && s4.length === 1 && s4[0].nom.includes('rentre à vide'), 'retour 4 jours plus tard : le car rentre à vide et revient (pas 4 jours d\'attente facturés)')

console.log('\n— Ce qu\'on ne chiffre pas (estimation sur offres)')
const circ = estimer(FIXE, RP, { type_prestation: 'circuit', passagers: 50, enfants: false, jour_aller: '2027-03-10', heure_aller: H(8) }, CREIL_LILLE, LILLE_CREIL, JOUR)
verifier(!circ.ok && circ.raison.includes('sur offres'), 'circuit : pas d\'estimation, « sur offres des autocaristes »')
const etr = estimer(FIXE, RP, { type_prestation: 'aller_simple', passagers: 50, enfants: false, jour_aller: '2027-03-10', heure_aller: H(8) }, { ...CREIL_LILLE, franceSeulement: false }, LILLE_CREIL, JOUR)
verifier(!etr.ok && etr.raison.includes('hors de France'), 'voyage hors de France : pas d\'estimation')
const tot = estimer(FIXE, RP, { type_prestation: 'aller_simple', passagers: 50, enfants: false, jour_aller: '2027-03-10', heure_aller: H(0, 10) }, CREIL_LILLE, LILLE_CREIL, JOUR)
verifier(!tot.ok, 'prise en charge à 0 h 10 : refusée (pas de prise de service la veille)')
const gros = estimer(FIXE, RP, { type_prestation: 'aller_simple', passagers: 120, enfants: false, jour_aller: '2027-03-10', heure_aller: H(8) }, CREIL_LILLE, LILLE_CREIL, JOUR)
verifier(gros.ok && gros.devis.vehicules.length >= 2, `120 passagers : plusieurs cars (${gros.ok ? gros.devis.vehicules.length : 0})`)

console.log(`\n${ok} contrôles au vert, ${ko} au rouge`)
process.exit(ko ? 1 : 0)
