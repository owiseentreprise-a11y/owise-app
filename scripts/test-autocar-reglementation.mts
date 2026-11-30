/**
 * test-autocar-reglementation.mts — le chronotachygraphe virtuel décide-t-il juste ?
 *
 *   npx tsx scripts/test-autocar-reglementation.mts
 *
 * Des journées réelles, chacune avec la décision attendue ET sa raison :
 * on vérifie le verdict (1 conducteur, 2, impossible) et les chiffres qui le
 * fondent (pauses insérées, amplitude, conduite). Lecture seule, aucun réseau.
 */
const { deciderJournee, deroulerJournee, verifierRepos, verifierDureeVoyage, LIMITES } = await import('../src/modules/autocar/reglementation')
type Seg = Parameters<typeof deciderJournee>[0][number]

let ok = 0, ko = 0
const verifier = (c: boolean, m: string) => { if (c) ok++; else ko++; console.log(`${c ? '\x1b[32m✓' : '\x1b[31m✗'}\x1b[0m ${m}`) }
const H = (h: number, m = 0) => h * 60 + m
const C = (min: number, libelle?: string): Seg => ({ type: 'conduite', minutes: min, libelle })
const A = (min: number, libelle?: string): Seg => ({ type: 'attente', minutes: min, libelle })
const S = (min: number, libelle?: string): Seg => ({ type: 'service', minutes: min, libelle })
const PRISE = S(30, 'prise de service, préparation'), FIN = S(15, 'fin de service')

console.log('\x1b[1m1. Journées types\x1b[0m')
{
  /* Paris → Disneyland, retour le soir : 1 h de route à l'aller, 1 h au retour, 9 h sur place. */
  const j = deciderJournee([PRISE, C(70, 'Paris → Disneyland'), A(H(9)), C(70, 'Disneyland → Paris'), FIN])
  verifier(j.decision === 'un_conducteur' && j.amplitude === H(12, 5), `Disneyland à la journée → ${j.decision}, amplitude ${j.amplitude} min (attendu 1 conducteur, 12 h 05)`)
}
{
  /* Mariage : départ 13 h, 1 h de route, réception 11 h, retour 1 h → fin vers 2 h 45. */
  const j = deciderJournee([PRISE, C(60), A(H(11)), C(60), FIN])
  verifier(j.decision === 'un_conducteur' && j.amplitude === H(13, 45), `mariage avec 11 h d'attente → ${j.decision}, amplitude ${j.amplitude} min (attendu 1 conducteur, 13 h 45 ≤ 14 h)`)
  const j2 = deciderJournee([PRISE, C(60), A(H(12)), C(60), FIN])
  verifier(j2.decision === 'deux_conducteurs' && j2.constats[0].includes('amplitude'), `mariage avec 12 h d'attente → ${j2.decision} (amplitude 14 h 45 > 14 h)`)
}
{
  /* Paris → Lyon et retour dans la journée : 465 km, ~5 h 15 de route en car par sens. */
  const j = deciderJournee([PRISE, C(H(5, 15), 'Paris → Lyon'), A(H(4)), C(H(5, 15), 'Lyon → Paris'), FIN])
  verifier(j.decision === 'deux_conducteurs', `aller-retour Paris-Lyon dans la journée (10 h 30 de conduite) → ${j.decision} (attendu 2 conducteurs)`)
  verifier(j.amplitude === H(15, 15) && j.amplitude <= LIMITES.amplitudeDeuxMin, `… amplitude ${j.amplitude} min = 15 h 15, sous les 18 h de l'équipage`)
}
{
  /* Paris → Lyon aller simple : 5 h 15 de conduite → une pause de 45 min s'insère après 4 h 30. */
  const j = deciderJournee([PRISE, C(H(5, 15), 'Paris → Lyon'), FIN])
  const pauses = j.planning.filter(e => e.type === 'pause_obligatoire')
  verifier(j.decision === 'un_conducteur' && pauses.length === 1 && pauses[0].debut === 30 + 270 && j.pausesAjoutees === 45,
    `Paris → Lyon aller simple → 1 conducteur, une pause de 45 min après 4 h 30 de conduite (à ${pauses[0]?.debut} min)`)
  verifier(j.amplitude === 30 + 315 + 45 + 15, `… le voyage dure ${j.amplitude} min : la pause allonge le trajet de 45 min`)
}
{
  /* Paris → Madrid d'une traite : ~1 300 km, ~15 h de route en car. */
  const seul = deroulerJournee([PRISE, C(H(15), 'Paris → Madrid'), FIN], 1)
  verifier(!seul.faisable, `Paris → Madrid d'une traite à 1 conducteur → interdit (${seul.constats.filter(c => /au-delà/.test(c)).length} limite(s) dépassée(s))`)
  /* Même à deux : chacun conduit 7 h 30, et les 7 h 30 passées à côté comptent
     pour moitié (D3312-26) → 7 h 30 + 3 h 45 + 45 min de service = 12 h de
     travail effectif, au-delà des 10 h (D3312-6). Il faut une nuit en route. */
  const j = deciderJournee([PRISE, C(H(15), 'Paris → Madrid'), FIN])
  verifier(j.decision === 'impossible' && j.travailEffectif === H(12), `… même à 2 conducteurs → ${j.decision} : ${j.travailEffectif} min de travail effectif chacun (attendu 12 h > 10 h) — nuit en route`)
  /* La limite réelle à deux : (600 - 45) / 0,75 = 740 min ≈ 12 h 20 de conduite. */
  const limite = deciderJournee([PRISE, C(740), FIN]), audela = deciderJournee([PRISE, C(744), FIN])
  verifier(limite.decision === 'deux_conducteurs' && audela.decision === 'impossible', `à deux conducteurs, 12 h 20 de conduite passent, 12 h 24 non (travail effectif ${limite.travailEffectif} puis ${audela.travailEffectif} min)`)
  const trop = deciderJournee([PRISE, C(H(20), 'trajet de 20 h'), FIN])
  verifier(trop.decision === 'impossible', `20 h de route d'une traite → ${trop.decision} (au-delà des 18 h d'amplitude et des 10 h par conducteur) : couper par une nuit`)
}
{
  /* 9 h 30 de conduite : permis à un conducteur SEULEMENT s'il lui reste une journée à 10 h cette semaine. */
  const avec = deciderJournee([S(15), C(H(9, 30)), S(10)], true)
  const sans = deciderJournee([S(15), C(H(9, 30)), S(10)], false)
  verifier(avec.decision === 'un_conducteur' && avec.utiliseExtension10h, '9 h 30 de conduite avec une journée à 10 h disponible → 1 conducteur (extension utilisée)')
  verifier(sans.decision === 'deux_conducteurs', '9 h 30 de conduite sans journée à 10 h disponible → 2 conducteurs')
}

