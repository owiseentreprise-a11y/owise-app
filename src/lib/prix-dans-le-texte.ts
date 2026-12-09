/* ── LES PRIX DES TEXTES SONT LUS DANS LA GRILLE, JAMAIS ÉCRITS ──────────────
 *
 * Mesuré le 2026-12-09 : les fiches des pages de villes portaient 152 montants
 * écrits à la main (titres Google, résumés, FAQ, « dès X € »). Quatre ne
 * correspondaient plus à ce que le client paie (103,50 € écrits, 104 € payés).
 * Et tout changement de tarif dans /admin/tarifs laissait ces textes faux sans
 * que personne ne le voie.
 *
 * Désormais, un texte n'écrit plus le montant mais la référence du trajet :
 *
 *   '{{CHA-CDG}} € vers CDG'            berline, Chantilly ↔ CDG
 *   '{{Z1-CDG premium}} €'              berline premium
 *   '{{Z1-CDG van}} €'                  van 7 places
 *   '{{Z1-CDG grand_van}} €'            grand van 8 places
 *   'dès {{CDG-*}} €'                   le plus bas des trajets vers CDG
 *
 * Le montant est calculé par `calculerPrix` — la fonction que le paiement
 * rappelle avant Stripe — puis arrondi à l'euro comme le fait
 * reserver/actions.ts. Le texte ne peut donc plus annoncer autre chose que ce
 * qui sera débité.
 *
 * Un trajet sans prix dans la grille donne « — » : un tiret visible plutôt
 * qu'un montant inventé. Le contrôle C:/websitebuilding/controle-prix-ecrits.mjs
 * signale toute référence qui ne se résout pas.
 */
import { calculerPrix, type GrilleCalc, type TarifCalc, type ZoneCalc, type ParamsCalc } from './calcPrix'

export type ContextePrix = {
  grille: GrilleCalc[]
  tarifs: TarifCalc[]
  zones: ZoneCalc[]
  params?: ParamsCalc | null
}

const VEHICULES: Record<string, string> = {
  berline: 'berline',
  premium: 'berline_premium',
  berline_premium: 'berline_premium',
  van: 'van',
  grand_van: 'grand_van',
}

/** Le motif d'une référence : {{DEP-ARR}} ou {{DEP-ARR vehicule}}. */
export const MOTIF_REFERENCE = /\{\{([A-Z0-9]+)-([A-Z0-9]+|\*)(?: ([a-z_]+))?\}\}/g

/** Le prix facturé, arrondi à l'euro, ou null si la grille ne le connaît pas. */
export function prixReference(ctx: ContextePrix, dep: string, arr: string, vehicule = 'berline'): number | null {
  if (arr === '*') {
    // « dès » : le plus bas des trajets qui touchent `dep`, toutes zones confondues.
    const tous = ctx.zones.map(z => prixReference(ctx, dep, z.code, vehicule)).filter((x): x is number => x != null)
    return tous.length ? Math.min(...tous) : null
  }
  const a = ctx.zones.find(z => z.code === dep)
  const b = ctx.zones.find(z => z.code === arr)
  const cle = VEHICULES[vehicule]
  if (!a || !b || !cle) return null
  const p = calculerPrix(a.id, b.id, cle, '', ctx.grille, ctx.tarifs, ctx.zones, ctx.params)
  return p == null || !(p > 0) ? null : Math.round(p)
}

/** Remplace chaque référence {{…}} d'un texte par son montant. */
export function remplirPrix(texte: string, ctx: ContextePrix): string {
  return texte.replace(MOTIF_REFERENCE, (_m, dep: string, arr: string, veh?: string) => {
    const p = prixReference(ctx, dep, arr, veh ?? 'berline')
    return p == null ? '—' : String(p)
  })
}

/** Applique `remplirPrix` à toutes les chaînes d'un objet (fiches de villes). */
export function remplirPrixPartout<T>(valeur: T, ctx: ContextePrix): T {
  if (typeof valeur === 'string') return remplirPrix(valeur, ctx) as T
  if (Array.isArray(valeur)) return valeur.map(v => remplirPrixPartout(v, ctx)) as T
  if (valeur && typeof valeur === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(valeur)) out[k] = remplirPrixPartout(v, ctx)
    return out as T
  }
  return valeur
}

/* Lecture de ce dont `remplirPrix` a besoin, avec les mêmes requêtes que la
   page de ville (mêmes filtres : zones actives, sans HORS). Le client est
   passé en argument : ce module ne crée aucune connexion lui-même. */
type ClientLecture = {
  from: (t: string) => any // eslint-disable-line @typescript-eslint/no-explicit-any
}
export async function lireContextePrix(client: ClientLecture): Promise<ContextePrix> {
  const [{ data: tarifs }, { data: zones }, { data: grille }, { data: params }] = await Promise.all([
    client.from('tarifs').select('*'),
    client.from('zones').select('id,code,type,prefixes_postaux').neq('code', 'HORS').eq('active', true),
    client.from('grilles_tarifaires').select('zone_depart_id,zone_arrivee_id,prix_berline,prix_berline_premium,prix_van,prix_grand_van'),
    client.from('parametres').select('*').eq('id', true).single(),
  ])
  return { tarifs: tarifs ?? [], zones: zones ?? [], grille: grille ?? [], params: params ?? null }
}
