/**
 * Module AUTOCAR — l'ESTIMATION montrée au client sur la plateforme (AUTOCAR.md § 9).
 *
 * Transforme un formulaire simple en journées de travail du car, essaie les façons légales
 * de faire le voyage et retient la moins chère — avec le MÊME moteur que le devis détaillé
 * (`calculerDevis` : chronotachygraphe, second conducteur, hôtel du conducteur, péages,
 * stationnements, saison, flotte).
 *
 * Ce n'est jamais un prix de la plateforme : c'est une ESTIMATION de référence ; le prix est
 * celui que l'autocariste propose (rapport « Prix instantané plateforme autocar »).
 *
 * Un séjour de plusieurs nuits est chiffré de DEUX façons, et la moins chère gagne : le car
 * rentre à vide et revient chercher le groupe, ou il reste sur place avec son conducteur.
 *
 * Pur : les mesures d'itinéraire (km, durée, km sur route à péage) sont passées en paramètre.
 * Tous les types de voyage sont chiffrés depuis le 2026-12-05 : la mise à disposition et le
 * circuit sur le forfait de kilomètres du réglage `mad_km_inclus_par_jour` (le nom de la
 * solution dit au client sur quoi le chiffre repose), et l'étranger HORS TAXES (`horsTaxes`),
 * la TVA du transport étant celle de l'autocariste. Seul reste refusé un pays absent des
 * réglages : ses péages sont inconnus, et mieux vaut le dire qu'un chiffre faux.
 */
import { calculerDevis, type DemandeDevis, type Devis, type JourVoyage, type SegmentJour, type Trajet } from './devis'
import type { Reglages, Parametres } from './reglages'
import type { ReglagesPlateforme, TypePrestation } from './plateforme'

/** Mesure d'un trajet en voiture (Google), lue par l'adaptateur d'itinéraire. */
export type MesureTrajet = {
  km: number
  minutesVoiture: number
  /** Km parcourus sur des routes signalées « à péage ». */
  kmPeage: number
  /** Le trajet reste-t-il entièrement en France ? */
  franceSeulement: boolean
  /** Kilomètres par pays (code ISO), relevés sur les étapes. Absent = tout en France. */
  kmParPays?: Record<string, number>
  /** Pays d'arrivée (code ISO), pour l'hôtel du conducteur. */
  paysArrivee?: string
  /** Code postal et commune d'arrivée (hôtel du conducteur, stationnement). */
  codePostalArrivee: string | null
  communeArrivee: string | null
  /** Code postal du départ (département de la demande), si Google le donne. */
  codePostalDepart?: string | null
  /** Adresses telles que Google les a comprises (montrées au client pour qu'il vérifie). */
  libelleDepart?: string
  libelleArrivee?: string
}

export type FormulaireEstimation = {
  type_prestation: TypePrestation
  passagers: number
  enfants: boolean
  /** AAAA-MM-JJ et minutes depuis minuit (heure de Paris) de la prise en charge. */
  jour_aller: string
  heure_aller: number
  /** Aller-retour : jour et heure du départ du retour, depuis la destination. */
  jour_retour?: string | null
  heure_retour?: number | null
}

export type Estimation =
  | { ok: true; totalTtcCentimes: number; devis: Devis; solution: string; horsTaxes: boolean }
  | { ok: false; raison: string }

