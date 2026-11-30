/**
 * Module AUTOCAR — le « chronotachygraphe virtuel ».
 *
 * Pour une journée de service d'un véhicule (une suite de conduites, d'attentes
 * et de tâches de service), ce fichier calcule ce que le chronotachygraphe
 * enregistrerait — conduite, pauses obligatoires insérées, amplitude — et
 * décide : UN conducteur suffit, il en faut DEUX, ou la journée est
 * IMPOSSIBLE telle quelle (il faut la couper par une nuit).
 *
 * Les limites ci-dessous sont des RÈGLES DE DROIT, pas des prix : elles ne sont
 * pas réglables dans l'administration (un réglage faux produirait un devis
 * illégal). Chacune porte sa source. Vérifiées le 2026-11-29 (AUTOCAR.md § 2).
 *
 * Hypothèse prudente, à confirmer (AUTOCAR.md § 5, point 4) : une ATTENTE du
 * groupe pendant laquelle le conducteur est libre compte comme PAUSE (elle
 * remet à zéro le compteur de conduite continue si elle dure 45 min) et dans
 * l'AMPLITUDE, mais pas dans le travail effectif. C'est le cas d'un mariage
 * ou d'une journée à Disneyland : c'est l'amplitude qui limite la journée.
 */

/* ── Limites légales ─────────────────────────────────────────────────────── */
export const LIMITES = {
  /** Règlement (CE) 561/2006, art. 7 : conduite continue max, puis pause. */
  conduiteContinueMin: 270,
  pauseMin: 45,
  /** Art. 7 : fractionnement 15 + 30 (ou 2 × 15 en occasionnel, non utilisé : plus prudent). */
  pauseFractionPremiereMin: 15,
  pauseFractionSecondeMin: 30,
  /** Art. 6 §1 : conduite journalière 9 h, 10 h deux fois par semaine. */
  conduiteJourMin: 540,
  conduiteJourEtenduMin: 600,
  extensionsParSemaine: 2,
  /** Art. 6 §2 et §3. */
  conduiteSemaineMin: 56 * 60,
  conduiteDeuxSemainesMin: 90 * 60,
  /** Art. 8 §2 et §4 : repos journalier 11 h, réduit 9 h (3 fois entre deux repos hebdomadaires). */
  reposJournalierMin: 11 * 60,
  reposJournalierReduitMin: 9 * 60,
  reposReduitsMax: 3,
  /** Art. 8 §5 : multi-équipage, 9 h de repos dans les 30 h. */
  reposEquipageMin: 9 * 60,
  /** Art. 8 §6 : repos hebdomadaire au plus tard après 6 périodes de 24 h ; §6 bis : 12 en service occasionnel unique. */
  joursAvantReposHebdo: 6,
  joursAvantReposHebdoDerogation: 12,
  /** Code des transports R3312-28 : amplitude du transport occasionnel, 1 conducteur. */
  amplitudeUnMin: 14 * 60,
  /** R3312-10 : amplitude en équipage. */
  amplitudeDeuxMin: 18 * 60,
  /** D3312-6 : travail effectif quotidien. */
  travailJourMin: 10 * 60,
} as const

/* ── Description d'une journée ───────────────────────────────────────────── */
export type Segment =
  /** Conduite, durée déjà corrigée pour un autocar (temps voiture × coefficient). */
  | { type: 'conduite'; minutes: number; libelle?: string }
  /** Le groupe est sur place, le conducteur est libre. */
  | { type: 'attente'; minutes: number; libelle?: string }
  /** Prise ou fin de service, préparation, nettoyage : « autre tâche ». */
  | { type: 'service'; minutes: number; libelle?: string }

export type EvenementPlanning = {
  type: 'conduite' | 'pause_obligatoire' | 'attente' | 'service'
  debut: number   // minutes depuis la prise de service
  fin: number
  libelle?: string
}

export type Journee = {
  /** Conducteurs à bord : 1 ou 2. */
  conducteurs: 1 | 2
  /** Conduite totale (min) — pour 2 conducteurs, partagée entre eux. */
  conduite: number
  /** Conduite max d'UN conducteur ce jour-là (min). */
  conduiteParConducteur: number
  /** Pauses obligatoires ajoutées par le calcul (min) : elles allongent le voyage. */
  pausesAjoutees: number
  /** De la prise à la fin de service (min). */
  amplitude: number
  /** Conduite + tâches de service, par conducteur (min). */
  travailEffectif: number
  /** L'extension à 10 h de conduite est-elle utilisée ? */
  utiliseExtension10h: boolean
  planning: EvenementPlanning[]
  /** Pourquoi la journée est (in)faisable, en clair. */
  constats: string[]
  faisable: boolean
}

