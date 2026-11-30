/**
 * Module AUTOCAR — combien de véhicules, et lesquels, pour un groupe.
 *
 * Un groupe de 100 personnes ne tient dans aucun car (le plus grand fait 63
 * places, sans double étage) : il en faut au moins deux. Ce fichier choisit la
 * COMBINAISON LA MOINS CHÈRE qui transporte tout le monde, puis répartit les
 * passagers entre les véhicules de façon équilibrée (100 → 50 + 50, pas 63 + 37).
 *
 * Le prix d'un véhicule pour CE voyage (km, heures, conducteurs, péages, nuits)
 * est calculé ailleurs et passé ici par `prixVehicule` : ce fichier ne connaît
 * aucun prix, il compare. Chaque véhicule aura sa propre ligne sur le devis.
 */
import type { Categorie } from './reglages'

export type Vehicule = { categorie: Categorie; passagers: number; prix: number }
export type Composition = { vehicules: Vehicule[]; total: number }

/** Au-delà, on ne chiffre pas automatiquement : un devis à la main s'impose. */
export const PASSAGERS_MAX_AUTO = 500

/**
 * La combinaison la moins chère qui offre au moins `passagers` places.
 * À prix égal, le moins de véhicules possible (moins de conducteurs, plus simple).
 * null si aucune catégorie active ou si le groupe dépasse PASSAGERS_MAX_AUTO.
 */
export function compositionFlotte(
  passagers: number,
  categories: Categorie[],
  prixVehicule: (c: Categorie) => number | null,
): Composition | null {
  if (!Number.isInteger(passagers) || passagers < 1 || passagers > PASSAGERS_MAX_AUTO) return null
  const offres = categories
    .filter(c => c.actif)
    .map(c => ({ c, prix: prixVehicule(c) }))
    .filter((o): o is { c: Categorie; prix: number } => o.prix != null && Number.isFinite(o.prix) && o.prix > 0)
  if (offres.length === 0) return null
  const capMax = Math.max(...offres.map(o => o.c.places_max))

  /* Programmation dynamique sur le nombre de places offertes : meilleur[s] =
     la combinaison la moins chère offrant EXACTEMENT s places. On cherche
     ensuite le meilleur s >= passagers (s < passagers + capMax suffit). */
  const borne = passagers + capMax
  type Etat = { cout: number; nb: number; choix: number[] }
  const meilleur: (Etat | null)[] = Array(borne + 1).fill(null)
  meilleur[0] = { cout: 0, nb: 0, choix: [] }
  for (let s = 0; s <= borne; s++) {
    const e = meilleur[s]
    if (!e) continue
    offres.forEach((o, i) => {
      const t = s + o.c.places_max
      if (t > borne) return
      const cand = { cout: e.cout + o.prix, nb: e.nb + 1, choix: [...e.choix, i] }
      const actuel = meilleur[t]
      if (!actuel || cand.cout < actuel.cout - 1e-9 || (Math.abs(cand.cout - actuel.cout) < 1e-9 && cand.nb < actuel.nb)) meilleur[t] = cand
    })
  }
  let retenu: Etat | null = null
  for (let s = passagers; s <= borne; s++) {
    const e = meilleur[s]
    if (!e) continue
    if (!retenu || e.cout < retenu.cout - 1e-9 || (Math.abs(e.cout - retenu.cout) < 1e-9 && e.nb < retenu.nb)) retenu = e
  }
  if (!retenu) return null

  const choisis = retenu.choix.map(i => offres[i]).sort((a, b) => b.c.places_max - a.c.places_max)
  const repartition = repartirPassagers(passagers, choisis.map(o => o.c.places_max))
  return {
    vehicules: choisis.map((o, i) => ({ categorie: o.c, passagers: repartition[i], prix: o.prix })),
    total: retenu.cout,
  }
}

/**
 * Répartit les passagers au prorata des capacités, sans jamais dépasser une
 * capacité : 100 dans 55 + 55 → 50 + 50 ; 100 dans 63 + 55 → 53 + 47.
 */
export function repartirPassagers(passagers: number, capacites: number[]): number[] {
  const totalCap = capacites.reduce((a, b) => a + b, 0)
  if (passagers > totalCap) throw new Error(`${passagers} passagers pour ${totalCap} places`)
  const parts = capacites.map(c => Math.min(c, Math.floor((passagers * c) / totalCap)))
  let reste = passagers - parts.reduce((a, b) => a + b, 0)
  /* Le reste va d'abord aux véhicules les moins remplis, en proportion. */
  while (reste > 0) {
    let i = -1, taux = Infinity
    parts.forEach((p, k) => { if (p < capacites[k] && p / capacites[k] < taux) { taux = p / capacites[k]; i = k } })
    parts[i]++
    reste--
  }
  return parts
}
