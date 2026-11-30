/**
 * Module AUTOCAR — péages RÉELS d'un autocar sur les autoroutes Sanef et SAPN.
 *
 * Les montants viennent des grilles officielles au 1er février 2026, classes 3
 * (autocar à 2 essieux) et 4 (3 essieux et plus), lues par position dans les
 * PDF (donnees/peages-sanef-sapn-2026.json). Aucun montant n'est estimé :
 * un passage inconnu, ou une case grise de la grille, donne `null` — le devis
 * est alors refusé plutôt que deviné.
 *
 * Montants publiés TTC, repris tels quels comme HT : fourchette haute, comme
 * pour les stationnements. Mise à jour : chaque 1er février.
 */
import grilles from './donnees/peages-sanef-sapn-2026.json'

/** Un passage d'autoroute : d'une gare d'entrée à une gare de sortie, ou une barrière pleine voie. */
export type PassagePeage = { entree: string; sortie: string } | { barriere: string }

type Section = { reseau: string; nom: string; gares: { code: string; nom: string }[]; classe3: (number | null)[][]; classe4: (number | null)[][] }
type Barriere = { code: string; reseau: string; nom: string; classe3: number; classe4: number; classe4_seulement?: boolean; note: string }

const SECTIONS = grilles.sections as Section[]
const BARRIERES = grilles.barrieres as Barriere[]
export const PEAGES_TARIFS_DU = grilles.tarifs_du

/** Toutes les gares et barrières connues, pour les listes de choix. */
export function garesConnues(): { code: string; nom: string; reseau: string; section: string }[] {
  return [
    ...SECTIONS.flatMap(s => s.gares.map(g => ({ ...g, reseau: s.reseau, section: s.nom }))),
    ...BARRIERES.map(b => ({ code: b.code, nom: b.nom, reseau: b.reseau, section: 'barrière' })),
  ]
}

/** Montant en centimes d'un passage, ou `null` s'il n'est pas tarifé dans les grilles. */
export function prixPassage(p: PassagePeage, essieux: number): number | null {
  const classe4 = essieux >= 3
  if ('barriere' in p) {
    const b = BARRIERES.find(x => x.code === p.barriere)
    if (!b) return null
    return classe4 || b.classe4_seulement ? b.classe4 : b.classe3
  }
  if (p.entree === p.sortie) return null
  for (const s of SECTIONS) {
    const i = s.gares.findIndex(g => g.code === p.entree)
    const j = s.gares.findIndex(g => g.code === p.sortie)
    if (i < 0 || j < 0) continue
    const [haut, bas] = i > j ? [i, j] : [j, i]
    const v = (classe4 ? s.classe4 : s.classe3)[haut][bas]
    return v ?? null
  }
  return null
}

/** Nom lisible d'un passage, pour le détail du devis. */
export function libellePassage(p: PassagePeage): string {
  const nom = (c: string) => garesConnues().find(g => g.code === c)?.nom ?? c
  return 'barriere' in p ? nom(p.barriere) : `${nom(p.entree)} → ${nom(p.sortie)}`
}
