/**
 * Module AUTOCAR — péages RÉELS d'un autocar : Sanef, SAPN, APRR et AREA.
 *
 * Les montants viennent des grilles officielles au 1er février, classes 3
 * (autocar à 2 essieux) et 4 (3 essieux et plus) : donnees/peages-sanef-sapn.json
 * (matrices) et donnees/peages-aprr-area.json (couples entrée → sortie), produits
 * chaque année par l'outil du dépôt privé (peages/outil/generer.mjs). Aucun montant n'est estimé :
 * un passage inconnu, ou une case grise de la grille, donne `null` — le devis
 * est alors refusé plutôt que deviné.
 *
 * Montants publiés TTC, repris tels quels comme HT : fourchette haute, comme
 * pour les stationnements. Mise à jour : chaque 1er février.
 */
import grilles from './donnees/peages-sanef-sapn.json'
import grillesEst from './donnees/peages-aprr-area.json'

/** Un passage d'autoroute : d'une gare d'entrée à une gare de sortie, ou une barrière pleine voie. */
export type PassagePeage = { entree: string; sortie: string } | { barriere: string }

type Section = { reseau: string; nom: string; gares: { code: string; nom: string }[]; classe3: (number | null)[][]; classe4: (number | null)[][] }
type Barriere = { code: string; reseau: string; nom: string; classe3: number; classe4: number; classe4_seulement?: boolean; note: string }

const SECTIONS = grilles.sections as Section[]
const BARRIERES = grilles.barrieres as Barriere[]
type ReseauPaires = { reseau: string; gares: { code: string; nom: string }[]; paires: [number, number, number, number][] }
const RESEAUX_PAIRES = grillesEst.reseaux as ReseauPaires[]
/* Index : « réseau|entrée|sortie » → [classe 3, classe 4] (centimes). */
const PAIRES = new Map<string, [number, number]>()
for (const r of RESEAUX_PAIRES) for (const [e, s, c3, c4] of r.paires) PAIRES.set(`${r.gares[e].code}|${r.gares[s].code}`, [c3, c4])
export const PEAGES_TARIFS_DU = grilles.tarifs_du

/** Toutes les gares et barrières connues, pour les listes de choix. */
export function garesConnues(): { code: string; nom: string; reseau: string; section: string }[] {
  return [
    ...SECTIONS.flatMap(s => s.gares.map(g => ({ ...g, reseau: s.reseau, section: s.nom }))),
    ...BARRIERES.map(b => ({ code: b.code, nom: b.nom, reseau: b.reseau, section: 'barrière' })),
    ...RESEAUX_PAIRES.flatMap(r => r.gares.map(g => ({ ...g, reseau: r.reseau, section: r.reseau.toUpperCase() }))),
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
  /* APRR / AREA : couple exact, sinon le sens inverse (les grilles sont symétriques). */
  const paire = PAIRES.get(`${p.entree}|${p.sortie}`) ?? PAIRES.get(`${p.sortie}|${p.entree}`)
  if (paire) return classe4 ? paire[1] : paire[0]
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