console.log('\n\x1b[1m2. Pauses fractionnées\x1b[0m')
{
  /* 3 h de route, 20 min d'arrêt (1re fraction de 15), 1 h 30 de route, 35 min d'arrêt (2e fraction de 30) : le compteur repart à zéro. */
  const j = deroulerJournee([C(180), A(20), C(90), A(35), C(240)], 1)
  verifier(j.pausesAjoutees === 0, `pause prise en 15 + 30 par les arrêts du groupe → aucune pause ajoutée (${j.pausesAjoutees} min)`)
  /* Arrêt de 10 min seulement : ne compte pas, la pause tombe à 4 h 30. */
  const k = deroulerJournee([C(180), A(10), C(120)], 1)
  verifier(k.pausesAjoutees === 45, `un arrêt de 10 min ne compte pas comme pause → 45 min ajoutées (${k.pausesAjoutees})`)
  /* Une attente de 2 h au milieu remet le compteur à zéro. */
  const l = deroulerJournee([C(240), A(120), C(240)], 1)
  verifier(l.pausesAjoutees === 0, 'une attente de 2 h au milieu de 8 h de route → aucune pause à ajouter')
}

console.log('\n\x1b[1m3. Repos entre deux jours\x1b[0m')
verifier(verifierRepos(H(11), 1, 0).permis && !verifierRepos(H(11), 1, 0).reduit, '11 h entre deux journées → repos normal')
verifier(verifierRepos(H(9, 30), 1, 2).permis && verifierRepos(H(9, 30), 1, 2).reduit, '9 h 30 avec 2 repos réduits déjà pris → 3e repos réduit permis')
verifier(!verifierRepos(H(9, 30), 1, 3).permis, '9 h 30 avec 3 repos réduits déjà pris → interdit')
verifier(!verifierRepos(H(8, 30), 1, 0).permis, '8 h 30 de repos → interdit')
verifier(verifierRepos(H(9), 2, 3).permis, 'à deux conducteurs, 9 h suffisent')

console.log('\n\x1b[1m4. Voyages de plusieurs jours\x1b[0m')
verifier(verifierDureeVoyage(6, false).permis, '6 jours de service → pas de repos hebdomadaire en route')
verifier(!verifierDureeVoyage(7, false).permis, '7 jours hors service occasionnel unique → repos hebdomadaire ou relais')
verifier(verifierDureeVoyage(10, true).permis, 'circuit de 10 jours (voyage de groupe unique) → permis par la dérogation des 12 jours')
verifier(!verifierDureeVoyage(13, true).permis, '13 jours → au-delà de la dérogation')

console.log('\n\x1b[1m5. Garde-fous\x1b[0m')
let leve = false; try { deroulerJournee([C(-5)], 1) } catch { leve = true }
verifier(leve, 'une durée négative est refusée, pas ignorée')
leve = false; try { deroulerJournee([C(NaN)], 1) } catch { leve = true }
verifier(leve, 'une durée vide est refusée')

console.log(`\n${ko === 0 ? '\x1b[32m' : '\x1b[31m'}\x1b[1m${ok} contrôle(s) réussi(s), ${ko} échec(s)\x1b[0m`)
process.exit(ko === 0 ? 0 : 1)
