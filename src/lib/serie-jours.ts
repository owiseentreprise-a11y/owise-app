/**
 * Une série « par jour » pour les graphiques de l'administration.
 *
 * Règle : un graphique intitulé « N derniers jours » montre N jours du
 * CALENDRIER de Paris, jours vides compris. Jamais les N derniers jours
 * « ayant eu de l'activité » : un jour sans visiteur est une information,
 * et le faire disparaître fait croire que la mesure s'est arrêtée.
 *
 * (Défaut réel, constaté le 2026-11-05 et corrigé le 2026-12-03 : le
 * graphique du tunnel trié puis coupé à 14 entrées sautait les jours vides et
 * comptait les jours en temps universel ; il semblait figé au 29 novembre.)
 *
 * Contrôle : `npx tsx scripts/test-serie-jours.mts`.
 */
import { aujourdhuiParis, decalerJour, jourParis } from './heure'

export type JourSerie = { jour: string; n: number }

/** Les `nbJours` derniers jours parisiens, du plus ancien à aujourd'hui inclus. */
export function derniersJours(nbJours: number, aujourdhui: string = aujourdhuiParis()): string[] {
  return Array.from({ length: nbJours }, (_, i) => decalerJour(aujourdhui, i - (nbJours - 1)))
}

/** Compte des instants (ex. `created_at`) par jour de Paris, sur une fenêtre complète. */
export function serieParJour(instants: Iterable<string>, nbJours: number, aujourdhui?: string): JourSerie[] {
  const compte = new Map<string, number>()
  for (const t of instants) {
    const j = jourParis(t)
    if (j) compte.set(j, (compte.get(j) ?? 0) + 1)
  }
  return derniersJours(nbJours, aujourdhui).map(jour => ({ jour, n: compte.get(jour) ?? 0 }))
}

/** Complète une série déjà agrégée ailleurs (ex. PostHog) : les jours absents valent 0. */
export function completerSerie(valeurs: Map<string, number>, nbJours: number, aujourdhui?: string): JourSerie[] {
  return derniersJours(nbJours, aujourdhui).map(jour => ({ jour, n: valeurs.get(jour) ?? 0 }))
}
