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
 * Pas d'estimation (refus explicite) pour un circuit, une mise à disposition ou un voyage hors
 * de France : mieux vaut « estimation sur offres » qu'un chiffre faux.
 */
import { calculerDevis, type DemandeDevis, type Devis, type JourVoyage, type SegmentJour, type Trajet } from './devis'
import type { Reglages } from './reglages'
import type { ReglagesPlateforme, TypePrestation } from './plateforme'

/** Mesure d'un trajet en voiture (Google), lue par l'adaptateur d'itinéraire. */
export type MesureTrajet = {
  km: number
  minutesVoiture: number
  /** Km parcourus sur des routes signalées « à péage ». */
  kmPeage: number
  /** Le trajet reste-t-il entièrement en France ? */
  franceSeulement: boolean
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
  | { ok: true; totalTtcCentimes: number; devis: Devis; solution: string }
  | { ok: false; raison: string }

const SERVICE_DEBUT = 30
const SERVICE_FIN = 15
/** Au-delà, le moteur refuse de toute façon la durée du voyage : garde-fou de boucle. */
const NUITS_MAX = 30
const jourPlus = (j: string, n: number) => { const d = new Date(j + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const ecartJours = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86_400_000)

function trajet(libelle: string, m: MesureTrajet, rp: ReglagesPlateforme): Trajet {
  /* Péage d'une VOITURE sur les km à péage ; le moteur le convertit en tarif autocar (classes 3 et 4). */
  return { libelle, km: m.km, minutesVoiture: m.minutesVoiture, kmParPays: { FR: m.km }, peageVoiture: Math.round(m.kmPeage * rp.peage_voiture_km * 100) / 100 }
}
const route = (t: Trajet): SegmentJour => ({ type: 'route', trajet: t })
const service = (minutes: number, libelle: string): SegmentJour => ({ type: 'service', minutes, libelle })

/** Les façons légales et raisonnables de faire ce voyage (le moteur chiffre chacune). */
export function solutions(
  f: FormulaireEstimation, aller: MesureTrajet, retour: MesureTrajet, coefTempsCar: number, rp: ReglagesPlateforme,
): { nom: string; jours: JourVoyage[] }[] | string {
  if (f.type_prestation === 'circuit' || f.type_prestation === 'mise_a_disposition') return 'circuit ou mise à disposition : estimation sur offres des autocaristes'
  if (!aller.franceSeulement || !retour.franceSeulement) return 'voyage hors de France : estimation sur offres des autocaristes'
  const debut = f.heure_aller - SERVICE_DEBUT
  if (debut < 0) return 'prise en charge trop tôt pour une prise de service le jour même'
  const tAller = trajet('Aller', aller, rp)
  const videRetour = trajet('Retour du car à vide', retour, rp)
  const videAller = trajet('Le car revient chercher le groupe (à vide)', aller, rp)
  const tRetour = trajet('Retour', retour, rp)
  const nuitDest = { pays: 'FR', codePostal: aller.codePostalArrivee, commune: aller.communeArrivee }

  if (f.type_prestation === 'aller_simple' || f.type_prestation === 'transfert') {
    return [{ nom: 'aller, puis retour du car à vide', jours: [{ date: f.jour_aller, heureDebut: debut, segments: [service(SERVICE_DEBUT, 'Prise de service'), route(tAller), route(videRetour), service(SERVICE_FIN, 'Fin de service')] }] }]
  }

  /* Aller-retour. */
  if (!f.jour_retour || f.heure_retour == null) return 'aller-retour : jour et heure du retour manquants'
  if (f.jour_retour < f.jour_aller) return 'le retour ne peut pas précéder l\'aller'
  const arriveeAller = f.heure_aller + Math.ceil(aller.minutesVoiture * coefTempsCar)

  if (f.jour_retour === f.jour_aller) {
    const attente = f.heure_retour - arriveeAller
    if (attente < 0) return 'l\'heure du retour est avant l\'arrivée prévue du car à destination'
    return [{ nom: 'le car attend sur place', jours: [{ date: f.jour_aller, heureDebut: debut, segments: [
      service(SERVICE_DEBUT, 'Prise de service'), route(tAller), { type: 'attente', minutes: attente, libelle: 'Le groupe est sur place' },
      route(tRetour), service(SERVICE_FIN, 'Fin de service')] }] }]
  }

  /* Retour un autre jour : (1) le car rentre à vide et revient ; (2) s'ils sont consécutifs, le car et le conducteur restent sur place. */
  const finRetourDebut = f.heure_retour - SERVICE_DEBUT - Math.ceil(aller.minutesVoiture * coefTempsCar)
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
  const s = solutions(f, aller, retour, r.parametres.coef_temps_car, rp)
  if (typeof s === 'string') return { ok: false, raison: s }
  let meilleure: Estimation | null = null
  const refus: string[] = []
  for (const sol of s) {
    const d: DemandeDevis = { passagers: f.passagers, enfants: f.enfants, jourDevis, jours: sol.jours }
    const res = calculerDevis(r, d)
    if (!res.ok) { refus.push(`${sol.nom} : ${res.raisons.join(', ')}`); continue }
    if (!meilleure || (meilleure.ok && res.totalTtcCentimes < meilleure.totalTtcCentimes)) meilleure = { ok: true, totalTtcCentimes: res.totalTtcCentimes, devis: res, solution: sol.nom }
  }
  return meilleure ?? { ok: false, raison: refus.join(' ; ') }
}