const h = (min: number) => `${Math.floor(min / 60)} h ${String(Math.round(min % 60)).padStart(2, '0')}`

/**
 * Déroule la journée avec `conducteurs` conducteurs : insère les pauses
 * obligatoires, mesure l'amplitude, et dit si c'est permis.
 * `extension10hDisponible` : le conducteur peut-il encore utiliser l'une de
 * ses deux journées à 10 h cette semaine ?
 */
export function deroulerJournee(segments: Segment[], conducteurs: 1 | 2, extension10hDisponible = true): Journee {
  const planning: EvenementPlanning[] = []
  let t = 0, conduite = 0, service = 0, pausesAjoutees = 0
  /* Compteur de conduite continue (561/2006 art. 7), et première fraction de 15 min déjà prise. */
  let continue_ = 0, fraction15 = false

  const pause = (min: number, type: 'pause_obligatoire' | 'attente', libelle?: string) => {
    planning.push({ type, debut: t, fin: t + min, libelle })
    t += min
    if (min >= LIMITES.pauseMin || (fraction15 && min >= LIMITES.pauseFractionSecondeMin)) { continue_ = 0; fraction15 = false }
    else if (min >= LIMITES.pauseFractionPremiereMin) fraction15 = true
  }

  for (const s of segments) {
    if (!(s.minutes >= 0) || !Number.isFinite(s.minutes)) throw new Error(`durée invalide : ${JSON.stringify(s)}`)
    if (s.type === 'service') { planning.push({ type: 'service', debut: t, fin: t + s.minutes, libelle: s.libelle }); t += s.minutes; service += s.minutes; continue }
    if (s.type === 'attente') { pause(s.minutes, 'attente', s.libelle); continue }
    /* Conduite : avec UN conducteur, on coupe à 4 h 30 pour la pause obligatoire.
       À deux, ils se relaient et la pause se prend à bord (art. 7, 4e al.) :
       aucun arrêt ajouté. */
    let reste = s.minutes
    while (reste > 0) {
      const possible = conducteurs === 2 ? reste : Math.min(reste, LIMITES.conduiteContinueMin - continue_)
      if (possible <= 0) {
        const duree = fraction15 ? LIMITES.pauseFractionSecondeMin : LIMITES.pauseMin
        pausesAjoutees += duree
        pause(duree, 'pause_obligatoire', 'pause réglementaire')
        continue
      }
      planning.push({ type: 'conduite', debut: t, fin: t + possible, libelle: s.libelle })
      t += possible; conduite += possible; reste -= possible
      if (conducteurs === 1) continue_ += possible
    }
  }

  const amplitude = t
  const conduiteParConducteur = conducteurs === 2 ? Math.ceil(conduite / 2) : conduite
  /* Code des transports D3312-26 : à deux, le temps passé à bord sans conduire
     compte pour 50 % dans le travail effectif. */
  const travailEffectif = conducteurs === 2 ? conduiteParConducteur + (conduite - conduiteParConducteur) * 0.5 + service : conduite + service
  const limiteConduite = extension10hDisponible ? LIMITES.conduiteJourEtenduMin : LIMITES.conduiteJourMin
  const utiliseExtension10h = conduiteParConducteur > LIMITES.conduiteJourMin
  const limiteAmplitude = conducteurs === 2 ? LIMITES.amplitudeDeuxMin : LIMITES.amplitudeUnMin

  const constats: string[] = []
  let faisable = true
  if (conduiteParConducteur > limiteConduite) {
    faisable = false
    constats.push(`${h(conduiteParConducteur)} de conduite${conducteurs === 2 ? ' par conducteur' : ''} : au-delà des ${h(limiteConduite)} permises par jour (règlement 561/2006, art. 6)`)
  } else if (utiliseExtension10h) {
    constats.push(`${h(conduiteParConducteur)} de conduite : utilise l'une des deux journées à 10 h de la semaine (art. 6 §1)`)
  }
  if (amplitude > limiteAmplitude) {
    faisable = false
    constats.push(`amplitude de ${h(amplitude)} : au-delà des ${h(limiteAmplitude)} permises ${conducteurs === 2 ? 'en équipage (R3312-10)' : 'à un conducteur en transport occasionnel (R3312-28)'}`)
  }
  if (travailEffectif > LIMITES.travailJourMin) {
    faisable = false
    constats.push(`${h(travailEffectif)} de travail effectif : au-delà des 10 h par jour (D3312-6)`)
  }
  if (pausesAjoutees > 0) constats.push(`${h(pausesAjoutees)} de pause réglementaire ajoutée${pausesAjoutees > LIMITES.pauseMin ? 's' : ''} au trajet (art. 7)`)
  if (faisable) constats.unshift(`${conducteurs === 1 ? 'Un conducteur suffit' : 'Deux conducteurs'} : ${h(conduite)} de conduite, amplitude ${h(amplitude)}`)

  return { conducteurs, conduite, conduiteParConducteur, pausesAjoutees, amplitude, travailEffectif, utiliseExtension10h, planning, constats, faisable }
}