const SERVICE_DEBUT = 30
const SERVICE_FIN = 15
/** Au-delà, le moteur refuse de toute façon la durée du voyage : garde-fou de boucle. */
const NUITS_MAX = 30
const jourPlus = (j: string, n: number) => { const d = new Date(j + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const ecartJours = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86_400_000)

function trajet(libelle: string, m: MesureTrajet, rp: ReglagesPlateforme): Trajet {
  /* Péage d'une VOITURE sur les km à péage ; le moteur le convertit en tarif autocar (classes 3 et 4). */
  return { libelle, km: m.km, minutesVoiture: m.minutesVoiture, kmParPays: m.kmParPays ?? { FR: m.km }, peageVoiture: Math.round(m.kmPeage * rp.peage_voiture_km * 100) / 100 }
}
const route = (t: Trajet): SegmentJour => ({ type: 'route', trajet: t })
const service = (minutes: number, libelle: string): SegmentJour => ({ type: 'service', minutes, libelle })

/** Les façons légales et raisonnables de faire ce voyage (le moteur chiffre chacune). */
export function solutions(
  f: FormulaireEstimation, aller: MesureTrajet, retour: MesureTrajet, pa: Parametres, rp: ReglagesPlateforme,
): { nom: string; jours: JourVoyage[] }[] | string {
  const debut = f.heure_aller - SERVICE_DEBUT
  if (debut < 0) return 'prise en charge trop tôt pour une prise de service le jour même'
  const tAller = trajet('Aller', aller, rp)
  const videRetour = trajet('Retour du car à vide', retour, rp)
  const videAller = trajet('Le car revient chercher le groupe (à vide)', aller, rp)
  const tRetour = trajet('Retour', retour, rp)
  /* L'hôtel du conducteur se choisit sur le LIEU de la nuit : hors de France, le lieu
     « Étranger » des réglages s'applique, et non « Province ». */
  const nuitDest = { pays: aller.paysArrivee ?? 'FR', codePostal: aller.codePostalArrivee, commune: aller.communeArrivee }

  /* ───── Mise à disposition ─────
     Le car et le conducteur sont au groupe, de l'heure de début à l'heure de fin, chaque
     jour. Jusqu'au 2026-12-05 ce cas ne recevait AUCUN PRIX : le client remplissait son
     formulaire et n'obtenait rien.

     Le moteur savait pourtant le chiffrer — heures d'amplitude × prix de l'heure,
     kilomètres × prix du km, plancher journalier. Il lui manquait un seul nombre : les
     kilomètres, que le client ne connaît pas. Le métier répond par un forfait annoncé
     (« journée, N km inclus ») que l'autocariste ajuste dans sa vraie offre : c'est le
     réglage `mad_km_inclus_par_jour`.

     La vitesse n'est pas inventée : elle se déduit du trajet RÉELLEMENT MESURÉ sur place
     par l'itinéraire, donc du profil de route local. Et on ne compte pas de péage : une
     mise à disposition tourne dans une zone, pas sur autoroute. Si le groupe roule
     davantage, c'est l'offre de l'autocariste qui le dira. */
  if (f.type_prestation === 'mise_a_disposition') {
    if (!f.jour_retour || f.heure_retour == null) return 'mise à disposition : dernier jour et heure de fin manquants'
    if (f.jour_retour < f.jour_aller) return 'le dernier jour ne peut pas précéder le premier'
    if (f.heure_retour <= f.heure_aller) return 'l\'heure de fin doit suivre l\'heure de début'
    const joursMad = ecartJours(f.jour_aller, f.jour_retour)
    if (joursMad > NUITS_MAX) return 'mise à disposition trop longue : estimation sur offres'
    const kmJour = pa.mad_km_inclus_par_jour
    const minutesParKm = aller.km > 0 ? aller.minutesVoiture / aller.km : 1.2
    const minutesCar = Math.ceil(kmJour * minutesParKm * pa.coef_temps_car)
    const dureeJour = f.heure_retour - f.heure_aller
    if (minutesCar > dureeJour) return 'les kilomètres compris ne tiennent pas dans la journée demandée : estimation sur offres'
    const trajetJour: Trajet = { libelle: `Kilomètres compris (${kmJour} km par jour)`, km: kmJour, minutesVoiture: Math.round(kmJour * minutesParKm), kmParPays: { FR: kmJour }, peageVoiture: 0 }
    const mad: JourVoyage[] = []
    for (let n = 0; n <= joursMad; n++) {
      mad.push({
        date: jourPlus(f.jour_aller, n), heureDebut: debut,
        segments: [
          service(SERVICE_DEBUT, 'Prise de service'), route(trajetJour),
          { type: 'attente', minutes: dureeJour - minutesCar, libelle: 'Le car est à la disposition du groupe' },
          service(SERVICE_FIN, 'Fin de service'),
        ],
        ...(n < joursMad ? { nuit: nuitDest } : {}),
      })
    }
    return [{ nom: `mise à disposition, ${kmJour} km compris par jour`, jours: mad }]
  }

  /* ───── Circuit de plusieurs jours ─────
     Le car suit le groupe, avec un programme différent chaque jour. Le client le décrit
     en TEXTE LIBRE : on ne peut pas le mesurer, et lui imposer une saisie étape par
     étape ferait fuir la demande.

     L'estimation retient donc la forme la plus courante d'un circuit — on va quelque
     part, on tourne sur place, on revient — et chiffre les journées du milieu au même
     forfait de kilomètres qu'une mise à disposition, faute d'un second chiffre à
     inventer. Le nom de la solution le DIT au client (« circuit, N km d'étapes par
     jour ») : il voit sur quoi le chiffre repose, et l'autocariste chiffrera le vrai
     programme dans son offre.

     Jusqu'au 2026-12-05 un circuit ne recevait aucun prix du tout. */
  if (f.type_prestation === 'circuit') {
    if (!f.jour_retour) return 'circuit : dernier jour manquant'
    const joursCircuit = ecartJours(f.jour_aller, f.jour_retour)
    if (joursCircuit < 1) return 'un circuit dure au moins deux jours'
    if (joursCircuit > NUITS_MAX) return 'circuit trop long : estimation sur offres'
    const kmEtapes = pa.mad_km_inclus_par_jour
    const minParKm = aller.km > 0 ? aller.minutesVoiture / aller.km : 1.2
    const etapes: Trajet = { libelle: `Étapes du jour (${kmEtapes} km)`, km: kmEtapes, minutesVoiture: Math.round(kmEtapes * minParKm), kmParPays: { FR: kmEtapes }, peageVoiture: 0 }
    const circuit: JourVoyage[] = [
      { date: f.jour_aller, heureDebut: debut, segments: [service(SERVICE_DEBUT, 'Prise de service'), route(tAller), service(SERVICE_FIN, 'Fin de service')], nuit: nuitDest },
    ]
    for (let n = 1; n < joursCircuit; n++) {
      circuit.push({ date: jourPlus(f.jour_aller, n), heureDebut: debut, segments: [service(SERVICE_DEBUT, 'Prise de service'), route(etapes), service(SERVICE_FIN, 'Fin de service')], nuit: nuitDest })
    }
    circuit.push({ date: f.jour_retour, heureDebut: debut, segments: [service(SERVICE_DEBUT, 'Prise de service'), route(tRetour), service(SERVICE_FIN, 'Fin de service')] })
    return [{ nom: `circuit, ${kmEtapes} km d’étapes par jour`, jours: circuit }]
  }

  if (f.type_prestation === 'aller_simple' || f.type_prestation === 'transfert') {
    return [{ nom: 'aller, puis retour du car à vide', jours: [{ date: f.jour_aller, heureDebut: debut, segments: [service(SERVICE_DEBUT, 'Prise de service'), route(tAller), route(videRetour), service(SERVICE_FIN, 'Fin de service')] }] }]
  }

  /* Aller-retour. */
  if (!f.jour_retour || f.heure_retour == null) return 'aller-retour : jour et heure du retour manquants'
  if (f.jour_retour < f.jour_aller) return 'le retour ne peut pas précéder l\'aller'
  const arriveeAller = f.heure_aller + Math.ceil(aller.minutesVoiture * pa.coef_temps_car)

  if (f.jour_retour === f.jour_aller) {
    const attente = f.heure_retour - arriveeAller
    if (attente < 0) return 'l\'heure du retour est avant l\'arrivée prévue du car à destination'
    return [{ nom: 'le car attend sur place', jours: [{ date: f.jour_aller, heureDebut: debut, segments: [
      service(SERVICE_DEBUT, 'Prise de service'), route(tAller), { type: 'attente', minutes: attente, libelle: 'Le groupe est sur place' },
      route(tRetour), service(SERVICE_FIN, 'Fin de service')] }] }]
  }

  /* Retour un autre jour : (1) le car rentre à vide et revient ; (2) s'ils sont consécutifs, le car et le conducteur restent sur place. */
  const finRetourDebut = f.heure_retour - SERVICE_DEBUT - Math.ceil(aller.minutesVoiture * pa.coef_temps_car)
  const sol: { nom: string; jours: JourVoyage[] }[] = []
  if (finRetourDebut >= 0) sol.push({ nom: 'le car rentre à vide et revient chercher le groupe', jours: [
    { date: f.jour_aller, heureDebut: debut, segments: [service(SERVICE_DEBUT, 'Prise de service'), route(tAller), route(videRetour), service(SERVICE_FIN, 'Fin de service')] },
    { date: f.jour_retour, heureDebut: finRetourDebut, segments: [service(SERVICE_DEBUT, 'Prise de service'), route(videAller), route(tRetour), service(SERVICE_FIN, 'Fin de service')] },
  ] })
  /* Le car et le conducteur restent sur place, QUEL QUE SOIT le nombre de nuits.

     Avant le 2026-12-05, cette solution n'était proposée que si le retour avait lieu le
     LENDEMAIN. Mesuré ce jour-là sur les cas que le cahier (§ 1) demande de savoir
     chiffrer : Lourdes sur 4 jours et une semaine au ski ne recevaient AUCUN PRIX. Non
     parce que le voyage serait impossible, mais parce que la seule solution restante —
     le car rentre à vide et revient — oblige à faire deux fois la distance dans la même
     journée : 1 860 km pour Lourdes, que la loi refuse (conduite, amplitude, travail
     effectif). Le moteur refusait donc le voyage entier faute d'avoir essayé l'évidence.

     Les jours intermédiaires ne sont PAS des jours de conduite : le conducteur prend un
     court service pour vérifier et déplacer le car, puis il est au repos. On ne promet
     donc pas au groupe que le car est à sa disposition dans la journée — ce serait une
     mise à disposition, qui se chiffre autrement.

     L'immobilisation du car est payée sans qu'on ait à l'inventer ici : le plancher de
     facturation compte les jours de CALENDRIER (`minimum_journee × joursService` dans
     devis.ts), pas les jours roulés. Et chaque nuit porte l'hôtel du conducteur. */
  const nuits = ecartJours(f.jour_aller, f.jour_retour)
  if (nuits >= 1 && nuits <= NUITS_MAX) {
    const surPlace: JourVoyage[] = [
      { date: f.jour_aller, heureDebut: debut, segments: [service(SERVICE_DEBUT, 'Prise de service'), route(tAller), service(SERVICE_FIN, 'Fin de service')], nuit: nuitDest },
    ]
    /* Une journée par nuit passée sur place, la dernière exceptée : elle est le retour. */
    for (let n = 1; n < nuits; n++) {
      surPlace.push({
        date: jourPlus(f.jour_aller, n), heureDebut: 9 * 60,
        segments: [service(SERVICE_DEBUT, 'Prise de service'), service(SERVICE_FIN, 'Fin de service')],
        nuit: nuitDest,
      })
    }
    surPlace.push({ date: f.jour_retour, heureDebut: f.heure_retour - SERVICE_DEBUT, segments: [service(SERVICE_DEBUT, 'Prise de service'), route(tRetour), service(SERVICE_FIN, 'Fin de service')] })
    sol.push({ nom: 'le car et le conducteur restent sur place', jours: surPlace })
  }
  if (!sol.length) return 'retour trop tôt le matin pour que le car revienne à temps : estimation sur offres'
  return sol
}

/** L'estimation : la solution la moins chère que le moteur accepte, ou la raison du refus. */
export function estimer(
  r: Reglages, rp: ReglagesPlateforme, f: FormulaireEstimation, aller: MesureTrajet, retour: MesureTrajet, jourDevis: string,
): Estimation {
  if (!Number.isInteger(f.passagers) || f.passagers < 1) return { ok: false, raison: 'nombre de passagers invalide' }
  const s = solutions(f, aller, retour, r.parametres, rp)
  if (typeof s === 'string') return { ok: false, raison: s }

  /* ───── Hors de France : on estime HORS TAXES, et l'écran l'écrit ─────
     Les taux de TVA du transport de voyageurs ne sont vérifiés que pour la France ; le
     moteur refuse à juste titre d'en inventer un, et refusait donc tout voyage à
     l'étranger — Paris → Madrid n'avait aucun prix.

     Or dans ce modèle ce n'est PAS la plateforme qui facture le transport : le client paie
     l'autocariste, qui porte la TVA et la chiffrera dans son offre. L'estimation peut
     donc légitimement s'arrêter au hors taxes, à condition de le DIRE — c'est ce que
     fait `horsTaxes`, que l'écran lit pour écrire « HT » et non « TTC ».

     Les réglages ne sont pas modifiés : c'est une copie locale, le temps du calcul. Un
     pays absent des réglages reste refusé (péages inconnus), avec sa raison. */
  const horsTaxes = !aller.franceSeulement || !retour.franceSeulement
  const reglages = horsTaxes ? { ...r, pays: r.pays.map(p => ({ ...p, tva_pct: 0 })) } : r

  let meilleure: Estimation | null = null
  const refus: string[] = []
  for (const sol of s) {
    const d: DemandeDevis = { passagers: f.passagers, enfants: f.enfants, jourDevis, jours: sol.jours }
    const res = calculerDevis(reglages, d)
    if (!res.ok) { refus.push(`${sol.nom} : ${res.raisons.join(', ')}`); continue }
    if (!meilleure || (meilleure.ok && res.totalTtcCentimes < meilleure.totalTtcCentimes)) meilleure = { ok: true, totalTtcCentimes: res.totalTtcCentimes, devis: res, solution: sol.nom, horsTaxes }
  }
  return meilleure ?? { ok: false, raison: refus.join(' ; ') }
}