/**
 * La décision pour une journée : un conducteur si c'est permis, sinon deux,
 * sinon impossible (la journée doit être coupée par une nuit).
 */
export function deciderJournee(segments: Segment[], extension10hDisponible = true): Journee & { decision: 'un_conducteur' | 'deux_conducteurs' | 'impossible' } {
  const un = deroulerJournee(segments, 1, extension10hDisponible)
  if (un.faisable) return { ...un, decision: 'un_conducteur' }
  const deux = deroulerJournee(segments, 2, extension10hDisponible)
  if (deux.faisable) {
    return { ...deux, decision: 'deux_conducteurs', constats: [`Un seul conducteur ne suffit pas : ${un.constats.filter(c => /au-delà/.test(c)).join(' ; ')}`, ...deux.constats] }
  }
  return { ...deux, decision: 'impossible', constats: [`Même à deux conducteurs, la journée n'est pas permise : ${deux.constats.filter(c => /au-delà/.test(c)).join(' ; ')}. Il faut la couper par une nuit.`] }
}

/**
 * Le repos entre deux journées de service d'un même conducteur.
 * `reposReduitsDejaPris` : repos de 9 h déjà utilisés depuis le dernier repos hebdomadaire.
 */
export function verifierRepos(minutesEntreJournees: number, conducteurs: 1 | 2, reposReduitsDejaPris: number): { permis: boolean; reduit: boolean; constat: string } {
  if (conducteurs === 2) {
    const permis = minutesEntreJournees >= LIMITES.reposEquipageMin
    return { permis, reduit: false, constat: permis ? `repos de ${h(minutesEntreJournees)} : suffisant en équipage (9 h, art. 8 §5)` : `repos de ${h(minutesEntreJournees)} : moins des 9 h exigées en équipage (art. 8 §5)` }
  }
  if (minutesEntreJournees >= LIMITES.reposJournalierMin) return { permis: true, reduit: false, constat: `repos de ${h(minutesEntreJournees)} : normal (11 h, art. 8 §2)` }
  if (minutesEntreJournees >= LIMITES.reposJournalierReduitMin && reposReduitsDejaPris < LIMITES.reposReduitsMax) {
    return { permis: true, reduit: true, constat: `repos de ${h(minutesEntreJournees)} : réduit (9 h), ${reposReduitsDejaPris + 1}/3 utilisé(s) (art. 8 §4)` }
  }
  return { permis: false, reduit: false, constat: `repos de ${h(minutesEntreJournees)} : insuffisant (11 h, ou 9 h trois fois au plus entre deux repos hebdomadaires — art. 8)` }
}

/**
 * Un voyage de plusieurs jours : faut-il un repos hebdomadaire en route ?
 * `serviceOccasionnelUnique` : un seul voyage de groupe (dérogation des 12 jours, art. 8 §6 bis).
 */
export function verifierDureeVoyage(joursDeService: number, serviceOccasionnelUnique: boolean): { permis: boolean; constat: string } {
  if (joursDeService <= LIMITES.joursAvantReposHebdo) return { permis: true, constat: `${joursDeService} jour(s) de service : pas de repos hebdomadaire à prévoir en route` }
  if (serviceOccasionnelUnique && joursDeService <= LIMITES.joursAvantReposHebdoDerogation) {
    return { permis: true, constat: `${joursDeService} jours : permis par la dérogation des 12 jours (service occasionnel unique, art. 8 §6 bis) — conduite de nuit (22 h-6 h) à deux conducteurs ou par périodes de 3 h ; repos hebdomadaire compensé au retour` }
  }
  return { permis: false, constat: `${joursDeService} jours : un repos hebdomadaire (45 h, ou 24 h réduit) doit être pris en route, ou le conducteur relayé` }
}
